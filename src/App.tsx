import { useEffect, useMemo, useRef, useState } from "react";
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
import { EFFECT_META, type ModuleId } from "./data/modules";
import type { ProblemGroupId } from "./data/problemGroups";
import {
  TOOLKIT_MODULES,
  getToolkitModule,
  searchAll,
} from "./data/toolkit/catalog";
import {
  loadPinnedModules,
  loadRecentTools,
  recordRecentTool,
  togglePinnedModule,
} from "./data/toolkit/preferences";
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
import ModuleWorkspace from "./components/ModuleWorkspace";
import ProblemsHub from "./components/ProblemsHub";
import ReportsHub from "./components/ReportsHub";
import Settings from "./components/Settings";
import { getModuleColor } from "./data/toolkit/moduleColors";
import { getSimpleModuleMeta } from "./data/toolkit/plainLabels";
import { getModuleIcon } from "./components/toolkit/moduleIcons";
import { isTauriRuntime } from "./services/backend";

interface NavItem {
  id: MainMenuId;
  labelKey: TranslationKey;
  plainLabel: string;
  plainSub: string;
  Icon: typeof Home;
}

const NAV_ITEMS: NavItem[] = [
  { id: "home", labelKey: "menu.home", plainLabel: "Home", plainSub: "Start & check", Icon: Home },
  { id: "problems", labelKey: "menu.problems", plainLabel: "Problems", plainSub: "Issues found", Icon: AlertTriangle },
  { id: "reports", labelKey: "menu.reports", plainLabel: "Reports", plainSub: "Save & share", Icon: FileCheck2 },
  { id: "tools", labelKey: "menu.allTools", plainLabel: "All Tools", plainSub: "Browse all 288", Icon: Wrench },
  { id: "settings", labelKey: "menu.settings", plainLabel: "Settings", plainSub: "Theme & language", Icon: SettingsIcon },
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
  { key: "menu-home", label: "Home — Check your laptop & pick a task", group: "Menu", tab: "home", Icon: Home },
  { key: "menu-problems", label: "Problems — See what needs fixing first", group: "Menu", tab: "problems", Icon: AlertTriangle },
  { key: "menu-reports", label: "Reports — Save, print & verify results", group: "Menu", tab: "reports", Icon: FileCheck2 },
  { key: "menu-tools", label: "All Tools — Search all 288 tools", group: "Menu", tab: "tools", Icon: Wrench },
  { key: "menu-settings", label: "Settings — Theme, language & undo history", group: "Menu", tab: "settings", Icon: SettingsIcon },
];

