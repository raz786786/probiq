import { useEffect, useId, useMemo, useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCopy,
  Clock,
  FolderOpen,
  Info,
  MinusCircle,
  Play,
  RotateCcw,
  ShieldAlert,
  XCircle,
} from "lucide-react";
import { EFFECT_META } from "../../data/modules";
import type { CatalogToolDef } from "../../data/toolkit/catalog";
import type { AppPreferences } from "../../i18n/translations";
import {
  isTauriRuntime,
  planToolkitTool,
  runToolkitTool,
  undoToolkitChange,
} from "../../services/backend";
import type { ToolPlan, ToolkitResult, ToolkitStatus } from "../../types/hardware";
import InteractiveMediaTool from "./InteractiveMediaTool";

const INTERACTIVE_IDS = new Set([
  "gradient_banding_test",
  "motion_ghosting_test",
  "speaker_sweep_test",
  "mouse_click_test",
  "gamepad_test",
  "pen_pressure_test",
]);

interface ToolRunnerProps {
  tool: CatalogToolDef;
  prefs: AppPreferences;
  presetParams?: Record<string, string>;
  onToast: (msg: string) => void;
  onExecuted?: (toolId: string) => void;
  onUndoSuccess?: () => void;
}

const STATUS_STYLE: Record<
  ToolkitStatus,
  { label: string; color: string; bg: string; Icon: typeof CheckCircle2 }
> = {
  pass: { label: "PASS", color: "var(--success)", bg: "rgba(25,214,124,0.14)", Icon: CheckCircle2 },
  warn: { label: "WARN", color: "var(--warning)", bg: "rgba(245,158,11,0.14)", Icon: AlertTriangle },
  fail: { label: "FAIL", color: "var(--danger)", bg: "rgba(239,68,68,0.14)", Icon: XCircle },
  info: { label: "INFO", color: "var(--accent)", bg: "var(--accent-glow)", Icon: Info },
  na: { label: "N/A", color: "var(--text-muted)", bg: "var(--bg-secondary)", Icon: MinusCircle },
};

