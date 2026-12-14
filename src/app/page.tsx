"use client";

import { useState } from "react";
import type { FormEvent } from "react";

type PredictionResult = {
  prediction: string;
  confidence: number;
  probabilities: Record<string, number>;
};

type FormState = Record<string, string>;

interface FieldDef {
  key: string;
  label: string;
  type: "number" | "select";
  options?: string[];
  min?: number;
  max?: number;
  step?: number;
  placeholder?: string;
  integer?: boolean;
}

interface FieldGroup {
  title: string;
  description: string;
  fields: FieldDef[];
}

const OCCUPATIONS = [
  "Software Engineer",
  "Doctor",
  "Sales Representative",
  "Teacher",
  "Nurse",
  "Engineer",
  "Accountant",
  "Scientist",
  "Lawyer",
  "Salesperson",
  "Manager",
];

const GROUPS: FieldGroup[] = [
  {
    title: "Demographics",
    description: "Who you are",
    fields: [
      { key: "Gender", label: "Gender", type: "select", options: ["Female", "Male"] },
      { key: "Age", label: "Age (years)", type: "number", min: 1, max: 120, integer: true, placeholder: "e.g. 35" },
      { key: "Occupation", label: "Occupation", type: "select", options: OCCUPATIONS },
      { key: "BMI Category", label: "BMI Category", type: "select", options: ["Normal", "Overweight", "Obese"] },
    ],
  },
  {
    title: "Sleep & Lifestyle",
    description: "Sleep habits and daily activity",
    fields: [
      { key: "Sleep Duration", label: "Sleep Duration (hours)", type: "number", min: 0.5, max: 24, step: 0.1, placeholder: "e.g. 7.2" },
      { key: "Quality of Sleep", label: "Quality of Sleep (1–10)", type: "number", min: 1, max: 10, integer: true, placeholder: "e.g. 7" },
      { key: "Physical Activity Level", label: "Physical Activity Level", type: "number", min: 0, max: 200, integer: true, placeholder: "e.g. 60" },
      { key: "Stress Level", label: "Stress Level (1–10)", type: "number", min: 1, max: 10, integer: true, placeholder: "e.g. 5" },
      { key: "Daily Steps", label: "Daily Steps", type: "number", min: 0, max: 100000, integer: true, placeholder: "e.g. 8000" },
    ],
  },
  {
    title: "Health Metrics",
    description: "Blood pressure and heart rate",
    fields: [
      { key: "Systolic_BP", label: "Systolic BP (mmHg)", type: "number", min: 70, max: 250, integer: true, placeholder: "e.g. 120" },
      { key: "Diastolic_BP", label: "Diastolic BP (mmHg)", type: "number", min: 40, max: 200, integer: true, placeholder: "e.g. 80" },
      { key: "Heart Rate", label: "Heart Rate (bpm)", type: "number", min: 30, max: 250, integer: true, placeholder: "e.g. 72" },
    ],
  },
];

const ALL_FIELDS = GROUPS.flatMap((g) => g.fields);

const INITIAL_FORM: FormState = {
  Gender: "Female",
  Age: "",
  Occupation: "Software Engineer",
  "BMI Category": "Normal",
  "Sleep Duration": "",
  "Quality of Sleep": "",
  "Physical Activity Level": "",
  "Stress Level": "",
  "Daily Steps": "",
  Systolic_BP: "",
  Diastolic_BP: "",
  "Heart Rate": "",
};

