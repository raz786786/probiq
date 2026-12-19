import { useState } from "react";
import { Contrast, Globe, KeyRound, Moon, Palette, RefreshCw, Sun, Type, Volume2 } from "lucide-react";
import {
  LANGUAGES,
  REGIONS,
  isRtlLanguage,
  t,
  type AppLanguage,
  type AppPreferences,
  type DateFormatOption,
  type DetailLevel,
  type TempUnit,
  type TextSizeOption,
  type ThemeMode,
} from "../i18n/translations";
import type { RepairCurrency } from "../data/plainEnglishGuides";
import { isTauriRuntime } from "../services/backend";
import {
  loadWarrantyApiKeys,
  saveWarrantyApiKeys,
  testHpWarrantyConnection,
  type WarrantyApiKeys,
} from "../services/warrantyApi";
import AdminBanner from "./toolkit/AdminBanner";
import UndoHistory from "./toolkit/UndoHistory";

interface SettingsProps {
  theme: ThemeMode;
  onThemeChange: (t: ThemeMode) => void;
  accentColor: string;
  onAccentChange: (c: string) => void;
  refreshIntervalMs: number;
  onRefreshIntervalChange: (ms: number) => void;
  prefs: AppPreferences;
  onPrefsChange: (next: AppPreferences) => void;
  onToast?: (msg: string) => void;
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
  prefs,
  onPrefsChange,
  onToast,
}: SettingsProps) {
  const [warrantyKeys, setWarrantyKeys] = useState<WarrantyApiKeys>(() => loadWarrantyApiKeys());
  const [savedKeysMsg, setSavedKeysMsg] = useState<string | null>(null);
  const [hpTestMsg, setHpTestMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [testingHp, setTestingHp] = useState(false);

  return (
    <div className="p-6 max-w-4xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">{t(prefs.language, "settings.title")}</h1>
        <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
          Language, region, units, appearance, telemetry polling, and warranty keys
        </p>
      </div>

      {/* Language, Region, Temperature & Currency */}
      <div className="card p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Globe size={18} color="var(--accent)" />
          <div>
            <h2 className="font-semibold text-base">International, Language &amp; Units</h2>
            <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
              Applies across every screen — Urdu and Arabic switch layout to RTL automatically
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
          <div>
            <label className="block font-semibold mb-1" style={{ color: "var(--text-muted)" }}>
              {t(prefs.language, "settings.language")}
            </label>
            <select
              value={prefs.language}
              onChange={(e) => onPrefsChange({ ...prefs, language: e.target.value as AppLanguage })}
              className="w-full px-3 py-2 rounded-lg outline-none"
              style={{ background: "var(--input-bg, var(--bg-primary))", border: "1px solid var(--border)", color: "var(--text-primary)" }}
            >
              {LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.label} — {l.nativeLabel}{l.rtl ? " (RTL)" : ""}
                </option>
              ))}
            </select>
            {isRtlLanguage(prefs.language) && (
              <div className="text-[11px] mt-1 font-semibold" style={{ color: "var(--accent)" }}>
                RTL layout active
              </div>
            )}
          </div>

          <div>
            <label className="block font-semibold mb-1" style={{ color: "var(--text-muted)" }}>
              {t(prefs.language, "settings.region")}
            </label>
            <select
              value={prefs.region}
              onChange={(e) => onPrefsChange({ ...prefs, region: e.target.value })}
              className="w-full px-3 py-2 rounded-lg outline-none"
              style={{ background: "var(--input-bg, var(--bg-primary))", border: "1px solid var(--border)", color: "var(--text-primary)" }}
            >
              {REGIONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block font-semibold mb-1" style={{ color: "var(--text-muted)" }}>
              Date format
            </label>
            <select
              value={prefs.dateFormat}
              onChange={(e) => onPrefsChange({ ...prefs, dateFormat: e.target.value as DateFormatOption })}
              className="w-full px-3 py-2 rounded-lg outline-none"
              style={{ background: "var(--input-bg, var(--bg-primary))", border: "1px solid var(--border)", color: "var(--text-primary)" }}
            >
              <option value="DD/MM/YYYY">DD/MM/YYYY</option>
              <option value="MM/DD/YYYY">MM/DD/YYYY</option>
              <option value="YYYY-MM-DD">YYYY-MM-DD</option>
            </select>
          </div>

          <div>
            <label className="block font-semibold mb-1" style={{ color: "var(--text-muted)" }}>
              {t(prefs.language, "settings.tempUnit")}
            </label>
            <div className="flex gap-2">
              {(["C", "F"] as TempUnit[]).map((u) => (
                <button
                  key={u}
                  type="button"
                  onClick={() => onPrefsChange({ ...prefs, tempUnit: u })}
                  className={prefs.tempUnit === u ? "btn-primary py-1.5 px-3 text-xs flex-1" : "btn-secondary py-1.5 px-3 text-xs flex-1"}
                >
                  °{u}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block font-semibold mb-1" style={{ color: "var(--text-muted)" }}>
              {t(prefs.language, "settings.currency")}
            </label>
            <select
              value={prefs.currency}
              onChange={(e) => onPrefsChange({ ...prefs, currency: e.target.value as RepairCurrency })}
              className="w-full px-3 py-2 rounded-lg outline-none"
              style={{ background: "var(--input-bg, var(--bg-primary))", border: "1px solid var(--border)", color: "var(--text-primary)" }}
            >
              <option value="USD">USD ($) — US est.</option>
              <option value="PKR">PKR (Rs) — PK est.</option>
              <option value="EUR">EUR (€) — EU est.</option>
              <option value="GBP">GBP (£) — UK est.</option>
              <option value="AED">AED — UAE est.</option>
              <option value="INR">INR (₹) — IN est.</option>
            </select>
          </div>
        </div>
      </div>

      <div className="card p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-semibold text-base">Theme Mode</h2>
            <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
              Instant CSS-variable switching with high-contrast accessibility support
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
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
            <button
              className={theme === "high-contrast" ? "btn-primary" : "btn-secondary"}
              onClick={() => onThemeChange("high-contrast")}
            >
              <Contrast size={14} /> High contrast
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-3 border-t text-xs" style={{ borderColor: "var(--border)" }}>
          <div>
            <label className="font-semibold mb-1.5 flex items-center gap-1.5" style={{ color: "var(--text-muted)" }}>
              <Type size={13} /> Text size
            </label>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: "normal" as TextSizeOption, label: "16px Default" },
                  { id: "large" as TextSizeOption, label: "18px Large" },
                  { id: "xlarge" as TextSizeOption, label: "20px X-Large" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onPrefsChange({ ...prefs, textSize: opt.id })}
                  className={`px-2.5 py-1.5 rounded-lg border font-medium ${prefs.textSize === opt.id ? "btn-primary" : "btn-secondary"}`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block font-semibold mb-1.5" style={{ color: "var(--text-muted)" }}>
              Detail level
            </label>
            <div className="flex gap-1.5">
              {(
                [
                  { id: "simple" as DetailLevel, label: "Simple (plain words)" },
                  { id: "expert" as DetailLevel, label: "Expert (raw codes)" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onPrefsChange({ ...prefs, detailLevel: opt.id })}
                  className={`px-2.5 py-1.5 rounded-lg border font-medium ${prefs.detailLevel === opt.id ? "btn-primary" : "btn-secondary"}`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="font-semibold mb-1.5 flex items-center gap-1.5" style={{ color: "var(--text-muted)" }}>
              <Volume2 size={13} /> Spoken progress
            </label>
            <button
              type="button"
              role="switch"
              aria-checked={prefs.spokenProgress}
              onClick={() => onPrefsChange({ ...prefs, spokenProgress: !prefs.spokenProgress })}
              className={`px-3 py-1.5 rounded-lg border font-medium ${prefs.spokenProgress ? "btn-primary" : "btn-secondary"}`}
            >
              {prefs.spokenProgress ? "On — reads test milestones" : "Off — silent"}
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

      <div className="card p-6 space-y-3">
        <h2 className="font-semibold text-base">Administrator Privileges</h2>
        <AdminBanner onToast={onToast} />
      </div>

      <div className="card p-6 space-y-3">
        <h2 className="font-semibold text-base">Undo History (Reversible Changes)</h2>
        <UndoHistory onToast={onToast} />
      </div>

      <div className="card p-6 space-y-2 text-sm">
        <h2 className="font-semibold text-base">Runtime Information</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 text-xs" style={{ color: "var(--text-secondary)" }}>
          <div>
            <strong>Application:</strong> Probiq v4.0.0 — Universal Laptop Toolkit (Rust + Tauri v2)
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
