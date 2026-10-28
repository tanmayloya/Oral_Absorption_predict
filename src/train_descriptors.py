
import json
from pathlib import Path

import joblib
import numpy as np
import pandas as pd

from sklearn.ensemble import RandomForestClassifier
from sklearn.impute import SimpleImputer
from sklearn.metrics import (
    accuracy_score,
    balanced_accuracy_score,
    average_precision_score,
    confusion_matrix,
    f1_score,
    matthews_corrcoef,
    roc_auc_score,
)

from data import load_hia_splits


PROJECT_ROOT = Path(__file__).resolve().parents[1]

DESCRIPTOR_DIR = (
    PROJECT_ROOT / "outputs" / "hia" / "descriptors"
)
OUTPUT_DIR = PROJECT_ROOT / "outputs" / "hia"
OUTPUT_DIR.mkdir(parents=True, exist_ok=True)


def load_descriptor_features(track, split_name, source_df):
    """Load cached descriptors and verify molecule alignment."""

    path = (
        DESCRIPTOR_DIR
        / f"{track}_{split_name}_descriptors.csv"
    )

    if not path.exists():
        raise FileNotFoundError(
            f"Descriptor file not found: {path}\n"
            "Run python src/molecular_descriptors.py first."
        )

    cached = pd.read_csv(path)

    expected_smiles = (
        source_df["canonical_smiles"].astype(str).tolist()
    )
    cached_smiles = (
        cached["canonical_smiles"].astype(str).tolist()
        if "canonical_smiles" in cached.columns
        else []
    )

    if cached_smiles != expected_smiles:
        raise ValueError(
            f"Molecule order mismatch in {path.name}."
        )

    features = cached.drop(
        columns=["canonical_smiles"]
    )

    features = features.apply(
        lambda column: pd.to_numeric(
            column, errors="coerce"
        )
    )

    features = features.replace(
        [np.inf, -np.inf], np.nan
    )

    return features


def calculate_metrics(y_true, y_pred, probabilities):
    """Calculate metrics for binary HIA classification."""

    tn, fp, fn, tp = confusion_matrix(
        y_true, y_pred, labels=[0, 1]
    ).ravel()

    return {
        "accuracy": float(
            accuracy_score(y_true, y_pred)
        ),
        "balanced_accuracy": float(
            balanced_accuracy_score(y_true, y_pred)
        ),
        "macro_f1": float(
            f1_score(y_true, y_pred, average="macro")
        ),
        "mcc": float(
            matthews_corrcoef(y_true, y_pred)
        ),
        "roc_auc": float(
            roc_auc_score(y_true, probabilities)
        ),
        "pr_auc": float(
            average_precision_score(y_true, probabilities)
        ),
        "sensitivity": float(
            tp / (tp + fn) if tp + fn else 0.0
        ),
        "specificity": float(
            tn / (tn + fp) if tn + fp else 0.0
        ),
        "confusion_matrix": {
            "true_negative": int(tn),
            "false_positive": int(fp),
            "false_negative": int(fn),
            "true_positive": int(tp),
        },
    }


def main():
    print("Experiment 2: Mordred descriptors + Random Forest")

    splits = load_hia_splits(track="canonical")

    train_df = splits["train"]
    val_df = splits["validation"]

    # Load training and validation descriptors.
    # We do not evaluate or tune against the test set.
    X_train_raw = load_descriptor_features(
        "canonical", "train", train_df
    )
    X_val_raw = load_descriptor_features(
        "canonical", "validation", val_df
    )

    if list(X_train_raw.columns) != list(X_val_raw.columns):
        raise ValueError(
            "Training and validation descriptor columns differ."
        )

    print("Raw training feature shape:", X_train_raw.shape)
    print("Raw validation feature shape:", X_val_raw.shape)

    # Select usable columns using training data only.
    usable_columns = X_train_raw.columns[
        X_train_raw.notna().any(axis=0)
    ]

    dropped_columns = (
        X_train_raw.shape[1] - len(usable_columns)
    )

    if len(usable_columns) == 0:
        raise ValueError(
            "No usable descriptors remain in the training data."
        )

    X_train_raw = X_train_raw[usable_columns]
    X_val_raw = X_val_raw[usable_columns]

    # Fit imputation on training data only.
    imputer = SimpleImputer(strategy="median")

    X_train = imputer.fit_transform(X_train_raw)
    X_val = imputer.transform(X_val_raw)

    y_train = train_df["label"].to_numpy(dtype=int)
    y_val = val_df["label"].to_numpy(dtype=int)

    print("Usable descriptor columns:", len(usable_columns))
    print("All-missing training columns removed:", dropped_columns)
    print("Training matrix after imputation:", X_train.shape)
    print("Validation matrix after imputation:", X_val.shape)

    # Initial unweighted Random Forest baseline.
    model = RandomForestClassifier(
        n_estimators=300,
        random_state=42,
        n_jobs=-1,
        class_weight=None,
    )

    print("\nTraining Random Forest...")
    model.fit(X_train, y_train)

    # Validation evaluation only.
    probabilities = model.predict_proba(X_val)[:, 1]
    predictions = (probabilities >= 0.5).astype(int)

    metrics = calculate_metrics(
        y_val, predictions, probabilities
    )

    print("\nExperiment 2 — Validation Results")
    print("-" * 42)

    for name, value in metrics.items():
        print(f"{name}: {value}")

    # Save the model AND its required preprocessing.
    model_path = (
        OUTPUT_DIR / "experiment2_rf_descriptors_canonical.joblib"
    )

    joblib.dump(
        {
            "model": model,
            "imputer": imputer,
            "feature_columns": list(usable_columns),
        },
        model_path,
    )

    # Save validation predictions.
    prediction_df = pd.DataFrame({
        "canonical_smiles": val_df[
            "canonical_smiles"
        ].to_numpy(),
        "true_label": y_val,
        "predicted_label": predictions,
        "probability_hia_positive": probabilities,
    })

    prediction_path = (
        OUTPUT_DIR
        / "experiment2_validation_predictions.csv"
    )

    prediction_df.to_csv(prediction_path, index=False)

    # Save metrics and experimental settings.
    report = {
        "experiment": 2,
        "task": "HIA",
        "split": "canonical-grouped",
        "features": "Mordred descriptors",
        "classifier": "RandomForestClassifier",
        "n_estimators": 300,
        "class_weight": None,
        "random_state": 42,
        "decision_threshold": 0.5,
        "imputation": "median fitted on training only",
        "all_missing_training_columns_removed": int(
            dropped_columns
        ),
        "usable_descriptor_count": int(
            len(usable_columns)
        ),
        "evaluation_partition": "validation",
        "metrics": metrics,
    }

    report_path = (
        OUTPUT_DIR
        / "experiment2_validation_metrics.json"
    )

    with report_path.open("w", encoding="utf-8") as file:
        json.dump(report, file, indent=4)

    print("\nSaved model and preprocessing:", model_path)
    print("Saved predictions:", prediction_path)
    print("Saved metrics:", report_path)
    print("\nExperiment 2 baseline training completed!")


if __name__ == "__main__":
    main()
