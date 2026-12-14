# SleepAI: Sleep Disorder Risk Prediction

Source code: https://github.com/fadhildzz/sleepai
Live demo: https://sleepai.vercel.app

SleepAI predicts one of three labels (Insomnia, Sleep Apnea, No Disorder) from
12 lifestyle and clinical inputs. The frontend is Next.js with the App Router.
The model is served by a FastAPI function. Both parts deploy on Vercel.

The interesting part of this project is not the model. It is the dataset.
Most rows are duplicates, and a normal random train/test split quietly leaks
identical profiles into both sides. The evaluation below is built around that fact.

## How it fits together

- `src/app/page.tsx`: the form, sample profiles, result panel, and methodology stats.
- `api/index.py`: FastAPI app. `GET /api/health` returns a status object. `POST /api/predict` returns a prediction, a confidence value, and probabilities for all three classes.
- `api/features.py`: feature engineering shared by training and serving. Pure Python and NumPy. No pandas at runtime.
- `api/model_pipeline.pkl`: trained scikit-learn estimators only, about 3.1 MiB. No custom classes in the pickle.
- `ml/train.py`: training script. Writes the model file, the charts in `docs/charts/`, and `docs/metrics.json`.
- `vercel.json`: rewrites `/api/(.*)` to `api/index.py`.
- `next.config.ts`: in development only, rewrites `/api/:path*` to `http://127.0.0.1:8000/api/:path*`. That is the local uvicorn server.

## The dataset problem

The CSV has 374 rows. Only 132 of those rows are unique. The other 242 rows are
exact duplicates once `Person ID` is removed.

Going one level deeper, the 374 rows contain only 109 unique feature profiles.
22 of those profiles appear with conflicting labels, covering 128 rows. If the
same profile carries two different labels, no model can get all of those rows
right. The best possible strategy is to predict the majority label per profile.
That ceiling is 93.32% on the full 374 rows, and 82.58% on the 132 unique rows.

| Quantity | Value |
| --- | --- |
| Rows in the CSV | 374 |
| Unique rows | 132 |
| Duplicate rows | 242 |
| Unique feature profiles | 109 |
| Profiles with conflicting labels | 22 (128 rows) |
| Bayes ceiling, 374 rows | 93.32% |
| Bayes ceiling, 132 unique rows | 82.58% |

Class counts are 219 No Disorder, 78 Sleep Apnea, and 77 Insomnia. Because of
the duplicates, model selection uses StratifiedGroupKFold with the feature
profile as the group. A profile can land in training or in validation, never
both. Plain StratifiedKFold on all 374 rows is still printed in the training
output, but only as a leaky comparator. Do not tune against it.

## Features

Raw inputs, grouped the way the form groups them:

- Demographics: Gender, Age, Occupation, BMI Category.
- Sleep and lifestyle: Sleep Duration, Quality of Sleep, Physical Activity Level, Stress Level, Daily Steps.
- Health metrics: Systolic_BP, Diastolic_BP, Heart Rate.

`api/features.py` turns those 12 inputs into 24 numeric columns:

- BMI: `Normal Weight` is merged into `Normal`. BMI also gets an ordinal encoding (Normal 0, Overweight 1, Obese 2).
- Occupation: Manager, Sales Representative, Scientist, and Software Engineer are grouped into `Other`, then one-hot encoded over 8 grouped categories. The API still accepts all 11 original occupation values.
- Clinical ratios: Pulse_Pressure (Systolic_BP - Diastolic_BP), MAP ((Systolic_BP + 2 * Diastolic_BP) / 3), Stress_Sleep_Ratio, Sleep_Score (Sleep Duration * Quality of Sleep), and Activity_Steps_Ratio.

One ablation worth knowing about: with a fixed RandomForest configuration,
GroupCV f1_macro is 0.8453 on the raw 12 features and 0.8290 after feature
engineering. The engineered features win after tuning. The selected ensemble
below reaches 0.8646. Numbers are from `docs/metrics.json`.

## Results

All scores below use StratifiedGroupKFold. The last column is the leaky
StratifiedKFold score on 374 rows, included so the gap is visible.

