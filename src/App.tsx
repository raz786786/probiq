import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Command,
  Contrast,
  FileCheck2,
  Home,
  Moon,
  Search,
  Settings as SettingsIcon,
  Sun,
  Wrench,
} from "lucide-react";
import {
  EFFECT_META,
  searchProbiqTools,
  type ModuleId,
} from "./data/probiqTools";
import type { ProblemGroupId } from "./data/problemGroups";
import {
  isRtlLanguage,
  loadAppPreferences,
  saveAppPreferences,
  t,
  type AppPreferences,
  type ThemeMode,
  type TranslationKey,
} from "./i18n/translations";
import AllToolsHub from "./components/AllToolsHub";
import HomeHub, { type MainMenuId, type ToolOpenTarget } from "./components/HomeHub";
import ProblemsHub from "./components/ProblemsHub";
import ReportsHub from "./components/ReportsHub";
import Settings from "./components/Settings";
import { isTauriRuntime } from "./services/backend";

interface NavItem {
  id: MainMenuId;
  labelKey: TranslationKey;
  subKey: TranslationKey;
  Icon: typeof Home;
}

const NAV_ITEMS: NavItem[] = [
  { id: "home", labelKey: "menu.home", subKey: "menu.dashboardSub", Icon: Home },
  { id: "tools", labelKey: "menu.allTools", subKey: "menu.allToolsSub", Icon: Wrench },
  { id: "problems", labelKey: "menu.problems", subKey: "menu.problemsSub", Icon: AlertTriangle },
  { id: "reports", labelKey: "menu.reports", subKey: "menu.reportsSub", Icon: FileCheck2 },
  { id: "settings", labelKey: "menu.settings", subKey: "menu.settingsSub", Icon: SettingsIcon },
];

interface QuickJumpItem {
  key: string;
  label: string;
  group: string;
  effectBadge?: string;
  tab: MainMenuId;
  opts?: ToolOpenTarget;
  Icon: typeof Home;
}

const MENU_QUICK_JUMPS: QuickJumpItem[] = [
  { key: "menu-home", label: "Home — Search, laptop map & 12 modules", group: "Menu", tab: "home", Icon: Home },
  { key: "menu-tools", label: "All tools — Browse all checks, tests & panels", group: "Menu", tab: "tools", Icon: Wrench },
  { key: "menu-problems", label: "Problems — Worst First & Retest", group: "Menu", tab: "problems", Icon: AlertTriangle },
  { key: "menu-reports", label: "Reports — SHA-256 Sealed Proof & Exports", group: "Menu", tab: "reports", Icon: FileCheck2 },
  { key: "menu-settings", label: "Settings — Language, Region, Units & Theme", group: "Menu", tab: "settings", Icon: SettingsIcon },
];

const DARK_TEXT_ACCENTS = new Set(["#19d67c", "#10b981", "#06b6d4", "#f59e0b"]);

function loadSavedTheme(): ThemeMode {
  try {
    const saved = localStorage.getItem("probiq_theme");
    if (saved === "light" || saved === "high-contrast") return saved;
  } catch {
    // Ignore storage errors
  }
  return "dark";
}

