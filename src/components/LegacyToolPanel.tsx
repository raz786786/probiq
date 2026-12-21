import { useEffect, useState } from "react";
import { Info, Play, ShieldAlert, Volume2 } from "lucide-react";
import { EFFECT_META } from "../data/modules";
import {
  formatRepairCost,
  getPlainEnglishGuide,
  getRepairCostRange,
} from "../data/plainEnglishGuides";
import type { ProblemGroupId } from "../data/problemGroups";
import type { ToolDef } from "../data/probiqTools";
import { getToolkitModule } from "../data/toolkit/catalog";
import type { AppPreferences } from "../i18n/translations";
import { runHardwareTest } from "../services/backend";
import type { AutoHardwareTestResult } from "../types/hardware";
import AiAssistant from "./AiAssistant";
import BatteryTruthPanel from "./BatteryTruthPanel";
import Benchmarks from "./Benchmarks";
import BuyerHub from "./BuyerHub";
import BuyerMode from "./BuyerMode";
import LaptopTestLab from "./LaptopTestLab";
import LockHistoryPanel from "./LockHistoryPanel";
import MonitorHub from "./MonitorHub";
import NetworkSuite from "./NetworkSuite";
import Utilities from "./Utilities";
import CapacityVerifyTest from "./tests/CapacityVerifyTest";

interface LegacyToolPanelProps {
  tool: ToolDef;
  moduleDisplayName?: string;
  prefs: AppPreferences;
  refreshIntervalMs: number;
  initialSymptom?: ProblemGroupId | null;
  onToast: (msg: string) => void;
  onOpenReports: () => void;
  onOpenDiagnose?: () => void;
  onExecuted?: (toolId: string) => void;
}

function statusPillStyle(status: string): { bg: string; color: string } {
  if (status === "pass") {
    return { bg: "rgba(16, 185, 129, 0.16)", color: "var(--green)" };
  }
  if (status === "warning") {
    return { bg: "rgba(245, 158, 11, 0.16)", color: "var(--yellow)" };
  }
  if (status === "fail") {
    return { bg: "rgba(244, 63, 94, 0.16)", color: "var(--red)" };
  }
  return { bg: "var(--chip-bg)", color: "var(--text-secondary)" };
}