| Model | GroupCV f1_macro | GroupCV accuracy | GroupCV ROC-AUC OvR | StratifiedKFold f1 (leaky) |
| --- | --- | --- | --- | --- |
| LogisticRegression (alpha 1.0) | 0.8555 | 0.8824 | 0.9137 | 0.8902 |
| RandomForest (max_depth 8) | 0.8639 | 0.8930 | 0.9134 | 0.8506 |
| ExtraTrees (max_depth 8) | 0.8533 | 0.8877 | 0.9089 | 0.8763 |
| HistGradientBoosting (lr 0.1, iter 200) | 0.8620 | 0.8929 | 0.9078 | 0.8926 |
| CalibratedSVC (C 0.1, gamma scale) | 0.8601 | 0.8850 | 0.9203 | 0.8760 |
| StackingClassifier (top 3, meta LogisticRegression) | 0.8601 | 0.8850 | 0.8819 | 0.8802 |
| SoftVotingEnsemble (RandomForest, HistGradientBoosting, CalibratedSVC) | 0.8646 | 0.8930 | 0.9109 | 0.8959 |

The soft voting ensemble is the production model. It is refit on all 374 rows
and saved to `api/model_pipeline.pkl`. Note the margin over a single
RandomForest is small (0.8646 vs 0.8639). If model size matters more than that
last increment, the single RandomForest is a fair trade.

Charts from the latest training run:

![Model comparison](docs/charts/model_comparison.png)

![Confusion matrix, best model](docs/charts/confusion_matrix_best_model.png)

![Feature importance](docs/charts/feature_importance.png)

Full machine readable results are in [`docs/metrics.json`](docs/metrics.json).

## Notebook

[`notebooks/train_model.ipynb`](notebooks/train_model.ipynb) is a self contained
version of the training pipeline. It does not import project modules. It finds
the dataset under `/kaggle/input/` on Kaggle, or under `../data/` locally.
It covers the cleaning audit, five EDA charts, the same feature engineering,
and the same grouped evaluation.

## Run it locally

Clone the repo and set up the Python side first:

```bash
git clone https://github.com/fadhildzz/sleepai.git
cd sleepai

python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt pandas matplotlib seaborn uvicorn

# Optional. Retrain the model and regenerate charts and metrics.
.\.venv\Scripts\python.exe ml/train.py

# API server on port 8000. The Next.js dev server rewrites /api to this port.
.\.venv\Scripts\python.exe -m uvicorn api.index:app --port 8000
```

Then start the frontend in a second terminal:

```bash
npm install
npm run dev
```

Open http://localhost:3000, pick a sample profile or fill the form, and submit.
Useful checks while developing:

```bash
curl http://127.0.0.1:8000/api/health
curl -X POST http://127.0.0.1:8000/api/predict -H "Content-Type: application/json" -d "{...}"
```

The request body uses the 12 raw feature names from the Features section.
Invalid or missing fields return HTTP 400 with a short error message.

## Deploy on Vercel

1. Push this repo to GitHub (https://github.com/fadhildzz/sleepai).
2. Import the repo in Vercel. The Next.js preset handles the frontend build (`npm run build`).
3. Python dependencies for `api/index.py` come from the root `requirements.txt`: fastapi, pydantic, scikit-learn, numpy, joblib. Nothing else is needed at inference time.
4. `vercel.json` sends `/api/(.*)` to `api/index.py`. The browser calls same-origin `/api/predict`, so no environment variables are needed for the demo.

Vercel Analytics and Speed Insights are wired up in `src/app/layout.tsx`.

## Limitations

- 374 rows is small. Only 109 unique profiles exist, and only 10 rows are Obese. Treat subgroup percentages with care.
- 22 profiles have conflicting labels. Part of the remaining error is that ambiguity, not model quality. The ceiling is 93.32%, not 100%.
- This is a public survey style dataset. Relationships in it (for example, the Sleep Apnea group reporting the most daily steps) are not causal findings.
- SleepAI is an educational portfolio demo. It is not a medical device and its output is not a diagnosis. Persistent sleep problems belong with a healthcare professional.
