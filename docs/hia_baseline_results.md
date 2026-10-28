
# OralAbsPredict+ — HIA Baseline Results

## 1. Objective

Compare three conventional molecular representations for binary
Human Intestinal Absorption (HIA) prediction using Random Forest
classifiers.

## 2. Dataset and evaluation

- Task: HIA binary classification.
- Positive label: 1 (well absorbed).
- Negative label: 0 (poorly absorbed).
- Canonical-grouped partitions: 669 training, 144 validation,
  and 144 test molecules.
- Scaffold-grouped partitions: 669 training, 144 validation,
  and 144 test molecules.
- Random Forest configurations: 300 trees, random seed 42.
- Classification threshold: 0.5.
- Class weighting: compared unweighted and balanced variants.
- Descriptor imputation: median imputation fitted on development
  data only for final testing.
- Final test evaluation: models refitted using training and
  validation data combined; test partitions used for final reporting.

## 3. Experiments

### Experiment 1 — Morgan fingerprints

Morgan fingerprints with radius 2 and 2,048 bits were used
as molecular features.

### Experiment 2 — Mordred descriptors

Mordred molecular descriptors were calculated, all-missing
training columns were removed, and remaining missing values
were handled using median imputation.

### Experiment 3 — Fingerprints plus descriptors

Morgan fingerprints and Mordred descriptors were concatenated
into a single feature representation.

## 4. Canonical-grouped test results

| Experiment | Class weight | Balanced accuracy | Macro-F1 | MCC | ROC-AUC |
|---|---|---:|---:|---:|---:|
| Fingerprints | Unweighted | 0.5570 | 0.5648 | 0.2279 | 0.8331 |
| Fingerprints | Balanced | 0.6885 | 0.7097 | 0.4279 | 0.8160 |
| Descriptors | Unweighted | 0.6615 | 0.6999 | 0.4455 | 0.8615 |
| Descriptors | Balanced | 0.6967 | 0.7272 | 0.4719 | 0.8383 |
| Combined | Unweighted | 0.5963 | 0.6204 | 0.3080 | 0.8496 |
| Combined | Balanced | 0.7226 | 0.7575 | 0.5339 | 0.8498 |

## 5. Scaffold-grouped test results

| Experiment | Class weight | Balanced accuracy | Macro-F1 | MCC | ROC-AUC |
|---|---|---:|---:|---:|---:|
| Fingerprints | Unweighted | 0.5746 | 0.5907 | 0.2540 | 0.8899 |
| Fingerprints | Balanced | 0.7713 | 0.7761 | 0.5525 | 0.8794 |
| Combined | Unweighted | 0.6574 | 0.6910 | 0.4172 | 0.9260 |
| Combined | Balanced | 0.7930 | 0.7930 | 0.5861 | 0.9233 |

## 6. Interpretation

Class weighting improved balanced accuracy, MCC, and specificity
for these test configurations.

The combined representation with class weighting achieved the
highest balanced accuracy on both test tracks. The unweighted
combined model achieved the highest scaffold-test ROC-AUC.

The results do not establish that combined features are superior
on every metric. Validation and test performance differ, so
generalization and class imbalance must be considered when
interpreting results.

## 7. Reproducibility

Main implementation files:

- `src/data.py`
- `src/fingerprints.py`
- `src/train_rf.py`
- `src/molecular_descriptors.py`
- `src/train_descriptors.py`
- `src/train_combined.py`
- `src/compare_class_weights.py`
- `src/evaluate_scaffold.py`
- `src/final_test_evaluation.py`

Generated models, predictions, and detailed metric CSVs are
kept in the locally ignored `outputs/` directory.

## 8. Scope and limitations

This report covers the three conventional-feature HIA baselines.
It does not report HOB50 results or Transformer experiments.

The test partitions are relatively small and imbalanced.
The observed results should not be treated as proof that one
configuration is universally better than another.
