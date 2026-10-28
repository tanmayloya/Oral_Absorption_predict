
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


ROOT = Path(__file__).resolve().parents[1]

OUTPUT_DIR = ROOT / "outputs" / "hia" / "final_test"
OUTPUT_DIR.mkdir(parents=True, exist_ok=True)


def calculate_metrics(y_true, predictions, probabilities):
    """Calculate final binary classification metrics."""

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


def load_features(track, split_name, source_df):
    """Load and validate cached descriptor features."""

    features = load_descriptor_features(
        track, split_name, source_df
    )

    return features.reset_index(drop=True)


def evaluate_track(track, experiment_names):
    print(f"\n{'=' * 65}")
    print(f"FINAL TEST EVALUATION: {track.upper()}-GROUPED")
    print("=" * 65)

    splits = load_hia_splits(track=track)

    train_df = splits["train"].reset_index(drop=True)
    val_df = splits["validation"].reset_index(drop=True)
    test_df = splits["test"].reset_index(drop=True)

    # The test labels are not used for training or model selection.
    development_df = pd.concat(
        [train_df, val_df], ignore_index=True
    )

    y_dev = development_df["label"].to_numpy(dtype=int)
    y_test = test_df["label"].to_numpy(dtype=int)

    print("Development molecules:", len(development_df))
    print("Held-out test molecules:", len(test_df))

    # Prepare fingerprints for development and test molecules.
    X_dev_fp = build_fingerprint_matrix(
        development_df
    ).astype(np.float32)

    X_test_fp = build_fingerprint_matrix(
        test_df
    ).astype(np.float32)

    # Load separately cached descriptor matrices.
    train_desc = load_features(
        track, "train", train_df
    )
    val_desc = load_features(
        track, "validation", val_df
    )
    test_desc_raw = load_features(
        track, "test", test_df
    )

    # Use only development data to decide which columns are usable.
    dev_desc_raw = pd.concat(
        [train_desc, val_desc], ignore_index=True
    )

    if list(dev_desc_raw.columns) != list(test_desc_raw.columns):
        raise ValueError(
            f"{track}: descriptor columns differ between "
            "development and test partitions."
        )

    usable_columns = dev_desc_raw.columns[
        dev_desc_raw.notna().any(axis=0)
    ]

    dropped_columns = (
        dev_desc_raw.shape[1] - len(usable_columns)
    )

    if len(usable_columns) == 0:
        raise ValueError(
            f"{track}: no usable descriptor columns remain."
        )

    dev_desc_raw = dev_desc_raw[usable_columns]
    test_desc_raw = test_desc_raw[usable_columns]

    # Fit preprocessing on development data only.
    imputer = SimpleImputer(strategy="median")

    X_dev_desc = imputer.fit_transform(
        dev_desc_raw
    ).astype(np.float32)

    X_test_desc = imputer.transform(
        test_desc_raw
    ).astype(np.float32)

    # Construct the planned feature representations.
    representations = {
        "experiment1_fingerprints": (
            X_dev_fp,
            X_test_fp,
        ),
        "experiment2_descriptors": (
            X_dev_desc,
            X_test_desc,
        ),
        "experiment3_combined": (
            np.hstack([X_dev_fp, X_dev_desc]),
            np.hstack([X_test_fp, X_test_desc]),
        ),
    }

    track_output = OUTPUT_DIR / track
    track_output.mkdir(parents=True, exist_ok=True)

    results = []
    all_predictions = []

    for experiment_name in experiment_names:
        X_dev, X_test = representations[experiment_name]

        print(f"\n{experiment_name}")
        print("Development features:", X_dev.shape)
        print("Test features:", X_test.shape)

        for weight_name, class_weight in [
            ("unweighted", None),
            ("balanced", "balanced"),
        ]:
            # These configurations were compared using validation.
            # The held-out test set is used only for final reporting.
            model = RandomForestClassifier(
                n_estimators=300,
                random_state=42,
                n_jobs=-1,
                class_weight=class_weight,
            )

            model.fit(X_dev, y_dev)

            probabilities = model.predict_proba(X_test)[:, 1]

            # Keep the prespecified threshold fixed at 0.5.
            predictions = (probabilities >= 0.5).astype(int)

            metrics = calculate_metrics(
                y_test, predictions, probabilities
            )

            results.append({
                "task": "HIA",
                "split": track,
                "experiment": experiment_name,
                "class_weight": weight_name,
                "decision_threshold": 0.5,
                "development_size": len(development_df),
                "test_size": len(test_df),
                "descriptor_columns_removed": int(
                    dropped_columns
                ),
                **metrics,
            })

            all_predictions.append(pd.DataFrame({
                "canonical_smiles": test_df[
                    "canonical_smiles"
                ].to_numpy(),
                "true_label": y_test,
                "predicted_label": predictions,
                "probability_hia_positive": probabilities,
                "task": "HIA",
                "split": track,
                "experiment": experiment_name,
                "class_weight": weight_name,
            }))

            bundle = {
                "model": model,
                "imputer": (
                    imputer
                    if experiment_name in {
                        "experiment2_descriptors",
                        "experiment3_combined",
                    }
                    else None
                ),
                "descriptor_columns": (
                    list(usable_columns)
                    if experiment_name in {
                        "experiment2_descriptors",
                        "experiment3_combined",
                    }
                    else []
                ),
                "task": "HIA",
                "split": track,
                "experiment": experiment_name,
                "class_weight": class_weight,
                "threshold": 0.5,
                "n_estimators": 300,
                "random_state": 42,
                "fingerprint_radius": 2,
                "fingerprint_bits": 2048,
            }

            model_path = (
                track_output
                / f"{experiment_name}_{weight_name}.joblib"
            )
            joblib.dump(bundle, model_path)

            print(f"  Class weight: {weight_name}")
            print(
                f"    Balanced accuracy: "
                f"{metrics['balanced_accuracy']:.4f}"
            )
            print(f"    Macro-F1: {metrics['macro_f1']:.4f}")
            print(f"    MCC: {metrics['mcc']:.4f}")
            print(f"    ROC-AUC: {metrics['roc_auc']:.4f}")
            print(
                f"    Specificity: "
                f"{metrics['specificity']:.4f}"
            )

    metrics_path = track_output / "test_metrics.csv"
    pd.DataFrame(results).to_csv(
        metrics_path, index=False
    )

    predictions_path = track_output / "test_predictions.csv"
    pd.concat(
        all_predictions, ignore_index=True
    ).to_csv(predictions_path, index=False)

    print("\nSaved metrics:", metrics_path)
    print("Saved test predictions:", predictions_path)

    return results


def main():
    # Canonical-grouped evaluation: all three experiments.
    canonical_results = evaluate_track(
        "canonical",
        [
            "experiment1_fingerprints",
            "experiment2_descriptors",
            "experiment3_combined",
        ],
    )

    # Scaffold evaluation: Experiments 1 and 3 per the project plan.
    scaffold_results = evaluate_track(
        "scaffold",
        [
            "experiment1_fingerprints",
            "experiment3_combined",
        ],
    )

    all_results = canonical_results + scaffold_results

    summary_path = OUTPUT_DIR / "all_test_metrics.csv"
    pd.DataFrame(all_results).to_csv(
        summary_path, index=False
    )

    print("\n" + "=" * 65)
    print("FINAL TEST EVALUATION COMPLETED")
    print("=" * 65)
    print("Saved overall test summary:", summary_path)


if __name__ == "__main__":
    main()