function escapeCsvCell(val: string): string {
  const s = val.replace(/\r?\n/g, " ");
  return /[",]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export default function ToolRunner({
  tool,
  prefs,
  presetParams,
  onToast,
  onExecuted,
  onUndoSuccess,
}: ToolRunnerProps) {
  const headingId = useId();
  const [params, setParams] = useState<Record<string, string>>({});
  const [diskOptions, setDiskOptions] = useState<{ value: string; label: string }[]>([]);
  const [letterOptions, setLetterOptions] = useState<{ value: string; label: string }[]>([]);
  const [running, setRunning] = useState(false);
  const [liveStatus, setLiveStatus] = useState("");
  const [result, setResult] = useState<ToolkitResult | null>(null);
  const [changeConfirmOpen, setChangeConfirmOpen] = useState(false);
  const [erasePlan, setErasePlan] = useState<ToolPlan | null>(null);
  const [backupChecked, setBackupChecked] = useState(false);
  const [confirmInput, setConfirmInput] = useState("");
  const [undoBusy, setUndoBusy] = useState(false);

  const effectMeta = EFFECT_META[tool.effect];

  useEffect(() => {
    const defaults: Record<string, string> = {};
    for (const p of tool.params) {
      defaults[p.key] = presetParams?.[p.key] ?? p.default ?? "";
    }
    setParams(defaults);
    setResult(null);
    setChangeConfirmOpen(false);
    setErasePlan(null);
    setBackupChecked(false);
    setConfirmInput("");
    setLiveStatus("");
  }, [tool.id, presetParams]);

  const needsDiskList = useMemo(
    () => tool.params.some((p) => p.type === "disk_number"),
    [tool.params]
  );
  const needsPartLetters = useMemo(
    () => tool.params.some((p) => p.type === "drive_letter"),
    [tool.params]
  );

  useEffect(() => {
    let active = true;
    if (!isTauriRuntime()) return;
    if (needsDiskList) {
      runToolkitTool("disk_list", {}).then((res) => {
        if (!active || res.rows.length === 0) return;
        const opts = res.rows.map((r) => ({
          value: r[0] ?? "0",
          label: `Disk ${r[0] ?? "?"} — ${r[1] ?? "Drive"} (${r[2] ?? ""})`,
        }));
        setDiskOptions(opts);
      });
    }
    if (needsPartLetters) {
      runToolkitTool("part_list", {}).then((res) => {
        if (!active || res.rows.length === 0) return;
        const opts = res.rows
          .filter((r) => (r[2] ?? "").trim().length === 1)
          .map((r) => ({
            value: (r[2] ?? "").trim(),
            label: `${r[2]}:\\ (${r[4] || "Partition"} · ${r[3] || ""})`,
          }));
        setLetterOptions(opts);
      });
    }
    return () => {
      active = false;
    };
  }, [tool.id, needsDiskList, needsPartLetters]);

  const speak = (msg: string) => {
    if (!prefs.spokenProgress || typeof window === "undefined" || !("speechSynthesis" in window)) {
      return;
    }
    try {
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(new SpeechSynthesisUtterance(msg));
    } catch {
      // Ignore unavailable speech API
    }
  };

  const handleBrowseFolder = async (paramKey: string) => {
    if (!isTauriRuntime()) {
      onToast("Preview mode: paste a folder path directly or run inside the desktop app.");
      return;
    }
    try {
      const selected = await open({ directory: true, multiple: false });
      if (typeof selected === "string" && selected) {
        setParams((prev) => ({ ...prev, [paramKey]: selected }));
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : String(err));
    }
  };

  const executeTool = async (planToken?: string, confirmPhrase?: string) => {
    setRunning(true);
    setLiveStatus(`Running ${tool.name}...`);
    speak(`Running ${tool.name}`);
    try {
      const res = await runToolkitTool(tool.id, params, planToken, confirmPhrase);
      setResult(res);
      setLiveStatus(`Finished ${tool.name}: ${res.status}. ${res.summary}`);
      speak(`${tool.name} finished. ${res.summary}`);
      onExecuted?.(tool.id);
      setChangeConfirmOpen(false);
      setErasePlan(null);
      setBackupChecked(false);
      setConfirmInput("");
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      onToast(msg);
      setLiveStatus(`Failed ${tool.name}: ${msg}`);
    } finally {
      setRunning(false);
    }
  };

  const handlePrimaryClick = async () => {
    if (tool.effect === "read_only") {
      await executeTool();
      return;
    }
    if (tool.effect === "changes_settings") {
      setChangeConfirmOpen(true);
      return;
    }
    // erases_data: request plan & safety checks from Rust first
    setRunning(true);
    setLiveStatus(`Checking safety locks for ${tool.name}...`);
    try {
      const plan = await planToolkitTool(tool.id, params);
      setErasePlan(plan);
      setBackupChecked(false);
      setConfirmInput("");
      setLiveStatus(
        plan.blocked_reason
          ? `Blocked: ${plan.blocked_reason}`
          : `Ready to confirm: type ${plan.confirm_phrase}`
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : String(err));
    } finally {
      setRunning(false);
    }
  };

  const handleCopyCsv = async () => {
    if (!result || result.columns.length === 0) return;
    const lines = [
      result.columns.map(escapeCsvCell).join(","),
      ...result.rows.map((r) => r.map(escapeCsvCell).join(",")),
    ];
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      onToast("Copied table as CSV.");
    } catch {
      onToast("Clipboard write denied.");
    }
  };

  const handleUndo = async () => {
    if (!result?.undo_id) return;
    setUndoBusy(true);
    try {
      const msg = await undoToolkitChange(result.undo_id);
      onToast(msg);
      onUndoSuccess?.();
    } catch (err) {
      onToast(err instanceof Error ? err.message : String(err));
    } finally {
      setUndoBusy(false);
    }
  };

  const badgeStyle = result ? STATUS_STYLE[result.status] ?? STATUS_STYLE.info : null;

  return (
    <section aria-labelledby={headingId} className="space-y-4">
      <div className="sr-only" aria-live="polite">
        {liveStatus}
      </div>

      {INTERACTIVE_IDS.has(tool.id) && <InteractiveMediaTool toolId={tool.id} />}

      {/* Tool Header Card */}
      <div className="card p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1 max-w-2xl">
            <h2 id={headingId} className="text-lg font-extrabold tracking-tight">
              {tool.name}
            </h2>
            <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
              {tool.plain}
            </p>
            {prefs.detailLevel === "expert" && (
              <div className="text-xs font-mono-num" style={{ color: "var(--text-muted)" }}>
                Technical: <code>{tool.technical}</code> · id: <code>{tool.id}</code>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span
              className="badge"
              style={{
                background:
                  tool.effect === "erases_data"
                    ? "rgba(239,68,68,0.14)"
                    : tool.effect === "changes_settings"
                    ? "rgba(245,158,11,0.14)"
                    : "rgba(25,214,124,0.14)",
                color:
                  tool.effect === "erases_data"
                    ? "var(--danger)"
                    : tool.effect === "changes_settings"
                    ? "var(--warning)"
                    : "var(--success)",
                border: "1px solid var(--border)",
              }}
            >
              {effectMeta.icon} {effectMeta.label}
            </span>
            {tool.admin && (
              <span
                className="badge"
                style={{
                  background: "var(--bg-secondary)",
                  color: "var(--warning)",
                  border: "1px solid var(--border)",
                }}
              >
                Admin
              </span>
            )}
            <span
              className="badge"
              style={{
                background: "var(--bg-secondary)",
                color: "var(--text-secondary)",
                border: "1px solid var(--border)",
              }}
            >
              <Clock size={11} aria-hidden="true" /> ~{tool.est_seconds}s
            </span>
            <span
              className="badge"
              style={{
                background: "var(--bg-secondary)",
                color: "var(--text-muted)",
                border: "1px solid var(--border)",
              }}
            >
              {tool.os.join(" / ")}
            </span>
          </div>
        </div>

        {/* Dynamic Parameters Form */}
        {tool.params.length > 0 && (
          <div
            className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-3 border-t"
            style={{ borderColor: "var(--border)" }}
          >
            {tool.params.map((p) => {
              const inputId = `${tool.id}-${p.key}`;
              const val = params[p.key] ?? "";

              if (p.type === "choice") {
                return (
                  <div key={p.key} className="space-y-1">
                    <label htmlFor={inputId} className="block text-xs font-semibold">
                      {p.label} {p.required ? "*" : ""}
                    </label>
                    <select
                      id={inputId}
                      value={val}
                      onChange={(e) => setParams((prev) => ({ ...prev, [p.key]: e.target.value }))}
                      className="w-full px-3 py-2 rounded-lg text-sm"
                      style={{
                        background: "var(--input-bg, var(--bg-primary))",
                        border: "1px solid var(--border)",
                        color: "var(--text-primary)",
                      }}
                    >
                      {(p.choices ?? []).map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                );
              }

              if (p.type === "boolean") {
                return (
                  <div key={p.key} className="flex items-center gap-2.5 pt-4">
                    <input
                      id={inputId}
                      type="checkbox"
                      checked={val === "true"}
                      onChange={(e) =>
                        setParams((prev) => ({
                          ...prev,
                          [p.key]: e.target.checked ? "true" : "false",
                        }))
                      }
                    />
                    <label htmlFor={inputId} className="text-sm font-medium cursor-pointer">
                      {p.label}
                    </label>
                  </div>
                );
              }

              if (p.type === "disk_number" && diskOptions.length > 0) {
                return (
                  <div key={p.key} className="space-y-1">
                    <label htmlFor={inputId} className="block text-xs font-semibold">
                      {p.label} {p.required ? "*" : ""}
                    </label>
                    <select
                      id={inputId}
                      value={val}
                      onChange={(e) => setParams((prev) => ({ ...prev, [p.key]: e.target.value }))}
                      className="w-full px-3 py-2 rounded-lg text-sm"
                      style={{
                        background: "var(--input-bg, var(--bg-primary))",
                        border: "1px solid var(--border)",
                        color: "var(--text-primary)",
                      }}
                    >
                      {!val && <option value="">Select physical disk...</option>}
                      {diskOptions.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                );
              }

              if (p.type === "drive_letter" && letterOptions.length > 0) {
                return (
                  <div key={p.key} className="space-y-1">
                    <label htmlFor={inputId} className="block text-xs font-semibold">
                      {p.label} {p.required ? "*" : ""}
                    </label>
                    <select
                      id={inputId}
                      value={val}
                      onChange={(e) => setParams((prev) => ({ ...prev, [p.key]: e.target.value }))}
                      className="w-full px-3 py-2 rounded-lg text-sm"
                      style={{
                        background: "var(--input-bg, var(--bg-primary))",
                        border: "1px solid var(--border)",
                        color: "var(--text-primary)",
                      }}
                    >
                      {!val && <option value="">Select volume letter...</option>}
                      {letterOptions.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                );
              }

              if (p.type === "folder") {
                return (
                  <div key={p.key} className="space-y-1 md:col-span-2">
                    <label htmlFor={inputId} className="block text-xs font-semibold">
                      {p.label} {p.required ? "*" : ""}
                    </label>
                    <div className="flex gap-2">
                      <input
                        id={inputId}
                        type="text"
                        value={val}
                        onChange={(e) =>
                          setParams((prev) => ({ ...prev, [p.key]: e.target.value }))
                        }
                        placeholder="C:\Users\..."
                        className="flex-1 px-3 py-2 rounded-lg text-sm"
                        style={{
                          background: "var(--input-bg, var(--bg-primary))",
                          border: "1px solid var(--border)",
                          color: "var(--text-primary)",
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => handleBrowseFolder(p.key)}
                        className="btn-secondary text-xs shrink-0"
                      >
                        <FolderOpen size={14} aria-hidden="true" /> Browse
                      </button>
                    </div>
                  </div>
                );
              }

              return (
                <div key={p.key} className="space-y-1">
                  <label htmlFor={inputId} className="block text-xs font-semibold">
                    {p.label} {p.required ? "*" : ""}
                  </label>
                  <input
                    id={inputId}
                    type={p.type === "number" ? "number" : "text"}
                    value={val}
                    onChange={(e) => setParams((prev) => ({ ...prev, [p.key]: e.target.value }))}
                    placeholder={p.default ?? ""}
                    className="w-full px-3 py-2 rounded-lg text-sm"
                    style={{
                      background: "var(--input-bg, var(--bg-primary))",
                      border: "1px solid var(--border)",
                      color: "var(--text-primary)",
                    }}
                  />
                </div>
              );
            })}
          </div>
        )}

        {/* Primary Action Bar */}
        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            type="button"
            disabled={running}
            onClick={handlePrimaryClick}
            className="btn-primary text-sm"
          >
            <Play size={14} aria-hidden="true" />
            {running
              ? "Working..."
              : tool.effect === "erases_data"
              ? "Preview safety check..."
              : tool.effect === "changes_settings"
              ? "Review & apply"
              : "Run check"}
          </button>
          <span className="text-xs" style={{ color: "var(--text-muted)" }}>
            {effectMeta.rule}
          </span>
        </div>

        {/* Gate 2: changes_settings confirmation */}
        {changeConfirmOpen && tool.effect === "changes_settings" && (
          <div
            className="rounded-xl p-4 space-y-3"
            style={{
              background: "rgba(245,158,11,0.1)",
              border: "1px solid var(--warning)",
            }}
          >
            <div className="text-sm font-bold flex items-center gap-2">
              <AlertTriangle size={16} color="var(--warning)" aria-hidden="true" />
              Confirm settings change
            </div>
            <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
              Planned action: <strong>{tool.name}</strong> ({tool.technical}). Reversible changes
              are recorded in Undo history so you can revert them anytime.
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={running}
                onClick={() => executeTool()}
                className="btn-primary py-1.5 px-3 text-xs"
              >
                {running ? "Applying..." : "Apply change"}
              </button>
              <button
                type="button"
                onClick={() => setChangeConfirmOpen(false)}
                className="btn-secondary py-1.5 px-3 text-xs"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {/* Gate 3: erases_data plan + backup check + typed confirm */}
        {erasePlan && tool.effect === "erases_data" && (
          <div
            className="rounded-xl p-4 space-y-3"
            style={{
              background: "rgba(239,68,68,0.09)",
              border: "1px solid var(--danger)",
            }}
          >
            <div className="text-sm font-bold flex items-center gap-2">
              <ShieldAlert size={16} color="var(--danger)" aria-hidden="true" />
              {erasePlan.blocked_reason ? "Blocked by Probiq Safety Guard" : "Confirm destructive action"}
            </div>

            {erasePlan.blocked_reason ? (
              <p className="text-xs font-semibold" style={{ color: "var(--danger)" }}>
                {erasePlan.blocked_reason}
              </p>
            ) : (
              <>
                <ul className="list-disc pl-5 text-xs space-y-1" style={{ color: "var(--text-secondary)" }}>
                  {erasePlan.preview.map((line, i) => (
                    <li key={i}>{line}</li>
                  ))}
                </ul>

                <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={backupChecked}
                    onChange={(e) => setBackupChecked(e.target.checked)}
                  />
                  I have a verified backup of everything important on this target
                </label>

                <div className="space-y-1">
                  <label htmlFor={`${tool.id}-confirm-input`} className="block text-xs font-semibold">
                    Type exact confirmation text: <code>{erasePlan.confirm_phrase}</code>
                  </label>
                  <input
                    id={`${tool.id}-confirm-input`}
                    type="text"
                    value={confirmInput}
                    onChange={(e) => setConfirmInput(e.target.value)}
                    placeholder={erasePlan.confirm_phrase}
                    className="w-full max-w-sm px-3 py-2 rounded-lg text-sm font-mono-num"
                    style={{
                      background: "var(--input-bg, var(--bg-primary))",
                      border: "1px solid var(--border)",
                      color: "var(--text-primary)",
                    }}
                  />
                </div>
              </>
            )}

            <div className="flex flex-wrap gap-2">
              {!erasePlan.blocked_reason && (
                <button
                  type="button"
                  disabled={
                    running || !backupChecked || confirmInput !== erasePlan.confirm_phrase
                  }
                  onClick={() => executeTool(erasePlan.token, confirmInput)}
                  className="btn-primary py-1.5 px-3 text-xs"
                  style={{ background: "var(--danger)", color: "#ffffff" }}
                >
                  {running ? "Executing..." : "Confirm & Execute"}
                </button>
              )}
              <button
                type="button"
                onClick={() => setErasePlan(null)}
                className="btn-secondary py-1.5 px-3 text-xs"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Results Card */}
      {result && badgeStyle && (
        <div className="card p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span
                className="badge"
                style={{
                  background: badgeStyle.bg,
                  color: badgeStyle.color,
                  border: `1px solid ${badgeStyle.color}`,
                }}
              >
                <badgeStyle.Icon size={12} aria-hidden="true" />
                {badgeStyle.label}
              </span>
              <span className="font-bold text-sm">{result.summary}</span>
            </div>
            <div className="flex items-center gap-2 text-xs">
              <span style={{ color: "var(--text-muted)" }}>{result.duration_ms} ms</span>
              {result.columns.length > 0 && (
                <button
                  type="button"
                  onClick={handleCopyCsv}
                  className="btn-secondary py-1 px-2.5 text-xs"
                >
                  <ClipboardCopy size={12} aria-hidden="true" /> Copy CSV
                </button>
              )}
              {result.undo_id && (
                <button
                  type="button"
                  disabled={undoBusy}
                  onClick={handleUndo}
                  className="btn-secondary py-1 px-2.5 text-xs"
                >
                  <RotateCcw size={12} aria-hidden="true" />
                  {undoBusy ? "Undoing..." : "Undo this change"}
                </button>
              )}
            </div>
          </div>

          {result.explanation && (
            <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
              {result.explanation}
            </p>
          )}

          {result.columns.length > 0 && (
            <div className="overflow-x-auto rounded-xl border" style={{ borderColor: "var(--border)" }}>
              <table className="w-full text-left border-collapse text-xs">
                <caption className="sr-only">{tool.name} output table</caption>
                <thead>
                  <tr style={{ background: "var(--bg-elevated)" }}>
                    {result.columns.map((col, idx) => (
                      <th
                        key={idx}
                        scope="col"
                        className="px-3.5 py-2.5 font-bold border-b uppercase tracking-wider text-[10.5px]"
                        style={{ borderColor: "var(--border)", color: "var(--text-muted)" }}
                      >
                        {col}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {result.rows.length === 0 ? (
                    <tr>
                      <td
                        colSpan={result.columns.length}
                        className="px-3.5 py-4 text-center"
                        style={{ color: "var(--text-muted)" }}
                      >
                        No rows returned.
                      </td>
                    </tr>
                  ) : (
                    result.rows.map((row, rIdx) => (
                      <tr
                        key={rIdx}
                        className="border-t"
                        style={{
                          borderColor: "var(--border)",
                          background: rIdx % 2 === 1 ? "var(--chip-bg)" : "transparent",
                        }}
                      >
                        {row.map((cell, cIdx) => (
                          <td key={cIdx} className="px-3.5 py-2.5 font-mono-num align-top">
                            {cell}
                          </td>
                        ))}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}

          {result.raw && (
            <details open={prefs.detailLevel === "expert"} className="text-xs">
              <summary className="cursor-pointer font-semibold" style={{ color: "var(--text-muted)" }}>
                Raw diagnostic output
              </summary>
              <pre
                className="mt-2 p-3 rounded-lg overflow-x-auto whitespace-pre-wrap font-mono-num"
                style={{ background: "var(--bg-primary)", border: "1px solid var(--border)" }}
              >
                {result.raw}
              </pre>
            </details>
          )}
        </div>
      )}
    </section>
  );
}
