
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


ROOT = Path(__file__).resolve().parents[1]
OUTPUT_DIR = ROOT / "outputs" / "hia" / "scaffold_validation"
OUTPUT_DIR.mkdir(parents=True, exist_ok=True)


def calculate_metrics(y_true, predictions, probabilities):
    tn, fp, fn, tp = confusion_matrix(
        y_true, predictions, labels=[0, 1]
    ).ravel()

    return {
        "accuracy": float(
            accuracy_score(y_true, predictions)
        ),
        "balanced_accuracy": float(
            balanced_accuracy_score(y_true, predictions)
        ),
        "macro_f1": float(
            f1_score(y_true, predictions, average="macro")
        ),
        "mcc": float(
            matthews_corrcoef(y_true, predictions)
        ),
        "roc_auc": float(
            roc_auc_score(y_true, probabilities)
        ),
        # Average precision, used here as the PR-AUC summary.
        "pr_auc_average_precision": float(
            average_precision_score(y_true, probabilities)
        ),
        "sensitivity": float(
            tp / (tp + fn) if tp + fn else 0.0
        ),
        "specificity": float(
            tn / (tn + fp) if tn + fp else 0.0
        ),
        "true_negative": int(tn),
        "false_positive": int(fp),
        "false_negative": int(fn),
        "true_positive": int(tp),
    }


def main():
    print("HIA scaffold validation evaluation")
    print("=" * 65)

    splits = load_hia_splits(track="scaffold")

    train_df = splits["train"]
    val_df = splits["validation"]

    y_train = train_df["label"].to_numpy(dtype=int)
    y_val = val_df["label"].to_numpy(dtype=int)

    # Experiment 1: Morgan fingerprints.
    train_fp = build_fingerprint_matrix(
        train_df
    ).astype(np.float32)

    val_fp = build_fingerprint_matrix(
        val_df
    ).astype(np.float32)

    # Experiment 3: Load the cached Mordred descriptors.
    train_raw = load_descriptor_features(
        "scaffold", "train", train_df
    )

    val_raw = load_descriptor_features(
        "scaffold", "validation", val_df
    )

    if list(train_raw.columns) != list(val_raw.columns):
        raise ValueError(
            "Scaffold training and validation descriptor "
            "columns differ."
        )

    # Select columns using scaffold training data only.
    usable_columns = train_raw.columns[
        train_raw.notna().any(axis=0)
    ]

    dropped_columns = len(train_raw.columns) - len(
        usable_columns
    )

    if len(usable_columns) == 0:
        raise ValueError("No usable descriptor columns remain.")

    train_raw = train_raw[usable_columns]
    val_raw = val_raw[usable_columns]

    # Fit imputation only on training descriptors.
    imputer = SimpleImputer(strategy="median")

    train_desc = imputer.fit_transform(
        train_raw
    ).astype(np.float32)

    val_desc = imputer.transform(
        val_raw
    ).astype(np.float32)

    # Two required scaffold experiments.
    experiments = {
        "experiment1_fingerprints": (
            train_fp,
            val_fp,
            None,
        ),
        "experiment3_combined": (
            np.hstack([train_fp, train_desc]),
            np.hstack([val_fp, val_desc]),
            imputer,
        ),
    }

    print("Training molecules:", len(train_df))
    print("Validation molecules:", len(val_df))
    print("Usable descriptor columns:", len(usable_columns))
    print("All-missing descriptor columns removed:", dropped_columns)

    results = []
    prediction_frames = []

    for experiment_name, (X_train, X_val, fitted_imputer) in (
        experiments.items()
    ):
        print(f"\n{experiment_name}")
        print("Training features:", X_train.shape)
        print("Validation features:", X_val.shape)

        for weight_name, class_weight in [
            ("unweighted", None),
            ("balanced", "balanced"),
        ]:
            model = RandomForestClassifier(
                n_estimators=300,
                random_state=42,
                n_jobs=-1,
                class_weight=class_weight,
            )

            print(f"  Training ({weight_name})...")
            model.fit(X_train, y_train)

            # Validation evaluation only; threshold remains 0.5.
            probabilities = model.predict_proba(X_val)[:, 1]
            predictions = (probabilities >= 0.5).astype(int)

            metrics = calculate_metrics(
                y_val, predictions, probabilities
            )

            results.append({
                "experiment": experiment_name,
                "split": "scaffold",
                "class_weight": weight_name,
                "threshold": 0.5,
                **metrics,
            })

            prediction_frames.append(pd.DataFrame({
                "canonical_smiles": val_df[
                    "canonical_smiles"
                ].to_numpy(),
                "true_label": y_val,
                "predicted_label": predictions,
                "probability_hia_positive": probabilities,
                "experiment": experiment_name,
                "class_weight": weight_name,
            }))

            # Save model and preprocessing for reproducibility.
            bundle = {
                "model": model,
                "imputer": fitted_imputer,
                "descriptor_columns": (
                    list(usable_columns)
                    if experiment_name == "experiment3_combined"
                    else []
                ),
                "experiment": experiment_name,
                "split": "scaffold",
                "class_weight": class_weight,
                "threshold": 0.5,
                "random_state": 42,
                "n_estimators": 300,
                "fingerprint_radius": 2,
                "fingerprint_bits": 2048,
            }

            model_path = (
                OUTPUT_DIR
                / f"{experiment_name}_{weight_name}.joblib"
            )
            joblib.dump(bundle, model_path)

            print(
                f"    Balanced accuracy: "
                f"{metrics['balanced_accuracy']:.4f}"
            )
            print(f"    Macro-F1: {metrics['macro_f1']:.4f}")
            print(f"    MCC: {metrics['mcc']:.4f}")
            print(f"    ROC-AUC: {metrics['roc_auc']:.4f}")
            print(f"    Specificity: {metrics['specificity']:.4f}")

    results_df = pd.DataFrame(results)

    metrics_path = OUTPUT_DIR / "validation_metrics.csv"
    results_df.to_csv(metrics_path, index=False)

    predictions_path = OUTPUT_DIR / "validation_predictions.csv"
    pd.concat(
        prediction_frames, ignore_index=True
    ).to_csv(predictions_path, index=False)

    print("\nScaffold validation comparison")
    print(
        results_df[
            [
                "experiment",
                "class_weight",
                "balanced_accuracy",
                "macro_f1",
                "mcc",
                "roc_auc",
                "pr_auc_average_precision",
                "sensitivity",
                "specificity",
            ]
        ].to_string(index=False)
    )

    print("\nSaved metrics:", metrics_path)
    print("Saved validation predictions:", predictions_path)
    print("\nScaffold validation evaluation completed!")


if __name__ == "__main__":
    main()
