"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import Image from "next/image";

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

type RiskFactor = { text: string; tone: "risk" | "positive" | "neutral" };
type ChartTab = "comparison" | "confusion" | "importance";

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
      { key: "Quality of Sleep", label: "Quality of Sleep", type: "number", min: 1, max: 10, integer: true, placeholder: "e.g. 7" },
      { key: "Physical Activity Level", label: "Physical Activity Level (minutes/day)", type: "number", min: 0, max: 200, integer: true, placeholder: "e.g. 60" },
      { key: "Stress Level", label: "Stress Level", type: "number", min: 1, max: 10, integer: true, placeholder: "e.g. 5" },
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
const BP_KEYS = new Set(["Systolic_BP", "Diastolic_BP", "Heart Rate"]);

const INITIAL_FORM: FormState = {
  Gender: "Female",
  Age: "",
  Occupation: "Software Engineer",
  "BMI Category": "Normal",
  "Sleep Duration": "7.0",
  "Quality of Sleep": "7",
  "Physical Activity Level": "60",
  "Stress Level": "5",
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

const PHYSICAL_PRESETS = [
  { label: "Sedentary 30m", value: "30" },
  { label: "Light 45m", value: "45" },
  { label: "Moderate 60m", value: "60" },
  { label: "Active 75m", value: "75" },
  { label: "Very Active 90m", value: "90" },
];

const STEP_PRESETS = [
  { label: "WFH / Mostly Sitting", value: "3500" },
  { label: "Light Commute", value: "5500" },
  { label: "Active Day", value: "7500" },
  { label: "On Feet All Day", value: "10000" },
];

const BP_PRESETS = [
  { id: "not-sure", label: "Not sure / Typical Healthy", systolic: "120", diastolic: "80", heartRate: "70" },
  { id: "elevated", label: "Slightly Elevated", systolic: "130", diastolic: "85", heartRate: "76" },
  { id: "high", label: "High BP", systolic: "140", diastolic: "92", heartRate: "82" },
];

const CLASS_ORDER = ["No Disorder", "Insomnia", "Sleep Apnea"] as const;

const CLASS_STYLES: Record<string, { badge: string; bar: string }> = {
  "No Disorder": {
    badge: "bg-emerald-100 text-emerald-800 ring-emerald-600/20",
    bar: "bg-emerald-500",
  },
  Insomnia: {
    badge: "bg-amber-100 text-amber-800 ring-amber-600/25",
    bar: "bg-amber-500",
  },
  "Sleep Apnea": {
    badge: "bg-violet-100 text-violet-800 ring-violet-600/20",
    bar: "bg-violet-600",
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

const CHARTS: { id: ChartTab; label: string; src: string; alt: string; caption: string }[] = [
  {
    id: "comparison",
    label: "Model Comparison",
    src: "/charts/model_comparison.png",
    alt: "Bar chart of GroupCV F1 macro for seven models with Bayes Ceiling lines",
    caption: "GroupCV F1 macro per model. Dashed and dotted lines mark the Bayes Ceiling on 374 rows (93.32%) and on 132 unique rows (82.58%).",
  },
  {
    id: "confusion",
    label: "Confusion Matrix",
    src: "/charts/confusion_matrix_best_model.png",
    alt: "Confusion matrix of the selected soft voting ensemble under StratifiedGroupKFold",
    caption: "Confusion matrix of the selected ensemble from grouped cross-validation predictions (accuracy 89.30%).",
  },
  {
    id: "importance",
    label: "Feature Importance",
    src: "/charts/feature_importance.png",
    alt: "Permutation feature importance of the selected ensemble",
    caption: "Permutation importance (F1 macro drop) of the selected ensemble on engineered features.",
  },
];

function qualityBadge(value: number): { label: string; note: string; className: string } {
  if (value <= 4) return { label: "Poor", note: "restless / waking up tired", className: "bg-rose-100 text-rose-700" };
  if (value <= 6) return { label: "Fair", note: "inconsistent sleep", className: "bg-amber-100 text-amber-700" };
  if (value <= 8) return { label: "Good", note: "mostly restful", className: "bg-emerald-100 text-emerald-700" };
  return { label: "Excellent", note: "deep, refreshed", className: "bg-teal-100 text-teal-700" };
}

function stressBadge(value: number): { label: string; note: string; className: string } {
  if (value <= 3) return { label: "Low", note: "calm", className: "bg-emerald-100 text-emerald-700" };
  if (value <= 6) return { label: "Moderate", note: "normal daily pressure", className: "bg-amber-100 text-amber-700" };
  if (value <= 8) return { label: "High", note: "frequently tense", className: "bg-orange-100 text-orange-700" };
  return { label: "Very High", note: "overwhelmed", className: "bg-rose-100 text-rose-700" };
}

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

function numValue(form: FormState, key: string): number {
  const v = Number(form[key]);
  return Number.isFinite(v) ? v : NaN;
}

/** Lightweight, rule-based explanation from the submitted inputs vs clinical thresholds. */
function computeKeyFactors(form: FormState, prediction: string): RiskFactor[] {
  const scored: { score: number; factor: RiskFactor }[] = [];
  const add = (score: number, text: string, tone: RiskFactor["tone"]) =>
    scored.push({ score, factor: { text, tone } });

  const sys = numValue(form, "Systolic_BP");
  const dia = numValue(form, "Diastolic_BP");
  if (!Number.isNaN(sys) && !Number.isNaN(dia)) {
    if (sys >= 140 || dia >= 90) add(90, `Blood pressure ${sys}/${dia} mmHg is in the high range.`, "risk");
    else if (sys >= 130 || dia >= 85) add(65, `Blood pressure ${sys}/${dia} mmHg is slightly elevated.`, "risk");
    else if (sys < 120 && dia < 80) add(35, `Blood pressure ${sys}/${dia} mmHg is in the healthy range.`, "positive");
  }

  const sleep = numValue(form, "Sleep Duration");
  if (!Number.isNaN(sleep)) {
    if (sleep < 6) add(85, `Sleep duration ${sleep.toFixed(1)}h is well below the healthy 7 to 9 hour range.`, "risk");
    else if (sleep < 7) add(60, `Sleep duration ${sleep.toFixed(1)}h is on the low side of the healthy range.`, "risk");
    else if (sleep <= 9) add(30, `Sleep duration ${sleep.toFixed(1)}h is within the healthy range.`, "positive");
  }

  const quality = numValue(form, "Quality of Sleep");
  if (!Number.isNaN(quality)) {
    if (quality <= 4) add(80, `Sleep quality ${quality}/10 is poor: restless nights, waking up tired.`, "risk");
    else if (quality <= 6) add(55, `Sleep quality ${quality}/10 is fair and inconsistent.`, "risk");
    else if (quality >= 8) add(35, `Sleep quality ${quality}/10 is good to excellent.`, "positive");
    else add(30, `Sleep quality ${quality}/10 is generally good.`, "positive");
  }

  const stress = numValue(form, "Stress Level");
  if (!Number.isNaN(stress)) {
    if (stress >= 9) add(85, `Stress level ${stress}/10 is very high: feeling overwhelmed.`, "risk");
    else if (stress >= 7) add(70, `Stress level ${stress}/10 is high: frequently tense.`, "risk");
    else if (stress <= 3) add(30, `Stress level ${stress}/10 is low: calm baseline.`, "positive");
  }

  const bmi = form["BMI Category"] ?? "";
  if (bmi === "Obese") add(75, "BMI category Obese is linked to higher Sleep Apnea risk in the training data.", "risk");
  else if (bmi === "Overweight") add(60, "BMI category Overweight is associated with higher apnea and insomnia rates in the training data.", "risk");
  else if (bmi === "Normal") add(25, "BMI category Normal sits in the lower-risk range in the training data.", "positive");

  const activity = numValue(form, "Physical Activity Level");
  if (!Number.isNaN(activity)) {
    if (activity < 40) add(55, `Physical activity ${activity} min/day is low.`, "risk");
    else if (activity >= 60) add(30, `Physical activity ${activity} min/day is in the active range.`, "positive");
  }

  const steps = numValue(form, "Daily Steps");
  if (!Number.isNaN(steps)) {
    if (steps < 5000) add(50, `Daily steps ${steps.toLocaleString()} suggest a mostly sedentary day.`, "risk");
    else if (steps >= 7500) add(30, `Daily steps ${steps.toLocaleString()} suggest an active day.`, "positive");
  }

  const heart = numValue(form, "Heart Rate");
  if (!Number.isNaN(heart)) {
    if (heart >= 85) add(65, `Resting heart rate ${heart} bpm is elevated.`, "risk");
    else if (heart >= 50 && heart <= 72) add(25, `Resting heart rate ${heart} bpm is in the normal resting range.`, "positive");
  }

  if (prediction === "Sleep Apnea" && bmi !== "Normal" && !Number.isNaN(sys) && sys >= 130) {
    add(95, "Apnea pattern: elevated BMI together with high blood pressure is the classic cluster in this dataset.", "risk");
  }

  scored.sort((a, b) => b.score - a.score);
  const top = scored.slice(0, 4).map((s) => s.factor);
  if (top.length < 2) {
    top.push({
      text: "No single input stands out, so the prediction mostly reflects the combined profile.",
      tone: "neutral",
    });
  }
  return top;
}

export default function Home() {
  const [form, setForm] = useState<FormState>(INITIAL_FORM);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [result, setResult] = useState<PredictionResult | null>(null);
  const [submittedForm, setSubmittedForm] = useState<FormState | null>(null);
  const [bpEstimated, setBpEstimated] = useState(false);
  const [submittedBpEstimated, setSubmittedBpEstimated] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [showBmiCalc, setShowBmiCalc] = useState(false);
  const [heightCm, setHeightCm] = useState("");
  const [weightKg, setWeightKg] = useState("");
  const [chartTab, setChartTab] = useState<ChartTab>("comparison");

  function scrollToResultOnMobile() {
    if (typeof window !== "undefined" && window.matchMedia("(max-width: 1023px)").matches) {
      document.getElementById("result-panel")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  function setField(key: string, value: string) {
    setForm((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => (prev[key] ? { ...prev, [key]: "" } : prev));
    if (BP_KEYS.has(key)) setBpEstimated(false);
  }

  async function submitPrediction(formToSubmit: FormState, usedBpEstimate: boolean): Promise<boolean> {
    const validationErrors = validate(formToSubmit);
    setErrors(validationErrors);
    setApiError(null);
    if (Object.keys(validationErrors).length > 0) {
      return false;
    }
    setSubmittedForm(formToSubmit);
    setSubmittedBpEstimated(usedBpEstimate);
    setLoading(true);
    try {
      const response = await fetch("/api/predict", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(buildPayload(formToSubmit)),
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
      scrollToResultOnMobile();
      return true;
    } catch (error) {
      setResult(null);
      setApiError(
        error instanceof Error
          ? error.message
          : "Something went wrong while contacting the prediction service. Please try again in a moment."
      );
      return false;
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void submitPrediction(form, bpEstimated);
  }

  function applyPreset(values: FormState) {
    const nextForm = { ...INITIAL_FORM, ...values };
    setForm(nextForm);
    setErrors({});
    setResult(null);
    setApiError(null);
    setBpEstimated(false);
    setSubmittedForm(null);
    document.getElementById("predictor")?.scrollIntoView({ behavior: "smooth", block: "start" });
    void submitPrediction(nextForm, false);
  }

  function applyBpPreset(preset: (typeof BP_PRESETS)[number]) {
    setField("Systolic_BP", preset.systolic);
    setField("Diastolic_BP", preset.diastolic);
    setField("Heart Rate", preset.heartRate);
    setBpEstimated(preset.id === "not-sure");
  }

  function updateBmiCalc(nextHeight: string, nextWeight: string) {
    setHeightCm(nextHeight);
    setWeightKg(nextWeight);
    const h = Number(nextHeight);
    const w = Number(nextWeight);
    if (Number.isFinite(h) && Number.isFinite(w) && h > 0 && w > 0) {
      const bmi = w / ((h / 100) ** 2);
      const category = bmi < 25 ? "Normal" : bmi < 30 ? "Overweight" : "Obese";
      setForm((prev) => ({ ...prev, "BMI Category": category }));
    }
  }

  const bmiComputed = (() => {
    const h = Number(heightCm);
    const w = Number(weightKg);
    if (!Number.isFinite(h) || !Number.isFinite(w) || h <= 0 || w <= 0) return null;
    const bmi = w / ((h / 100) ** 2);
    const category = bmi < 25 ? "Normal" : bmi < 30 ? "Overweight" : "Obese";
    return { bmi, category };
  })();

  function sliderBadge(key: string, numericValue: number) {
    if (key === "Quality of Sleep") {
      const b = qualityBadge(numericValue);
      return (
        <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold ${b.className}`}>
          {b.label} <span className="font-medium opacity-75">({b.note})</span>
        </span>
      );
    }
    if (key === "Stress Level") {
      const b = stressBadge(numericValue);
      return (
        <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold ${b.className}`}>
          {b.label} <span className="font-medium opacity-75">({b.note})</span>
        </span>
      );
    }
    return null;
  }

  function quickButton(label: string, onClick: () => void, active: boolean) {
    return (
      <button
        key={label}
        type="button"
        onClick={onClick}
        aria-pressed={active}
        className={`rounded-full px-3 py-1.5 text-xs font-semibold ring-1 transition ${
          active
            ? "bg-indigo-600 text-white ring-indigo-600"
            : "bg-white text-slate-600 ring-slate-300 hover:bg-indigo-50 hover:text-indigo-700 hover:ring-indigo-300"
        }`}
      >
        {label}
      </button>
    );
  }

  function renderField(field: FieldDef) {
    const inputClass =
      "mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 shadow-sm outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200";
    const current = form[field.key] ?? "";
    const numericCurrent = Number(current);

    let control: React.ReactNode;
    if (field.key === "Quality of Sleep" || field.key === "Stress Level") {
      const value = Number.isFinite(numericCurrent) && current !== "" ? numericCurrent : 7;
      control = (
        <div className="mt-2">
          <input
            type="range"
            min={1}
            max={10}
            step={1}
            value={value}
            onChange={(e) => setField(field.key, e.target.value)}
            className="w-full accent-indigo-600"
            aria-label={field.label}
          />
          <div className="mt-1 flex items-center justify-between text-xs text-slate-400">
            <span>1</span>
            <span className="font-bold text-slate-700">{value}/10</span>
            <span>10</span>
          </div>
        </div>
      );
    } else if (field.key === "Sleep Duration") {
      const sliderValue = Number.isFinite(numericCurrent)
        ? Math.min(10, Math.max(4, numericCurrent))
        : 7;
      control = (
        <div className="mt-2 flex items-center gap-3">
          <input
            type="range"
            min={4}
            max={10}
            step={0.1}
            value={sliderValue}
            onChange={(e) => setField(field.key, Number(e.target.value).toFixed(1))}
            className="w-full flex-1 accent-indigo-600"
            aria-label={field.label}
          />
          <input
            type="number"
            inputMode="decimal"
            min={0.5}
            max={24}
            step={0.1}
            value={current}
            onChange={(e) => setField(field.key, e.target.value)}
            className="w-20 shrink-0 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm shadow-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200"
            aria-label={`${field.label} value`}
          />
        </div>
      );
    } else if (field.key === "Physical Activity Level") {
      const sliderValue = Number.isFinite(numericCurrent)
        ? Math.min(120, Math.max(0, numericCurrent))
        : 60;
      control = (
        <div className="mt-2">
          <div className="flex items-center gap-3">
            <input
              type="range"
              min={0}
              max={120}
              step={5}
              value={sliderValue}
              onChange={(e) => setField(field.key, e.target.value)}
              className="w-full flex-1 accent-indigo-600"
              aria-label={field.label}
            />
            <input
              type="number"
              inputMode="numeric"
              min={0}
              max={200}
              step={1}
              value={current}
              onChange={(e) => setField(field.key, e.target.value)}
              className="w-20 shrink-0 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm shadow-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200"
              aria-label={`${field.label} value in minutes per day`}
            />
          </div>
          <p className="mt-1 text-xs text-slate-400">minutes per day</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {PHYSICAL_PRESETS.map((p) =>
              quickButton(p.label, () => setField(field.key, p.value), current === p.value)
            )}
          </div>
        </div>
      );
    } else if (field.type === "select") {
      control = (
        <select
          id={`field-${field.key}`}
          value={current}
          onChange={(e) => setField(field.key, e.target.value)}
          className={inputClass}
        >
          {(field.options ?? []).map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
      );
    } else {
      control = (
        <input
          id={`field-${field.key}`}
          type="number"
          inputMode="decimal"
          min={field.min}
          max={field.max}
          step={field.step ?? "any"}
          placeholder={field.placeholder}
          value={current}
          onChange={(e) => setField(field.key, e.target.value)}
          className={inputClass}
        />
      );
    }

    const isSliderWithBadge = field.key === "Quality of Sleep" || field.key === "Stress Level";
    const badgeValue =
      field.key === "Quality of Sleep"
        ? Number.isFinite(numericCurrent) && current !== "" ? numericCurrent : 7
        : field.key === "Stress Level"
          ? Number.isFinite(numericCurrent) && current !== "" ? numericCurrent : 5
          : 0;

    return (
      <div key={field.key}>
        <div className="flex items-center justify-between gap-2">
          <label htmlFor={`field-${field.key}`} className="block text-sm font-semibold text-slate-700">
            {field.label}
          </label>
          {isSliderWithBadge ? sliderBadge(field.key, badgeValue) : null}
        </div>
        {control}

        {field.key === "BMI Category" ? (
          <div className="mt-2">
            <p className="text-xs text-slate-400">Normal under 25 · Overweight 25 to 29.9 · Obese 30 or more</p>
            <button
              type="button"
              onClick={() => setShowBmiCalc((v) => !v)}
              aria-expanded={showBmiCalc}
              className="mt-1.5 text-xs font-semibold text-indigo-600 underline-offset-2 hover:underline"
            >
              Calculate from height &amp; weight
            </button>
            {showBmiCalc ? (
              <div className="mt-2 grid grid-cols-2 gap-2">
                <div>
                  <label htmlFor="height-cm" className="text-xs font-medium text-slate-500">Height (cm)</label>
                  <input
                    id="height-cm"
                    type="number"
                    inputMode="decimal"
                    min={0}
                    placeholder="e.g. 170"
                    value={heightCm}
                    onChange={(e) => updateBmiCalc(e.target.value, weightKg)}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label htmlFor="weight-kg" className="text-xs font-medium text-slate-500">Weight (kg)</label>
                  <input
                    id="weight-kg"
                    type="number"
                    inputMode="decimal"
                    min={0}
                    placeholder="e.g. 68"
                    value={weightKg}
                    onChange={(e) => updateBmiCalc(heightCm, e.target.value)}
                    className={inputClass}
                  />
                </div>
                {bmiComputed ? (
                  <p className="col-span-2 text-xs font-semibold text-indigo-700">
                    BMI {bmiComputed.bmi.toFixed(1)} → {bmiComputed.category} (category selected above)
                  </p>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}

        {field.key === "Daily Steps" ? (
          <div className="mt-2">
            <p className="text-xs text-slate-400">No smartwatch? Estimate from your day:</p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {STEP_PRESETS.map((p) =>
                quickButton(p.label, () => setField(field.key, p.value), current === p.value)
              )}
            </div>
          </div>
        ) : null}

        {errors[field.key] ? (
          <p className="mt-1 text-xs font-medium text-red-600">{errors[field.key]}</p>
        ) : null}
      </div>
    );
  }

  const resultStyle = result ? CLASS_STYLES[result.prediction] : undefined;
  const keyFactors =
    result && submittedForm ? computeKeyFactors(submittedForm, result.prediction) : [];
  const activeChart = CHARTS.find((c) => c.id === chartTab) ?? CHARTS[0];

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
                disabled={loading}
                className={`rounded-xl px-5 py-3 text-left shadow-lg transition focus:outline-none focus:ring-2 focus:ring-white/70 disabled:opacity-60 ${preset.buttonClass}`}
              >
                <span className="block text-sm font-bold">{preset.label}</span>
                <span className="block text-xs opacity-80">{preset.description}</span>
              </button>
            ))}
          </div>
          <p className="mt-4 text-xs text-indigo-200/80">
            One click fills the form and runs the prediction for you.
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

                {group.title === "Health Metrics" ? (
                  <div className="mt-3">
                    <p className="text-xs font-medium text-slate-500">
                      No tensimeter at home? Start from a typical reading:
                    </p>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {BP_PRESETS.map((preset) =>
                        quickButton(
                          `${preset.label} (${preset.systolic}/${preset.diastolic} mmHg, ${preset.heartRate} bpm)`,
                          () => applyBpPreset(preset),
                          submittedForm === null &&
                            form["Systolic_BP"] === preset.systolic &&
                            (form["Heart Rate"] ?? "") === preset.heartRate &&
                            bpEstimated === (preset.id === "not-sure")
                        )
                      )}
                    </div>
                  </div>
                ) : null}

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
            <div id="result-panel" className="scroll-mt-24 rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200 lg:sticky lg:top-20">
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

                  {keyFactors.length > 0 ? (
                    <div className="mt-6">
                      <h3 className="text-sm font-bold text-slate-900">Why this prediction?</h3>
                      <ul className="mt-2 space-y-2">
                        {keyFactors.map((factor) => (
                          <li key={factor.text} className="flex items-start gap-2 text-sm text-slate-600">
                            <span
                              aria-hidden="true"
                              className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                                factor.tone === "risk"
                                  ? "bg-rose-500"
                                  : factor.tone === "positive"
                                    ? "bg-emerald-500"
                                    : "bg-slate-400"
                              }`}
                            />
                            <span>{factor.text}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}

                  {submittedBpEstimated ? (
                    <p className="mt-4 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800 ring-1 ring-amber-200">
                      Note: blood pressure and heart rate use baseline estimates (120/80 mmHg, 70 bpm)
                      because "Not sure" was selected. Measure them when you can for a sharper result.
                    </p>
                  ) : null}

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

          {/* Chart viewer */}
          <div className="mt-10">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-lg font-bold text-slate-900">Evaluation charts</h3>
              <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Evaluation charts">
                {CHARTS.map((chart) => (
                  <button
                    key={chart.id}
                    type="button"
                    role="tab"
                    aria-selected={chartTab === chart.id}
                    onClick={() => setChartTab(chart.id)}
                    className={`rounded-full px-3.5 py-1.5 text-xs font-bold ring-1 transition ${
                      chartTab === chart.id
                        ? "bg-indigo-600 text-white ring-indigo-600"
                        : "bg-white text-slate-600 ring-slate-300 hover:bg-indigo-50 hover:text-indigo-700"
                    }`}
                  >
                    {chart.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="relative mt-3 aspect-[16/10] w-full overflow-hidden rounded-2xl bg-slate-50 ring-1 ring-slate-200">
              <Image
                key={activeChart.id}
                src={activeChart.src}
                alt={activeChart.alt}
                fill
                sizes="(max-width: 1024px) 100vw, 1024px"
                className="object-contain p-3"
                priority={activeChart.id === "comparison"}
              />
            </div>
            <p className="mt-2 text-xs text-slate-400">{activeChart.caption}</p>
            <p className="mt-3 text-sm">
              <a
                href="https://github.com/fadhildzz/sleepai"
                target="_blank"
                rel="noreferrer"
                className="font-semibold text-indigo-600 underline-offset-2 hover:underline"
              >
                GitHub repository
              </a>
              {" · "}
              <a
                href="https://github.com/fadhildzz/sleepai/blob/main/notebooks/train_model.ipynb"
                target="_blank"
                rel="noreferrer"
                className="font-semibold text-indigo-600 underline-offset-2 hover:underline"
              >
                Training notebook
              </a>
            </p>
          </div>

          <div className="mt-8 overflow-x-auto rounded-2xl ring-1 ring-slate-200">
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
