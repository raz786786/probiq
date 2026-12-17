import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  FileCheck2,
  Laptop,
  Play,
  RefreshCw,
  ShieldCheck,
  Stethoscope,
} from "lucide-react";
import { PROBLEM_GROUPS, type ProblemGroupId } from "../data/problemGroups";
import { t, type AppPreferences } from "../i18n/translations";
import { collectSystemIdentity, getSystemOverview, runFullDiagnostics } from "../services/backend";
import type { DiagnosticsReport, SystemIdentity, SystemOverview, TestStatus } from "../types/hardware";

export type MainMenuId =
  | "dashboard"
  | "diagnose"
  | "monitor"
  | "problems"
  | "reports"
  | "settings";

export type DiagnoseSubTabId =
  | "lab"
  | "battery"
  | "locks"
  | "capacity"
  | "benchmarks"
  | "utilities"
  | "network"
  | "ai";

interface SavedLabTest {
  id: string;
  name: string;
  category: string;
  status: TestStatus;
  summary: string;
  checked_at?: string | null;
}

interface HomeHubProps {
  prefs: AppPreferences;
  onNavigate: (tab: MainMenuId, opts?: { sub?: DiagnoseSubTabId; symptom?: ProblemGroupId }) => void;
}

function loadLabSnapshot(): { tests: SavedLabTest[]; identity: SystemIdentity | null } {
  try {
    const raw = localStorage.getItem("probiq_last_hardware_lab_v1");
    if (!raw) return { tests: [], identity: null };
    const parsed = JSON.parse(raw) as { tests?: SavedLabTest[]; identity?: SystemIdentity | null };
    return {
      tests: Array.isArray(parsed.tests) ? parsed.tests : [],
      identity: parsed.identity ?? null,
    };
  } catch {
    return { tests: [], identity: null };
  }
}

