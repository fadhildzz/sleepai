"""Upgraded training pipeline (push-to-the-limit, leakage-free).

Run from the project root with the project venv:

    .\\.venv\\Scripts\\python.exe ml/train.py

Outputs:
    api/model_pipeline.pkl          best model (plain sklearn estimators only)
    flask-api/model_pipeline.pkl    identical copy for the local Flask app
    docs/charts/*.png               updated evaluation charts (with Bayes Ceiling)
    docs/metrics.json               machine-readable metrics for README/UI

Methodology highlights:
* Shared pure-NumPy feature engineering lives in api/features.py and is used
  identically for training and inference -- no custom classes are pickled
  and pandas is never needed at serving time.
* The headline evaluation/tuning metric uses StratifiedGroupKFold with
  groups = raw feature profiles, so identical profiles can never leak
  across train/test folds. Plain StratifiedKFold on all 374 rows is still
  reported as a (leaky) comparator.
* Model selection uses the StratifiedGroupKFold f1_macro.
"""

from __future__ import annotations

import inspect
import json
import shutil
import sys
from pathlib import Path

import joblib
import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from sklearn.calibration import CalibratedClassifierCV
from sklearn.base import clone
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import (
    ExtraTreesClassifier,
    HistGradientBoostingClassifier,
    RandomForestClassifier,
    StackingClassifier,
    VotingClassifier,
)
from sklearn.inspection import permutation_importance
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import ConfusionMatrixDisplay, accuracy_score, roc_auc_score
from sklearn.model_selection import (
    GridSearchCV,
    StratifiedGroupKFold,
    StratifiedKFold,
    cross_val_predict,
    cross_val_score,
    cross_validate,
)
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler
from sklearn.svm import SVC
from sklearn.metrics import make_scorer

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "api"))
from features import MODEL_FEATURE_COLUMNS, RAW_FEATURES, transform_features  # noqa: E402

DATA_PATH = ROOT / "data" / "Sleep_health_and_lifestyle_dataset.csv"
MODEL_PATH = ROOT / "api" / "model_pipeline.pkl"
LEGACY_MODEL_PATH = ROOT / "flask-api" / "model_pipeline.pkl"
CHARTS_DIR = ROOT / "docs" / "charts"
METRICS_PATH = ROOT / "docs" / "metrics.json"

TARGET = "Sleep Disorder"
RANDOM_STATE = 42

# --------------------------------------------------------------------------
# LogisticRegression: sklearn >= 1.10 renamed the inverse-regularisation
# strength from C to alpha. Pick whichever this environment supports so no
# FutureWarning is emitted.
# --------------------------------------------------------------------------
_LR_PARAMS = inspect.signature(LogisticRegression).parameters


def _sklearn_minor() -> int:
    import sklearn

    parts = sklearn.__version__.split(".")
    return int(parts[1]) if len(parts) > 1 else 0


LR_PARAM = "alpha" if (_sklearn_minor() >= 10 and "alpha" in _LR_PARAMS) else "C"
LR_GRID_VALUES = [0.01, 0.1, 1.0] if LR_PARAM == "alpha" else [0.1, 1.0, 10.0]


def make_logistic(**kwargs) -> LogisticRegression:
    params = {"max_iter": 1000, "class_weight": "balanced"}
    params.update(kwargs)
    return LogisticRegression(**params)


def roc_auc_scorer():
    try:
        return make_scorer(
            roc_auc_score, response_method="predict_proba",
            multi_class="ovr", average="macro",
        )
    except TypeError:  # older sklearn without response_method
        return make_scorer(
            roc_auc_score, needs_proba=True, multi_class="ovr", average="macro"
        )


# --------------------------------------------------------------------------
# Data loading / cleaning (raw profile level -- engineering happens in
# api/features.py so training and inference stay identical).
# --------------------------------------------------------------------------
def load_and_clean(path: Path) -> pd.DataFrame:
    df = pd.read_csv(path, keep_default_na=False)
    df[TARGET] = df[TARGET].replace({"None": "No Disorder"})
    df["BMI Category"] = df["BMI Category"].replace({"Normal Weight": "Normal"})
    bp = df["Blood Pressure"].str.split("/", expand=True)
    df["Systolic_BP"] = bp[0].astype(int)
    df["Diastolic_BP"] = bp[1].astype(int)
    return df.drop(columns=["Person ID", "Blood Pressure"])


