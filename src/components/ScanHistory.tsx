import { useEffect, useState } from "react";
import { History, Lock, RefreshCw } from "lucide-react";
import { formatAppDate, formatTemp, type AppPreferences } from "../i18n/translations";
import {
  collectSystemIdentity,
  compareScans,
  listScanHistory,
  migrateLegacyHistory,
} from "../services/backend";
import type { ScanDeltaSummary, ScanHistoryEntry } from "../types/hardware";

export default function ScanHistory({
  prefs,
  onRetestSameProfile,
}: {
  prefs: AppPreferences;
  onRetestSameProfile?: (profileName: string) => void;
}) {
  const [fingerprint, setFingerprint] = useState("");
  const [entries, setEntries] = useState<ScanHistoryEntry[]>([]);
  const [delta, setDelta] = useState<ScanDeltaSummary | null>(null);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const id = await collectSystemIdentity().catch(() => null);
      const fp = id ? `${id.manufacturer}-${id.model}-${id.serial_number || id.host_name}` : "LOCAL-DEVICE";
      setFingerprint(fp);

      // Migrate v2.2.2+ localStorage history non-destructively once
      try {
        const legacyRaw = localStorage.getItem("probiq_lab_history_v1");
        if (legacyRaw && !localStorage.getItem("probiq_sqlcipher_migrated_v250")) {
          const parsed = JSON.parse(legacyRaw);
          if (Array.isArray(parsed) && parsed.length > 0) {
            await migrateLegacyHistory(fp, parsed);
            localStorage.setItem("probiq_sqlcipher_migrated_v250", "1");
          }
        }
      } catch {
        // Ignore non-critical migration error
      }

      const list = await listScanHistory(fp).catch(() => []);
      setEntries(list);
      if (list.length >= 2) {
        const d = await compareScans(list[0], list[1]).catch(() => null);
        setDelta(d);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  return (
    <div className="card p-5 space-y-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-bold text-sm">
          <History size={16} color="var(--accent)" />
          <span>Encrypted Per-Device Scan Timeline ({entries.length})</span>
          <span className="inline-flex items-center gap-1 text-[10px] font-mono-num px-2 py-0.5 rounded" style={{ background: "var(--bg-secondary)", color: "var(--text-muted)" }}>
            <Lock size={10} /> AES-256 Keyring Encrypted
          </span>
        </div>
        <div className="flex gap-2">
          {entries[0] && onRetestSameProfile && (
            <button
              type="button"
              className="btn-primary py-1 px-2.5 text-xs"
              onClick={() => onRetestSameProfile(entries[0].profile_name)}
            >
              Retest with same profile
            </button>
          )}
          <button type="button" className="btn-secondary py-1 px-2.5 text-xs" onClick={load} disabled={loading}>
            <RefreshCw size={12} className={loading ? "animate-spin" : ""} /> Refresh
          </button>
        </div>
      </div>

      <div className="font-mono-num" style={{ color: "var(--text-muted)" }}>
        Hardware Fingerprint: {fingerprint || "Detecting..."} (stored locally only — never uploaded)
      </div>

      {delta && (
        <div
          className="p-3 rounded-lg font-mono-num space-y-1"
          style={{ background: "var(--bg-secondary)", border: "1px solid var(--border)" }}
        >
          <div className="font-bold">What Changed Since Previous Scan:</div>
          <div>{delta.profile_note}</div>
          <div>
            Pass delta: {delta.passed_delta >= 0 ? `+${delta.passed_delta}` : delta.passed_delta} · Warning delta:{" "}
            {delta.warning_delta >= 0 ? `+${delta.warning_delta}` : delta.warning_delta} · Fail delta:{" "}
            {delta.fail_delta >= 0 ? `+${delta.fail_delta}` : delta.fail_delta}
          </div>
        </div>
      )}

      {entries.length === 0 ? (
        <p style={{ color: "var(--text-secondary)" }}>
          No encrypted scan records yet for this fingerprint. Complete a diagnostic run or import legacy history automatically.
        </p>
      ) : (
        <div className="space-y-1.5 font-mono-num">
          {entries.slice(0, 12).map((e) => (
            <div
              key={e.id}
              className="p-2.5 rounded-lg flex flex-wrap items-center justify-between gap-2"
              style={{ background: "var(--bg-secondary)", border: "1px solid var(--border)" }}
            >
              <span>
                {formatAppDate(e.timestamp, prefs.dateFormat)} — <strong>{e.profile_name}</strong> ({e.profile_version})
              </span>
              <span>
                {e.passed}P · {e.warning}W · {e.fail}F
                {e.battery_health_pct != null ? ` · Bat ${e.battery_health_pct.toFixed(0)}%` : ""}
                {e.max_temp_c != null ? ` · Max ${formatTemp(e.max_temp_c, prefs.tempUnit)}` : ""}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
