
from pathlib import Path

import numpy as np
import pandas as pd
from rdkit import Chem
from mordred import Calculator, descriptors

from data import load_hia_splits


PROJECT_ROOT = Path(__file__).resolve().parents[1]

OUTPUT_DIR = PROJECT_ROOT / "outputs" / "hia" / "descriptors"

# Calculate 2D descriptors only; no 3D coordinates are required.
CALCULATOR = Calculator(descriptors, ignore_3D=True)


def build_descriptor_matrix(df):
    """
    Calculate Mordred descriptors for molecules in a DataFrame.

    Returns:
        A numerical DataFrame containing descriptor features.
        Invalid or non-numeric descriptor results become NaN.
    """

    molecules = []

    for row_number, smiles in enumerate(
        df["canonical_smiles"], start=1
    ):
        molecule = Chem.MolFromSmiles(smiles)

        if molecule is None:
            raise ValueError(
                f"Invalid SMILES at row {row_number}: {smiles}"
            )

        molecules.append(molecule)

    # Calculate descriptors for the complete partition.
    raw_descriptors = CALCULATOR.pandas(molecules)

    # Convert descriptor results to numeric values.
    # Mordred calculation errors become missing values.
    numeric_descriptors = raw_descriptors.apply(
        lambda column: pd.to_numeric(
            column, errors="coerce"
        )
    )

    # Handle infinite values as missing values too.
    numeric_descriptors = numeric_descriptors.replace(
        [np.inf, -np.inf], np.nan
    )

    numeric_descriptors.columns = [
        str(column) for column in numeric_descriptors.columns
    ]

    if numeric_descriptors.shape[0] != len(df):
        raise ValueError(
            "Descriptor row count does not match the input data."
        )

    return numeric_descriptors


def save_descriptor_matrix(df, track, split_name):
    """Calculate and save descriptor features for one partition."""

    features = build_descriptor_matrix(df)

    # Preserve molecule identifiers so rows can be aligned later.
    saved_features = features.copy()
    saved_features.insert(
        0,
        "canonical_smiles",
        df["canonical_smiles"].to_numpy(),
    )

    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

    output_path = (
        OUTPUT_DIR
        / f"{track}_{split_name}_descriptors.csv"
    )

    saved_features.to_csv(output_path, index=False)

    missing_percentage = (
        features.isna().to_numpy().mean() * 100
    )

    completely_missing = int(
        features.isna().all(axis=0).sum()
    )

    print(
        f"{track:10} | {split_name:10} | "
        f"molecules: {len(features):3} | "
        f"descriptors: {features.shape[1]:4} | "
        f"missing values: {missing_percentage:.2f}% | "
        f"all-missing columns: {completely_missing}"
    )

    print(f"             Saved: {output_path}")

    return features


def main():
    print("Generating Mordred molecular descriptors")
    print("=" * 90)

    # Generate caches for both evaluation tracks.
    # Canonical: Experiments 2 and 3.
    # Scaffold: Experiment 3's planned scaffold evaluation.
    for track in ("canonical", "scaffold"):
        splits = load_hia_splits(track=track)

        print(f"\n{track.upper()}-GROUPED DATA")

        for split_name, df in splits.items():
            save_descriptor_matrix(
                df=df,
                track=track,
                split_name=split_name,
            )

    print("\nDescriptor generation completed!")


if __name__ == "__main__":
    main()
