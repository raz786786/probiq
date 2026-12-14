import { useEffect, useState } from "react";
import { Copy, ExternalLink, ShieldCheck, Store } from "lucide-react";
import { getOemDiagnosticsGuide } from "../data/oemDiagnostics";
import { collectSystemIdentity } from "../services/backend";
import { lookupLiveWarranty } from "../services/warrantyApi";
import type { SystemIdentity } from "../types/hardware";
import Settings from "./Settings";

interface ShopHubProps {
  theme: "dark" | "light";
  onThemeChange: (t: "dark" | "light") => void;
  accentColor: string;
  onAccentChange: (c: string) => void;
  refreshIntervalMs: number;
  onRefreshIntervalChange: (ms: number) => void;
  onOpenShopMode: () => void;
  onToast: (msg: string) => void;
}

export default function ShopHub({
  theme,
  onThemeChange,
  accentColor,
  onAccentChange,
  refreshIntervalMs,
  onRefreshIntervalChange,
  onOpenShopMode,
  onToast,
}: ShopHubProps) {
  const [identity, setIdentity] = useState<SystemIdentity | null>(null);
  const [warrantyStatus, setWarrantyStatus] = useState<string>("Unverified");
  const [warrantyMsg, setWarrantyMsg] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    collectSystemIdentity().then(setIdentity).catch(() => {});
  }, []);

  const oem = getOemDiagnosticsGuide(identity?.manufacturer ?? "");

  const handleWarrantyCheck = async () => {
    setChecking(true);
    try {
      const res = await lookupLiveWarranty(
        identity?.manufacturer ?? "",
        identity?.serial_number ?? ""
      );
      setWarrantyStatus(res.status);
      setWarrantyMsg(res.message);
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="px-6 pt-6 max-w-4xl mx-auto grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="card p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-bold text-sm">
              <ShieldCheck size={17} color="var(--accent)" />
              Live Warranty Lookup
            </div>
            <span
              className="text-[11px] font-mono-num px-2 py-0.5 rounded"
              style={{
                background: "var(--chip-bg, var(--bg-hover))",
                border: "1px solid var(--border)",
              }}
            >
              {warrantyStatus}
            </span>
          </div>
          <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
            Dell live, HP code complete (not yet proven live), Lenovo link-only.
          </p>
          <div className="flex items-center justify-between gap-2 text-xs font-mono-num">
            <span className="truncate">SN: {identity?.serial_number || "Detecting..."}</span>
            {identity?.serial_number && (
              <button
                type="button"
                className="btn-secondary py-1 px-2 text-[11px]"
                onClick={() => {
                  navigator.clipboard?.writeText(identity.serial_number ?? "");
                  onToast("Serial copied for warranty check.");
                }}
              >
                <Copy size={11} /> Copy
              </button>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className="btn-primary text-xs"
              onClick={handleWarrantyCheck}
              disabled={checking}
            >
              {checking ? "Checking..." : "Check warranty"}
            </button>
            <a
              href={oem.supportUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-secondary text-xs"
            >
              OEM Portal <ExternalLink size={12} />
            </a>
          </div>
          {warrantyMsg && (
            <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
              {warrantyMsg}
            </p>
          )}
        </div>

        <div className="card p-5 space-y-3 flex flex-col justify-between">
          <div className="space-y-2">
            <div className="flex items-center gap-2 font-bold text-sm">
              <Store size={17} color="var(--accent)" />
              Counter Shop Mode &amp; Exports
            </div>
            <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
              5-minute counter inspection with 15 deal-breakers, USD / PKR repair price deductions, WhatsApp counter-offer copy, and CSV / HTML / JSON exports.
            </p>
          </div>
          <div>
            <button
              type="button"
              className="btn-secondary text-xs"
              onClick={onOpenShopMode}
            >
              Open Hardware Lab &amp; Shop Mode
            </button>
          </div>
        </div>
      </div>

      <Settings
        theme={theme}
        onThemeChange={onThemeChange}
        accentColor={accentColor}
        onAccentChange={onAccentChange}
        refreshIntervalMs={refreshIntervalMs}
        onRefreshIntervalChange={onRefreshIntervalChange}
      />
    </div>
  );
}
