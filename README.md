# SleepAI — Sleep Disorder Risk Prediction

**Next.js (App Router, TypeScript, Tailwind CSS) + FastAPI on Vercel** — predicts
**Insomnia**, **Sleep Apnea**, or **No Disorder** from 12 lifestyle/clinical features
with a leakage-free soft-voting ensemble.

## Architecture

```
src/app/page.tsx              Next.js UI (form, presets, result panel, methodology)
        │  POST /api/predict  (same-origin; rewritten to FastAPI)
        ▼
api/index.py                  FastAPI serverless function (Vercel) — GET /api/health, POST /api/predict
api/features.py               Shared pure-Python + NumPy feature engineering (no pandas, no custom pickle classes)
api/model_pipeline.pkl        Trained standard sklearn estimators only (~3.1 MiB)
        ▲
ml/train.py                   Training pipeline (StratifiedGroupKFold, Bayes Ceiling, charts + metrics)
data/Sleep_health_and_lifestyle_dataset.csv
notebooks/train_model.ipynb   Self-contained Kaggle-ready twin of ml/train.py
docs/metrics.json             Machine-readable evaluation metrics
docs/charts/                  model_comparison.png · confusion_matrix_best_model.png · feature_importance.png
```

Local development: `next.config.ts` rewrites `/api/:path*` to
`http://127.0.0.1:8000/api/:path*` when `NODE_ENV === 'development'`, so run the
FastAPI app on port 8000 for local calls. On Vercel, `vercel.json` routes
`/api/(.*)` to the Python serverless function `api/index.py` instead.

## Model & Methodology

### Feature engineering (`api/features.py`, identical for training and inference)

12 raw inputs → 24 numeric columns (`MODEL_FEATURE_COLUMNS`), no pandas at runtime:

- `BMI Category`: `Normal Weight` → `Normal`, plus ordinal `BMI_Ordinal` (Normal=0, Overweight=1, Obese=2).
- `Occupation`: rare categories (`Manager`, `Sales Representative`, `Scientist`, `Software Engineer`) grouped to `Other` (one-hot over 8 grouped categories); the API/UI still accept all 11 original values.
- Clinical features: `Pulse_Pressure = Systolic − Diastolic`, `MAP = (Systolic + 2·Diastolic)/3`,
  `Stress_Sleep_Ratio`, `Sleep_Score = Sleep Duration × Quality of Sleep`,
  `Activity_Steps_Ratio = Daily Steps / (Physical Activity Level + 1)`.

### Bayes Ceiling

Identical feature profiles can carry conflicting labels, capping achievable accuracy:

| Quantity | Value |
|---|---|
| Dataset rows | 374 |
| Unique feature profiles | 109 |
| Conflicting-label profiles | 22 (128 rows) |
| Bayes Ceiling @ 374 rows | **93.32%** |
| Bayes Ceiling @ 132 unique rows | **82.58%** |

Hence the headline metric is **StratifiedGroupKFold grouped by feature profile** —
random splits leak identical profiles across folds and inflate scores.
Plain `StratifiedKFold` on 374 rows is reported only as a leaky comparator.

### Model comparison (GroupCV headline metrics)

| Model | GroupCV f1_macro | GroupCV Accuracy | GroupCV ROC-AUC OvR | StratifiedKFold f1 (374, leaky comparator) |
|---|---|---|---|---|
| LogisticRegression (`alpha=1.0`) | 0.8555 | 0.8824 | 0.9137 | 0.8902 |
| RandomForest (depth=8) | 0.8639 | 0.8930 | 0.9134 | 0.8506 |
| ExtraTrees (depth=8) | 0.8533 | 0.8877 | 0.9089 | 0.8763 |
| HistGradientBoosting | 0.8620 | 0.8929 | 0.9078 | 0.8926 |
| CalibratedSVC (`C=0.1`, `gamma=scale`) | 0.8601 | 0.8850 | 0.9203 | 0.8760 |
| StackingClassifier (top-3 + meta LR) | 0.8601 | 0.8850 | 0.8819 | 0.8802 |
| **SoftVotingEnsemble (selected)** | **0.8646** | **0.8930** | 0.9109 | 0.8959 |

Before vs after feature engineering (RandomForest, fixed config, GroupCV):
raw 12 features **0.8453** → engineered 24 columns **0.8290**; after GroupCV tuning
the engineered soft-voting ensemble reaches **0.8646**. Full machine-readable
results: [`docs/metrics.json`](docs/metrics.json).

### Charts

![Model comparison](docs/charts/model_comparison.png)

![Confusion matrix — best model](docs/charts/confusion_matrix_best_model.png)

![Feature importance](docs/charts/feature_importance.png)

## Notebook

[`notebooks/train_model.ipynb`](notebooks/train_model.ipynb) — self-contained,
Kaggle-ready version (dataset auto-detected from `/kaggle/input/**` or local
`../data/`), with EDA storytelling, leakage audit, and the same modelling protocol.

## Run locally

```bash
# 1) Python environment + training (regenerates api/model_pipeline.pkl, docs/charts, docs/metrics.json)
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt scikit-learn pandas joblib matplotlib seaborn fastapi uvicorn
.\.venv\Scripts\python.exe ml/train.py

# 2) FastAPI backend on port 8000 (dev rewrite target)
.\.venv\Scripts\python.exe -m uvicorn api.index:app --port 8000
#    GET  http://127.0.0.1:8000/api/health
#    POST http://127.0.0.1:8000/api/predict

# 3) Next.js frontend
npm install
npm run dev        # http://localhost:3000 — /api/* is rewritten to FastAPI in development
npm run build      # production build
```

## Deploy to Vercel

1. Push this repository to GitHub.
2. Import it in Vercel — framework preset **Next.js** is auto-detected
   (`npm run build`); Python deps for `api/index.py` come from root
   [`requirements.txt`](requirements.txt) (`fastapi`, `pydantic`, `scikit-learn`, `numpy`, `joblib`).
3. `vercel.json` rewrites `/api/(.*)` to the Python serverless function in
   `api/index.py`; no environment variables are required for the demo
   (the browser calls same-origin `/api/predict`).

## Disclaimer

Educational portfolio demo on a small public dataset (374 rows). Not a medical
device and not a substitute for professional diagnosis or treatment.
