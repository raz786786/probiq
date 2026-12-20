import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, Info, RefreshCw, ShieldAlert } from "lucide-react";
import {
  formatRepairCost,
  getPlainEnglishGuide,
  getRepairCostRange,
} from "../data/plainEnglishGuides";
import { formatAppDate, t, type AppPreferences } from "../i18n/translations";
import { runFullDiagnostics, runHardwareTest } from "../services/backend";
import type { DiagnosticsReport, TestStatus } from "../types/hardware";

interface SavedLabRow {
  id: string;
  name: string;
  category: string;
  status: TestStatus;
  summary: string;
  details: string;
  metrics?: string[];
  checked_at: string | null;
}

interface UnifiedProblem {
  key: string;
  testId?: string;
  severity: "critical" | "warning" | "info";
  title: string;
  summary: string;
  evidence: string;
  checkedAt: string | null;
  meaning: string;
  action: string;
  costText: string | null;
}

interface FixedRecord {
  key: string;
  title: string;
  beforeSummary: string;
  afterSummary: string;
  fixedAt: string;
}

interface ProblemsHubProps {
  prefs: AppPreferences;
  onToast: (msg: string) => void;
}

const LAB_STORAGE_KEY = "probiq_last_hardware_lab_v1";

function loadSavedTests(): SavedLabRow[] {
  try {
    const raw = localStorage.getItem(LAB_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as { tests?: SavedLabRow[] };
    return Array.isArray(parsed.tests) ? parsed.tests : [];
  } catch {
    return [];
  }
}

export default function ProblemsHub({ prefs, onToast }: ProblemsHubProps) {
  const [labRows, setLabRows] = useState<SavedLabRow[]>(() => loadSavedTests());
  const [diagReport, setDiagReport] = useState<DiagnosticsReport | null>(null);
  const [loadingDiag, setLoadingDiag] = useState(true);
  const [filter, setFilter] = useState<"all" | "critical" | "warning" | "info">("all");
  const [retestingKey, setRetestingKey] = useState<string | null>(null);
  const [fixedList, setFixedList] = useState<FixedRecord[]>([]);

  const loadDiagnostics = async () => {
    setLoadingDiag(true);
    try {
      const res = await runFullDiagnostics();
      setDiagReport(res);
    } finally {
      setLoadingDiag(false);
    }
  };

  useEffect(() => {
    loadDiagnostics();
  }, []);

  const problems = useMemo<UnifiedProblem[]>(() => {
    const items: UnifiedProblem[] = [];

    for (const row of labRows) {
      if (row.status !== "fail" && row.status !== "warning") continue;
      const guide = getPlainEnglishGuide(row.id);
      const range = getRepairCostRange(guide, prefs.currency);
      items.push({
        key: `lab:${row.id}`,
        testId: row.id,
        severity: row.status === "fail" ? "critical" : "warning",
        title: row.name,
        summary: row.summary,
        evidence: [row.details, ...(row.metrics ?? [])].filter(Boolean).join(" · "),
        checkedAt: row.checked_at,
        meaning: guide.meaning,
        action: guide.action,
        costText: range ? formatRepairCost(range, prefs.currency) : null,
      });
    }

    for (const issue of diagReport?.issues ?? []) {
      items.push({
        key: `diag:${issue.title}`,
        severity: issue.severity,
        title: `${issue.component}: ${issue.title}`,
        summary: issue.description,
        evidence: "OS Diagnostics & Event Audit",
        checkedAt: diagReport?.generated_at ?? null,
        meaning: issue.description,
        action: issue.recommendation,
        costText: null,
      });
    }

    const rank = { critical: 0, warning: 1, info: 2 };
    items.sort((a, b) => rank[a.severity] - rank[b.severity]);
    return items;
  }, [labRows, diagReport, prefs.currency]);

  const criticalCount = problems.filter((p) => p.severity === "critical").length;
  const warningCount = problems.filter((p) => p.severity === "warning").length;
  const infoCount = problems.filter((p) => p.severity === "info").length;

  const visibleProblems =
    filter === "all" ? problems : problems.filter((p) => p.severity === filter);

  const handleRetest = async (problem: UnifiedProblem) => {
    setRetestingKey(problem.key);
    try {
      if (!problem.testId) {
        await loadDiagnostics();
        onToast("OS diagnostics rescanned.");
        return;
      }
      const res = await runHardwareTest(problem.testId);
      const updated = labRows.map((row) =>
        row.id === problem.testId
          ? {
              ...row,
              status: res.status,
              summary: res.summary,
              details: res.details,
              metrics: res.metrics,
              checked_at: new Date().toISOString(),
            }
          : row
      );
      setLabRows(updated);
      try {
        const raw = localStorage.getItem(LAB_STORAGE_KEY);
        const parsed = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
        localStorage.setItem(LAB_STORAGE_KEY, JSON.stringify({ ...parsed, tests: updated }));
      } catch {
        // Ignore
      }

      if (res.status === "pass") {
        setFixedList((prev) => [
          {
            key: problem.key,
            title: problem.title,
            beforeSummary: problem.summary,
            afterSummary: res.summary,
            fixedAt: new Date().toISOString(),
          },
          ...prev,
        ]);
        onToast(`Fixed: ${problem.title} passed retest!`);
      } else {
        onToast(`Retest complete: ${problem.title} still reports ${res.status.toUpperCase()}.`);
      }
    } finally {
      setRetestingKey(null);
    }
  };

  return (
    <div className="p-5 sm:p-7 max-w-6xl mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">{t(prefs.language, "problems.title")}</h1>
          <p className="text-sm mt-1" style={{ color: "var(--text-secondary)" }}>
            {t(prefs.language, "problems.subtitle")}
          </p>
        </div>
        <button
          type="button"
          className="btn-secondary text-xs"
          onClick={loadDiagnostics}
          disabled={loadingDiag}
        >
          <RefreshCw size={13} className={loadingDiag ? "animate-spin" : ""} aria-hidden="true" /> Rescan OS Logs
        </button>
      </div>

      {/* 3-Stat Triage Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="card p-4 flex items-center gap-3.5">
          <div
            className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
            style={{ background: "rgba(244, 63, 94, 0.14)" }}
          >
            <ShieldAlert size={19} color="var(--red)" aria-hidden="true" />
          </div>
          <div>
            <div className="text-2xl font-extrabold font-mono-num leading-none" style={{ color: criticalCount > 0 ? "var(--red)" : "var(--text-primary)" }}>
              {criticalCount}
            </div>
            <div className="text-xs font-semibold mt-1" style={{ color: "var(--text-secondary)" }}>
              Critical issues
            </div>
          </div>
        </div>

        <div className="card p-4 flex items-center gap-3.5">
          <div
            className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
            style={{ background: "rgba(245, 158, 11, 0.14)" }}
          >
            <AlertTriangle size={19} color="var(--yellow)" aria-hidden="true" />
          </div>
          <div>
            <div className="text-2xl font-extrabold font-mono-num leading-none" style={{ color: warningCount > 0 ? "var(--yellow)" : "var(--text-primary)" }}>
              {warningCount}
            </div>
            <div className="text-xs font-semibold mt-1" style={{ color: "var(--text-secondary)" }}>
              Warnings to watch
            </div>
          </div>
        </div>

        <div className="card p-4 flex items-center gap-3.5">
          <div
            className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
            style={{ background: "var(--accent-soft)" }}
          >
            <CheckCircle2 size={19} color="var(--accent)" aria-hidden="true" />
          </div>
          <div>
            <div className="text-2xl font-extrabold font-mono-num leading-none" style={{ color: fixedList.length > 0 ? "var(--accent)" : "var(--text-primary)" }}>
              {fixedList.length}
            </div>
            <div className="text-xs font-semibold mt-1" style={{ color: "var(--text-secondary)" }}>
              Fixed this session
            </div>
          </div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Filter problems by severity">
        {(
          [
            { id: "all", label: "All", count: problems.length },
            { id: "critical", label: "Critical", count: criticalCount },
            { id: "warning", label: "Warning", count: warningCount },
            { id: "info", label: "Info", count: infoCount },
          ] as const
        ).map((tab) => {
          const active = filter === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setFilter(tab.id)}
              className={`pill-tab text-xs ${active ? "pill-tab-active" : ""}`}
            >
              <span>{tab.label}</span>
              <span className="font-mono-num opacity-75">{tab.count}</span>
            </button>
          );
        })}
      </div>

      {/* Active Problems */}
      {visibleProblems.length === 0 ? (
        <div className="card p-10 text-center space-y-2.5">
          <div
            className="w-12 h-12 rounded-2xl mx-auto flex items-center justify-center"
            style={{ background: "var(--accent-soft)" }}
          >
            <CheckCircle2 size={26} color="var(--accent)" aria-hidden="true" />
          </div>
          <div className="font-bold text-base">No active problems in this category</div>
          <p className="text-xs max-w-md mx-auto" style={{ color: "var(--text-secondary)" }}>
            Run a full diagnosis under Component Diagnosis &amp; Fix to inspect all 71 hardware &amp; Windows subsystems.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {visibleProblems.map((p) => {
            const color =
              p.severity === "critical"
                ? "var(--red)"
                : p.severity === "warning"
                  ? "var(--yellow)"
                  : "var(--cyan)";
            const bgTint =
              p.severity === "critical"
                ? "rgba(244, 63, 94, 0.14)"
                : p.severity === "warning"
                  ? "rgba(245, 158, 11, 0.14)"
                  : "rgba(56, 189, 248, 0.14)";
            const Icon =
              p.severity === "critical"
                ? ShieldAlert
                : p.severity === "warning"
                  ? AlertTriangle
                  : Info;
            return (
              <div
                key={p.key}
                className="card p-5 space-y-3"
                style={{ borderInlineStart: `4px solid ${color}` }}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className="inline-flex items-center gap-1 text-[10.5px] font-extrabold uppercase px-2.5 py-0.5 rounded-full"
                        style={{ background: bgTint, color }}
                      >
                        <Icon size={12} aria-hidden="true" />
                        {p.severity}
                      </span>
                      <span className="font-bold text-[15px]">{p.title}</span>
                    </div>
                    <p className="text-sm" style={{ color: "var(--text-primary)" }}>
                      {p.meaning}
                    </p>
                  </div>

                  <button
                    type="button"
                    className="btn-primary py-1.5 px-3.5 text-xs shrink-0"
                    disabled={retestingKey === p.key}
                    onClick={() => handleRetest(p)}
                  >
                    <RefreshCw
                      size={12}
                      className={retestingKey === p.key ? "animate-spin" : ""}
                      aria-hidden="true"
                    />
                    {t(prefs.language, "problems.retest")}
                  </button>
                </div>

                <div
                  className="card-subtle p-3 text-xs space-y-1 font-mono-num"
                  style={{ color: "var(--text-secondary)" }}
                >
                  <div>
                    <strong style={{ color: "var(--text-primary)" }}>Evidence:</strong> {p.summary}
                    {p.evidence ? ` — ${p.evidence}` : ""}
                  </div>
                  {p.checkedAt && (
                    <div>
                      <strong style={{ color: "var(--text-primary)" }}>Found:</strong> {formatAppDate(p.checkedAt, prefs.dateFormat)}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div style={{ color: "var(--text-secondary)" }}>
                    <strong style={{ color: "var(--text-primary)" }}>What to do:</strong> {p.action}
                  </div>
                  {p.costText && (
                    <span
                      className="font-mono-num font-bold px-3 py-1 rounded-full"
                      style={{
                        background: "var(--chip-bg)",
                        border: "1px solid var(--border)",
                      }}
                    >
                      Est. repair: {p.costText}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Fixed Problems Section */}
      {fixedList.length > 0 && (
        <div className="card p-5 space-y-3">
          <div className="flex items-center gap-2 font-bold text-sm" style={{ color: "var(--accent)" }}>
            <CheckCircle2 size={17} aria-hidden="true" />
            {t(prefs.language, "problems.fixed")} ({fixedList.length})
          </div>
          <div className="space-y-2 text-xs">
            {fixedList.map((f) => (
              <div
                key={f.key}
                className="card-subtle p-3 space-y-1"
                style={{ borderColor: "var(--accent)" }}
              >
                <div className="font-bold">
                  {f.title} · {formatAppDate(f.fixedAt, prefs.dateFormat)}
                </div>
                <div style={{ color: "var(--text-secondary)" }}>
                  Before: {f.beforeSummary} → After: {f.afterSummary}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
