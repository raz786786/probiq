import { useState } from "react";
import { KeyRound, Moon, Palette, RefreshCw, Sun } from "lucide-react";
import { isTauriRuntime } from "../services/backend";
import {
  loadWarrantyApiKeys,
  saveWarrantyApiKeys,
  testHpWarrantyConnection,
  type WarrantyApiKeys,
} from "../services/warrantyApi";

interface SettingsProps {
  theme: "dark" | "light";
  onThemeChange: (t: "dark" | "light") => void;
  accentColor: string;
  onAccentChange: (c: string) => void;
  refreshIntervalMs: number;
  onRefreshIntervalChange: (ms: number) => void;
}

const ACCENTS = [
  { name: "Probiq Green", value: "#19d67c" },
  { name: "Cobalt Blue", value: "#3b82f6" },
  { name: "Emerald", value: "#10b981" },
  { name: "Violet", value: "#8b5cf6" },
  { name: "Cyan", value: "#06b6d4" },
  { name: "Amber", value: "#f59e0b" },
];

export default function Settings({
  theme,
  onThemeChange,
  accentColor,
  onAccentChange,
  refreshIntervalMs,
  onRefreshIntervalChange,
}: SettingsProps) {
  const [warrantyKeys, setWarrantyKeys] = useState<WarrantyApiKeys>(() => loadWarrantyApiKeys());
  const [savedKeysMsg, setSavedKeysMsg] = useState<string | null>(null);
  const [hpTestMsg, setHpTestMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [testingHp, setTestingHp] = useState(false);

  return (
    <div className="p-6 max-w-4xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Settings</h1>
        <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
          Appearance, telemetry polling, and runtime environment
        </p>
      </div>

      <div className="card p-6 space-y-5">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-semibold text-base">Theme Mode</h2>
            <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
              Instant CSS-variable switching with zero UI freeze
            </p>
          </div>
          <div className="flex gap-2">
            <button
              className={theme === "dark" ? "btn-primary" : "btn-secondary"}
              onClick={() => onThemeChange("dark")}
            >
              <Moon size={14} /> Dark black
            </button>
            <button
              className={theme === "light" ? "btn-primary" : "btn-secondary"}
              onClick={() => onThemeChange("light")}
            >
              <Sun size={14} /> Light white
            </button>
          </div>
        </div>

        <hr style={{ borderColor: "var(--border)" }} />

        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <Palette size={17} color="var(--accent)" />
            <div>
              <h2 className="font-semibold text-base">Accent Color</h2>
              <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                Applies across buttons, highlights, and charts
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2.5">
            {ACCENTS.map((a) => (
              <button
                key={a.value}
                title={a.name}
                onClick={() => onAccentChange(a.value)}
                className="w-8 h-8 rounded-full cursor-pointer transition-transform hover:scale-110"
                style={{
                  background: a.value,
                  border:
                    accentColor === a.value
                      ? "3px solid var(--text-primary)"
                      : "2px solid transparent",
                }}
              />
            ))}
          </div>
        </div>

        <hr style={{ borderColor: "var(--border)" }} />

        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <RefreshCw size={17} color="var(--accent)" />
            <div>
              <h2 className="font-semibold text-base">Live Telemetry Interval</h2>
              <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                How often the Dashboard polls Rust system sensors
              </p>
            </div>
          </div>
          <div className="flex gap-2">
            {[1000, 1500, 3000, 5000].map((ms) => (
              <button
                key={ms}
                className={refreshIntervalMs === ms ? "btn-primary" : "btn-secondary"}
                onClick={() => onRefreshIntervalChange(ms)}
              >
                {(ms / 1000).toFixed(1)}s
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="card p-6 space-y-3">
        <div className="flex items-center gap-2">
          <KeyRound size={17} color="var(--accent)" />
          <div>
            <h2 className="font-semibold text-base">Shop-Owned Live Warranty API Keys (Optional)</h2>
            <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
              Stored locally in this browser profile only — never bundled in binaries or written into exported reports. Add your own Dell TechDirect / HP Developer keys for live ship-date &amp; warranty checks in Shop Mode.
            </p>
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
          <input
            type="text"
            value={warrantyKeys.dellClientId}
            onChange={(e) => setWarrantyKeys((p) => ({ ...p, dellClientId: e.target.value }))}
            placeholder="Dell TechDirect Client ID (optional)"
            className="px-3 py-1.5 rounded-lg outline-none"
            style={{ background: "var(--bg-primary)", border: "1px solid var(--border)", color: "var(--text-primary)" }}
          />
          <input
            type="password"
            value={warrantyKeys.dellClientSecret}
            onChange={(e) => setWarrantyKeys((p) => ({ ...p, dellClientSecret: e.target.value }))}
            placeholder="Dell TechDirect Client Secret"
            className="px-3 py-1.5 rounded-lg outline-none"
            style={{ background: "var(--bg-primary)", border: "1px solid var(--border)", color: "var(--text-primary)" }}
          />
          <input
            type="text"
            value={warrantyKeys.hpApiKey}
            onChange={(e) => setWarrantyKeys((p) => ({ ...p, hpApiKey: e.target.value }))}
            placeholder="HP Warranty API Key (optional)"
            className="px-3 py-1.5 rounded-lg outline-none"
            style={{ background: "var(--bg-primary)", border: "1px solid var(--border)", color: "var(--text-primary)" }}
          />
          <input
            type="password"
            value={warrantyKeys.hpApiSecret}
            onChange={(e) => setWarrantyKeys((p) => ({ ...p, hpApiSecret: e.target.value }))}
            placeholder="HP Warranty API Secret"
            className="px-3 py-1.5 rounded-lg outline-none"
            style={{ background: "var(--bg-primary)", border: "1px solid var(--border)", color: "var(--text-primary)" }}
          />
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            className="btn-primary py-1.5 px-3 text-xs"
            onClick={() => {
              saveWarrantyApiKeys(warrantyKeys);
              setSavedKeysMsg("Shop warranty API keys saved locally.");
            }}
          >
            Save Warranty Keys Locally
          </button>
          <button
            type="button"
            className="btn-secondary py-1.5 px-3 text-xs"
            disabled={testingHp}
            onClick={async () => {
              setTestingHp(true);
              const res = await testHpWarrantyConnection(
                warrantyKeys.hpApiKey,
                warrantyKeys.hpApiSecret
              );
              setHpTestMsg({ ok: res.ok, text: res.message });
              setTestingHp(false);
            }}
          >
            {testingHp ? "Testing HP..." : "Test HP connection"}
          </button>
          {savedKeysMsg && <span className="text-xs" style={{ color: "var(--green)" }}>{savedKeysMsg}</span>}
          {hpTestMsg && (
            <span className="text-xs" style={{ color: hpTestMsg.ok ? "var(--green)" : "var(--red)" }}>
              {hpTestMsg.text}
            </span>
          )}
        </div>
        <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>
          HP warranty client code is complete (canned JSON unit test passes), not yet proven against a live shop HP API key — use &ldquo;Test HP connection&rdquo; above once configured.
        </p>
      </div>

      <div className="card p-6 space-y-2 text-sm">
        <h2 className="font-semibold text-base">Runtime Information</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 text-xs" style={{ color: "var(--text-secondary)" }}>
          <div>
            <strong>Application:</strong> Probiq v2.3.0 — Know what&apos;s inside (Rust + Tauri v2)
          </div>
          <div>
            <strong>Backend Mode:</strong>{" "}
            {isTauriRuntime() ? "Native Rust Backend Connected" : "Browser Preview Fallback"}
          </div>
          <div>
            <strong>Supported Platforms:</strong> Windows, Linux, macOS
          </div>
          <div>
            <strong>User Agent Platform:</strong> {navigator.platform}
          </div>
        </div>
      </div>
    </div>
  );
}
