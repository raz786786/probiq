import { Moon, Palette, RefreshCw, Sun } from "lucide-react";
import { isTauriRuntime } from "../services/backend";

interface SettingsProps {
  theme: "dark" | "light";
  onThemeChange: (t: "dark" | "light") => void;
  accentColor: string;
  onAccentChange: (c: string) => void;
  refreshIntervalMs: number;
  onRefreshIntervalChange: (ms: number) => void;
}

const ACCENTS = [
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
              <Moon size={14} /> Dark
            </button>
            <button
              className={theme === "light" ? "btn-primary" : "btn-secondary"}
              onClick={() => onThemeChange("light")}
            >
              <Sun size={14} /> Light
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

      <div className="card p-6 space-y-2 text-sm">
        <h2 className="font-semibold text-base">Runtime Information</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 text-xs" style={{ color: "var(--text-secondary)" }}>
          <div>
            <strong>Application:</strong> Probiq v2.0.0 — Know what&apos;s inside (Rust + Tauri v2)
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
