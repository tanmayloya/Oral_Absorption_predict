
import json
from pathlib import Path

import joblib
import numpy as np
from sklearn.ensemble import RandomForestClassifier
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
from fingerprints import build_fingerprint_matrix


PROJECT_ROOT = Path(__file__).resolve().parents[1]
OUTPUT_DIR = PROJECT_ROOT / "outputs" / "hia"
OUTPUT_DIR.mkdir(parents=True, exist_ok=True)


def calculate_metrics(y_true, y_pred, probabilities):
    """Calculate HIA classification metrics for one partition."""

    tn, fp, fn, tp = confusion_matrix(
        y_true, y_pred, labels=[0, 1]
    ).ravel()

    return {
        "accuracy": float(accuracy_score(y_true, y_pred)),
        "balanced_accuracy": float(
            balanced_accuracy_score(y_true, y_pred)
        ),
        "macro_f1": float(
            f1_score(y_true, y_pred, average="macro")
        ),
        "mcc": float(matthews_corrcoef(y_true, y_pred)),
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
    print("Loading canonical-grouped HIA data...")

    splits = load_hia_splits(track="canonical")

    train_df = splits["train"]
    validation_df = splits["validation"]

    # Generate molecular fingerprint features.
    X_train = build_fingerprint_matrix(train_df)
    y_train = train_df["label"].to_numpy(dtype=np.int64)

    X_val = build_fingerprint_matrix(validation_df)
    y_val = validation_df["label"].to_numpy(dtype=np.int64)

    print(f"Training feature matrix: {X_train.shape}")
    print(f"Validation feature matrix: {X_val.shape}")

    # Initial baseline: unweighted Random Forest.
    model = RandomForestClassifier(
        n_estimators=300,
        random_state=42,
        n_jobs=-1,
        class_weight=None,
    )

    print("\nTraining Random Forest...")
    model.fit(X_train, y_train)

    # Evaluate on validation data only.
    # The test partition is intentionally not loaded for evaluation.
    probabilities = model.predict_proba(X_val)[:, 1]
    predictions = (probabilities >= 0.5).astype(int)

    metrics = calculate_metrics(
        y_val, predictions, probabilities
    )

    print("\nExperiment 1 — Validation Results")
    print("-" * 42)

    for name, value in metrics.items():
        print(f"{name}: {value}")

    # Save the trained baseline model.
    model_path = OUTPUT_DIR / "experiment1_rf_canonical.joblib"
    joblib.dump(model, model_path)

    # Save validation predictions for later analysis.
    prediction_path = (
        OUTPUT_DIR / "experiment1_validation_predictions.csv"
    )

    import pandas as pd

    prediction_df = pd.DataFrame({
        "canonical_smiles": validation_df["canonical_smiles"],
        "true_label": y_val,
        "predicted_label": predictions,
        "probability_hia_positive": probabilities,
    })

    prediction_df.to_csv(prediction_path, index=False)

    # Save metrics and experiment configuration.
    report = {
        "experiment": 1,
        "task": "HIA",
        "split": "canonical-grouped",
        "features": "Morgan fingerprints",
        "fingerprint_radius": 2,
        "fingerprint_bits": 2048,
        "classifier": "RandomForestClassifier",
        "n_estimators": 300,
        "class_weight": None,
        "random_state": 42,
        "decision_threshold": 0.5,
        "evaluation_partition": "validation",
        "metrics": metrics,
    }

    report_path = (
        OUTPUT_DIR / "experiment1_validation_metrics.json"
    )

    with report_path.open("w", encoding="utf-8") as file:
        json.dump(report, file, indent=4)

    print("\nSaved model:", model_path)
    print("Saved predictions:", prediction_path)
    print("Saved metrics:", report_path)
    print("\nExperiment 1 baseline training completed!")


if __name__ == "__main__":
    main()
