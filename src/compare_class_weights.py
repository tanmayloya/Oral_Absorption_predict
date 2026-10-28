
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

OUTPUT_DIR = ROOT / "outputs" / "hia" / "class_weight_comparison"
OUTPUT_DIR.mkdir(parents=True, exist_ok=True)


def calculate_metrics(y_true, predicted, probabilities):
    tn, fp, fn, tp = confusion_matrix(
        y_true, predicted, labels=[0, 1]
    ).ravel()

    return {
        "accuracy": accuracy_score(y_true, predicted),
        "balanced_accuracy": balanced_accuracy_score(
            y_true, predicted
        ),
        "macro_f1": f1_score(
            y_true, predicted, average="macro"
        ),
        "mcc": matthews_corrcoef(y_true, predicted),
        "roc_auc": roc_auc_score(y_true, probabilities),
        "pr_auc": average_precision_score(
            y_true, probabilities
        ),
        "sensitivity": tp / (tp + fn) if tp + fn else 0.0,
        "specificity": tn / (tn + fp) if tn + fp else 0.0,
        "true_negative": int(tn),
        "false_positive": int(fp),
        "false_negative": int(fn),
        "true_positive": int(tp),
    }


def main():
    print("Class-weight comparison: HIA baseline")
    print("=" * 55)

    splits = load_hia_splits(track="canonical")
    train_df = splits["train"]
    val_df = splits["validation"]

    y_train = train_df["label"].to_numpy(dtype=int)
    y_val = val_df["label"].to_numpy(dtype=int)

    # Prepare fingerprints.
    train_fp = build_fingerprint_matrix(
        train_df
    ).astype(np.float32)

    val_fp = build_fingerprint_matrix(
        val_df
    ).astype(np.float32)

    # Load descriptors and select columns using training data only.
    train_raw = load_descriptor_features(
        "canonical", "train", train_df
    )
    val_raw = load_descriptor_features(
        "canonical", "validation", val_df
    )

    if list(train_raw.columns) != list(val_raw.columns):
        raise ValueError(
            "Training and validation descriptor columns differ."
        )

    usable_columns = train_raw.columns[
        train_raw.notna().any(axis=0)
    ]

    train_raw = train_raw[usable_columns]
    val_raw = val_raw[usable_columns]

    imputer = SimpleImputer(strategy="median")

    train_desc = imputer.fit_transform(
        train_raw
    ).astype(np.float32)

    val_desc = imputer.transform(
        val_raw
    ).astype(np.float32)

    # All experiments use the same partitions.
    experiments = {
        "experiment1_fingerprints": (
            train_fp,
            val_fp,
            None,
            [],
        ),
        "experiment2_descriptors": (
            train_desc,
            val_desc,
            imputer,
            list(usable_columns),
        ),
        "experiment3_combined": (
            np.hstack([train_fp, train_desc]),
            np.hstack([val_fp, val_desc]),
            imputer,
            list(usable_columns),
        ),
    }

    results = []
    all_predictions = []

    weight_options = [
        ("unweighted", None),
        ("balanced", "balanced"),
    ]

    for experiment_name, (
        X_train,
        X_val,
        fitted_imputer,
        descriptor_columns,
    ) in experiments.items():

        print(f"\n{experiment_name}")

        for weight_name, class_weight in weight_options:
            model = RandomForestClassifier(
                n_estimators=300,
                random_state=42,
                n_jobs=-1,
                class_weight=class_weight,
            )

            print(f"  Training: {weight_name}")
            model.fit(X_train, y_train)

            probabilities = model.predict_proba(X_val)[:, 1]

            # Keep the same 0.5 threshold for this controlled comparison.
            predicted = (probabilities >= 0.5).astype(int)

            metrics = calculate_metrics(
                y_val, predicted, probabilities
            )

            result = {
                "experiment": experiment_name,
                "class_weight": weight_name,
                "threshold": 0.5,
                **metrics,
            }
            results.append(result)

            prediction_frame = pd.DataFrame({
                "canonical_smiles": val_df[
                    "canonical_smiles"
                ].to_numpy(),
                "true_label": y_val,
                "predicted_label": predicted,
                "probability_hia_positive": probabilities,
                "experiment": experiment_name,
                "class_weight": weight_name,
            })
            all_predictions.append(prediction_frame)

            bundle = {
                "model": model,
                "imputer": fitted_imputer,
                "descriptor_columns": descriptor_columns,
                "experiment": experiment_name,
                "class_weight": class_weight,
                "threshold": 0.5,
                "random_state": 42,
                "n_estimators": 300,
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
            print(
                f"    Macro-F1: {metrics['macro_f1']:.4f}"
            )
            print(f"    MCC: {metrics['mcc']:.4f}")
            print(
                f"    Specificity: "
                f"{metrics['specificity']:.4f}"
            )

    results_df = pd.DataFrame(results)

    results_path = OUTPUT_DIR / "validation_metrics.csv"
    results_df.to_csv(results_path, index=False)

    predictions_path = OUTPUT_DIR / "validation_predictions.csv"
    pd.concat(
        all_predictions, ignore_index=True
    ).to_csv(predictions_path, index=False)

    print("\nSaved metrics:", results_path)
    print("Saved validation predictions:", predictions_path)

    print("\nComparison summary")
    print(
        results_df[
            [
                "experiment",
                "class_weight",
                "balanced_accuracy",
                "macro_f1",
                "mcc",
                "roc_auc",
                "pr_auc",
                "sensitivity",
                "specificity",
            ]
        ].to_string(index=False)
    )

    print("\nClass-weight comparison completed!")


if __name__ == "__main__":
    main()
