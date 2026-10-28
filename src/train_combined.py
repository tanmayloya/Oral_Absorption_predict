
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
from fingerprints import build_fingerprint_matrix
from train_descriptors import load_descriptor_features


PROJECT_ROOT = Path(__file__).resolve().parents[1]

OUTPUT_DIR = PROJECT_ROOT / "outputs" / "hia"
OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

FINGERPRINT_BITS = 2048


def calculate_metrics(y_true, y_pred, probabilities):
    """Calculate binary HIA classification metrics."""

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
    print(
        "Experiment 3: Morgan fingerprints + "
        "Mordred descriptors + Random Forest"
    )

    splits = load_hia_splits(track="canonical")

    train_df = splits["train"]
    val_df = splits["validation"]

    y_train = train_df["label"].to_numpy(dtype=np.int64)
    y_val = val_df["label"].to_numpy(dtype=np.int64)

    # 1. Generate Morgan fingerprints.
    X_train_fp = build_fingerprint_matrix(
        train_df
    ).astype(np.float32)

    X_val_fp = build_fingerprint_matrix(
        val_df
    ).astype(np.float32)

    # 2. Load cached Mordred descriptors.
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

    print("\nFingerprint feature shapes:")
    print("Training:", X_train_fp.shape)
    print("Validation:", X_val_fp.shape)

    print("\nRaw descriptor feature shapes:")
    print("Training:", X_train_raw.shape)
    print("Validation:", X_val_raw.shape)

    # 3. Select usable descriptor columns using training data only.
    usable_columns = X_train_raw.columns[
        X_train_raw.notna().any(axis=0)
    ]

    if len(usable_columns) == 0:
        raise ValueError(
            "No usable descriptor columns remain."
        )

    dropped_columns = (
        X_train_raw.shape[1] - len(usable_columns)
    )

    X_train_raw = X_train_raw[usable_columns]
    X_val_raw = X_val_raw[usable_columns]

    # 4. Learn imputation from the training partition only.
    imputer = SimpleImputer(strategy="median")

    X_train_desc = imputer.fit_transform(
        X_train_raw
    ).astype(np.float32)

    X_val_desc = imputer.transform(
        X_val_raw
    ).astype(np.float32)

    # 5. Concatenate the two feature representations.
    X_train = np.hstack([
        X_train_fp,
        X_train_desc,
    ])

    X_val = np.hstack([
        X_val_fp,
        X_val_desc,
    ])

    print("\nCombined feature shapes:")
    print("Training:", X_train.shape)
    print("Validation:", X_val.shape)
    print("Descriptor columns removed:", dropped_columns)

    expected_features = (
        FINGERPRINT_BITS + len(usable_columns)
    )

    if X_train.shape[1] != expected_features:
        raise ValueError(
            "Unexpected combined feature count."
        )

    # 6. Train the initial unweighted Random Forest.
    model = RandomForestClassifier(
        n_estimators=300,
        random_state=42,
        n_jobs=-1,
        class_weight=None,
    )

    print("\nTraining Random Forest...")
    model.fit(X_train, y_train)

    # 7. Evaluate on validation only.
    probabilities = model.predict_proba(X_val)[:, 1]
    predictions = (probabilities >= 0.5).astype(int)

    metrics = calculate_metrics(
        y_val, predictions, probabilities
    )

    print("\nExperiment 3 — Validation Results")
    print("-" * 42)

    for name, value in metrics.items():
        print(f"{name}: {value}")

    # 8. Save the model and its preprocessing.
    model_path = (
        OUTPUT_DIR
        / "experiment3_rf_combined_canonical.joblib"
    )

    joblib.dump(
        {
            "model": model,
            "imputer": imputer,
            "descriptor_columns": list(usable_columns),
            "fingerprint_radius": 2,
            "fingerprint_bits": FINGERPRINT_BITS,
            "decision_threshold": 0.5,
        },
        model_path,
    )

    # 9. Save per-molecule validation predictions.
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
        / "experiment3_validation_predictions.csv"
    )

    prediction_df.to_csv(
        prediction_path, index=False
    )

    # 10. Save metrics and experiment configuration.
    report = {
        "experiment": 3,
        "task": "HIA",
        "split": "canonical-grouped",
        "features": [
            "Morgan fingerprints",
            "Mordred descriptors",
        ],
        "fingerprint_radius": 2,
        "fingerprint_bits": FINGERPRINT_BITS,
        "usable_descriptor_count": int(
            len(usable_columns)
        ),
        "all_missing_training_columns_removed": int(
            dropped_columns
        ),
        "classifier": "RandomForestClassifier",
        "n_estimators": 300,
        "class_weight": None,
        "random_state": 42,
        "decision_threshold": 0.5,
        "imputation": "median fitted on training only",
        "evaluation_partition": "validation",
        "metrics": metrics,
    }

    report_path = (
        OUTPUT_DIR
        / "experiment3_validation_metrics.json"
    )

    with report_path.open(
        "w", encoding="utf-8"
    ) as file:
        json.dump(report, file, indent=4)

    print("\nSaved model and preprocessing:", model_path)
    print("Saved predictions:", prediction_path)
    print("Saved metrics:", report_path)

    print("\nExperiment 3 baseline training completed!")


if __name__ == "__main__":
    main()
