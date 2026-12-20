import { useState } from "react";
import { Contrast, Globe, KeyRound, Moon, Palette, RefreshCw, Shield, Sun, Type, Volume2 } from "lucide-react";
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

type SettingsCategory = "all" | "appearance" | "language" | "warranty" | "admin";

const SETTINGS_CATEGORIES: { id: SettingsCategory; label: string }[] = [
  { id: "all", label: "All settings" },
  { id: "appearance", label: "Appearance" },
  { id: "language", label: "Language & Units" },
  { id: "warranty", label: "Warranty & Polling" },
  { id: "admin", label: "Admin & Undo" },
];

const ACCENTS = [
  { name: "Sapphire Blue", value: "#3b82f6" },
  { name: "Electric Indigo", value: "#6366f1" },
  { name: "Cyan Teal", value: "#06b6d4" },
  { name: "Emerald Green", value: "#10b981" },
  { name: "Rose Pink", value: "#ec4899" },
  { name: "Amber Gold", value: "#f59e0b" },
];

const THEME_OPTIONS: {
  id: ThemeMode;
  label: string;
  desc: string;
  bg: string;
  card: string;
  line: string;
  Icon: typeof Moon;
}[] = [
  { id: "dark", label: "Midnight Sapphire", desc: "Rich indigo-slate dark", bg: "#0b1020", card: "#162038", line: "#3b82f6", Icon: Moon },
  { id: "light", label: "Clean Pearl", desc: "Crisp sunlit surfaces", bg: "#eef2f8", card: "#ffffff", line: "#2563eb", Icon: Sun },
  { id: "high-contrast", label: "High contrast", desc: "WCAG AAA clarity", bg: "#000000", card: "#0a0a0a", line: "#ffeb3b", Icon: Contrast },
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
  const [category, setCategory] = useState<SettingsCategory>("all");
  const [warrantyKeys, setWarrantyKeys] = useState<WarrantyApiKeys>(() => loadWarrantyApiKeys());
  const [savedKeysMsg, setSavedKeysMsg] = useState<string | null>(null);
  const [hpTestMsg, setHpTestMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [testingHp, setTestingHp] = useState(false);

  const show = (cat: Exclude<SettingsCategory, "all">) => category === "all" || category === cat;

  return (
    <div className="p-5 sm:p-7 max-w-5xl mx-auto space-y-5">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight">{t(prefs.language, "settings.title")}</h1>
        <p className="text-sm mt-1" style={{ color: "var(--text-secondary)" }}>
          Language, region, units, appearance, telemetry polling, warranty keys, and undo history.
        </p>
      </div>

      {/* Category Filter Pills */}
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Settings categories">
        {SETTINGS_CATEGORIES.map((cat) => {
          const active = category === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setCategory(cat.id)}
              className={`pill-tab text-xs ${active ? "pill-tab-active" : ""}`}
            >
              {cat.label}
            </button>
          );
        })}
      </div>

      {/* Appearance */}
      {show("appearance") && (
        <div className="card p-5 sm:p-6 space-y-5">
          <div>
            <h2 className="font-bold text-base">Appearance &amp; Accessibility</h2>
            <p className="text-xs mt-0.5" style={{ color: "var(--text-secondary)" }}>
              Instant theme switching with text sizing, reading detail level, and optional spoken progress.
            </p>
          </div>

          {/* Visual Theme Preview Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {THEME_OPTIONS.map(({ id, label, desc, bg, card, line, Icon }) => {
              const active = theme === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onThemeChange(id)}
                  className="p-3 rounded-xl text-left cursor-pointer space-y-2.5"
                  style={{
                    background: active ? "var(--accent-soft)" : "var(--bg-elevated)",
                    border: active ? "2px solid var(--accent)" : "1px solid var(--border)",
                  }}
                >
                  <div
                    className="h-12 rounded-lg p-2 flex flex-col justify-between border"
                    style={{ background: bg, borderColor: "rgba(148,163,184,0.22)" }}
                  >
                    <div className="h-2 w-10 rounded-full" style={{ background: line }} />
                    <div className="flex gap-1.5">
                      <div className="h-3.5 flex-1 rounded" style={{ background: card }} />
                      <div className="h-3.5 w-8 rounded" style={{ background: card }} />
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-bold flex items-center gap-1.5">
                        <Icon size={13} aria-hidden="true" /> {label}
                      </div>
                      <div className="text-[11px]" style={{ color: "var(--text-muted)" }}>{desc}</div>
                    </div>
                    {active && (
                      <span
                        className="text-[10px] font-bold px-2 py-0.5 rounded-full"
                        style={{ background: "var(--accent)", color: "var(--accent-fg)" }}
                      >
                        On
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-4 border-t text-xs" style={{ borderColor: "var(--border)" }}>
            <div className="space-y-1.5">
              <label className="font-semibold flex items-center gap-1.5" style={{ color: "var(--text-muted)" }}>
                <Type size={13} aria-hidden="true" /> Text size
              </label>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: "normal" as TextSizeOption, label: "16px" },
                    { id: "large" as TextSizeOption, label: "18px" },
                    { id: "xlarge" as TextSizeOption, label: "20px" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onPrefsChange({ ...prefs, textSize: opt.id })}
                    className={`pill-tab text-xs ${prefs.textSize === opt.id ? "pill-tab-active" : ""}`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block font-semibold" style={{ color: "var(--text-muted)" }}>
                Detail level
              </label>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: "simple" as DetailLevel, label: "Simple" },
                    { id: "expert" as DetailLevel, label: "Expert" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onPrefsChange({ ...prefs, detailLevel: opt.id })}
                    className={`pill-tab text-xs ${prefs.detailLevel === opt.id ? "pill-tab-active" : ""}`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="font-semibold flex items-center gap-1.5" style={{ color: "var(--text-muted)" }}>
                <Volume2 size={13} aria-hidden="true" /> Spoken progress
              </label>
              <button
                type="button"
                role="switch"
                aria-checked={prefs.spokenProgress}
                onClick={() => onPrefsChange({ ...prefs, spokenProgress: !prefs.spokenProgress })}
                className={prefs.spokenProgress ? "btn-primary py-1.5 px-3 text-xs" : "btn-secondary py-1.5 px-3 text-xs"}
              >
                {prefs.spokenProgress ? "On — reads milestones" : "Off — silent"}
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-4 border-t" style={{ borderColor: "var(--border)" }}>
            <div className="flex items-center gap-2.5">
              <Palette size={17} color="var(--accent)" aria-hidden="true" />
              <div>
                <div className="font-semibold text-sm">Accent Color</div>
                <div className="text-xs" style={{ color: "var(--text-secondary)" }}>
                  Applies across buttons, highlights, active tabs, and charts
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2.5">
              {ACCENTS.map((a) => (
                <button
                  key={a.value}
                  type="button"
                  title={a.name}
                  aria-label={a.name}
                  onClick={() => onAccentChange(a.value)}
                  className="w-8 h-8 rounded-full cursor-pointer transition-transform hover:scale-110"
                  style={{
                    background: a.value,
                    border:
                      accentColor === a.value
                        ? "3px solid var(--text-primary)"
                        : "2px solid transparent",
                    boxShadow: accentColor === a.value ? `0 0 0 3px ${a.value}44` : "none",
                  }}
                />
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Language, Region, Temperature & Currency */}
      {show("language") && (
        <div className="card p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2.5">
            <Globe size={18} color="var(--accent)" aria-hidden="true" />
            <div>
              <h2 className="font-bold text-base">International, Language &amp; Units</h2>
              <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                Applies across every screen — Urdu and Arabic switch layout to RTL automatically
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 text-xs">
            <div>
              <label className="block font-semibold mb-1.5" style={{ color: "var(--text-muted)" }}>
                {t(prefs.language, "settings.language")}
              </label>
              <select
                value={prefs.language}
                onChange={(e) => onPrefsChange({ ...prefs, language: e.target.value as AppLanguage })}
                className="input-modern text-xs"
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
              <label className="block font-semibold mb-1.5" style={{ color: "var(--text-muted)" }}>
                {t(prefs.language, "settings.region")}
              </label>
              <select
                value={prefs.region}
                onChange={(e) => onPrefsChange({ ...prefs, region: e.target.value })}
                className="input-modern text-xs"
              >
                {REGIONS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-semibold mb-1.5" style={{ color: "var(--text-muted)" }}>
                Date format
              </label>
              <select
                value={prefs.dateFormat}
                onChange={(e) => onPrefsChange({ ...prefs, dateFormat: e.target.value as DateFormatOption })}
                className="input-modern text-xs"
              >
                <option value="DD/MM/YYYY">DD/MM/YYYY</option>
                <option value="MM/DD/YYYY">MM/DD/YYYY</option>
                <option value="YYYY-MM-DD">YYYY-MM-DD</option>
              </select>
            </div>

            <div>
              <label className="block font-semibold mb-1.5" style={{ color: "var(--text-muted)" }}>
                {t(prefs.language, "settings.tempUnit")}
              </label>
              <div className="flex gap-2">
                {(["C", "F"] as TempUnit[]).map((u) => (
                  <button
                    key={u}
                    type="button"
                    onClick={() => onPrefsChange({ ...prefs, tempUnit: u })}
                    className={`pill-tab flex-1 justify-center text-xs ${prefs.tempUnit === u ? "pill-tab-active" : ""}`}
                  >
                    °{u}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block font-semibold mb-1.5" style={{ color: "var(--text-muted)" }}>
                {t(prefs.language, "settings.currency")}
              </label>
              <select
                value={prefs.currency}
                onChange={(e) => onPrefsChange({ ...prefs, currency: e.target.value as RepairCurrency })}
                className="input-modern text-xs"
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
      )}

      {/* Telemetry Polling & Warranty Keys */}
      {show("warranty") && (
        <>
          <div className="card p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <RefreshCw size={17} color="var(--accent)" aria-hidden="true" />
              <div>
                <h2 className="font-bold text-base">Live Telemetry Interval</h2>
                <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                  How often Live Sensors polls Rust system hardware readings
                </p>
              </div>
            </div>
            <div className="flex gap-1.5">
              {[1000, 1500, 3000, 5000].map((ms) => (
                <button
                  key={ms}
                  type="button"
                  className={`pill-tab text-xs ${refreshIntervalMs === ms ? "pill-tab-active" : ""}`}
                  onClick={() => onRefreshIntervalChange(ms)}
                >
                  {(ms / 1000).toFixed(1)}s
                </button>
              ))}
            </div>
          </div>

          <div className="card p-5 sm:p-6 space-y-3.5">
            <div className="flex items-start gap-2.5">
              <KeyRound size={17} color="var(--accent)" className="mt-0.5 shrink-0" aria-hidden="true" />
              <div>
                <h2 className="font-bold text-base">Shop-Owned Live Warranty API Keys (Optional)</h2>
                <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                  Stored locally in this browser profile only — never bundled in binaries or written into exported reports.
                </p>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
              <input
                type="text"
                value={warrantyKeys.dellClientId}
                onChange={(e) => setWarrantyKeys((p) => ({ ...p, dellClientId: e.target.value }))}
                placeholder="Dell TechDirect Client ID (optional)"
                className="input-modern text-xs"
              />
              <input
                type="password"
                value={warrantyKeys.dellClientSecret}
                onChange={(e) => setWarrantyKeys((p) => ({ ...p, dellClientSecret: e.target.value }))}
                placeholder="Dell TechDirect Client Secret"
                className="input-modern text-xs"
              />
              <input
                type="text"
                value={warrantyKeys.hpApiKey}
                onChange={(e) => setWarrantyKeys((p) => ({ ...p, hpApiKey: e.target.value }))}
                placeholder="HP Warranty API Key (optional)"
                className="input-modern text-xs"
              />
              <input
                type="password"
                value={warrantyKeys.hpApiSecret}
                onChange={(e) => setWarrantyKeys((p) => ({ ...p, hpApiSecret: e.target.value }))}
                placeholder="HP Warranty API Secret"
                className="input-modern text-xs"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                className="btn-primary py-1.5 px-3.5 text-xs"
                onClick={() => {
                  saveWarrantyApiKeys(warrantyKeys);
                  setSavedKeysMsg("Shop warranty API keys saved locally.");
                }}
              >
                Save Warranty Keys Locally
              </button>
              <button
                type="button"
                className="btn-secondary py-1.5 px-3.5 text-xs"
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
              {savedKeysMsg && <span className="text-xs font-medium" style={{ color: "var(--green)" }}>{savedKeysMsg}</span>}
              {hpTestMsg && (
                <span className="text-xs font-medium" style={{ color: hpTestMsg.ok ? "var(--green)" : "var(--red)" }}>
                  {hpTestMsg.text}
                </span>
              )}
            </div>
            <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>
              HP warranty client code is complete (canned JSON unit test passes), not yet proven against a live shop HP API key — use &ldquo;Test HP connection&rdquo; above once configured.
            </p>
          </div>
        </>
      )}

      {/* Admin & Undo History */}
      {show("admin") && (
        <>
          <div className="card p-5 sm:p-6 space-y-3">
            <div className="flex items-center gap-2">
              <Shield size={17} color="var(--accent)" aria-hidden="true" />
              <h2 className="font-bold text-base">Administrator Privileges</h2>
            </div>
            <AdminBanner onToast={onToast} />
          </div>

          <div className="card p-5 sm:p-6 space-y-3">
            <h2 className="font-bold text-base">Undo History (Reversible Changes)</h2>
            <UndoHistory onToast={onToast} />
          </div>
        </>
      )}

      {/* Runtime Info Footer */}
      <div className="card p-5 space-y-2.5 text-sm">
        <h2 className="font-bold text-sm">Runtime Information</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs" style={{ color: "var(--text-secondary)" }}>
          <div className="card-subtle p-3">
            <div className="font-bold" style={{ color: "var(--text-primary)" }}>Application</div>
            <div>Probiq v4.0.0</div>
          </div>
          <div className="card-subtle p-3">
            <div className="font-bold" style={{ color: "var(--text-primary)" }}>Backend Mode</div>
            <div>{isTauriRuntime() ? "Native Rust IPC" : "Browser Preview"}</div>
          </div>
          <div className="card-subtle p-3">
            <div className="font-bold" style={{ color: "var(--text-primary)" }}>Platforms</div>
            <div>Windows, Linux, macOS</div>
          </div>
          <div className="card-subtle p-3">
            <div className="font-bold" style={{ color: "var(--text-primary)" }}>Host Platform</div>
            <div className="font-mono-num">{navigator.platform}</div>
          </div>
        </div>
      </div>
    </div>
  );
}
