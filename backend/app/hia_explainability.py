from __future__ import annotations

import json
from pathlib import Path

import numpy as np
import shap
import torch
import torch.nn as nn


class HIAExplainability:
    """
    Local SHAP explainability for the deployed AbsorbiQ HIA model.

    IMPORTANT:
    - Does not modify HIAInference.
    - Uses the exact 30-sample SHAP background exported from Colab.
    - Explains the final Logistic Regression log-odds.
    - 768 Transformer features + 75 RDKit features = 843 features.
    - Returns the top RDKit feature contributions.
    """

    def __init__(self, hia_model, artifact_dir: str | Path):
        self.hia_model = hia_model
        self.base = Path(artifact_dir)

        explainability_dir = self.base / "explainability"

        self.background_path = (
            explainability_dir / "hia_shap_background.npz"
        )

        if not self.background_path.exists():
            raise FileNotFoundError(
                f"SHAP background not found: {self.background_path}"
            )

        # --------------------------------------------------
        # Load exact SHAP background exported from Colab
        # --------------------------------------------------

        background = np.load(self.background_path)

        self.background_transformer = torch.tensor(
            background["background_transformer"],
            dtype=torch.float32
        )

        self.background_rdkit = torch.tensor(
            background["background_rdkit"],
            dtype=torch.float32
        )

        if self.background_transformer.shape != (30, 768):
            raise ValueError(
                "Unexpected Transformer SHAP background shape: "
                f"{self.background_transformer.shape}"
            )

        if self.background_rdkit.shape != (30, 75):
            raise ValueError(
                "Unexpected RDKit SHAP background shape: "
                f"{self.background_rdkit.shape}"
            )

        # --------------------------------------------------
        # Build differentiable final log-odds model
        # --------------------------------------------------

        self.log_odds_model = self._build_log_odds_model()

        self.log_odds_model.eval()

        # --------------------------------------------------
        # SHAP GradientExplainer
        # --------------------------------------------------

        self.explainer = shap.GradientExplainer(
            self.log_odds_model,
            [
                self.background_transformer,
                self.background_rdkit
            ]
        )

        print("HIA SHAP explainability loaded successfully.")
        print("SHAP version:", shap.__version__)
        print("Background Transformer:", tuple(
            self.background_transformer.shape
        ))
        print("Background RDKit:", tuple(
            self.background_rdkit.shape
        ))

    # ======================================================
    # Differentiable final HIA log-odds model
    # ======================================================

    def _build_log_odds_model(self):

        hia_fusion = self.hia_model.fusion
        classifier = self.hia_model.classifier

        class AbsorbiQLogOdds(nn.Module):

            def __init__(self, fusion, classifier):
                super().__init__()

                self.fusion = fusion

                # Copy the final Logistic Regression parameters
                # from the deployed HIA classifier.
                self.register_buffer(
                    "lr_coef",
                    torch.tensor(
                        classifier.coef_,
                        dtype=torch.float32
                    )
                )

                self.register_buffer(
                    "lr_intercept",
                    torch.tensor(
                        classifier.intercept_,
                        dtype=torch.float32
                    )
                )

            def forward(self, transformer_x, rdkit_x):

                h_t = self.fusion.transformer_projection(
                    transformer_x
                )

                h_d = self.fusion.rdkit_projection(
                    rdkit_x
                )

                combined = torch.cat(
                    [h_t, h_d],
                    dim=1
                )

                gate = torch.sigmoid(
                    self.fusion.gate(combined)
                )

                fused = (
                    gate * h_t +
                    (1.0 - gate) * h_d
                )

                # Final Logistic Regression log-odds.
                log_odds = (
                    fused @ self.lr_coef.T +
                    self.lr_intercept
                )

                return log_odds

        model = AbsorbiQLogOdds(
            hia_fusion,
            classifier
        )

        model.eval()

        return model

    # ======================================================
    # Generate local explanation
    # ======================================================

    def explain(self, smiles: str, top_k: int = 15):

        # --------------------------------------------------
        # Reuse EXACT HIA preprocessing
        # --------------------------------------------------

        mol, canonical_smiles = (
            self.hia_model.canonicalize_smiles(smiles)
        )

        transformer_embedding = (
            self.hia_model.generate_transformer_embedding(
                smiles.strip()
            )
        )

        raw_descriptors, scaled_descriptors = (
            self.hia_model.calculate_descriptors(mol)
        )

        # SHAP requires normal autograd-compatible tensors.
        # generate_transformer_embedding() uses inference_mode(),
        # so clone() creates regular tensors for GradientExplainer.
        transformer_input = transformer_embedding.detach().clone()

        rdkit_input = torch.tensor(
            scaled_descriptors,
            dtype=torch.float32
        ).clone()

        # --------------------------------------------------
        # Calculate actual model log-odds
        # --------------------------------------------------

        with torch.no_grad():

            actual_log_odds = float(
                self.log_odds_model(
                    transformer_input,
                    rdkit_input
                ).item()
            )

        # --------------------------------------------------
        # SHAP GradientExplainer
        # Exact validated notebook procedure:
        # 3 seeds, 10,000 samples per run, then average.
        # --------------------------------------------------

        seeds = [42, 123, 2026]
        nsamples = 10000

        transformer_shap_runs = []
        rdkit_shap_runs = []

        for seed in seeds:

            shap_values = self.explainer.shap_values(
                [
                    transformer_input,
                    rdkit_input
                ],
                nsamples=nsamples,
                rseed=seed
            )

            transformer_run, rdkit_run = (
                self._extract_shap_arrays(shap_values)
            )

            transformer_shap_runs.append(transformer_run)
            rdkit_shap_runs.append(rdkit_run)

        transformer_shap = np.mean(
            transformer_shap_runs,
            axis=0
        )

        rdkit_shap = np.mean(
            rdkit_shap_runs,
            axis=0
        )

        # --------------------------------------------------
        # Validate dimensions
        # --------------------------------------------------

        if transformer_shap.shape != (1, 768):
            raise ValueError(
                "Unexpected Transformer SHAP shape: "
                f"{transformer_shap.shape}"
            )

        if rdkit_shap.shape != (1, 75):
            raise ValueError(
                "Unexpected RDKit SHAP shape: "
                f"{rdkit_shap.shape}"
            )

        transformer_shap = transformer_shap[0]
        rdkit_shap = rdkit_shap[0]

        # --------------------------------------------------
        # Top RDKit features
        # --------------------------------------------------

        feature_names = self.hia_model.feature_names

        if len(feature_names) != 75:
            raise ValueError(
                f"Expected 75 HIA feature names, got "
                f"{len(feature_names)}"
            )

        top_indices = np.argsort(
            np.abs(rdkit_shap)
        )[::-1][:top_k]

        features = []

        for idx in top_indices:

            features.append({
                "name": feature_names[idx],
                "modality": "rdkit",
                "value": float(raw_descriptors[idx]),
                "scaled_value": float(scaled_descriptors[0, idx]),
                "attribution": float(rdkit_shap[idx])
            })

        # --------------------------------------------------
        # SHAP base value
        # --------------------------------------------------

        base_value = self._get_base_value()

        # --------------------------------------------------
        # Additivity check
        # --------------------------------------------------

        total_shap = float(
            transformer_shap.sum() +
            rdkit_shap.sum()
        )

        additivity_residual = float(
            actual_log_odds -
            (base_value + total_shap)
        )

        return {
            "method": (
                "SHAP Expected Gradients "
                "(GradientExplainer)"
            ),
            "explained_output": (
                "HIA final Logistic Regression log-odds"
            ),
            "canonical_smiles": canonical_smiles,
            "actual_log_odds": actual_log_odds,
            "base_value": base_value,
            "additivity_residual": additivity_residual,
            "transformer_feature_count": 768,
            "rdkit_feature_count": 75,
            "top_features": features
        }

    # ======================================================
    # Extract SHAP arrays robustly across SHAP versions
    # ======================================================

    @staticmethod
    def _extract_shap_arrays(shap_values):

        # SHAP can return:
        #
        #   [transformer_array, rdkit_array]
        #
        # or arrays containing an output dimension.
        #
        # Normalize both cases.

        if isinstance(shap_values, list):

            if len(shap_values) != 2:
                raise ValueError(
                    "Expected SHAP values for two inputs."
                )

            transformer = np.asarray(
                shap_values[0]
            )

            rdkit = np.asarray(
                shap_values[1]
            )

        else:
            raise ValueError(
                "Unexpected SHAP GradientExplainer output."
            )

        transformer = HIAExplainability._normalize_shap_array(
            transformer,
            expected_features=768
        )

        rdkit = HIAExplainability._normalize_shap_array(
            rdkit,
            expected_features=75
        )

        return transformer, rdkit

    @staticmethod
    def _normalize_shap_array(
        array,
        expected_features: int
    ):

        array = np.asarray(array)

        # Expected:
        # (1, features)
        if array.ndim == 2:
            return array

        # Possible SHAP output:
        # (1, features, 1)
        if (
            array.ndim == 3 and
            array.shape[-1] == 1
        ):
            return array[:, :, 0]

        raise ValueError(
            "Unexpected SHAP array shape: "
            f"{array.shape}; expected "
            f"(1, {expected_features})"
        )

    # ======================================================
    # SHAP expected/base value
    # ======================================================

    def _get_base_value(self):

        # The GradientExplainer expected value is not exposed
        # consistently across SHAP versions.
        #
        # Therefore calculate the mean model output over the
        # exact 30-sample background.

        with torch.no_grad():

            outputs = self.log_odds_model(
                self.background_transformer,
                self.background_rdkit
            )

        return float(
            outputs.mean().item()
        )