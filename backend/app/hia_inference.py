from __future__ import annotations

import json
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
import torch
import torch.nn as nn

from rdkit import Chem
from rdkit.Chem import Descriptors, rdMolDescriptors
from rdkit.Chem.SpacialScore import SPS

from transformers import AutoTokenizer, BertConfig, BertModel


# ============================================================
# 1. GATED FUSION ARCHITECTURE
# ============================================================

class GatedFusion(nn.Module):

    def __init__(self):
        super().__init__()

        # Transformer branch
        self.transformer_projection = nn.Sequential(
            nn.Linear(768, 256),
            nn.LayerNorm(256),
            nn.GELU(),
            nn.Dropout(0.25)
        )

        # RDKit branch
        self.rdkit_projection = nn.Sequential(
            nn.Linear(75, 64),
            nn.LayerNorm(64),
            nn.GELU(),
            nn.Dropout(0.25),
            nn.Linear(64, 256),
            nn.LayerNorm(256),
            nn.GELU()
        )

        # Gating mechanism
        self.gate = nn.Linear(512, 256)

        # Training classifier head
        self.classifier = nn.Sequential(
            nn.Linear(256, 128),
            nn.GELU(),
            nn.Dropout(0.25),
            nn.Linear(128, 1)
        )

    def forward(self, transformer_features, rdkit_features):

        h_t = self.transformer_projection(transformer_features)
        h_d = self.rdkit_projection(rdkit_features)

        combined = torch.cat([h_t, h_d], dim=1)

        gate = torch.sigmoid(self.gate(combined))

        fused = gate * h_t + (1.0 - gate) * h_d

        logits = self.classifier(fused).squeeze(1)

        return fused, gate, logits


# ============================================================
# 2. HIA INFERENCE PIPELINE
# ============================================================