const PRESETS: {
  id: string;
  label: string;
  description: string;
  buttonClass: string;
  values: FormState;
}[] = [
  {
    id: "healthy",
    label: "Healthy Profile",
    description: "Good sleep, normal BP",
    buttonClass: "bg-emerald-500 hover:bg-emerald-400 text-white",
    values: {
      Gender: "Female", Age: "31", Occupation: "Nurse", "BMI Category": "Normal",
      "Sleep Duration": "7.9", "Quality of Sleep": "8", "Physical Activity Level": "75",
      "Stress Level": "4", "Daily Steps": "6800",
      Systolic_BP: "117", Diastolic_BP: "76", "Heart Rate": "69",
    },
  },
  {
    id: "insomnia",
    label: "Insomnia Risk",
    description: "Short, poor-quality sleep",
    buttonClass: "bg-amber-500 hover:bg-amber-400 text-white",
    values: {
      Gender: "Male", Age: "29", Occupation: "Teacher", "BMI Category": "Obese",
      "Sleep Duration": "6.3", "Quality of Sleep": "6", "Physical Activity Level": "40",
      "Stress Level": "7", "Daily Steps": "3500",
      Systolic_BP: "140", Diastolic_BP: "90", "Heart Rate": "82",
    },
  },
  {
    id: "apnea",
    label: "Sleep Apnea Risk",
    description: "High blood pressure profile",
    buttonClass: "bg-violet-600 hover:bg-violet-500 text-white",
    values: {
      Gender: "Male", Age: "28", Occupation: "Sales Representative", "BMI Category": "Obese",
      "Sleep Duration": "5.9", "Quality of Sleep": "4", "Physical Activity Level": "30",
      "Stress Level": "8", "Daily Steps": "3000",
      Systolic_BP: "140", Diastolic_BP: "90", "Heart Rate": "85",
    },
  },
];

const CLASS_ORDER = ["No Disorder", "Insomnia", "Sleep Apnea"] as const;

const CLASS_STYLES: Record<string, { badge: string; bar: string; ring: string }> = {
  "No Disorder": {
    badge: "bg-emerald-100 text-emerald-800 ring-emerald-600/20",
    bar: "bg-emerald-500",
    ring: "ring-emerald-500",
  },
  Insomnia: {
    badge: "bg-amber-100 text-amber-800 ring-amber-600/25",
    bar: "bg-amber-500",
    ring: "ring-amber-500",
  },
  "Sleep Apnea": {
    badge: "bg-violet-100 text-violet-800 ring-violet-600/20",
    bar: "bg-violet-600",
    ring: "ring-violet-500",
  },
};

const SUGGESTIONS: Record<string, string[]> = {
  "No Disorder": [
    "Keep the habits behind this profile: consistent sleep timing, daily movement, and stress management.",
    "Continue regular health check-ups, including blood pressure monitoring.",
  ],
  Insomnia: [
    "Keep a regular sleep and wake time, even on weekends.",
    "Limit caffeine after midday, avoid alcohol as a sleep aid, and dim screens an hour before bed.",
    "Build a calming wind-down routine; if poor sleep persists for weeks, discuss it with a healthcare professional.",
  ],
  "Sleep Apnea": [
    "Snoring, witnessed breathing pauses, or morning headaches deserve a formal sleep evaluation.",
    "A clinician may recommend a sleep study and, if confirmed, treatments such as CPAP or weight and sleep-position management.",
    "Avoid alcohol and sedatives before bed, which can worsen apnea.",
  ],
};

const STATS = [
  { label: "Dataset Rows", value: "374", note: "survey records" },
  { label: "Unique Profiles", value: "109", note: "only 132 unique rows" },
  { label: "Bayes Ceiling", value: "93.32%", note: "theoretical accuracy limit" },
  { label: "Ensemble Accuracy", value: "89.30%", note: "StratifiedGroupKFold" },
  { label: "Ensemble Macro-F1", value: "0.8646", note: "leakage-free GroupCV" },
  { label: "ROC-AUC (OvR)", value: "0.9109", note: "macro-averaged" },
];

function validate(form: FormState): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const field of ALL_FIELDS) {
    const raw = (form[field.key] ?? "").trim();
    if (raw === "") {
      errors[field.key] = `${field.label} is required.`;
      continue;
    }
    if (field.type === "select") {
      if (field.options && !field.options.includes(raw)) {
        errors[field.key] = `${field.label} has an invalid value.`;
      }
      continue;
    }
    const value = Number(raw);
    if (Number.isNaN(value)) {
      errors[field.key] = `${field.label} must be a number.`;
      continue;
    }
    if (field.integer && !Number.isInteger(value)) {
      errors[field.key] = `${field.label} must be a whole number.`;
      continue;
    }
    if (
      (field.min !== undefined && value < field.min) ||
      (field.max !== undefined && value > field.max)
    ) {
      errors[field.key] = `${field.label} must be between ${field.min} and ${field.max}.`;
    }
  }
  return errors;
}