function loadSavedAccent(): string {
  try {
    const saved = localStorage.getItem("probiq_accent_v1");
    if (saved && /^#[0-9a-fA-F]{6}$/.test(saved)) return saved;
  } catch {
    // Ignore storage errors
  }
  return "#19d67c";
}

function loadSavedRefreshMs(): number {
  try {
    const raw = Number(localStorage.getItem("probiq_refresh_ms_v1"));
    if (Number.isFinite(raw) && raw >= 500 && raw <= 10000) return raw;
  } catch {
    // Ignore storage errors
  }
  return 1500;
}

function nextTheme(current: ThemeMode): ThemeMode {
  if (current === "dark") return "light";
  if (current === "light") return "high-contrast";
  return "dark";
}

export default function App() {
  const [activeTab, setActiveTab] = useState<MainMenuId>("home");
  const [toolModule, setToolModule] = useState<ModuleId | "all">("all");
  const [toolId, setToolId] = useState<string | null>(null);
  const [toolQuery, setToolQuery] = useState("");
  const [toolSymptom, setToolSymptom] = useState<ProblemGroupId | null>(null);

  const [prefs, setPrefs] = useState<AppPreferences>(() => loadAppPreferences());
  const [theme, setTheme] = useState<ThemeMode>(() => loadSavedTheme());
  const [accentColor, setAccentColor] = useState<string>(() => loadSavedAccent());
  const [refreshIntervalMs, setRefreshIntervalMs] = useState<number>(() => loadSavedRefreshMs());
  const [collapsed, setCollapsed] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const [cmdOpen, setCmdOpen] = useState(false);
  const [cmdQuery, setCmdQuery] = useState("");
  const [cmdIndex, setCmdIndex] = useState(0);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    try {
      localStorage.setItem("probiq_theme", theme);
    } catch {
      // Ignore storage errors
    }
  }, [theme]);

  useEffect(() => {
    saveAppPreferences(prefs);
    document.documentElement.lang = prefs.language;
    document.documentElement.dir = isRtlLanguage(prefs.language) ? "rtl" : "ltr";
    const px =
      prefs.textSize === "xlarge" ? "20px" : prefs.textSize === "large" ? "18px" : "16px";
    document.documentElement.style.setProperty("--base-font-size", px);
  }, [prefs]);

  useEffect(() => {
    document.documentElement.style.setProperty("--accent", accentColor);
    document.documentElement.style.setProperty("--accent-hover", accentColor + "dd");
    document.documentElement.style.setProperty("--accent-glow", accentColor + "22");
    document.documentElement.style.setProperty(
      "--accent-fg",
      DARK_TEXT_ACCENTS.has(accentColor.toLowerCase()) ? "#04120a" : "#ffffff"
    );
    try {
      localStorage.setItem("probiq_accent_v1", accentColor);
    } catch {
      // Ignore storage errors
    }
  }, [accentColor]);

  useEffect(() => {
    try {
      localStorage.setItem("probiq_refresh_ms_v1", String(refreshIntervalMs));
    } catch {
      // Ignore storage errors
    }
  }, [refreshIntervalMs]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCmdOpen((o) => !o);
        setCmdQuery("");
        setCmdIndex(0);
      } else if (e.key === "Escape") {
        setCmdOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 4500);
  };

  const navigate = (tab: MainMenuId, opts?: ToolOpenTarget) => {
    setActiveTab(tab);
    if (tab === "tools") {
      setToolModule(opts?.moduleId ?? "all");
      setToolId(opts?.toolId ?? null);
      setToolQuery(opts?.query ?? "");
      setToolSymptom(opts?.symptom ?? null);
    } else if (!opts) {
      setToolSymptom(null);
    }
  };

  const filteredCommands = useMemo<QuickJumpItem[]>(() => {
    const q = cmdQuery.trim().toLowerCase();
    const matchingMenus = q
      ? MENU_QUICK_JUMPS.filter(
          (n) => n.label.toLowerCase().includes(q) || n.group.toLowerCase().includes(q)
        )
      : MENU_QUICK_JUMPS;
    const toolMatches = searchProbiqTools(cmdQuery)
      .slice(0, q ? 20 : 8)
      .map<QuickJumpItem>((tool) => ({
        key: `tool-${tool.id}`,
        label: `${tool.name} — ${tool.description}`,
        group: tool.module,
        effectBadge: EFFECT_META[tool.effect].label,
        tab: "tools",
        opts: { moduleId: tool.module, toolId: tool.id },
        Icon: Wrench,
      }));
    return [...matchingMenus, ...toolMatches];
  }, [cmdQuery]);

  useEffect(() => {
    setCmdIndex(0);
  }, [cmdQuery, cmdOpen]);

  const currentNav = NAV_ITEMS.find((n) => n.id === activeTab);
  const themeLabel =
    theme === "dark" ? "Dark" : theme === "light" ? "Light" : "High contrast";
  const ThemeIcon = theme === "dark" ? Sun : theme === "light" ? Contrast : Moon;

  return (
    <div
      className="flex h-screen w-screen overflow-hidden"
      style={{ background: "var(--bg-primary)", color: "var(--text-primary)" }}
    >
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-4 right-4 z-50 px-4 py-2.5 rounded-lg text-xs font-medium shadow-lg flex items-center gap-3"
          style={{
            background: "var(--bg-card)",
            border: "1px solid var(--border)",
          }}
        >
          <span>{toast}</span>
          <button
            type="button"
            aria-label="Dismiss notification"
            onClick={() => setToast(null)}
            className="cursor-pointer font-bold"
            style={{ color: "var(--text-muted)" }}
          >
            ×
          </button>
        </div>
      )}

      {/* Ctrl+K Quick Command Palette */}
      {cmdOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center pt-20 p-4"
          style={{ background: "rgba(0, 0, 0, 0.55)" }}
          onClick={() => setCmdOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Quick Jump search"
            className="card w-full max-w-xl overflow-hidden shadow-2xl"
            style={{ background: "var(--bg-secondary)" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2.5 px-4 py-3 border-b" style={{ borderColor: "var(--border)" }}>
              <Search size={15} color="var(--text-muted)" aria-hidden="true" />
              <input
                autoFocus
                type="text"
                value={cmdQuery}
                aria-label="Jump to any menu, symptom or tool"
                aria-controls="quick-jump-listbox"
                aria-activedescendant={
                  filteredCommands[cmdIndex] ? `cmd-opt-${filteredCommands[cmdIndex].key}` : undefined
                }
                onChange={(e) => setCmdQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "ArrowDown") {
                    e.preventDefault();
                    setCmdIndex((i) =>
                      filteredCommands.length ? (i + 1) % filteredCommands.length : 0
                    );
                  } else if (e.key === "ArrowUp") {
                    e.preventDefault();
                    setCmdIndex((i) =>
                      filteredCommands.length
                        ? (i - 1 + filteredCommands.length) % filteredCommands.length
                        : 0
                    );
                  } else if (e.key === "Enter" && filteredCommands[cmdIndex]) {
                    e.preventDefault();
                    const picked = filteredCommands[cmdIndex];
                    navigate(picked.tab, picked.opts);
                    setCmdOpen(false);
                  }
                }}
                placeholder="Jump to menu or any tool (e.g. battery, sleep, BitLocker, no sound, BD PROCHOT)..."
                className="w-full bg-transparent outline-none text-sm"
                style={{ color: "var(--text-primary)" }}
              />
              <span className="text-[11px] font-mono-num" style={{ color: "var(--text-muted)" }}>
                ESC
              </span>
            </div>
            <div
              id="quick-jump-listbox"
              role="listbox"
              className="p-2 max-h-80 overflow-y-auto space-y-1"
            >
              {filteredCommands.length === 0 ? (
                <div className="px-3 py-4 text-xs text-center" style={{ color: "var(--text-muted)" }}>
                  No matching tool or menu. Try &ldquo;battery&rdquo;, &ldquo;sleep&rdquo;, &ldquo;drive&rdquo;, or &ldquo;theme&rdquo;.
                </div>
              ) : (
                filteredCommands.map((item, idx) => {
                  const Icon = item.Icon;
                  const isHighlighted = idx === cmdIndex;
                  return (
                    <button
                      key={item.key}
                      id={`cmd-opt-${item.key}`}
                      type="button"
                      role="option"
                      aria-selected={isHighlighted}
                      onMouseEnter={() => setCmdIndex(idx)}
                      onClick={() => {
                        navigate(item.tab, item.opts);
                        setCmdOpen(false);
                      }}
                      className="w-full flex items-center justify-between gap-3 px-3 py-2 rounded-lg text-sm cursor-pointer text-left"
                      style={{
                        background: isHighlighted ? "var(--bg-hover)" : "transparent",
                      }}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Icon size={15} color="var(--text-secondary)" className="shrink-0" aria-hidden="true" />
                        <span className="font-medium truncate">{item.label}</span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {item.effectBadge && (
                          <span
                            className="text-[10px] px-1.5 py-0.5 rounded font-semibold"
                            style={{
                              background: "var(--bg-card)",
                              color: "var(--text-muted)",
                              border: "1px solid var(--border)",
                            }}
                          >
                            {item.effectBadge}
                          </span>
                        )}
                        <span className="text-[11px]" style={{ color: "var(--text-muted)" }}>
                          {item.group}
                        </span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* Sidebar (5 Menus Only) */}
      <aside
        aria-label="Primary navigation"
        className="flex flex-col shrink-0 border-r"
        style={{
          width: collapsed ? 72 : 246,
          background: "var(--bg-secondary)",
          borderColor: "var(--border)",
          padding: "18px 12px",
        }}
      >
        <div className="flex items-center gap-2.5 px-2 mb-5 min-h-9">
          <div
            className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 font-black"
            style={{ background: "var(--accent)", color: "var(--accent-fg, #04120a)" }}
          >
            <Activity size={18} aria-hidden="true" />
          </div>
          {!collapsed && (
            <div className="overflow-hidden">
              <div className="font-extrabold text-base tracking-tight leading-tight">Probiq</div>
              <div className="text-[11px]" style={{ color: "var(--text-muted)" }}>
                Laptop Problem Finder
              </div>
            </div>
          )}
        </div>

        <nav className="flex-1 space-y-1.5 overflow-y-auto" aria-label="Main sections">
          {NAV_ITEMS.map(({ id, labelKey, subKey, Icon }) => {
            const active = activeTab === id;
            const label = t(prefs.language, labelKey);
            const subtitle = t(prefs.language, subKey);
            return (
              <button
                key={id}
                type="button"
                aria-current={active ? "page" : undefined}
                onClick={() => navigate(id)}
                title={collapsed ? `${label} — ${subtitle}` : undefined}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left cursor-pointer transition-colors"
                style={{
                  background: active ? "var(--text-primary)" : "transparent",
                  color: active ? "var(--bg-primary)" : "var(--text-secondary)",
                }}
              >
                <Icon
                  size={17}
                  className="shrink-0"
                  aria-hidden="true"
                  color={active ? "var(--bg-primary)" : "var(--text-secondary)"}
                />
                {!collapsed && (
                  <div className="min-w-0 leading-tight">
                    <div className="text-[13.5px] font-bold truncate">{label}</div>
                    <div
                      className="text-[11px] truncate"
                      style={{
                        color: active ? "var(--bg-primary)" : "var(--text-muted)",
                        opacity: active ? 0.85 : 1,
                      }}
                    >
                      {subtitle}
                    </div>
                  </div>
                )}
              </button>
            );
          })}
        </nav>

        <div className="pt-3 border-t space-y-2.5" style={{ borderColor: "var(--border)" }}>
          {!collapsed ? (
            <div
              className="rounded-xl p-2.5 space-y-2"
              style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}
            >
              <div
                className="text-[10px] font-extrabold uppercase tracking-wider px-0.5"
                style={{ color: "var(--text-muted)" }}
              >
                Theme
              </div>
              <div className="theme-seg" role="group" aria-label="Theme">
                <button
                  type="button"
                  className={theme === "dark" ? "on" : ""}
                  onClick={() => setTheme("dark")}
                >
                  Dark
                </button>
                <button
                  type="button"
                  className={theme === "light" ? "on" : ""}
                  onClick={() => setTheme("light")}
                >
                  Light
                </button>
                <button
                  type="button"
                  className={theme === "high-contrast" ? "on" : ""}
                  onClick={() => setTheme("high-contrast")}
                >
                  High
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setTheme((prev) => nextTheme(prev))}
              className="w-full btn-secondary justify-center text-xs"
              aria-label={`Cycle theme (current: ${themeLabel})`}
              title={`Theme: ${themeLabel} — click to switch`}
            >
              <ThemeIcon size={14} aria-hidden="true" />
            </button>
          )}

          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="w-full btn-secondary justify-center text-xs"
            aria-label={collapsed ? "Expand Sidebar" : "Collapse Sidebar"}
            title={collapsed ? "Expand Sidebar" : "Collapse Sidebar"}
          >
            {collapsed ? <ChevronRight size={14} aria-hidden="true" /> : <ChevronLeft size={14} aria-hidden="true" />}
            {!collapsed && <span>Collapse</span>}
          </button>

          {!collapsed && (
            <div className="text-[10px] text-center" style={{ color: "var(--text-muted)" }}>
              Probiq v3.0.0
            </div>
          )}
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <header
          className="h-12 shrink-0 border-b flex items-center justify-between px-6"
          style={{
            background: "var(--bg-secondary)",
            borderColor: "var(--border)",
          }}
        >
          <div className="flex items-center gap-3 text-xs">
            <span className="font-semibold">
              {currentNav ? t(prefs.language, currentNav.labelKey) : ""}
            </span>
            <span style={{ color: "var(--text-muted)" }}>•</span>
            <span style={{ color: isTauriRuntime() ? "var(--success)" : "var(--warning)" }}>
              {isTauriRuntime() ? "Rust Native IPC" : "Browser Preview Mode"}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setTheme((prev) => nextTheme(prev))}
              className="btn-secondary py-1 px-2.5 text-xs"
              aria-label={`Switch theme (current: ${themeLabel})`}
              title="Switch between Dark, Light, and High-contrast themes"
            >
              <ThemeIcon size={13} aria-hidden="true" />
              <span>{themeLabel}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setCmdOpen(true);
                setCmdQuery("");
              }}
              className="btn-secondary py-1 px-2.5 text-xs"
              aria-label="Open Quick Jump search"
            >
              <Command size={12} aria-hidden="true" /> Quick Jump
              <span className="font-mono-num text-[10px]" style={{ color: "var(--text-muted)" }}>
                Ctrl+K
              </span>
            </button>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto">
          {activeTab === "home" && (
            <HomeHub prefs={prefs} onNavigate={navigate} />
          )}

          {activeTab === "tools" && (
            <AllToolsHub
              prefs={prefs}
              refreshIntervalMs={refreshIntervalMs}
              initialModule={toolModule}
              initialToolId={toolId}
              initialQuery={toolQuery}
              initialSymptom={toolSymptom}
              onToast={showToast}
              onOpenReports={() => navigate("reports")}
            />
          )}

          {activeTab === "problems" && (
            <ProblemsHub prefs={prefs} onToast={showToast} />
          )}

          {activeTab === "reports" && (
            <ReportsHub prefs={prefs} onToast={showToast} />
          )}

          {activeTab === "settings" && (
            <Settings
              theme={theme}
              onThemeChange={setTheme}
              accentColor={accentColor}
              onAccentChange={setAccentColor}
              refreshIntervalMs={refreshIntervalMs}
              onRefreshIntervalChange={setRefreshIntervalMs}
              prefs={prefs}
              onPrefsChange={setPrefs}
            />
          )}
        </main>
      </div>
    </div>
  );
}
