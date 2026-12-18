import { useEffect, useState } from "react";
import { ShieldAlert, ShieldCheck } from "lucide-react";
import { getElevationStatus, isTauriRuntime, relaunchAsAdmin } from "../../services/backend";
import type { ElevationStatus } from "../../types/hardware";

interface AdminBannerProps {
  compact?: boolean;
  onToast?: (msg: string) => void;
}

export default function AdminBanner({ compact = false, onToast }: AdminBannerProps) {
  const [status, setStatus] = useState<ElevationStatus | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    getElevationStatus()
      .then((res) => {
        if (active) setStatus(res);
      })
      .catch(() => {
        // Ignore status lookup failures
      });
    return () => {
      active = false;
    };
  }, []);

  if (!status || status.os !== "windows") return null;

  if (status.elevated) {
    if (compact) return null;
    return (
      <div
        className="rounded-xl px-4 py-2.5 flex items-center gap-2.5 text-xs"
        style={{
          background: "rgba(25, 214, 124, 0.1)",
          border: "1px solid var(--success)",
          color: "var(--text-primary)",
        }}
      >
        <ShieldCheck size={16} color="var(--success)" aria-hidden="true" />
        <span className="font-semibold">Administrator active:</span>
        <span>{status.note}</span>
      </div>
    );
  }

  const handleElevate = async () => {
    if (!isTauriRuntime()) {
      onToast?.("Preview mode: open the desktop app to restart as Administrator.");
      return;
    }
    setBusy(true);
    try {
      const msg = await relaunchAsAdmin();
      onToast?.(msg);
    } catch (err) {
      onToast?.(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
      style={{
        background: "rgba(245, 158, 11, 0.12)",
        border: "1px solid var(--warning)",
        color: "var(--text-primary)",
      }}
    >
      <div className="flex items-center gap-2.5">
        <ShieldAlert size={16} color="var(--warning)" aria-hidden="true" />
        <div>
          <span className="font-bold">Standard user mode</span>{" "}
          <span style={{ color: "var(--text-secondary)" }}>
            — Tools marked <strong>Admin</strong> (such as partition edits, SFC, and HKLM privacy tweaks) need Administrator privileges.
          </span>
        </div>
      </div>
      <button
        type="button"
        disabled={busy}
        onClick={handleElevate}
        className="btn-secondary py-1.5 px-3 text-xs shrink-0"
      >
        <ShieldCheck size={14} aria-hidden="true" />
        {busy ? "Opening UAC prompt..." : "Restart as administrator"}
      </button>
    </div>
  );
}