def bayes_ceiling(df: pd.DataFrame) -> dict:
    """Theoretical accuracy ceiling given identical profiles with conflicting labels."""
    counts = (
        df.groupby(RAW_FEATURES + [TARGET]).size().rename("n").reset_index()
    )
    per_profile = counts.groupby(RAW_FEATURES, dropna=False).agg(
        total=("n", "sum"), majority=("n", "max"), labels=(TARGET, "nunique")
    )
    conflict = per_profile[per_profile["labels"] > 1]

    dedup = df.drop_duplicates().reset_index(drop=True)
    dedup_counts = (
        dedup.groupby(RAW_FEATURES + [TARGET]).size().rename("n").reset_index()
    )
    dedup_majority = (
        dedup_counts.groupby(RAW_FEATURES, dropna=False)["n"].max().sum()
    )

    return {
        "unique_profiles": int(len(per_profile)),
        "conflicting_profiles": int(len(conflict)),
        "rows_in_conflicting_profiles": int(conflict["total"].sum()),
        "ceiling_374_rows_pct": round(float(per_profile["majority"].sum() / len(df) * 100), 2),
        "unique_rows": int(len(dedup)),
        "ceiling_unique_rows_pct": round(float(dedup_majority / len(dedup) * 100), 2),
    }


def evaluate(estimator, X, y, groups, cv_group, cv_plain) -> dict:
    """GroupCV (headline) metrics + leaky StratifiedKFold comparator."""
    grouped = cross_validate(
        clone(estimator),
        X,
        y,
        cv=cv_group,
        groups=groups,
        scoring={
            "f1_macro": "f1_macro",
            "accuracy": "accuracy",
            "roc_auc_ovr_macro": roc_auc_scorer(),
        },
    )
    plain_f1 = cross_val_score(
        clone(estimator), X, y, cv=cv_plain, scoring="f1_macro"
    )
    return {
        "group_f1_macro": float(grouped["test_f1_macro"].mean()),
        "group_accuracy": float(grouped["test_accuracy"].mean()),
        "group_roc_auc_ovr_macro": float(grouped["test_roc_auc_ovr_macro"].mean()),
        "stratified_f1_macro_374": float(plain_f1.mean()),
    }


def raw_baseline_pipeline() -> Pipeline:
    """Pre-upgrade approach: raw 12 features + ColumnTransformer (RandomForest)."""
    numeric = [c for c in RAW_FEATURES if c not in ("Gender", "Occupation", "BMI Category")]
    preprocessor = ColumnTransformer(
        [
            ("num", StandardScaler(), numeric),
            ("cat", OneHotEncoder(handle_unknown="ignore"),
             ["Gender", "Occupation", "BMI Category"]),
        ],
        remainder="drop",
    )
    model = RandomForestClassifier(
        n_estimators=200, class_weight="balanced", random_state=RANDOM_STATE
    )
    return Pipeline([("preprocessor", preprocessor), ("model", model)])


def candidate_base_models() -> dict:
    """name -> (unscaled estimator, GridSearchCV space for Pipeline steps)."""
    return {
        "LogisticRegression": (
            make_logistic(),
            {f"model__{LR_PARAM}": LR_GRID_VALUES},
        ),
        "RandomForest": (
            RandomForestClassifier(
                n_estimators=200, class_weight="balanced", random_state=RANDOM_STATE
            ),
            {"model__max_depth": [None, 8], "model__min_samples_leaf": [1, 2]},
        ),
        "ExtraTrees": (
            ExtraTreesClassifier(
                n_estimators=200, class_weight="balanced", random_state=RANDOM_STATE
            ),
            {"model__max_depth": [None, 8], "model__min_samples_leaf": [1, 2]},
        ),
        "HistGradientBoosting": (
            HistGradientBoostingClassifier(random_state=RANDOM_STATE),
            {
                "model__learning_rate": [0.05, 0.1],
                "model__max_iter": [100, 200],
            },
        ),
        "CalibratedSVC": (
            CalibratedClassifierCV(
                SVC(class_weight="balanced"), ensemble=False
            ),
            {
                "model__estimator__C": [0.1, 1.0, 10.0],
                "model__estimator__gamma": ["scale", "auto"],
            },
        ),
    }