function buildPayload(form: FormState): Record<string, string | number> {
  const payload: Record<string, string | number> = {};
  for (const field of ALL_FIELDS) {
    const raw = form[field.key].trim();
    payload[field.key] = field.type === "select" ? raw : Number(raw);
  }
  return payload;
}

export default function Home() {
  const [form, setForm] = useState<FormState>(INITIAL_FORM);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [result, setResult] = useState<PredictionResult | null>(null);
  const [apiError, setApiError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  function setField(key: string, value: string) {
    setForm((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => (prev[key] ? { ...prev, [key]: "" } : prev));
  }

  function applyPreset(values: FormState) {
    setForm({ ...INITIAL_FORM, ...values });
    setErrors({});
    setResult(null);
    setApiError(null);
    document
      .getElementById("predictor")
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const validationErrors = validate(form);
    setErrors(validationErrors);
    setApiError(null);
    if (Object.keys(validationErrors).length > 0) {
      return;
    }

    setLoading(true);
    try {
      const response = await fetch("/api/predict", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(buildPayload(form)),
      });
      const data = (await response.json().catch(() => null)) as
        | (PredictionResult & { detail?: string })
        | null;
      if (!response.ok) {
        const detail = data?.detail ? ` ${data.detail}` : "";
        throw new Error(
          `The prediction service returned an error.${detail} Please check your inputs and try again.`
        );
      }
      if (!data || typeof data.prediction !== "string") {
        throw new Error("The prediction service returned an unexpected response.");
      }
      setResult(data);
    } catch (error) {
      setResult(null);
      setApiError(
        error instanceof Error
          ? error.message
          : "Something went wrong while contacting the prediction service. Please try again in a moment."
      );
    } finally {
      setLoading(false);
    }
  }

  function renderField(field: FieldDef) {
    const inputClass =
      "mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 shadow-sm outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200";
    return (
      <div key={field.key}>
        <label
          htmlFor={`field-${field.key}`}
          className="block text-sm font-semibold text-slate-700"
        >
          {field.label}
        </label>
        {field.type === "select" ? (
          <select
            id={`field-${field.key}`}
            value={form[field.key] ?? ""}
            onChange={(e) => setField(field.key, e.target.value)}
            className={inputClass}
          >
            {(field.options ?? []).map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        ) : (
          <input
            id={`field-${field.key}`}
            type="number"
            inputMode="decimal"
            min={field.min}
            max={field.max}
            step={field.step ?? "any"}
            placeholder={field.placeholder}
            value={form[field.key] ?? ""}
            onChange={(e) => setField(field.key, e.target.value)}
            className={inputClass}
          />
        )}
        {errors[field.key] ? (
          <p className="mt-1 text-xs font-medium text-red-600">{errors[field.key]}</p>
        ) : null}
      </div>
    );
  }

  const resultStyle = result ? CLASS_STYLES[result.prediction] : undefined;

  return (
    <div className="min-h-screen">
      {/* Header */}
      <header className="sticky top-0 z-10 border-b border-slate-200 bg-white/80 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-6">
          <a href="#top" className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-indigo-600 text-sm font-bold text-white">
              S
            </span>
            <span className="text-lg font-bold tracking-tight text-slate-900">SleepAI</span>
          </a>
          <nav className="flex items-center gap-5 text-sm font-medium text-slate-600">
            <a href="#predictor" className="hover:text-indigo-600">Predictor</a>
            <a href="#methodology" className="hover:text-indigo-600">Methodology</a>
          </nav>
        </div>
      </header>

      {/* Hero */}
      <section id="top" className="bg-gradient-to-b from-indigo-950 via-indigo-900 to-slate-900 text-white">
        <div className="mx-auto max-w-6xl px-4 py-16 text-center sm:px-6 sm:py-20">
          <p className="mx-auto inline-flex rounded-full bg-white/10 px-3 py-1 text-xs font-semibold tracking-wide text-indigo-200 ring-1 ring-white/20">
            ENSEMBLE ML · LEAKAGE-FREE EVALUATION · LIVE DEMO
          </p>
          <h1 className="mt-5 text-4xl font-extrabold tracking-tight sm:text-6xl">
            Sleep<span className="text-indigo-300">AI</span>
          </h1>
          <p className="mx-auto mt-4 max-w-2xl text-base text-indigo-100 sm:text-lg">
            Predict your risk of <strong>Insomnia</strong>, <strong>Sleep Apnea</strong>, or{" "}
            <strong>No Disorder</strong> from 12 lifestyle and clinical inputs, powered by a
            leakage-free soft-voting ensemble evaluated with grouped cross-validation.
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            {PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyPreset(preset.values)}
                className={`rounded-xl px-5 py-3 text-left shadow-lg transition focus:outline-none focus:ring-2 focus:ring-white/70 ${preset.buttonClass}`}
              >
                <span className="block text-sm font-bold">{preset.label}</span>
                <span className="block text-xs opacity-80">{preset.description}</span>
              </button>
            ))}
          </div>
          <p className="mt-4 text-xs text-indigo-200/80">
            One click fills the form with a verified sample — then press Predict.
          </p>
        </div>
      </section>

      {/* Predictor + Result */}
      <section id="predictor" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-10 sm:px-6">
        <div className="grid gap-6 lg:grid-cols-5">
          <form
            onSubmit={handleSubmit}
            className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200 lg:col-span-3"
            noValidate
          >
            <h2 className="text-xl font-bold text-slate-900">Sleep &amp; Health Profile</h2>
            <p className="mt-1 text-sm text-slate-500">
              All 12 features are sent to the FastAPI model. Inputs are validated in your browser first.
            </p>

            {apiError ? (
              <div className="mt-5 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700 ring-1 ring-red-200">
                {apiError}
              </div>
            ) : null}

            {GROUPS.map((group) => (
              <fieldset key={group.title} className="mt-7">
                <legend className="text-sm font-bold tracking-wide text-indigo-700 uppercase">
                  {group.title}
                </legend>
                <p className="text-xs text-slate-400">{group.description}</p>
                <div className="mt-3 grid gap-4 sm:grid-cols-2">
                  {group.fields.map(renderField)}
                </div>
              </fieldset>
            ))}

            <button
              type="submit"
              disabled={loading}
              className="mt-8 flex w-full items-center justify-center gap-3 rounded-xl bg-indigo-600 px-5 py-3.5 text-sm font-bold text-white shadow transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading ? (
                <>
                  <svg
                    className="h-5 w-5 animate-spin text-white"
                    xmlns="http://www.w3.org/2000/svg"
                    fill="none"
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                  >
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path
                      className="opacity-90"
                      fill="currentColor"
                      d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z"
                    />
                  </svg>
                  Predicting…
                </>
              ) : (
                "Predict Sleep Disorder Risk"
              )}
            </button>
          </form>

          {/* Result panel */}
          <aside className="lg:col-span-2">
            <div className="sticky top-20 rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
              <h2 className="text-xl font-bold text-slate-900">Prediction Result</h2>
              {!result ? (
                <div className="mt-5 rounded-xl border-2 border-dashed border-slate-200 px-5 py-10 text-center">
                  <p className="text-sm font-medium text-slate-500">
                    Your result will appear here.
                  </p>
                  <p className="mt-1 text-xs text-slate-400">
                    Try a one-click sample above, or fill the form and press Predict.
                  </p>
                </div>
              ) : (
                <div className="mt-5">
                  <span
                    className={`inline-flex rounded-full px-3 py-1 text-sm font-bold ring-1 ${resultStyle?.badge ?? "bg-slate-100 text-slate-800 ring-slate-300"}`}
                  >
                    {result.prediction}
                  </span>
                  <p className="mt-4 text-4xl font-extrabold text-slate-900">
                    {result.confidence.toFixed(2)}
                    <span className="text-lg font-bold text-slate-400">% confidence</span>
                  </p>

                  <div className="mt-6 space-y-4">
                    {CLASS_ORDER.map((cls) => {
                      const value = result.probabilities[cls] ?? 0;
                      return (
                        <div key={cls}>
                          <div className="mb-1 flex items-center justify-between text-xs font-semibold">
                            <span className="text-slate-600">{cls}</span>
                            <span className="text-slate-900">{value.toFixed(2)}%</span>
                          </div>
                          <div className="h-2.5 overflow-hidden rounded-full bg-slate-100">
                            <div
                              className={`h-full rounded-full transition-all duration-700 ${CLASS_STYLES[cls].bar}`}
                              style={{ width: `${Math.min(100, Math.max(0, value))}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="mt-6 rounded-xl bg-indigo-50 px-4 py-3 ring-1 ring-indigo-100">
                    <h3 className="text-sm font-bold text-indigo-900">Suggested actions</h3>
                    <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm text-indigo-900/80">
                      {(SUGGESTIONS[result.prediction] ?? SUGGESTIONS["No Disorder"]).map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  </div>

                  <p className="mt-4 text-xs leading-relaxed text-slate-400">
                    Medical disclaimer: SleepAI is an educational portfolio demo built on a small
                    public dataset. It is not a medical diagnosis and does not replace professional
                    medical advice. If you have persistent sleep problems, consult a healthcare
                    professional.
                  </p>
                </div>
              )}
            </div>
          </aside>
        </div>
      </section>

      {/* Methodology */}
      <section id="methodology" className="scroll-mt-20 border-t border-slate-200 bg-white">
        <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
          <h2 className="text-2xl font-bold text-slate-900">Model &amp; Methodology</h2>
          <p className="mt-2 max-w-3xl text-sm leading-relaxed text-slate-500">
            The production model is a soft-voting ensemble (RandomForest + HistGradientBoosting +
            Calibrated SVC) over 24 engineered features. It was selected with{" "}
            <strong>StratifiedGroupKFold</strong> grouped by feature profile, so identical profiles
            cannot leak between training and validation folds. Even a perfect model cannot exceed
            the dataset Bayes Ceiling, because 22 of the 109 unique profiles carry conflicting labels.
          </p>

          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {STATS.map((stat) => (
              <div
                key={stat.label}
                className="rounded-2xl bg-slate-50 px-5 py-5 ring-1 ring-slate-200"
              >
                <p className="text-xs font-bold tracking-wide text-indigo-600 uppercase">{stat.label}</p>
                <p className="mt-2 text-3xl font-extrabold text-slate-900">{stat.value}</p>
                <p className="mt-1 text-xs text-slate-400">{stat.note}</p>
              </div>
            ))}
          </div>

          <div className="mt-6 overflow-x-auto rounded-2xl ring-1 ring-slate-200">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Model</th>
                  <th className="px-4 py-3 font-semibold">GroupCV F1 Macro</th>
                  <th className="px-4 py-3 font-semibold">GroupCV Accuracy</th>
                  <th className="px-4 py-3 font-semibold">GroupCV ROC-AUC</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {[
                  ["Soft Voting Ensemble (selected)", "0.8646", "89.30%", "0.9109"],
                  ["RandomForest", "0.8639", "89.30%", "0.9134"],
                  ["HistGradientBoosting", "0.8620", "89.29%", "0.9078"],
                  ["Calibrated SVC", "0.8601", "88.50%", "0.9203"],
                  ["Stacking Classifier", "0.8601", "88.50%", "0.8819"],
                  ["Logistic Regression", "0.8555", "88.24%", "0.9137"],
                  ["ExtraTrees", "0.8533", "88.77%", "0.9089"],
                ].map(([model, f1, acc, auc]) => (
                  <tr key={model} className={model.includes("Soft Voting") ? "bg-indigo-50/60 font-semibold text-slate-900" : "text-slate-600"}>
                    <td className="px-4 py-3">{model}</td>
                    <td className="px-4 py-3">{f1}</td>
                    <td className="px-4 py-3">{acc}</td>
                    <td className="px-4 py-3">{auc}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <footer className="border-t border-slate-200 bg-slate-50">
        <div className="mx-auto max-w-6xl px-4 py-8 text-center text-xs leading-relaxed text-slate-400 sm:px-6">
          <p className="font-semibold text-slate-500">SleepAI — Next.js (App Router, TypeScript, Tailwind) + FastAPI on Vercel</p>
          <p className="mt-1">
            Educational portfolio demo. Not a medical device and not a substitute for professional diagnosis or treatment.
          </p>
        </div>
      </footer>
    </div>
  );
}