class HIAInference:

    def __init__(self, artifact_dir: str | Path):

        self.base = Path(artifact_dir)

        if not self.base.exists():
            raise FileNotFoundError(
                f"HIA artifact directory not found: {self.base}"
            )

        self.device = torch.device("cpu")

        print("Loading AbsorbiQ HIA artifacts...")

        # ----------------------------------------------------
        # Transformer configuration and tokenizer
        # ----------------------------------------------------

        self.config = BertConfig.from_pretrained(
            self.base / "mtr/config",
            local_files_only=True
        )

        self.tokenizer = AutoTokenizer.from_pretrained(
            self.base / "tokenizer",
            local_files_only=True
        )

        self.transformer = BertModel(
            self.config,
            add_pooling_layer=False
        )

        transformer_weights = torch.load(
            self.base / "mtr/bert_backbone_state.pt",
            map_location="cpu",
            weights_only=True
        )

        self.transformer.load_state_dict(
            transformer_weights,
            strict=True
        )

        self.transformer.eval()

        # ----------------------------------------------------
        # Exact 75 RDKit descriptors and training scaler
        # ----------------------------------------------------

        with open(
            self.base / "descriptors/expanded_feature_names.json",
            "r"
        ) as f:
            self.feature_names = json.load(f)

        self.scaler = joblib.load(
            self.base / "descriptors/expanded_descriptor_scaler.joblib"
        )

        assert len(self.feature_names) == 75
        assert self.scaler.n_features_in_ == 75

        if list(self.scaler.feature_names_in_) != self.feature_names:
            raise ValueError(
                "Descriptor order does not match the training scaler!"
            )

        # ----------------------------------------------------
        # Gated Fusion network
        # ----------------------------------------------------

        self.fusion = GatedFusion()

        fusion_checkpoint = torch.load(
            self.base / "fusion/mtr_expanded_gated_fusion_best.pt",
            map_location="cpu",
            weights_only=False
        )

        self.fusion.load_state_dict(
            fusion_checkpoint["model_state_dict"],
            strict=True
        )

        self.fusion.eval()

        assert fusion_checkpoint["transformer_dim"] == 768
        assert fusion_checkpoint["rdkit_dim"] == 75

        # ----------------------------------------------------
        # Final Logistic Regression classifier
        # ----------------------------------------------------

        self.classifier = joblib.load(
            self.base /
            "classifier/hia_gated_fusion_logistic_regression.joblib"
        )

        if self.classifier.coef_.shape != (1, 256):
            raise ValueError("Unexpected Logistic Regression dimensions!")

        # ----------------------------------------------------
        # Decision threshold
        # ----------------------------------------------------

        with open(
            self.base / "classifier/hia_threshold.json",
            "r"
        ) as f:
            threshold_data = json.load(f)

        self.threshold = float(threshold_data["threshold"])

        if not 0 <= self.threshold <= 1:
            raise ValueError("Invalid classification threshold!")

        print("AbsorbiQ HIA loaded successfully.")
        print("Transformer: 768 dimensions")
        print("RDKit descriptors: 75")
        print("Gated Fusion: 256 dimensions")
        print("Classifier: Logistic Regression")
        print("Decision threshold:", self.threshold)

    # ========================================================
    # 3. SMILES VALIDATION AND CANONICALIZATION
    # ========================================================

    def canonicalize_smiles(self, smiles: str):

        if not isinstance(smiles, str) or not smiles.strip():
            raise ValueError("Please provide a valid SMILES string.")

        mol = Chem.MolFromSmiles(smiles.strip())

        if mol is None or mol.GetNumAtoms() == 0:
            raise ValueError("RDKit could not parse this SMILES string.")

        canonical = Chem.MolToSmiles(mol)

        return mol, canonical

    # ========================================================
    # 4. EXACT 75 RDKit DESCRIPTORS
    # ========================================================

    def calculate_descriptors(self, mol):

        raw = Descriptors.CalcMolDescriptors(mol)

        # Custom mappings used during HIA feature preparation
        raw["HBD"] = rdMolDescriptors.CalcNumHBD(mol)
        raw["HBA"] = rdMolDescriptors.CalcNumHBA(mol)

        raw["RotatableBonds"] = (
            rdMolDescriptors.CalcNumRotatableBonds(mol)
        )

        raw["FormalCharge"] = Chem.GetFormalCharge(mol)

        raw["SPS"] = SPS(mol)

        missing = [
            name for name in self.feature_names
            if name not in raw
        ]

        if missing:
            raise ValueError(
                f"RDKit could not calculate descriptors: {missing}"
            )

        values = [
            float(raw[name])
            for name in self.feature_names
        ]

        raw_vector = np.asarray(values, dtype=np.float64)

        if not np.isfinite(raw_vector).all():
            raise ValueError(
                "Non-finite RDKit descriptor values detected."
            )

        # Preserve training feature names and order
        descriptor_df = pd.DataFrame(
            [raw_vector],
            columns=self.feature_names
        )

        scaled = self.scaler.transform(descriptor_df)

        scaled = np.asarray(scaled, dtype=np.float32)

        if scaled.shape != (1, 75):
            raise ValueError("Unexpected scaled descriptor shape.")

        if not np.isfinite(scaled).all():
            raise ValueError("Scaled descriptors contain invalid values.")

        return raw_vector, scaled

    # ========================================================
    # 5. MTR TRANSFORMER EMBEDDING
    # ========================================================

    def generate_transformer_embedding(self, smiles: str):

        encoded = self.tokenizer(
            smiles,
            max_length=128,
            truncation=True,
            return_tensors="pt"
        )

        with torch.inference_mode():

            output = self.transformer(
                input_ids=encoded["input_ids"],
                attention_mask=encoded["attention_mask"]
            )

            hidden = output.last_hidden_state

            # IMPORTANT:
            # Mean pooling includes CLS and SEP tokens.
            # Padding tokens are excluded using attention_mask.
            mask = encoded["attention_mask"].unsqueeze(-1).to(
                hidden.dtype
            )

            embedding = (
                (hidden * mask).sum(dim=1) /
                mask.sum(dim=1).clamp(min=1)
            )

        if embedding.shape != (1, 768):
            raise ValueError("Unexpected Transformer embedding shape.")

        if not torch.isfinite(embedding).all():
            raise ValueError("Invalid Transformer embedding.")

        return embedding

    # ========================================================
    # 6. GATED FUSION AND FINAL CLASSIFICATION
    # ========================================================

    def predict(self, smiles: str):

        mol, canonical_smiles = self.canonicalize_smiles(smiles)

        # Branch 1: Transformer
        transformer_embedding = self.generate_transformer_embedding(smiles.strip())

        # Branch 2: RDKit
        raw_descriptors, scaled_descriptors = (
            self.calculate_descriptors(mol)
        )

        rdkit_tensor = torch.from_numpy(scaled_descriptors)

        # Gated Fusion
        with torch.inference_mode():

            fused, gate, fusion_logits = self.fusion(
                transformer_embedding,
                rdkit_tensor
            )

        if fused.shape != (1, 256):
            raise ValueError("Unexpected fused representation shape.")

        fused_array = fused.cpu().numpy()

        # Final prediction uses Logistic Regression,
        # NOT the neural classifier inside Gated Fusion.
        probability = float(
            self.classifier.predict_proba(fused_array)[0, 1]
        )

        predicted_class = int(
            probability >= self.threshold
        )

        label = "HIA+" if predicted_class == 1 else "HIA-"

        # Confidence is the probability of the predicted class.
        confidence = max(probability, 1.0 - probability)

        fusion_probability = float(
            torch.sigmoid(fusion_logits).item()
        )

        gate_array = gate.cpu().numpy()

        return {
            "original_smiles": smiles,
            "canonical_smiles": canonical_smiles,
            "label": label,
            "predicted_class": predicted_class,
            "probability": probability,
            "confidence": confidence,
            "threshold": self.threshold,
            "fusion_head_probability": fusion_probability,
            "transformer_dimensions": 768,
            "rdkit_descriptor_count": len(self.feature_names),
            "fused_dimensions": 256,
            "gate_mean": float(gate_array.mean()),
            "gate_min": float(gate_array.min()),
            "gate_max": float(gate_array.max()),
            "fused_mean": float(fused_array.mean()),
            "fused_std": float(fused_array.std())
        }
