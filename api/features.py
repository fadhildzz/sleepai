"""Shared feature engineering for training and inference.

Pure Python + NumPy only -- deliberately no pandas and no custom classes,
so a model trained through this module can be served on Vercel (or any
minimal runtime) by loading a plain scikit-learn pipeline pickle and
calling :func:`transform_features` on raw input dicts.

Raw inputs (12, canonical names; snake_case aliases and a combined
``blood_pressure`` field are also accepted)::

    Gender, Age, Occupation, Sleep Duration, Quality of Sleep,
    Physical Activity Level, Stress Level, BMI Category, Heart Rate,
    Daily Steps, Systolic_BP, Diastolic_BP

Engineering applied identically everywhere:

* BMI ``Normal Weight`` -> ``Normal``, plus ordinal ``BMI_Ordinal``
  (Normal=0, Overweight=1, Obese=2).
* Rare occupations (Manager, Sales Representative, Scientist,
  Software Engineer) are grouped into ``Other``; the grouped occupation
  is one-hot encoded. All 11 original occupation values remain accepted.
* Clinical/domain features: ``Pulse_Pressure``, ``MAP``,
  ``Stress_Sleep_Ratio``, ``Sleep_Score``, ``Activity_Steps_Ratio``.
"""

from __future__ import annotations

from collections.abc import Iterable, Mapping

import numpy as np

RAW_FEATURES = [
    "Gender",
    "Age",
    "Occupation",
    "Sleep Duration",
    "Quality of Sleep",
    "Physical Activity Level",
    "Stress Level",
    "BMI Category",
    "Heart Rate",
    "Daily Steps",
    "Systolic_BP",
    "Diastolic_BP",
]

_NUMERIC_FEATURES = [
    "Age",
    "Sleep Duration",
    "Quality of Sleep",
    "Physical Activity Level",
    "Stress Level",
    "Heart Rate",
    "Daily Steps",
    "Systolic_BP",
    "Diastolic_BP",
]

_BMI_ORDINAL = {"Normal": 0, "Overweight": 1, "Obese": 2}
_BMI_ALIASES = {"normal": "Normal", "normal weight": "Normal",
                "overweight": "Overweight", "obese": "Obese"}

_RARE_OCCUPATIONS = {"Manager", "Sales Representative", "Scientist", "Software Engineer"}
_VALID_OCCUPATIONS = {
    "Software Engineer", "Doctor", "Sales Representative", "Teacher", "Nurse",
    "Engineer", "Accountant", "Scientist", "Lawyer", "Salesperson", "Manager",
}
GROUPED_OCCUPATIONS = [
    "Accountant", "Doctor", "Engineer", "Lawyer",
    "Nurse", "Other", "Salesperson", "Teacher",
]

MODEL_FEATURE_COLUMNS = [
    "Gender_Male",
    "Age",
    "Sleep Duration",
    "Quality of Sleep",
    "Physical Activity Level",
    "Stress Level",
    "BMI_Ordinal",
    "Heart Rate",
    "Daily Steps",
    "Systolic_BP",
    "Diastolic_BP",
    "Pulse_Pressure",
    "MAP",
    "Stress_Sleep_Ratio",
    "Sleep_Score",
    "Activity_Steps_Ratio",
] + [f"Occupation_Grouped_{occ}" for occ in GROUPED_OCCUPATIONS]


def _normalise_key(key: object) -> str:
    return " ".join(str(key).strip().lower().replace("_", " ").split())


_CANONICAL_BY_NORMALISED = {_normalise_key(name): name for name in RAW_FEATURES}


def _canonicalise(row: Mapping) -> dict:
    """Map accepted key aliases onto the 12 canonical raw feature names."""
    values: dict[str, object] = {}
    for key, value in row.items():
        canonical = _CANONICAL_BY_NORMALISED.get(_normalise_key(key))
        if canonical is not None and canonical not in values:
            values[canonical] = value

    # Combined "blood_pressure" ("126/83") fills any missing BP component.
    if "Systolic_BP" not in values or "Diastolic_BP" not in values:
        blood_pressure = None
        for key, value in row.items():
            if _normalise_key(key) == "blood pressure":
                blood_pressure = value
                break
        if isinstance(blood_pressure, str) and "/" in blood_pressure:
            systolic, diastolic = blood_pressure.split("/", 1)
            values.setdefault("Systolic_BP", systolic.strip())
            values.setdefault("Diastolic_BP", diastolic.strip())

    missing = [name for name in RAW_FEATURES if name not in values or values[name] is None
               or (isinstance(values[name], str) and values[name].strip() == "")]
    if missing:
        raise ValueError("Missing required features: " + ", ".join(missing))
    return values


def grouped_occupation(occupation: object) -> str:
    """Map the 11 raw occupations onto their grouped (rare -> Other) category."""
    occ = str(occupation).strip()
    if occ in _RARE_OCCUPATIONS or occ not in _VALID_OCCUPATIONS:
        return "Other"
    return occ


def _gender_binary(value: object) -> float:
    gender = str(value).strip().lower()
    if gender == "male":
        return 1.0
    if gender == "female":
        return 0.0
    raise ValueError("Gender must be 'Male' or 'Female'")


def _bmi_ordinal(value: object) -> float:
    bmi = _BMI_ALIASES.get(" ".join(str(value).strip().lower().split()))
    if bmi is None:
        raise ValueError("BMI Category must be one of: Normal, Overweight, Obese")
    return float(_BMI_ORDINAL[bmi])


def build_feature_row(row: Mapping) -> list[float]:
    """Build one engineered feature vector (fixed MODEL_FEATURE_COLUMNS order)."""
    raw = _canonicalise(row)
    num = {name: float(raw[name]) for name in _NUMERIC_FEATURES}

    sleep_duration = num["Sleep Duration"]
    if sleep_duration == 0:
        raise ValueError("Sleep Duration must be non-zero")

    systolic = num["Systolic_BP"]
    diastolic = num["Diastolic_BP"]

    features = [
        _gender_binary(raw["Gender"]),
        num["Age"],
        sleep_duration,
        num["Quality of Sleep"],
        num["Physical Activity Level"],
        num["Stress Level"],
        _bmi_ordinal(raw["BMI Category"]),
        num["Heart Rate"],
        num["Daily Steps"],
        systolic,
        diastolic,
        systolic - diastolic,                                   # Pulse_Pressure
        (systolic + 2 * diastolic) / 3,                         # MAP
        num["Stress Level"] / sleep_duration,                   # Stress_Sleep_Ratio
        sleep_duration * num["Quality of Sleep"],               # Sleep_Score
        num["Daily Steps"] / (num["Physical Activity Level"] + 1),  # Activity_Steps_Ratio
    ]

    grouped = grouped_occupation(raw["Occupation"])
    features.extend(1.0 if grouped == occ else 0.0 for occ in GROUPED_OCCUPATIONS)
    return features


def transform_features(rows: Mapping | Iterable[Mapping]) -> np.ndarray:
    """Transform one raw dict (or an iterable of dicts) into a 2D float array.

    The result always has shape ``(n_rows, len(MODEL_FEATURE_COLUMNS))`` and
    is safe to feed directly to the trained scikit-learn pipeline.
    """
    if isinstance(rows, Mapping):
        rows = [rows]
    matrix = [build_feature_row(row) for row in rows]
    return np.asarray(matrix, dtype=float).reshape(-1, len(MODEL_FEATURE_COLUMNS))
