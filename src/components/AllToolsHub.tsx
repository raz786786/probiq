import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, Info, Play, Search, ShieldAlert, Volume2 } from "lucide-react";
import {
  EFFECT_META,
  EXCLUDED_ON_PURPOSE,
  PROBIQ_MODULES,
  PROBIQ_TOOLS,
  searchProbiqTools,
  type ModuleId,
  type ToolDef,
  type ToolEffect,
} from "../data/probiqTools";
import type { ProblemGroupId } from "../data/problemGroups";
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

interface AllToolsHubProps {
  prefs: AppPreferences;
  refreshIntervalMs: number;
  initialModule?: ModuleId | "all";
  initialToolId?: string | null;
  initialQuery?: string;
  initialSymptom?: ProblemGroupId | null;
  onToast: (msg: string) => void;
  onOpenReports: () => void;
}

export default function AllToolsHub({
  prefs,
  refreshIntervalMs,
  initialModule = "all",
  initialToolId = null,
  initialQuery = "",
  initialSymptom = null,
  onToast,
  onOpenReports,
}: AllToolsHubProps) {
  const [selectedModule, setSelectedModule] = useState<ModuleId | "all">(initialModule);
  const [selectedEffect, setSelectedEffect] = useState<ToolEffect | "all">("all");
  const [query, setQuery] = useState(initialQuery);
  const [activeTool, setActiveTool] = useState<ToolDef | null>(() =>
    initialToolId ? PROBIQ_TOOLS.find((item) => item.id === initialToolId) ?? null : null
  );
  const [runningProbe, setRunningProbe] = useState(false);
  const [probeResult, setProbeResult] = useState<AutoHardwareTestResult | null>(null);
  const [eraseConfirmName, setEraseConfirmName] = useState("");
  const [backupChecked, setBackupChecked] = useState(false);

  useEffect(() => {
    setSelectedModule(initialModule);
    setQuery(initialQuery);
    if (initialToolId) {
      setActiveTool(PROBIQ_TOOLS.find((item) => item.id === initialToolId) ?? null);
    } else {
      setActiveTool(null);
    }
    setProbeResult(null);
  }, [initialModule, initialToolId, initialQuery]);

  const filteredTools = useMemo(
    () => searchProbiqTools(query, { moduleId: selectedModule, effect: selectedEffect }),
    [query, selectedModule, selectedEffect]
  );

  const speakIfEnabled = (text: string) => {
    if (!prefs.spokenProgress || typeof window === "undefined" || !("speechSynthesis" in window)) return;
    try {
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(new SpeechSynthesisUtterance(text));
    } catch {
      // Ignore speech API unavailability
    }
  };

  const runDirectProbe = async (tool: ToolDef) => {
    if (tool.effect === "erases_data") {
      if (!backupChecked || eraseConfirmName.trim().toLowerCase() !== tool.name.toLowerCase()) {
        onToast("Confirm backup and type the tool name before continuing.");
        return;
      }
    }
    setRunningProbe(true);
    speakIfEnabled(`Running ${tool.name}`);
    try {
      const res = await runHardwareTest(tool.id);
      setProbeResult(res);
      speakIfEnabled(`${tool.name} finished with status ${res.status}`);
      onToast(`${tool.name}: ${res.status.toUpperCase()}`);
    } catch (e) {
      onToast(`Probe notice: ${String(e)}`);
    } finally {
      setRunningProbe(false);
    }
  };

  // Single unified Tool Page (One page for every tool)
  if (activeTool) {
    const meta = EFFECT_META[activeTool.effect];
    const modDef = PROBIQ_MODULES.find((m) => m.id === activeTool.module);

    return (
      <div className="p-6 max-w-6xl mx-auto space-y-5">
        <button
          type="button"
          className="btn-secondary text-sm"
          onClick={() => {
            setActiveTool(null);
            setProbeResult(null);
            setEraseConfirmName("");
            setBackupChecked(false);
          }}
        >
          <ArrowLeft size={14} /> Back to All tools
        </button>

        {/* Shared Tool Header Card */}
        <div className="card p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-xs font-bold uppercase tracking-wider" style={{ color: "var(--accent)" }}>
                {modDef?.name} · {activeTool.built_on}
              </div>
              <h1 className="text-2xl font-extrabold tracking-tight mt-0.5">
                {activeTool.name}
                {prefs.detailLevel === "expert" && activeTool.technical_name
                  ? ` — ${activeTool.technical_name}`
                  : ""}
              </h1>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span
                className="text-xs font-bold px-3 py-1 rounded-full"
                style={{
                  background: "var(--chip-bg, var(--bg-secondary))",
                  border: `1px solid ${
                    activeTool.effect === "erases_data"
                      ? "var(--red)"
                      : activeTool.effect === "changes_settings"
                        ? "var(--yellow)"
                        : "var(--accent)"
                  }`,
                }}
              >
                {meta.icon} {meta.label}
              </span>
              {activeTool.os.map((osName) => (
                <span
                  key={osName}
                  className="text-xs font-mono-num px-2 py-0.5 rounded"
                  style={{ background: "var(--bg-secondary)", border: "1px solid var(--border)" }}
                >
                  {osName}
                </span>
              ))}
            </div>
          </div>

          <p className="text-base" style={{ color: "var(--text-primary)" }}>
            {activeTool.description}
          </p>
          <div className="text-xs flex items-center gap-2" style={{ color: "var(--text-secondary)" }}>
            <Info size={14} color="var(--accent)" />
            <span>{meta.rule}</span>
            {prefs.spokenProgress && (
              <span className="inline-flex items-center gap-1 ml-2" style={{ color: "var(--accent)" }}>
                <Volume2 size={13} /> Spoken progress on
              </span>
            )}
          </div>

          {activeTool.targetPanel === "hardware_probe" && (
            <div className="space-y-3 pt-2">
              {activeTool.effect === "erases_data" && (
                <div
                  className="p-3.5 rounded-xl space-y-2 text-xs"
                  style={{ background: "rgba(244,63,94,0.12)", border: "1px solid var(--red)" }}
                >
                  <div className="font-bold flex items-center gap-1.5" style={{ color: "var(--red)" }}>
                    <ShieldAlert size={15} /> Safety Gate (Erases data)
                  </div>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={backupChecked} onChange={(e) => setBackupChecked(e.target.checked)} />
                    <span>I confirmed backups &amp; BitLocker recovery key before making changes.</span>
                  </label>
                  <input
                    type="text"
                    value={eraseConfirmName}
                    onChange={(e) => setEraseConfirmName(e.target.value)}
                    placeholder={`Type "${activeTool.name}" to enable`}
                    className="w-full px-3 py-1.5 rounded border"
                    style={{ background: "var(--input-bg, var(--bg-primary))", borderColor: "var(--border)", color: "var(--text-primary)" }}
                  />
                </div>
              )}

              <button
                type="button"
                className="btn-primary text-sm"
                disabled={runningProbe}
                onClick={() => runDirectProbe(activeTool)}
              >
                <Play size={14} /> {runningProbe ? "Running..." : `Run ${activeTool.name}`}
              </button>

              {probeResult && (
                <div
                  className="rounded-xl p-4 space-y-1.5 text-sm"
                  style={{ background: "var(--bg-secondary)", border: "1px solid var(--border)" }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 font-bold">
                    <span>Status: {probeResult.status.toUpperCase()}</span>
                    <span className="text-xs font-mono-num" style={{ color: "var(--accent)" }}>
                      Confidence: {probeResult.confidence?.replace("_", " ") || "verified"}
                    </span>
                  </div>
                  <div><strong>What was found:</strong> {probeResult.summary}</div>
                  {probeResult.details && (
                    <div className="text-xs" style={{ color: "var(--text-secondary)" }}>
                      <strong>What it means &amp; next step:</strong> {probeResult.details}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Dedicated Rich Tool Views */}
        {activeTool.targetPanel === "lab" && (
          <LaptopTestLab onToast={onToast} initialSymptom={initialSymptom} prefs={prefs} />
        )}
        {activeTool.targetPanel === "battery_truth" && <BatteryTruthPanel />}
        {activeTool.targetPanel === "locks" && <LockHistoryPanel />}
        {activeTool.targetPanel === "capacity" && <CapacityVerifyTest onToast={onToast} />}
        {activeTool.targetPanel === "benchmarks" && <Benchmarks onToast={onToast} />}
        {activeTool.targetPanel === "monitor" && (
          <MonitorHub
            refreshIntervalMs={refreshIntervalMs}
            prefs={prefs}
            onOpenDiagnose={() => setSelectedModule("diagnose")}
          />
        )}
        {activeTool.targetPanel === "utilities" && <Utilities onToast={onToast} />}
        {activeTool.targetPanel === "network" && <NetworkSuite onToast={onToast} />}
        {activeTool.targetPanel === "ai" && <AiAssistant onToast={onToast} />}
        {activeTool.targetPanel === "buyer_mode" && <BuyerMode onToast={onToast} />}
        {activeTool.targetPanel === "buyer_hub" && <BuyerHub onToast={onToast} />}
        {activeTool.targetPanel === "reports" && (
          <div className="card p-4">
            <button type="button" className="btn-primary text-sm" onClick={onOpenReports}>
              Open Full Signed Reports Screen
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">
          All tools ({filteredTools.length} shown · 12 modules)
        </h1>
        <p className="text-sm mt-1" style={{ color: "var(--text-secondary)" }}>
          Every diagnostic test, repair tool, disk utility, monitor, and trade check uses one consistent layout.
        </p>
      </div>

      {/* Search + Effect Filter */}
      <div className="card p-4 space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="relative md:col-span-2">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2" color="var(--text-muted)" />
            <input
              aria-label="Filter all tools"
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search tools by symptom, plain name, or technical term..."
              className="w-full pl-9 pr-3 py-2 rounded-lg border text-sm outline-none"
              style={{
                background: "var(--input-bg, var(--bg-primary))",
                borderColor: "var(--border)",
                color: "var(--text-primary)",
              }}
            />
          </div>
          <select
            aria-label="Filter by effect on laptop"
            value={selectedEffect}
            onChange={(e) => setSelectedEffect(e.target.value as ToolEffect | "all")}
            className="px-3 py-2 rounded-lg border text-sm"
            style={{
              background: "var(--input-bg, var(--bg-primary))",
              borderColor: "var(--border)",
              color: "var(--text-primary)",
            }}
          >
            <option value="all">All effects (looks, changes, erases)</option>
            <option value="read_only">○ Only looks (read-only)</option>
            <option value="changes_settings">◐ Changes settings (undoable)</option>
            <option value="erases_data">⚠ Erases data (requires confirm)</option>
          </select>
        </div>

        {/* 12 Module Filter Pills */}
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filter by 12 modules">
          <button
            type="button"
            onClick={() => setSelectedModule("all")}
            className={selectedModule === "all" ? "btn-primary py-1.5 px-3 text-xs" : "btn-secondary py-1.5 px-3 text-xs"}
          >
            All 12 modules
          </button>
          {PROBIQ_MODULES.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setSelectedModule(m.id)}
              className={selectedModule === m.id ? "btn-primary py-1.5 px-3 text-xs" : "btn-secondary py-1.5 px-3 text-xs"}
            >
              {m.name}
            </button>
          ))}
        </div>
      </div>

      {/* Tool Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {filteredTools.map((tool) => {
          const eff = EFFECT_META[tool.effect];
          const modName = PROBIQ_MODULES.find((m) => m.id === tool.module)?.name ?? tool.module;
          return (
            <button
              key={tool.id}
              type="button"
              onClick={() => setActiveTool(tool)}
              className="card p-4 text-left cursor-pointer hover:border-[var(--accent)] transition-colors space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-base">
                  {tool.name}
                  {prefs.detailLevel === "expert" && tool.technical_name ? ` (${tool.technical_name})` : ""}
                </span>
                <span
                  className="text-xs font-semibold px-2 py-0.5 rounded shrink-0"
                  style={{ background: "var(--bg-secondary)", border: "1px solid var(--border)" }}
                >
                  {eff.icon} {eff.label}
                </span>
              </div>
              <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                {tool.description}
              </p>
              <div className="text-xs font-mono-num" style={{ color: "var(--text-muted)" }}>
                {modName} · {tool.os.join(" / ")} · {tool.built_on}
              </div>
            </button>
          );
        })}
      </div>

      {/* Left out on purpose notice */}
      <div className="card p-4 space-y-2 text-xs">
        <div className="font-bold text-sm">Left out of Probiq on purpose (for user safety &amp; trust)</div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {EXCLUDED_ON_PURPOSE.map((item) => (
            <div key={item.name} className="p-2.5 rounded-lg" style={{ background: "var(--bg-secondary)" }}>
              <strong>{item.name}:</strong> {item.reason}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
