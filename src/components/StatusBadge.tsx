import type { TestStatus } from "../types/hardware";

const CONFIG: Record<
  TestStatus,
  { label: string; bg: string; color: string; border: string }
> = {
  pass: {
    label: "Pass",
    bg: "rgba(34, 197, 94, 0.14)",
    color: "var(--green)",
    border: "rgba(34, 197, 94, 0.35)",
  },
  warning: {
    label: "Warning",
    bg: "rgba(234, 179, 8, 0.14)",
    color: "var(--yellow)",
    border: "rgba(234, 179, 8, 0.35)",
  },
  fail: {
    label: "Fail",
    bg: "rgba(239, 68, 68, 0.14)",
    color: "var(--red)",
    border: "rgba(239, 68, 68, 0.35)",
  },
  running: {
    label: "Running",
    bg: "rgba(59, 130, 246, 0.14)",
    color: "var(--accent)",
    border: "rgba(59, 130, 246, 0.35)",
  },
  skipped: {
    label: "Skipped",
    bg: "rgba(148, 163, 184, 0.14)",
    color: "var(--text-secondary)",
    border: "var(--border)",
  },
  na: {
    label: "N/A",
    bg: "rgba(6, 182, 212, 0.14)",
    color: "var(--cyan)",
    border: "rgba(6, 182, 212, 0.35)",
  },
  pending: {
    label: "Pending",
    bg: "rgba(100, 116, 139, 0.14)",
    color: "var(--text-muted)",
    border: "var(--border)",
  },
};

export default function StatusBadge({ status }: { status: TestStatus }) {
  const cfg = CONFIG[status] ?? CONFIG.pending;
  return (
    <span
      className="badge"
      style={{
        background: cfg.bg,
        color: cfg.color,
        border: `1px solid ${cfg.border}`,
      }}
    >
      {cfg.label}
    </span>
  );
}