export default function HomeHub({ prefs, onNavigate }: HomeHubProps) {
  const [overview, setOverview] = useState<SystemOverview | null>(null);
  const [identity, setIdentity] = useState<SystemIdentity | null>(null);
  const [diagReport, setDiagReport] = useState<DiagnosticsReport | null>(null);
  const [loading, setLoading] = useState(true);

  const labSnapshot = useMemo(() => loadLabSnapshot(), []);

  const refreshAll = async () => {
    setLoading(true);
    try {
      const [ov, id, diag] = await Promise.all([
        getSystemOverview().catch(() => null),
        collectSystemIdentity().catch(() => null),
        runFullDiagnostics().catch(() => null),
      ]);
      if (ov) setOverview(ov);
      if (id) setIdentity(id);
      if (diag) setDiagReport(diag);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refreshAll();
  }, []);

  const doneTests = labSnapshot.tests.filter((item) => item.status !== "pending" && item.status !== "running");
  const failTests = labSnapshot.tests.filter((item) => item.status === "fail");
  const warnTests = labSnapshot.tests.filter((item) => item.status === "warning");
  const diagCritical = (diagReport?.issues ?? []).filter((i) => i.severity === "critical");
  const diagWarn = (diagReport?.issues ?? []).filter((i) => i.severity === "warning");

  const criticalCount = failTests.length + diagCritical.length;
  const warningCount = warnTests.length + diagWarn.length;
  const totalProblemCount = criticalCount + warningCount;

  const healthScore = useMemo(() => {
    if (doneTests.length > 0) {
      const penalty = failTests.length * 14 + warnTests.length * 5;
      return Math.max(0, Math.min(100, 100 - penalty));
    }
    return diagReport?.health_score ?? 100;
  }, [doneTests.length, failTests.length, warnTests.length, diagReport?.health_score]);

  const verdictLine = useMemo(() => {
    if (criticalCount > 0) {
      return `${criticalCount} ${t(prefs.language, "dash.criticalStop")}`;
    }
    if (warningCount > 0) {
      return `${totalProblemCount} ${t(prefs.language, "dash.needsAttention")}`;
    }
    if (doneTests.length === 0 && !diagReport) {
      return t(prefs.language, "dash.noScanYet");
    }
    return t(prefs.language, "dash.healthy");
  }, [criticalCount, warningCount, totalProblemCount, doneTests.length, diagReport, prefs.language]);

  const worstProblem = useMemo(() => {
    if (failTests.length > 0) {
      return {
        severity: "Critical" as const,
        title: failTests[0].name,
        summary: failTests[0].summary,
      };
    }
    if (diagCritical.length > 0) {
      return {
        severity: "Critical" as const,
        title: diagCritical[0].title,
        summary: diagCritical[0].description,
      };
    }
    if (warnTests.length > 0) {
      return {
        severity: "Warning" as const,
        title: warnTests[0].name,
        summary: warnTests[0].summary,
      };
    }
    if (diagWarn.length > 0) {
      return {
        severity: "Warning" as const,
        title: diagWarn[0].title,
        summary: diagWarn[0].description,
      };
    }
    return null;
  }, [failTests, warnTests, diagCritical, diagWarn]);

  const tpmTest = labSnapshot.tests.find((item) => item.id === "tpm_attestation_audit");
  const tpmStatusText = tpmTest && tpmTest.status !== "pending"
    ? tpmTest.summary.includes("TPM Ready: PASS")
      ? "TPM 2.0 Ready"
      : "TPM Needs Check"
    : "TPM: Run scan";
  const secureBootText = tpmTest && tpmTest.status !== "pending"
    ? tpmTest.summary.includes("SecureBoot: PASS")
      ? "Secure Boot On"
      : "Secure Boot Off"
    : "Secure Boot: Run scan";

  const activeId = identity ?? labSnapshot.identity;
  const totalRamGb = overview?.memory.total_bytes
    ? Math.round(overview.memory.total_bytes / 1024 ** 3)
    : activeId?.total_memory_gb
      ? Math.round(activeId.total_memory_gb)
      : null;
  const totalStorageGb = overview
    ? Math.round(
        overview.disks
          .filter((d) => !d.is_removable)
          .reduce((acc, d) => acc + d.total_bytes, 0) /
          1000 ** 3
      )
    : null;
  const gpuText = (overview?.gpus?.length ? overview.gpus : activeId?.gpus ?? [])
    .map((g) => g.name)
    .join(" + ");

  const quickSymptoms = PROBLEM_GROUPS.slice(0, 6);
  const lastReportExists = doneTests.length > 0;

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-5">
      {/* Header + Live Status Chips */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
            {t(prefs.language, "dash.question")}
          </h1>
          <div className="flex flex-wrap items-center gap-2 mt-2">
            <span
              className="text-xs font-semibold px-2.5 py-1 rounded-full"
              style={{
                background: "var(--chip-bg, var(--bg-hover))",
                border: "1px solid var(--border)",
              }}
            >
              {overview ? `${overview.os_name} ${overview.os_version}` : activeId?.os_name || "Windows / Desktop OS"}
            </span>
            <span
              className="text-xs font-semibold px-2.5 py-1 rounded-full"
              style={{
                background: "var(--chip-bg, var(--bg-hover))",
                border: "1px solid var(--border)",
              }}
            >
              <ShieldCheck size={12} className="inline mr-1" color="var(--accent)" />
              {tpmStatusText}
            </span>
            <span
              className="text-xs font-semibold px-2.5 py-1 rounded-full"
              style={{
                background: "var(--chip-bg, var(--bg-hover))",
                border: "1px solid var(--border)",
              }}
            >
              {secureBootText}
            </span>
          </div>
        </div>

        <button
          type="button"
          className="btn-secondary text-xs"
          onClick={refreshAll}
          disabled={loading}
        >
          <RefreshCw size={13} className={loading ? "animate-spin" : ""} /> Refresh
        </button>
      </div>

      {/* Health Score + Worst Problem Summary Card */}
      <div className="card p-5 grid grid-cols-1 lg:grid-cols-3 gap-5 items-center">
        <div className="flex items-center gap-4">
          <div
            className="w-20 h-20 rounded-2xl flex flex-col items-center justify-center shrink-0"
            style={{
              background: "var(--bg-secondary)",
              border: `3px solid ${
                criticalCount > 0 ? "var(--red)" : warningCount > 0 ? "var(--yellow)" : "var(--accent)"
              }`,
            }}
          >
            <span className="text-2xl font-extrabold font-mono-num">{healthScore}</span>
            <span className="text-[10px] font-bold uppercase" style={{ color: "var(--text-muted)" }}>
              / 100
            </span>
          </div>
          <div className="space-y-1">
            <div className="text-sm font-bold" style={{ color: criticalCount > 0 ? "var(--red)" : warningCount > 0 ? "var(--yellow)" : "var(--accent)" }}>
              {verdictLine}
            </div>
            <div className="text-xs" style={{ color: "var(--text-secondary)" }}>
              {doneTests.length > 0
                ? `${doneTests.length} diagnostic checks completed · ${totalProblemCount} problem(s)`
                : "71 automated checks + 12 guided checks ready"}
            </div>
          </div>
        </div>

        <div
          className="lg:col-span-2 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3"
          style={{
            background: "var(--bg-secondary)",
            border: worstProblem ? "1px solid var(--yellow)" : "1px solid var(--border)",
          }}
        >
          <div className="space-y-1 min-w-0 flex-1">
            <div className="text-[11px] font-bold uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>
              {t(prefs.language, "dash.worstProblem")}
            </div>
            {worstProblem ? (
              <>
                <div className="font-bold text-sm flex items-center gap-1.5">
                  <AlertTriangle
                    size={14}
                    color={worstProblem.severity === "Critical" ? "var(--red)" : "var(--yellow)"}
                  />
                  <span>{worstProblem.title}</span>
                </div>
                <div className="text-xs truncate" style={{ color: "var(--text-secondary)" }}>
                  {worstProblem.summary}
                </div>
              </>
            ) : (
              <div className="text-xs flex items-center gap-1.5" style={{ color: "var(--text-secondary)" }}>
                <CheckCircle2 size={14} color="var(--accent)" />
                <span>{t(prefs.language, "dash.noneFound")}</span>
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            {worstProblem && (
              <button
                type="button"
                className="btn-secondary text-xs"
                onClick={() => onNavigate("problems")}
              >
                {t(prefs.language, "dash.showMe")}
              </button>
            )}
            <button
              type="button"
              className="btn-primary text-xs"
              onClick={() => onNavigate("diagnose", { sub: "lab" })}
            >
              <Play size={13} /> {t(prefs.language, "dash.runFull")}
            </button>
          </div>
        </div>
      </div>

      {/* One-line Hardware Identity */}
      <div
        className="card px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs font-mono-num"
        style={{ background: "var(--bg-secondary)" }}
      >
        <div className="flex items-center gap-2 min-w-0">
          <Laptop size={15} color="var(--accent)" className="shrink-0" />
          <span className="truncate">
            {overview?.cpu.brand || activeId?.cpu_brand || "Detecting CPU..."}
            {totalRamGb != null ? ` · ${totalRamGb} GB RAM` : ""}
            {totalStorageGb != null && totalStorageGb > 0 ? ` · ${totalStorageGb} GB storage` : ""}
            {gpuText ? ` · ${gpuText}` : ""}
          </span>
        </div>
        <span style={{ color: "var(--text-muted)" }}>
          {activeId?.manufacturer ? `${activeId.manufacturer} ${activeId.model}`.trim() : overview?.host_name || ""}
          {activeId?.serial_number ? ` · SN: ${activeId.serial_number}` : ""}
        </span>
      </div>

      {/* Four Action Cards in Required Order */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <button
          type="button"
          onClick={() => onNavigate("diagnose", { sub: "lab" })}
          className="card card-interactive p-5 text-left cursor-pointer space-y-2 transition-colors"
        >
          <Play size={22} color="var(--accent)" />
          <div className="font-bold text-base">{t(prefs.language, "dash.runFull")}</div>
          <p className="text-xs leading-relaxed" style={{ color: "var(--text-secondary)" }}>
            Run all 71 automated hardware &amp; Windows health tests plus 12 guided physical checks.
          </p>
        </button>

        <div className="card p-5 space-y-3">
          <div className="flex items-center gap-2 font-bold text-base">
            <Stethoscope size={20} color="var(--accent)" />
            <span>{t(prefs.language, "dash.checkProblem")}</span>
          </div>
          <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
            Pick a symptom to run only the relevant diagnostic checks:
          </p>
          <div className="flex flex-wrap gap-1.5">
            {quickSymptoms.map((grp) => (
              <button
                key={grp.id}
                type="button"
                onClick={() => onNavigate("diagnose", { sub: "lab", symptom: grp.id })}
                className="btn-secondary py-1 px-2.5 text-[11px]"
              >
                {grp.label}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={() => onNavigate("monitor")}
          className="card card-interactive p-5 text-left cursor-pointer space-y-2 transition-colors"
        >
          <Activity size={22} color="var(--accent)" />
          <div className="font-bold text-base">{t(prefs.language, "dash.monitorLaptop")}</div>
          <p className="text-xs leading-relaxed" style={{ color: "var(--text-secondary)" }}>
            Watch live CPU, GPU, RAM, storage, battery sensors, set temperature/wear alerts, and inspect scan trends.
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate("reports")}
          className="card card-interactive p-5 text-left cursor-pointer space-y-2 transition-colors"
        >
          <FileCheck2 size={22} color="var(--accent)" />
          <div className="font-bold text-base">{t(prefs.language, "dash.lastReport")}</div>
          <p className="text-xs leading-relaxed" style={{ color: "var(--text-secondary)" }}>
            {lastReportExists
              ? `Last scan: ${doneTests.length} checked · ${failTests.length} fail · ${warnTests.length} warning. Open SHA-256 signed proof & exports.`
              : `${t(prefs.language, "dash.noReportYet")} — run a diagnosis first or open Reports.`}
          </p>
        </button>
      </div>
    </div>
  );
}
