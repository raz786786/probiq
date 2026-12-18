import { useEffect, useState } from "react";
import { CheckCircle2, RefreshCw, RotateCcw } from "lucide-react";
import { listUndoLog, undoToolkitChange } from "../../services/backend";
import type { UndoEntry } from "../../types/hardware";

interface UndoHistoryProps {
  onToast?: (msg: string) => void;
  refreshSignal?: number;
}

export default function UndoHistory({ onToast, refreshSignal = 0 }: UndoHistoryProps) {
  const [entries, setEntries] = useState<UndoEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const list = await listUndoLog();
      setEntries(list);
    } catch (err) {
      onToast?.(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [refreshSignal]);

  const handleRevert = async (undoId: string) => {
    setBusyId(undoId);
    try {
      const msg = await undoToolkitChange(undoId);
      onToast?.(msg);
      await load();
    } catch (err) {
      onToast?.(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="text-xs" style={{ color: "var(--text-secondary)" }}>
          Reversible setting changes applied by Probiq are logged locally in{" "}
          <code>probiq_undo_log.json</code>.
        </div>
        <button
          type="button"
          onClick={load}
          disabled={loading}
          className="btn-secondary py-1 px-2.5 text-xs"
        >
          <RefreshCw size={13} aria-hidden="true" /> Refresh
        </button>
      </div>

      {entries.length === 0 ? (
        <div
          className="rounded-xl p-4 text-xs"
          style={{ background: "var(--bg-secondary)", border: "1px solid var(--border)", color: "var(--text-muted)" }}
        >
          No changes recorded yet. Applying any reversible tweak or setting records an entry here.
        </div>
      ) : (
        <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
          {entries.map((entry) => (
            <div
              key={entry.undo_id}
              className="rounded-xl p-3 flex flex-wrap items-center justify-between gap-3 text-xs"
              style={{ background: "var(--bg-secondary)", border: "1px solid var(--border)" }}
            >
              <div className="min-w-0 space-y-0.5">
                <div className="font-semibold flex items-center gap-2">
                  <span>{entry.description}</span>
                  <span
                    className="badge"
                    style={{
                      background: entry.reverted ? "var(--bg-card)" : "rgba(25,214,124,0.14)",
                      color: entry.reverted ? "var(--text-muted)" : "var(--success)",
                      border: "1px solid var(--border)",
                    }}
                  >
                    {entry.reverted ? "Reverted" : entry.kind}
                  </span>
                </div>
                <div style={{ color: "var(--text-muted)" }}>
                  {entry.tool_id} · {new Date(entry.created).toLocaleString()}
                </div>
              </div>

              {entry.reverted ? (
                <span className="inline-flex items-center gap-1 text-xs font-medium" style={{ color: "var(--text-muted)" }}>
                  <CheckCircle2 size={14} aria-hidden="true" /> Undone
                </span>
              ) : (
                <button
                  type="button"
                  disabled={busyId === entry.undo_id}
                  onClick={() => handleRevert(entry.undo_id)}
                  className="btn-secondary py-1 px-3 text-xs"
                >
                  <RotateCcw size={13} aria-hidden="true" />
                  {busyId === entry.undo_id ? "Reverting..." : "Undo change"}
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
