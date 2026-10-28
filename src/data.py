
from itertools import combinations
from pathlib import Path

import pandas as pd


# Find the project root automatically.
PROJECT_ROOT = Path(__file__).resolve().parents[1]
HIA_DATA_DIR = PROJECT_ROOT / "data" / "hia"

SPLIT_NAMES = ("train", "validation", "test")


def load_hia_splits(track="canonical"):
    """
    Load and validate the prepared HIA dataset.

    track="canonical": canonical-grouped evaluation
    track="scaffold": scaffold-grouped evaluation
    """
    if track not in {"canonical", "scaffold"}:
        raise ValueError(
            "track must be 'canonical' or 'scaffold'."
        )

    splits = {}

    # Load each partition.
    for split_name in SPLIT_NAMES:
        file_path = (
            HIA_DATA_DIR
            / f"hia_{track}_{split_name}.csv"
        )

        if not file_path.exists():
            raise FileNotFoundError(
                f"Dataset file not found: {file_path}\n"
                "Check that the CSV files are inside data/hia/."
            )

        df = pd.read_csv(file_path)

        if df.empty:
            raise ValueError(
                f"The {split_name} dataset is empty."
            )

        required_columns = {"canonical_smiles", "label"}

        if track == "scaffold":
            required_columns.add("scaffold_key")

        missing = required_columns - set(df.columns)

        if missing:
            raise ValueError(
                f"{file_path.name} is missing columns: "
                f"{sorted(missing)}"
            )

        # Validate molecular structures.
        smiles = (
            df["canonical_smiles"]
            .astype("string")
            .str.strip()
        )

        if smiles.isna().any() or smiles.eq("").any():
            raise ValueError(
                f"Missing canonical SMILES in {split_name}."
            )

        df["canonical_smiles"] = smiles

        # Validate binary classification labels.
        labels = pd.to_numeric(
            df["label"], errors="raise"
        )

        if labels.isna().any():
            raise ValueError(
                f"Missing HIA labels in {split_name}."
            )

        if not labels.isin([0, 1]).all():
            raise ValueError(
                f"Labels must be 0 or 1 in {split_name}."
            )

        df["label"] = labels.astype(int)

        # Each prepared partition should contain unique structures.
        if df["canonical_smiles"].duplicated().any():
            raise ValueError(
                f"Duplicate canonical structures found "
                f"within {split_name}."
            )

        if track == "scaffold":
            scaffold_keys = (
                df["scaffold_key"]
                .astype("string")
                .str.strip()
            )

            if (
                scaffold_keys.isna().any()
                or scaffold_keys.eq("").any()
            ):
                raise ValueError(
                    f"Missing scaffold keys in {split_name}."
                )

            df["scaffold_key"] = scaffold_keys

        splits[split_name] = df

    # Check that canonical structures do not cross partitions.
    for first, second in combinations(SPLIT_NAMES, 2):
        first_smiles = set(
            splits[first]["canonical_smiles"]
        )
        second_smiles = set(
            splits[second]["canonical_smiles"]
        )

        overlap = first_smiles & second_smiles

        if overlap:
            raise ValueError(
                f"Canonical structure overlap between "
                f"{first} and {second}: {len(overlap)}"
            )

    # Scaffold evaluation must also have disjoint scaffolds.
    if track == "scaffold":
        for first, second in combinations(SPLIT_NAMES, 2):
            first_scaffolds = set(
                splits[first]["scaffold_key"]
            )
            second_scaffolds = set(
                splits[second]["scaffold_key"]
            )

            overlap = first_scaffolds & second_scaffolds

            if overlap:
                raise ValueError(
                    f"Scaffold overlap between {first} "
                    f"and {second}: {len(overlap)}"
                )

    return splits


def print_summary(splits, track):
    """Print partition sizes and binary label counts."""
    print(f"\nHIA dataset: {track}-grouped split")
    print("-" * 45)

    for split_name, df in splits.items():
        counts = df["label"].value_counts()

        negatives = int(counts.get(0, 0))
        positives = int(counts.get(1, 0))

        print(
            f"{split_name:10} | "
            f"rows: {len(df):3} | "
            f"label 0: {negatives:3} | "
            f"label 1: {positives:3}"
        )

    print("\nData validation passed.")


if __name__ == "__main__":
    # Start with the canonical-grouped HIA dataset.
    hia_splits = load_hia_splits(track="canonical")
    print_summary(hia_splits, track="canonical")