def main() -> None:
    CHARTS_DIR.mkdir(parents=True, exist_ok=True)
    MODEL_PATH.parent.mkdir(parents=True, exist_ok=True)

    df = load_and_clean(DATA_PATH)
    y = df[TARGET].to_numpy()
    groups = df.groupby(RAW_FEATURES, sort=False).ngroup().to_numpy()

    # ---------------------------------------------------------- Bayes ceiling
    ceiling = bayes_ceiling(df)
    print("=== Bayes Ceiling ===")
    print(f"unique_profiles={ceiling['unique_profiles']}")
    print(f"conflicting_profiles={ceiling['conflicting_profiles']} "
          f"({ceiling['rows_in_conflicting_profiles']} rows)")
    print(f"ceiling_374_rows={ceiling['ceiling_374_rows_pct']:.2f}%")
    print(f"ceiling_unique_rows={ceiling['ceiling_unique_rows_pct']:.2f}% "
          f"(on {ceiling['unique_rows']} unique rows)")

    cv_group = StratifiedGroupKFold(n_splits=5)
    cv_plain = StratifiedKFold(n_splits=5, shuffle=True, random_state=RANDOM_STATE)

    # ------------------------------------------------ engineered feature matrix
    X = transform_features(df[RAW_FEATURES].to_dict("records"))
    assert X.shape == (len(df), len(MODEL_FEATURE_COLUMNS)), X.shape
    print(f"\nEngineered matrix: {X.shape} | columns={MODEL_FEATURE_COLUMNS}")

    # ------------------------------------------- before vs after feature eng.
    print("\n=== Before vs after feature engineering (RandomForest, GroupCV) ===")
    before_scores = cross_val_score(
        raw_baseline_pipeline(), df[RAW_FEATURES], y,
        cv=cv_group, groups=groups, scoring="f1_macro",
    )
    engineered_rf = Pipeline([
        ("scaler", StandardScaler()),
        ("model", RandomForestClassifier(
            n_estimators=200, class_weight="balanced", random_state=RANDOM_STATE)),
    ])
    after_scores = cross_val_score(
        engineered_rf, X, y, cv=cv_group, groups=groups, scoring="f1_macro"
    )
    before_after = {
        "raw12_randomforest_group_f1_macro": float(before_scores.mean()),
        "engineered_randomforest_group_f1_macro": float(after_scores.mean()),
    }
    print(f"before (raw 12 features): f1_macro={before_scores.mean():.4f}")
    print(f"after  (engineered):      f1_macro={after_scores.mean():.4f}")

    # ----------------------------------------- base models: tuning on GroupCV
    print(f"\n=== Model comparison (tuning on StratifiedGroupKFold, f1_macro; LR param={LR_PARAM}) ===")
    results: list[dict] = []
    tuned_templates: dict[str, object] = {}

    for name, (model, grid) in candidate_base_models().items():
        pipe = Pipeline([("scaler", StandardScaler()), ("model", model)])
        search = GridSearchCV(pipe, grid, scoring="f1_macro", cv=cv_group)
        search.fit(X, y, groups=groups)
        metrics = evaluate(search.best_estimator_, X, y, groups, cv_group, cv_plain)
        tuned_templates[name] = search.best_estimator_
        row = {
            "model": name,
            "best_params": {k.replace("model__", ""): v for k, v in search.best_params_.items()},
            **metrics,
        }
        results.append(row)
        print(f"{name}: group_f1={metrics['group_f1_macro']:.4f} "
              f"acc={metrics['group_accuracy']:.4f} "
              f"auc_ovr={metrics['group_roc_auc_ovr_macro']:.4f} "
              f"strat374_f1={metrics['stratified_f1_macro_374']:.4f} "
              f"params={row['best_params']}")

    # ------------------------------------------------------------- ensembles
    base_ranked = sorted(results, key=lambda r: r["group_f1_macro"], reverse=True)
    top3_names = [r["model"] for r in base_ranked[:3]]
    top3_estimators = [(name, clone(tuned_templates[name])) for name in top3_names]
    print(f"\nTop-3 base models for ensembles: {top3_names}")

    ensembles = {
        "SoftVotingEnsemble": VotingClassifier(
            estimators=top3_estimators, voting="soft"
        ),
        "StackingClassifier": StackingClassifier(
            estimators=[(n, clone(e)) for n, e in top3_estimators],
            final_estimator=LogisticRegression(max_iter=1000),
            cv=5,
            stack_method="predict_proba",
        ),
    }
    ensemble_templates: dict[str, object] = {}
    for name, estimator in ensembles.items():
        metrics = evaluate(estimator, X, y, groups, cv_group, cv_plain)
        ensemble_templates[name] = estimator
        row = {"model": name, "best_params": {"members": top3_names}, **metrics}
        results.append(row)
        print(f"{name}: group_f1={metrics['group_f1_macro']:.4f} "
              f"acc={metrics['group_accuracy']:.4f} "
              f"auc_ovr={metrics['group_roc_auc_ovr_macro']:.4f} "
              f"strat374_f1={metrics['stratified_f1_macro_374']:.4f}")

    # -------------------------------------------------------- select + refit
    all_templates = {**tuned_templates, **ensemble_templates}
    best_row = max(results, key=lambda r: r["group_f1_macro"])
    best_name = best_row["model"]
    final_model = clone(all_templates[best_name])
    final_model.fit(X, y)

    joblib.dump(final_model, MODEL_PATH)
    if LEGACY_MODEL_PATH.parent.exists():
        shutil.copyfile(MODEL_PATH, LEGACY_MODEL_PATH)
    model_size_kb = MODEL_PATH.stat().st_size / 1024
    print(f"\nBest model (StratifiedGroupKFold f1_macro): {best_name} "
          f"({best_row['group_f1_macro']:.4f})")
    print(f"Saved to {MODEL_PATH} ({model_size_kb:.1f} KiB)")

    # ---------------------------------------------------------------- charts
    ceiling_374 = ceiling["ceiling_374_rows_pct"] / 100
    ceiling_unique = ceiling["ceiling_unique_rows_pct"] / 100

    # 1) Model comparison with Bayes Ceiling lines
    plt.figure(figsize=(11, 6))
    names = [r["model"] for r in results]
    scores = [r["group_f1_macro"] for r in results]
    bars = plt.bar(names, scores, color="#4C78A8")
    plt.axhline(ceiling_374, color="#C0392B", linestyle="--", linewidth=1.5,
                label=f"Bayes Ceiling @374 rows = {ceiling_374:.2%}")
    plt.axhline(ceiling_unique, color="#7FB069", linestyle=":", linewidth=1.5,
                label=f"Bayes Ceiling @132 unique rows = {ceiling_unique:.2%}")
    for bar, score in zip(bars, scores):
        plt.text(bar.get_x() + bar.get_width() / 2, score + 0.015,
                 f"{score:.3f}", ha="center", fontsize=8)
    plt.ylabel("F1 macro (StratifiedGroupKFold)")
    plt.ylim(0, max(0.99, ceiling_374 + 0.05))
    plt.title("Model Comparison — GroupCV F1 Macro vs Bayes Ceiling")
    plt.xticks(rotation=18, ha="right")
    plt.legend()
    plt.tight_layout()
    plt.savefig(CHARTS_DIR / "model_comparison.png", dpi=150)
    plt.close()

    # 2) Confusion matrix of the best model (GroupCV predictions, all rows)
    y_pred = cross_val_predict(
        clone(all_templates[best_name]), X, y, cv=cv_group, groups=groups
    )
    labels = sorted(set(y.tolist()))
    display = ConfusionMatrixDisplay.from_predictions(y, y_pred, labels=labels, cmap="Blues")
    display.ax_.set_title(
        f"Confusion Matrix — {best_name} (StratifiedGroupKFold)\n"
        f"Accuracy={accuracy_score(y, y_pred):.2%} | Bayes Ceiling @374 = {ceiling_374:.2%}"
    )
    plt.tight_layout()
    plt.savefig(CHARTS_DIR / "confusion_matrix_best_model.png", dpi=150)
    plt.close()

    # 3) Feature importance (tree importances if available, else permutation)
    inner_model = final_model.named_steps["model"] if hasattr(final_model, "named_steps") else None
    if inner_model is not None and hasattr(inner_model, "feature_importances_"):
        importances = inner_model.feature_importances_
        feature_names = MODEL_FEATURE_COLUMNS
        title = f"Feature Importance — {best_name}"
    else:
        perm = permutation_importance(
            final_model, X, y, n_repeats=10,
            random_state=RANDOM_STATE, scoring="f1_macro",
        )
        importances = perm.importances_mean
        feature_names = MODEL_FEATURE_COLUMNS
        title = f"Permutation Importance (f1_macro) — {best_name}"
    order = np.argsort(importances)[::-1][:15]
    plt.figure(figsize=(10, 6))
    plt.barh([feature_names[i] for i in order][::-1], importances[order][::-1])
    plt.title(title)
    plt.xlabel("Importance")
    plt.tight_layout()
    plt.savefig(CHARTS_DIR / "feature_importance.png", dpi=150)
    plt.close()

    # ---------------------------------------------------------------- summary
    metrics_payload = {
        "bayes_ceiling": ceiling,
        "before_after_feature_engineering": before_after,
        "results": results,
        "best_model": best_name,
        "best_group_f1_macro": best_row["group_f1_macro"],
        "best_group_accuracy": best_row["group_accuracy"],
        "best_group_roc_auc_ovr_macro": best_row["group_roc_auc_ovr_macro"],
        "best_stratified_f1_macro_374": best_row["stratified_f1_macro_374"],
        "confusion_matrix_groupcv_accuracy": float(accuracy_score(y, y_pred)),
        "model_path": str(MODEL_PATH.relative_to(ROOT)),
        "model_size_kib": round(model_size_kb, 1),
        "feature_columns": MODEL_FEATURE_COLUMNS,
    }
    METRICS_PATH.write_text(json.dumps(metrics_payload, indent=2), encoding="utf-8")

    print("\n=== SUMMARY ===")
    print(f"bayes_unique_profiles={ceiling['unique_profiles']} "
          f"conflicting={ceiling['conflicting_profiles']} "
          f"({ceiling['rows_in_conflicting_profiles']} rows)")
    print(f"bayes_ceiling_374={ceiling['ceiling_374_rows_pct']:.2f}% "
          f"bayes_ceiling_unique={ceiling['ceiling_unique_rows_pct']:.2f}%")
    print(f"before_after_rf_group_f1: raw={before_after['raw12_randomforest_group_f1_macro']:.4f} "
          f"engineered={before_after['engineered_randomforest_group_f1_macro']:.4f}")
    for row in results:
        print(f"model={row['model']} group_f1={row['group_f1_macro']:.4f} "
              f"group_acc={row['group_accuracy']:.4f} "
              f"group_auc_ovr={row['group_roc_auc_ovr_macro']:.4f} "
              f"strat374_f1={row['stratified_f1_macro_374']:.4f} params={row['best_params']}")
    print(f"best_model={best_name} group_f1={best_row['group_f1_macro']:.4f} "
          f"group_acc={best_row['group_accuracy']:.4f} "
          f"auc_ovr={best_row['group_roc_auc_ovr_macro']:.4f} "
          f"cm_accuracy={metrics_payload['confusion_matrix_groupcv_accuracy']:.4f}")
    print(f"model_size_kib={model_size_kb:.1f} metrics={METRICS_PATH}")


if __name__ == "__main__":
    main()
