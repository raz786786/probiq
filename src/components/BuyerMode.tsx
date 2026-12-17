import { useMemo, useState } from "react";
import { Camera, CheckCircle2, Play, SkipForward } from "lucide-react";
import {
  BUYER_MODE_STEPS,
  SKIP_REASONS,
  computeBuyerModeVerdict,
  type BuyerStepState,
} from "../data/buyerModeSteps";
import { runHardwareTest } from "../services/backend";
import type { AutoHardwareTestResult } from "../types/hardware";

interface BuyerModeProps {
  swellingFlagged?: boolean;
  serialMismatchFlagged?: boolean;
  mdmLockedFlagged?: boolean;
  onToast: (msg: string) => void;
}

interface StepRecord {
  state: BuyerStepState;
  skipReason: string;
  photoDataUrl: string | null;
  measuredResults: AutoHardwareTestResult[];
  note: string;
}

export default function BuyerMode({
  swellingFlagged = false,
  serialMismatchFlagged = false,
  mdmLockedFlagged = false,
  onToast,
}: BuyerModeProps) {
  const [currentIdx, setCurrentIdx] = useState(0);
  const [records, setRecords] = useState<Record<string, StepRecord>>({});
  const [runningStep, setRunningStep] = useState(false);
  const [skipModalOpen, setSkipModalOpen] = useState(false);
  const [selectedSkipReason, setSelectedSkipReason] = useState<string>("");
  const [localSwelling, setLocalSwelling] = useState(swellingFlagged);
  const [finished, setFinished] = useState(false);

  const step = BUYER_MODE_STEPS[currentIdx];
  const rec: StepRecord = records[step.id] ?? {
    state: "pending",
    skipReason: "",
    photoDataUrl: null,
    measuredResults: [],
    note: "",
  };

  const updateStep = (stepId: string, patch: Partial<StepRecord>) => {
    setRecords((prev) => {
      const existing = prev[stepId] ?? {
        state: "pending",
        skipReason: "",
        photoDataUrl: null,
        measuredResults: [],
        note: "",
      };
      return { ...prev, [stepId]: { ...existing, ...patch } };
    });
  };

  const runProbesForStep = async () => {
    setRunningStep(true);
    try {
      const results: AutoHardwareTestResult[] = [];
      for (const probeId of step.autoProbeIds) {
        const res = await runHardwareTest(probeId);
        results.push(res);
      }
      updateStep(step.id, { measuredResults: results });
      onToast(`Measured ${results.length} probe(s) for step ${step.order}.`);
    } finally {
      setRunningStep(false);
    }
  };

  const handlePhotoCapture = (file: File | null) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        updateStep(step.id, { photoDataUrl: reader.result });
        onToast(`Photo evidence stored locally for "${step.title}" (not uploaded).`);
      }
    };
    reader.readAsDataURL(file);
  };

  const markDone = (asCannotVerify = false) => {
    updateStep(step.id, {
      state: asCannotVerify ? "cannot_verify" : "done",
      skipReason: "",
    });
    if (currentIdx < BUYER_MODE_STEPS.length - 1) {
      setCurrentIdx((i) => i + 1);
    } else {
      setFinished(true);
    }
  };

  const confirmSkip = () => {
    if (!selectedSkipReason) return;
    updateStep(step.id, { state: "skipped", skipReason: selectedSkipReason });
    setSkipModalOpen(false);
    setSelectedSkipReason("");
    if (currentIdx < BUYER_MODE_STEPS.length - 1) {
      setCurrentIdx((i) => i + 1);
    } else {
      setFinished(true);
    }
  };

  const verdict = useMemo(() => {
    const allMeasured = Object.values(records).flatMap((r) => r.measuredResults);
    const criticalFails = allMeasured.filter((r) => r.status === "fail").length;
    const warnings = allMeasured.filter((r) => r.status === "warning").length;
    return computeBuyerModeVerdict({
      swellingDetected: swellingFlagged || localSwelling,
      serialMismatch: serialMismatchFlagged,
      mdmOrComputraceLocked: mdmLockedFlagged,
      criticalFails,
      warnings,
    });
  }, [records, swellingFlagged, localSwelling, serialMismatchFlagged, mdmLockedFlagged]);

  return (
    <div className="card p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-bold text-base">
            Buyer Mode — 11-Step In-Person Buying Wizard (10–15 min)
          </h3>
          <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
            Follow all {BUYER_MODE_STEPS.length} ordered steps. Photos stay on this device only. Skipped steps require a reason and appear in the final summary.
          </p>
        </div>
        <button
          type="button"
          className="btn-secondary text-xs"
          onClick={() => setFinished((f) => !f)}
        >
          {finished ? "Back to Wizard" : "View Full 11-Step Report"}
        </button>
      </div>

      {/* Stepper Chips */}
      <div className="flex flex-wrap gap-1.5">
        {BUYER_MODE_STEPS.map((s, idx) => {
          const st = records[s.id]?.state ?? "pending";
          const active = !finished && idx === currentIdx;
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => {
                setFinished(false);
                setCurrentIdx(idx);
              }}
              className={active ? "btn-primary py-1 px-2 text-[11px]" : "btn-secondary py-1 px-2 text-[11px]"}
            >
              {s.order}. {s.title} ({st === "pending" ? "todo" : st.replace("_", " ")})
            </button>
          );
        })}
      </div>

      {!finished ? (
        <div
          className="rounded-xl p-4 space-y-3"
          style={{ background: "var(--bg-secondary)", border: "1px solid var(--border)" }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-bold text-sm">
              Step {step.order} of {BUYER_MODE_STEPS.length}: {step.title}
            </div>
            <button
              type="button"
              className="btn-primary py-1.5 px-3 text-xs"
              onClick={runProbesForStep}
              disabled={runningStep}
            >
              <Play size={12} /> {runningStep ? "Probing..." : "Run Probiq Auto Probes"}
            </button>
          </div>

          <p className="text-xs leading-relaxed" style={{ color: "var(--text-primary)" }}>
            <strong>What to do:</strong> {step.whatToDo}
          </p>

          {step.requiresMandatorySwelling && (
            <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={localSwelling}
                onChange={(e) => setLocalSwelling(e.target.checked)}
              />
              <span>
                Physical rock/seam/trackpad check showed signs of battery swelling (blocks BUY verdict)
              </span>
            </label>
          )}

          {rec.measuredResults.length > 0 && (
            <div className="space-y-1.5 text-xs">
              <div className="font-bold" style={{ color: "var(--text-muted)" }}>
                Measured by Probiq:
              </div>
              {rec.measuredResults.map((m) => (
                <div
                  key={m.id}
                  className="p-2 rounded border"
                  style={{ background: "var(--bg-primary)", borderColor: "var(--border)" }}
                >
                  <strong>{m.name}:</strong> [{m.confidence ?? "verified"}] {m.status.toUpperCase()} — {m.summary}
                </div>
              ))}
            </div>
          )}

          {/* Local Photo Evidence Capture */}
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <label className="btn-secondary py-1.5 px-3 cursor-pointer">
              <Camera size={13} /> Capture Photo ({step.photoTarget})
              <input
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={(e) => handlePhotoCapture(e.target.files?.[0] ?? null)}
              />
            </label>
            {rec.photoDataUrl && (
              <span className="text-[11px] font-semibold" style={{ color: "var(--accent)" }}>
                Photo attached locally (never uploaded)
              </span>
            )}
          </div>

          {rec.photoDataUrl && (
            <img
              src={rec.photoDataUrl}
              alt={step.photoTarget}
              className="max-h-36 rounded-lg border"
              style={{ borderColor: "var(--border)" }}
            />
          )}

          {/* Actions */}
          <div className="flex flex-wrap gap-2 pt-2">
            <button type="button" className="btn-primary text-xs" onClick={() => markDone(false)}>
              <CheckCircle2 size={13} /> Mark Done &amp; Next
            </button>
            <button
              type="button"
              className="btn-secondary text-xs"
              onClick={() => markDone(true)}
            >
              Cannot verify in software &amp; Next
            </button>
            <button
              type="button"
              className="btn-secondary text-xs"
              onClick={() => setSkipModalOpen((o) => !o)}
            >
              <SkipForward size={13} /> Skip (Reason Required)
            </button>
          </div>

          {skipModalOpen && (
            <div
              className="p-3 rounded-lg space-y-2 text-xs"
              style={{ background: "var(--bg-primary)", border: "1px solid var(--yellow)" }}
            >
              <div className="font-bold">Select a reason to skip Step {step.order} (required):</div>
              <select
                value={selectedSkipReason}
                onChange={(e) => setSelectedSkipReason(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded border text-xs"
                style={{
                  background: "var(--input-bg, var(--bg-secondary))",
                  borderColor: "var(--border)",
                  color: "var(--text-primary)",
                }}
              >
                <option value="">-- Choose reason before skipping --</option>
                {SKIP_REASONS.map((reason) => (
                  <option key={reason} value={reason}>
                    {reason}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={!selectedSkipReason}
                className="btn-primary py-1 px-3 text-xs"
                onClick={confirmSkip}
              >
                Confirm Skip
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          <div
            className="p-4 rounded-xl space-y-1 text-xs"
            style={{
              background: "var(--bg-secondary)",
              border: `2px solid ${
                verdict.verdict === "PASS"
                  ? "var(--red)"
                  : verdict.verdict === "NEGOTIATE"
                    ? "var(--yellow)"
                    : "var(--accent)"
              }`,
            }}
          >
            <div className="text-base font-extrabold">
              Buyer Mode Verdict: {verdict.verdict}
            </div>
            {verdict.reasons.map((r) => (
              <div key={r}>• {r}</div>
            ))}
          </div>

          <div className="space-y-1.5 text-xs">
            <div className="font-bold">All {BUYER_MODE_STEPS.length} Buyer Mode Steps Accounted For:</div>
            {BUYER_MODE_STEPS.map((s) => {
              const r = records[s.id];
              const stateLabel = r?.state ?? "pending";
              return (
                <div
                  key={s.id}
                  className="p-2.5 rounded-lg flex flex-wrap items-center justify-between gap-2"
                  style={{ background: "var(--bg-secondary)", border: "1px solid var(--border)" }}
                >
                  <span>
                    <strong>{s.order}. {s.title}</strong>
                    {r?.skipReason ? ` — Skip reason: ${r.skipReason}` : ""}
                    {r?.photoDataUrl ? " · Photo captured" : ""}
                  </span>
                  <span className="font-mono-num uppercase font-bold">{stateLabel}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