export default function LegacyToolPanel({
  tool,
  moduleDisplayName,
  prefs,
  refreshIntervalMs,
  initialSymptom = null,
  onToast,
  onOpenReports,
  onOpenDiagnose,
  onExecuted,
}: LegacyToolPanelProps) {
  const [runningProbe, setRunningProbe] = useState(false);
  const [probeResult, setProbeResult] = useState<AutoHardwareTestResult | null>(null);
  const [probeError, setProbeError] = useState<string | null>(null);
  const [eraseConfirmName, setEraseConfirmName] = useState("");
  const [backupChecked, setBackupChecked] = useState(false);

  useEffect(() => {
    setProbeResult(null);
    setProbeError(null);
    setEraseConfirmName("");
    setBackupChecked(false);
  }, [tool.id]);

  const speakIfEnabled = (text: string) => {
    if (!prefs.spokenProgress || typeof window === "undefined" || !("speechSynthesis" in window)) return;
    try {
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(new SpeechSynthesisUtterance(text));
    } catch {
      // Ignore speech API unavailability
    }
  };

  const runDirectProbe = async () => {
    if (tool.effect === "erases_data") {
      if (!backupChecked || eraseConfirmName.trim().toLowerCase() !== tool.name.toLowerCase()) {
        onToast("Confirm backup and type the tool name before continuing.");
        return;
      }
    }
    setRunningProbe(true);
    setProbeError(null);
    speakIfEnabled(`Running ${tool.name}`);
    try {
      const res = await runHardwareTest(tool.id);
      setProbeResult(res);
      onExecuted?.(tool.id);
      speakIfEnabled(`${tool.name} finished with status ${res.status}`);
      onToast(`${tool.name}: ${res.status.toUpperCase()}`);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setProbeError(msg);
      onToast(`Probe error: ${msg}`);
    } finally {
      setRunningProbe(false);
    }
  };

  const meta = EFFECT_META[tool.effect];
  const modTitle = moduleDisplayName ?? getToolkitModule(tool.module)?.name ?? tool.module;
  const guide = probeResult ? getPlainEnglishGuide(tool.id) : null;
  const repairRange =
    guide && probeResult && (probeResult.status === "fail" || probeResult.status === "warning")
      ? getRepairCostRange(guide, prefs.currency)
      : null;

  return (
    <div className="space-y-5">
      <div className="card p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-xs font-bold uppercase tracking-wider" style={{ color: "var(--accent)" }}>
              {modTitle} · {tool.built_on}
            </div>
            <h2 className="text-2xl font-extrabold tracking-tight mt-0.5">
              {tool.name}
              {prefs.detailLevel === "expert" && tool.technical_name
                ? ` — ${tool.technical_name}`
                : ""}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span
              className="text-xs font-bold px-3 py-1 rounded-full"
              style={{
                background: "var(--chip-bg)",
                border: `1px solid ${
                  tool.effect === "erases_data"
                    ? "var(--red)"
                    : tool.effect === "changes_settings"
                      ? "var(--yellow)"
                      : "var(--accent)"
                }`,
              }}
            >
              {meta.icon} {meta.label}
            </span>
            {tool.os.map((osName) => (
              <span
                key={osName}
                className="text-xs font-mono-num px-2 py-0.5 rounded-full"
                style={{ background: "var(--chip-bg)", color: "var(--text-secondary)" }}
              >
                {osName}
              </span>
            ))}
          </div>
        </div>

        <p className="text-base" style={{ color: "var(--text-primary)" }}>
          {tool.description}
        </p>
        <div className="text-xs flex items-center gap-2" style={{ color: "var(--text-secondary)" }}>
          <Info size={14} color="var(--accent)" aria-hidden="true" />
          <span>{meta.rule}</span>
          {prefs.spokenProgress && (
            <span className="inline-flex items-center gap-1 ml-2" style={{ color: "var(--accent)" }}>
              <Volume2 size={13} aria-hidden="true" /> Spoken progress on
            </span>
          )}
        </div>

        {tool.targetPanel === "hardware_probe" && (
          <div className="space-y-3 pt-2">
            {tool.effect === "erases_data" && (
              <div
                className="p-3.5 rounded-xl space-y-2 text-xs"
                style={{ background: "rgba(244,63,94,0.12)", border: "1px solid var(--red)" }}
              >
                <div className="font-bold flex items-center gap-1.5" style={{ color: "var(--red)" }}>
                  <ShieldAlert size={15} aria-hidden="true" /> Safety Gate (Erases data)
                </div>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={backupChecked}
                    onChange={(e) => setBackupChecked(e.target.checked)}
                  />
                  <span>I confirmed backups &amp; BitLocker recovery key before making changes.</span>
                </label>
                <input
                  type="text"
                  aria-label="Confirmation tool name"
                  value={eraseConfirmName}
                  onChange={(e) => setEraseConfirmName(e.target.value)}
                  placeholder={`Type "${tool.name}" to enable`}
                  className="input-modern text-xs"
                />
              </div>
            )}

            <button
              type="button"
              className="btn-primary text-sm"
              disabled={runningProbe}
              onClick={runDirectProbe}
            >
              <Play size={14} aria-hidden="true" /> {runningProbe ? "Running..." : `Run ${tool.name}`}
            </button>

            {probeError && (
              <div
                role="alert"
                className="rounded-xl p-4 text-sm space-y-1"
                style={{
                  background: "rgba(244, 63, 94, 0.14)",
                  color: "var(--red)",
                }}
              >
                <div className="font-bold flex items-center gap-1.5">
                  <ShieldAlert size={15} aria-hidden="true" /> Could not run check
                </div>
                <div className="text-xs font-mono-num" style={{ color: "var(--text-primary)" }}>
                  {probeError}
                </div>
              </div>
            )}

            {probeResult && (() => {
              const stStyle = statusPillStyle(probeResult.status);
              return (
                <div className="card-subtle p-4 space-y-3 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className="badge"
                        style={{ background: stStyle.bg, color: stStyle.color }}
                      >
                        {probeResult.status.toUpperCase()}
                      </span>
                      <span className="font-bold">{probeResult.summary}</span>
                    </div>
                    <span
                      className="text-xs font-mono-num px-2.5 py-0.5 rounded-full"
                      style={{ background: "var(--bg-card)", color: "var(--accent)" }}
                    >
                      Confidence: {probeResult.confidence?.replace("_", " ") || "verified"}
                    </span>
                  </div>

                  {probeResult.metrics && probeResult.metrics.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {probeResult.metrics.map((m, i) => (
                        <span
                          key={i}
                          className="text-[11px] font-mono-num px-2 py-0.5 rounded-md"
                          style={{ background: "var(--bg-card)", color: "var(--text-secondary)" }}
                        >
                          {m}
                        </span>
                      ))}
                    </div>
                  )}

                  {probeResult.details && (
                    <div
                      className="rounded-xl p-3 text-xs font-mono-num"
                      style={{ background: "var(--input-bg)", color: "var(--text-secondary)" }}
                    >
                      <strong style={{ color: "var(--text-primary)" }}>Technical details:</strong>{" "}
                      {probeResult.details}
                    </div>
                  )}

                  {guide && (probeResult.status === "fail" || probeResult.status === "warning") && (
                    <div className="text-xs space-y-1.5 pt-1">
                      <div style={{ color: "var(--text-primary)" }}>
                        <strong>What it means:</strong> {guide.meaning}
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span style={{ color: "var(--text-secondary)" }}>
                          <strong style={{ color: "var(--text-primary)" }}>Next step:</strong> {guide.action}
                        </span>
                        {repairRange && (
                          <span
                            className="font-mono-num font-bold px-2.5 py-0.5 rounded-full shrink-0"
                            style={{ background: "var(--bg-card)", color: "var(--text-primary)" }}
                          >
                            Est. repair: {formatRepairCost(repairRange, prefs.currency)}
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}
          </div>
        )}
      </div>

      {tool.targetPanel === "lab" && (
        <LaptopTestLab onToast={onToast} initialSymptom={initialSymptom} prefs={prefs} />
      )}
      {tool.targetPanel === "battery_truth" && <BatteryTruthPanel />}
      {tool.targetPanel === "locks" && <LockHistoryPanel />}
      {tool.targetPanel === "capacity" && <CapacityVerifyTest onToast={onToast} />}
      {tool.targetPanel === "benchmarks" && <Benchmarks onToast={onToast} />}
      {tool.targetPanel === "monitor" && (
        <MonitorHub
          refreshIntervalMs={refreshIntervalMs}
          prefs={prefs}
          onOpenDiagnose={onOpenDiagnose ?? (() => {})}
        />
      )}
      {tool.targetPanel === "utilities" && <Utilities onToast={onToast} />}
      {tool.targetPanel === "network" && <NetworkSuite onToast={onToast} />}
      {tool.targetPanel === "ai" && <AiAssistant onToast={onToast} />}
      {tool.targetPanel === "buyer_mode" && <BuyerMode onToast={onToast} />}
      {tool.targetPanel === "buyer_hub" && <BuyerHub onToast={onToast} />}
      {tool.targetPanel === "reports" && (
        <div className="card p-4">
          <button type="button" className="btn-primary text-sm" onClick={onOpenReports}>
            Open Full Signed Reports Screen
          </button>
        </div>
      )}
    </div>
  );
}
