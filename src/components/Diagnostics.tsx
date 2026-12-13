import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, RefreshCw, ShieldAlert, Stethoscope } from "lucide-react";
import { runFullDiagnostics } from "../services/backend";
import type { DiagnosticsReport } from "../types/hardware";

export default function Diagnostics() {
  const [report, setReport] = useState<DiagnosticsReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<"all" | "critical" | "warning" | "info">("all");

  const scan = async () => {
    setLoading(true);
    try {
      const res = await runFullDiagnostics();
      setReport(res);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    scan();
  }, []);

  if (loading && !report) {
    return (
      <div className="p-8 flex flex-col items-center justify-center h-full gap-3">
        <RefreshCw className="animate-spin" size={26} color="var(--accent)" />
        <p style={{ color: "var(--text-secondary)" }}>
          Running cross-platform diagnostics & OS event log audit...
        </p>
      </div>
    );
  }

  if (!report) return null;

  const filteredIssues =
    filter === "all" ? report.issues : report.issues.filter((i) => i.severity === filter);

  const scoreColor =
    report.health_score >= 85
      ? "var(--green)"
      : report.health_score >= 65
      ? "var(--yellow)"
      : "var(--red)";

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">System Diagnostics & Health Score</h1>
          <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
            Thermal, memory, storage, battery, uptime, process & OS event log audit
          </p>
        </div>
        <button className="btn-primary" disabled={loading} onClick={scan}>
          <Stethoscope size={15} /> {loading ? "Scanning..." : "Run Diagnostic Scan"}
        </button>
      </div>

      {/* Health Score Banner */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="card p-6 flex items-center gap-5">
          <div
            className="w-24 h-24 rounded-full flex flex-col items-center justify-center shrink-0"
            style={{
              border: `6px solid ${scoreColor}`,
              background: "var(--bg-hover)",
            }}
          >
            <span className="text-2xl font-extrabold">{report.health_score}</span>
            <span className="text-[11px] font-bold" style={{ color: scoreColor }}>
              GRADE {report.grade}
            </span>
          </div>
          <div>
            <h2 className="font-bold text-lg">Overall System Health</h2>
            <p className="text-xs mt-1" style={{ color: "var(--text-secondary)" }}>
              {report.issues.length === 0
                ? "All monitored subsystems passed without critical or warning flags."
                : `${report.issues.length} issue(s) found across your system.`}
            </p>
            <p className="text-[11px] mt-2" style={{ color: "var(--text-muted)" }}>
              Scanned: {new Date(report.generated_at).toLocaleString()}
            </p>
          </div>
        </div>

        <div className="card p-5 space-y-2">
          <h3 className="font-semibold text-sm flex items-center gap-2">
            <AlertTriangle size={15} color="var(--yellow)" /> Score Deductions
          </h3>
          {report.deductions.length === 0 ? (
            <p className="text-xs" style={{ color: "var(--text-muted)" }}>
              No score deductions!
            </p>
          ) : (
            <ul className="space-y-1.5 text-xs">
              {report.deductions.map((d, idx) => (
                <li key={idx} className="flex justify-between gap-2">
                  <span style={{ color: "var(--text-secondary)" }}>{d.label}</span>
                  <span className="font-bold" style={{ color: "var(--red)" }}>
                    {d.points}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="card p-5 space-y-2">
          <h3 className="font-semibold text-sm flex items-center gap-2">
            <CheckCircle2 size={15} color="var(--green)" /> Health Commendations
          </h3>
          <ul className="space-y-1.5 text-xs">
            {report.commendations.map((c, idx) => (
              <li key={idx} style={{ color: "var(--text-secondary)" }}>
                • {c.label}
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Issues List */}
      <div className="card p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-semibold text-base flex items-center gap-2">
            <ShieldAlert size={17} color="var(--accent)" /> Detected Issues ({filteredIssues.length})
          </h2>
          <div className="flex gap-2">
            {(["all", "critical", "warning", "info"] as const).map((sev) => (
              <button
                key={sev}
                className={filter === sev ? "btn-primary" : "btn-secondary"}
                onClick={() => setFilter(sev)}
              >
                {sev.toUpperCase()}
              </button>
            ))}
          </div>
        </div>

        {filteredIssues.length === 0 ? (
          <div
            className="p-4 rounded-xl text-sm"
            style={{ background: "rgba(34,197,94,0.1)", color: "var(--green)" }}
          >
            No issues matching this filter.
          </div>
        ) : (
          <div className="space-y-3">
            {filteredIssues.map((issue, idx) => {
              const color =
                issue.severity === "critical"
                  ? "var(--red)"
                  : issue.severity === "warning"
                  ? "var(--yellow)"
                  : "var(--cyan)";
              return (
                <div
                  key={idx}
                  className="p-4 rounded-xl space-y-1.5"
                  style={{
                    background: "var(--bg-hover)",
                    borderLeft: `4px solid ${color}`,
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-sm">{issue.title}</span>
                    <span className="text-[11px] font-bold uppercase" style={{ color }}>
                      {issue.severity} · {issue.component}
                    </span>
                  </div>
                  <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                    {issue.description}
                  </p>
                  <p className="text-xs pt-1" style={{ color: "var(--text-primary)" }}>
                    <strong>Recommendation:</strong> {issue.recommendation}
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* OS Event Logs */}
      <div className="card p-6 space-y-3">
        <h2 className="font-semibold text-base">Recent OS System Error & Warning Events</h2>
        <div
          className="p-3.5 rounded-xl font-mono text-xs space-y-1.5 max-h-56 overflow-y-auto"
          style={{ background: "var(--bg-primary)", border: "1px solid var(--border)" }}
        >
          {report.recent_events.map((line, i) => (
            <div key={i} style={{ color: "var(--text-secondary)" }}>
              {line}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