const DARK_TEXT_ACCENTS = new Set(["#19d67c", "#10b981", "#06b6d4", "#f59e0b"]);
const ACCENT_PAIR: Record<string, string> = {
  "#3b82f6": "#6366f1",
  "#6366f1": "#8b5cf6",
  "#8b5cf6": "#a855f7",
  "#10b981": "#14b8a6",
  "#06b6d4": "#0ea5e9",
  "#ec4899": "#f43f5e",
  "#f59e0b": "#f97316",
};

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
    const saved = localStorage.getItem("probiq_accent_v2");
    if (saved && /^#[0-9a-fA-F]{6}$/.test(saved)) return saved;
  } catch {
    // Ignore storage errors
  }
  return "#3b82f6";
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
  const [activeModule, setActiveModule] = useState<ModuleId>("diagnose");
  const [activeToolId, setActiveToolId] = useState<string | null>(null);
  const [toolFilterModule, setToolFilterModule] = useState<ModuleId | "all">("all");
  const [toolQuery, setToolQuery] = useState("");
  const [toolSymptom, setToolSymptom] = useState<ProblemGroupId | null>(null);

  const [pinnedModules, setPinnedModules] = useState<ModuleId[]>(() => loadPinnedModules());
  const [recentToolIds, setRecentToolIds] = useState<string[]>(() => loadRecentTools());

  const [prefs, setPrefs] = useState<AppPreferences>(() => loadAppPreferences());
  const [theme, setTheme] = useState<ThemeMode>(() => loadSavedTheme());
  const [accentColor, setAccentColor] = useState<string>(() => loadSavedAccent());
  const [refreshIntervalMs, setRefreshIntervalMs] = useState<number>(() => loadSavedRefreshMs());
  const [collapsed, setCollapsed] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const [cmdOpen, setCmdOpen] = useState(false);
  const [cmdQuery, setCmdQuery] = useState("");
  const [cmdIndex, setCmdIndex] = useState(0);

  const navItemRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const cmdDialogRef = useRef<HTMLDivElement | null>(null);
  const lastFocusBeforeCmdRef = useRef<HTMLElement | null>(null);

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
    const secondary = ACCENT_PAIR[accentColor.toLowerCase()] ?? accentColor;
    document.documentElement.style.setProperty("--accent", accentColor);
    document.documentElement.style.setProperty("--accent-2", secondary);
    document.documentElement.style.setProperty("--accent-hover", accentColor + "dd");
    document.documentElement.style.setProperty("--accent-glow", accentColor + "40");
    document.documentElement.style.setProperty("--accent-soft", accentColor + "24");
    document.documentElement.style.setProperty(
      "--accent-fg",
      DARK_TEXT_ACCENTS.has(accentColor.toLowerCase()) ? "#04120a" : "#ffffff"
    );
    try {
      localStorage.setItem("probiq_accent_v2", accentColor);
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

  const openCmdPalette = () => {
    lastFocusBeforeCmdRef.current = document.activeElement as HTMLElement | null;
    setCmdQuery("");
    setCmdIndex(0);
    setCmdOpen(true);
  };

  const closeCmdPalette = () => {
    setCmdOpen(false);
    setTimeout(() => {
      lastFocusBeforeCmdRef.current?.focus?.();
    }, 0);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (cmdOpen) {
          closeCmdPalette();
        } else {
          openCmdPalette();
        }
      } else if (e.key === "Escape" && cmdOpen) {
        e.preventDefault();
        closeCmdPalette();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [cmdOpen]);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 4500);
  };

  const handleToolExecuted = (toolId: string) => {
    setRecentToolIds(recordRecentTool(toolId));
  };

  const handleTogglePin = (modId: ModuleId) => {
    setPinnedModules((prev) => togglePinnedModule(prev, modId));
  };

  const navigate = (tab: MainMenuId, opts?: ToolOpenTarget) => {
    setActiveTab(tab);
    if (tab === "module") {
      if (opts?.moduleId && opts.moduleId !== "all") {
        setActiveModule(opts.moduleId);
      }
      setActiveToolId(opts?.toolId ?? null);
      setToolSymptom(opts?.symptom ?? null);
    } else if (tab === "tools") {
      setToolFilterModule(opts?.moduleId ?? "all");
      setActiveToolId(opts?.toolId ?? null);
      setToolQuery(opts?.query ?? "");
      setToolSymptom(opts?.symptom ?? null);
    } else if (!opts) {
      setToolSymptom(null);
    }
  };

  const filteredCommands = useMemo<QuickJumpItem[]>(() => {
    const q = cmdQuery.trim().toLowerCase();
    const moduleJumps: QuickJumpItem[] = TOOLKIT_MODULES.map((mod) => {
      const simple = getSimpleModuleMeta(mod.id);
      return {
        key: `mod-${mod.id}`,
        label: `${simple.simpleName} — ${simple.simpleDesc}`,
        group: "Category",
        tab: "module",
        opts: { moduleId: mod.id },
        Icon: getModuleIcon(mod.icon),
      };
    });

    const matchingMenus = q
      ? MENU_QUICK_JUMPS.filter(
          (n) => n.label.toLowerCase().includes(q) || n.group.toLowerCase().includes(q)
        )
      : MENU_QUICK_JUMPS;

    const matchingModules = q
      ? moduleJumps.filter(
          (m) => m.label.toLowerCase().includes(q) || m.key.toLowerCase().includes(q)
        )
      : moduleJumps.slice(0, 6);

    const toolMatches = searchAll(cmdQuery)
      .slice(0, q ? 24 : 8)
      .map<QuickJumpItem>((tool) => ({
        key: `tool-${tool.id}`,
        label: `${tool.name} — ${tool.plain}`,
        group: getSimpleModuleMeta(tool.module).simpleName,
        effectBadge: EFFECT_META[tool.effect].label,
        tab: "module",
        opts: { moduleId: tool.module, toolId: tool.id },
        Icon: Wrench,
      }));

    return [...matchingMenus, ...matchingModules, ...toolMatches];
  }, [cmdQuery]);

  useEffect(() => {
    setCmdIndex(0);
  }, [cmdQuery, cmdOpen]);

  const currentNav = NAV_ITEMS.find((n) => n.id === activeTab);
  const currentTitle =
    activeTab === "module"
      ? getSimpleModuleMeta(activeModule).simpleName
      : currentNav
        ? prefs.language === "en"
          ? currentNav.plainLabel
          : t(prefs.language, currentNav.labelKey)
        : "Probiq";
  const themeLabel =
    theme === "dark" ? "Dark" : theme === "light" ? "Light" : "High contrast";
  const ThemeIcon = theme === "dark" ? Sun : theme === "light" ? Contrast : Moon;

  const totalSidebarButtons = NAV_ITEMS.length + pinnedModules.length;

  const handleSidebarKeyDown = (e: React.KeyboardEvent, idx: number) => {
    if (totalSidebarButtons === 0) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      const next = (idx + 1) % totalSidebarButtons;
      navItemRefs.current[next]?.focus();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      const prev = (idx - 1 + totalSidebarButtons) % totalSidebarButtons;
      navItemRefs.current[prev]?.focus();
    }
  };

  const handleDialogKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== "Tab" || !cmdDialogRef.current) return;
    const focusables = cmdDialogRef.current.querySelectorAll<HTMLElement>(
      'input, button:not([disabled]), [tabindex]:not([tabindex="-1"])'
    );
    if (focusables.length === 0) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  return (
    <div
      className="flex h-screen w-screen overflow-hidden"
      style={{ background: "var(--bg-primary)", color: "var(--text-primary)" }}
    >
      <a href="#main" className="skip-link">
        {t(prefs.language, "nav.skip")}
      </a>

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
          className="fixed inset-0 z-50 flex items-start justify-center pt-16 sm:pt-24 p-4"
          style={{ background: "rgba(2, 6, 23, 0.62)", backdropFilter: "blur(8px)" }}
          onClick={closeCmdPalette}
        >
          <div
            ref={cmdDialogRef}
            role="dialog"
            aria-modal="true"
            aria-label="Quick Jump search"
            onKeyDown={handleDialogKeyDown}
            className="w-full max-w-2xl overflow-hidden rounded-2xl"
            style={{
              background: "var(--bg-card)",
              border: "1px solid var(--border-strong)",
              boxShadow: "var(--shadow-elevated)",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3 px-4 py-3.5 border-b" style={{ borderColor: "var(--border)" }}>
              <div
                className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0"
                style={{ background: "var(--accent-soft)" }}
              >
                <Search size={14} color="var(--accent)" aria-hidden="true" />
              </div>
              <input
                autoFocus
                type="text"
                role="combobox"
                aria-expanded="true"
                value={cmdQuery}
                aria-label="Jump to any menu, module, symptom or tool"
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
                    closeCmdPalette();
                  }
                }}
                placeholder="Jump to module or any tool (e.g. format, debloat, winget, battery, BitLocker, no sound)..."
                className="w-full bg-transparent outline-none text-sm"
                style={{ color: "var(--text-primary)" }}
              />
              <button
                type="button"
                onClick={closeCmdPalette}
                aria-label="Close Quick Jump"
                className="kbd-chip cursor-pointer"
              >
                ESC
              </button>
            </div>
            <div
              id="quick-jump-listbox"
              role="listbox"
              aria-label="Quick Jump results"
              className="p-2 max-h-80 overflow-y-auto space-y-1"
            >
              {filteredCommands.length === 0 ? (
                <div className="px-3 py-6 text-xs text-center" style={{ color: "var(--text-muted)" }}>
                  No matching tool or module. Try &ldquo;format&rdquo;, &ldquo;debloat&rdquo;, &ldquo;drive&rdquo;, or &ldquo;theme&rdquo;.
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
                        navigate(item.tab, pickedOpts(item));
                        closeCmdPalette();
                      }}
                      className="w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl text-sm cursor-pointer text-left"
                      style={{
                        background: isHighlighted ? "var(--accent-soft)" : "transparent",
                        border: isHighlighted ? "1px solid var(--border-strong)" : "1px solid transparent",
                      }}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Icon
                          size={15}
                          color={isHighlighted ? "var(--accent)" : "var(--text-secondary)"}
                          className="shrink-0"
                          aria-hidden="true"
                        />
                        <span className="font-medium truncate">{item.label}</span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {item.effectBadge && (
                          <span
                            className="text-[10px] px-2 py-0.5 rounded-full font-semibold"
                            style={{
                              background: "var(--bg-secondary)",
                              color: "var(--text-muted)",
                              border: "1px solid var(--border)",
                            }}
                          >
                            {item.effectBadge}
                          </span>
                        )}
                        <span className="text-[11px] font-medium" style={{ color: "var(--text-muted)" }}>
                          {item.group}
                        </span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
            <div
              aria-live="polite"
              className="px-4 py-2.5 border-t text-xs flex items-center justify-between"
              style={{ borderColor: "var(--border)", color: "var(--text-muted)", background: "var(--bg-secondary)" }}
            >
              <span className="font-medium">{filteredCommands.length} results available</span>
              <span>↑↓ navigate · Enter open · Esc close</span>
            </div>
          </div>
        </div>
      )}

      {/* Sidebar */}
      <aside
        aria-label="Primary navigation"
        className="flex flex-col shrink-0 border-r"
        style={{
          width: collapsed ? 74 : 256,
          background: "var(--bg-secondary)",
          borderColor: "var(--border)",
          padding: "16px 12px",
        }}
      >
        <div className="flex items-center gap-2.5 px-2 mb-5 min-h-10">
          <div
            className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
            style={{
              background: "linear-gradient(135deg, var(--accent), var(--accent-2, var(--accent)))",
              color: "var(--accent-fg)",
              boxShadow: "0 4px 16px var(--accent-glow)",
            }}
          >
            <Activity size={18} strokeWidth={2.5} aria-hidden="true" />
          </div>
          {!collapsed && (
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span className="font-extrabold text-base tracking-tight leading-tight">Probiq</span>
                <span
                  className="text-[10px] font-mono-num font-bold px-1.5 py-0.5 rounded-full"
                  style={{ background: "var(--accent-soft)", color: "var(--accent)" }}
                >
                  v4.0
                </span>
              </div>
              <div className="text-[11px] truncate" style={{ color: "var(--text-muted)" }}>
                Universal Laptop Toolkit
              </div>
            </div>
          )}
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto pr-0.5" aria-label="Main sections">
          {!collapsed && (
            <div
              className="px-3 pb-1 text-[10px] font-bold uppercase tracking-wider"
              style={{ color: "var(--text-muted)" }}
            >
              Workspace
            </div>
          )}
          {NAV_ITEMS.map(({ id, labelKey, plainLabel, plainSub, Icon }, idx) => {
            const active = activeTab === id;
            const label = prefs.language === "en" ? plainLabel : t(prefs.language, labelKey);
            const subtitle = plainSub;
            return (
              <button
                key={id}
                ref={(el) => {
                  navItemRefs.current[idx] = el;
                }}
                type="button"
                aria-current={active ? "page" : undefined}
                onClick={() => navigate(id)}
                onKeyDown={(e) => handleSidebarKeyDown(e, idx)}
                title={collapsed ? `${label} — ${subtitle}` : undefined}
                className={`nav-item ${active ? "nav-item-active" : ""} ${collapsed ? "justify-center px-2" : ""}`}
              >
                <Icon
                  size={17}
                  className="shrink-0"
                  aria-hidden="true"
                  color={active ? (theme === "high-contrast" ? "var(--accent-fg)" : "var(--accent)") : "var(--text-secondary)"}
                />
                {!collapsed && (
                  <div className="min-w-0 leading-tight">
                    <div className="text-[13.5px] font-semibold truncate">{label}</div>
                    <div
                      className="text-[11px] truncate"
                      style={{
                        color: active && theme === "high-contrast" ? "var(--accent-fg)" : "var(--text-muted)",
                      }}
                    >
                      {subtitle}
                    </div>
                  </div>
                )}
              </button>
            );
          })}

          {pinnedModules.length > 0 && (
            <div className="pt-4 mt-3 border-t space-y-1" style={{ borderColor: "var(--border)" }}>
              {!collapsed && (
                <div
                  className="px-3 pb-1 text-[10px] font-bold uppercase tracking-wider"
                  style={{ color: "var(--text-muted)" }}
                >
                  Favorites
                </div>
              )}
              {pinnedModules.map((modId, pIdx) => {
                const mod = getToolkitModule(modId);
                if (!mod) return null;
                const ModIcon = getModuleIcon(mod.icon);
                const pal = getModuleColor(mod.id);
                const simple = getSimpleModuleMeta(mod.id);
                const active = activeTab === "module" && activeModule === modId;
                const flatIdx = NAV_ITEMS.length + pIdx;
                return (
                  <button
                    key={modId}
                    ref={(el) => {
                      navItemRefs.current[flatIdx] = el;
                    }}
                    type="button"
                    aria-current={active ? "page" : undefined}
                    onClick={() => navigate("module", { moduleId: mod.id })}
                    onKeyDown={(e) => handleSidebarKeyDown(e, flatIdx)}
                    title={collapsed ? simple.simpleName : undefined}
                    className={`nav-item py-2 ${active ? "nav-item-active" : ""} ${collapsed ? "justify-center px-2" : ""}`}
                    style={
                      active && theme !== "high-contrast"
                        ? { background: pal.softBg, borderInlineStartColor: pal.color }
                        : undefined
                    }
                  >
                    <ModIcon
                      size={15}
                      className="shrink-0"
                      aria-hidden="true"
                      color={active && theme === "high-contrast" ? "var(--accent-fg)" : pal.color}
                    />
                    {!collapsed && (
                      <span className="text-[12.5px] font-medium truncate">{simple.simpleName}</span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </nav>

        <div className="pt-3 mt-2 border-t space-y-2" style={{ borderColor: "var(--border)" }}>
          {!collapsed ? (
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
          ) : (
            <button
              type="button"
              onClick={() => setTheme((prev) => nextTheme(prev))}
              className="w-full btn-secondary justify-center text-xs px-2"
              aria-label={`Cycle theme (current: ${themeLabel})`}
              title={`Theme: ${themeLabel} — click to switch`}
            >
              <ThemeIcon size={14} aria-hidden="true" />
            </button>
          )}

          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="w-full btn-secondary justify-center text-xs py-1.5"
            aria-label={collapsed ? "Expand Sidebar" : "Collapse Sidebar"}
            title={collapsed ? "Expand Sidebar" : "Collapse Sidebar"}
          >
            {collapsed ? <ChevronRight size={14} aria-hidden="true" /> : <ChevronLeft size={14} aria-hidden="true" />}
            {!collapsed && <span>Collapse sidebar</span>}
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <header
          className="h-14 shrink-0 border-b flex items-center justify-between gap-4 px-6"
          style={{
            background: "var(--bg-secondary)",
            borderColor: "var(--border)",
          }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <span className="font-bold text-sm truncate">{currentTitle}</span>
            <span
              className="hidden sm:inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-1 rounded-full shrink-0"
              style={{
                background: isTauriRuntime() ? "var(--accent-soft)" : "rgba(245, 158, 11, 0.14)",
                color: isTauriRuntime() ? "var(--success)" : "var(--warning)",
              }}
            >
              <span
                className="w-1.5 h-1.5 rounded-full"
                style={{ background: isTauriRuntime() ? "var(--success)" : "var(--warning)" }}
                aria-hidden="true"
              />
              {isTauriRuntime() ? "Ready" : "Preview"}
            </span>
          </div>

          <button
            type="button"
            onClick={openCmdPalette}
            aria-label="Open Quick Jump search"
            className="hidden md:flex items-center justify-between gap-3 w-full max-w-md px-3.5 py-1.5 rounded-xl text-xs cursor-pointer"
            style={{
              background: "var(--input-bg)",
              border: "1px solid var(--border)",
              color: "var(--text-muted)",
            }}
          >
            <span className="flex items-center gap-2 truncate">
              <Search size={13} aria-hidden="true" />
              Find anything (e.g. battery, slow laptop, format USB)...
            </span>
            <span className="kbd-chip shrink-0">Ctrl+K</span>
          </button>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={openCmdPalette}
              className="md:hidden btn-secondary py-1.5 px-2.5 text-xs"
              aria-label="Open Quick Jump search"
            >
              <Command size={13} aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setTheme((prev) => nextTheme(prev))}
              className="btn-secondary py-1.5 px-3 text-xs"
              aria-label={`Switch theme (current: ${themeLabel})`}
              title="Switch between Dark, Light, and High-contrast themes"
            >
              <ThemeIcon size={13} aria-hidden="true" />
              <span className="hidden sm:inline">{themeLabel}</span>
            </button>
          </div>
        </header>

        <main id="main" tabIndex={-1} className="flex-1 overflow-y-auto outline-none canvas-bg">
          {activeTab === "home" && (
            <HomeHub
              prefs={prefs}
              pinnedModules={pinnedModules}
              recentToolIds={recentToolIds}
              onNavigate={navigate}
            />
          )}

          {activeTab === "module" && (
            <ModuleWorkspace
              moduleId={activeModule}
              initialToolId={activeToolId}
              initialSymptom={toolSymptom}
              prefs={prefs}
              refreshIntervalMs={refreshIntervalMs}
              pinnedModules={pinnedModules}
              onTogglePin={handleTogglePin}
              onBackHome={() => navigate("home")}
              onOpenReports={() => navigate("reports")}
              onOpenModule={(modId) => navigate("module", { moduleId: modId })}
              onToolExecuted={handleToolExecuted}
              onToast={showToast}
            />
          )}

          {activeTab === "tools" && (
            <AllToolsHub
              prefs={prefs}
              refreshIntervalMs={refreshIntervalMs}
              initialModule={toolFilterModule}
              initialToolId={activeToolId}
              initialQuery={toolQuery}
              initialSymptom={toolSymptom}
              onToast={showToast}
              onOpenReports={() => navigate("reports")}
              onOpenModule={(modId) => navigate("module", { moduleId: modId })}
              onToolExecuted={handleToolExecuted}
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
              onToast={showToast}
            />
          )}
        </main>
      </div>
    </div>
  );
}

function pickedOpts(item: QuickJumpItem): ToolOpenTarget | undefined {
  return item.opts;
}
