import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  BatteryCharging,
  Bot,
  ChevronLeft,
  ChevronRight,
  Command,
  FileCheck2,
  HardDrive,
  Home,
  Laptop,
  Moon,
  Network,
  Search,
  Settings as SettingsIcon,
  ShieldAlert,
  Stethoscope,
  Sun,
  Wrench,
  Zap,
} from "lucide-react";
import type { ProblemGroupId } from "./data/problemGroups";
import {
  isRtlLanguage,
  loadAppPreferences,
  saveAppPreferences,
  t,
  type AppPreferences,
  type TranslationKey,
} from "./i18n/translations";
import AiAssistant from "./components/AiAssistant";
import BatteryTruthPanel from "./components/BatteryTruthPanel";
import Benchmarks from "./components/Benchmarks";
import HomeHub, { type DiagnoseSubTabId, type MainMenuId } from "./components/HomeHub";
import LaptopTestLab from "./components/LaptopTestLab";
import LockHistoryPanel from "./components/LockHistoryPanel";
import MonitorHub from "./components/MonitorHub";
import NetworkSuite from "./components/NetworkSuite";
import ProblemsHub from "./components/ProblemsHub";
import ReportsHub from "./components/ReportsHub";
import Settings from "./components/Settings";
import CapacityVerifyTest from "./components/tests/CapacityVerifyTest";
import Utilities from "./components/Utilities";
import { isTauriRuntime } from "./services/backend";

interface NavItem {
  id: MainMenuId;
  labelKey: TranslationKey;
  subKey: TranslationKey;
  Icon: typeof Home;
}

const NAV_ITEMS: NavItem[] = [
  { id: "dashboard", labelKey: "menu.dashboard", subKey: "menu.dashboardSub", Icon: Home },
  { id: "diagnose", labelKey: "menu.diagnose", subKey: "menu.diagnoseSub", Icon: Stethoscope },
  { id: "monitor", labelKey: "menu.monitor", subKey: "menu.monitorSub", Icon: Activity },
  { id: "problems", labelKey: "menu.problems", subKey: "menu.problemsSub", Icon: AlertTriangle },
  { id: "reports", labelKey: "menu.reports", subKey: "menu.reportsSub", Icon: FileCheck2 },
  { id: "settings", labelKey: "menu.settings", subKey: "menu.settingsSub", Icon: SettingsIcon },
];

interface DiagnoseSubItem {
  id: DiagnoseSubTabId;
  label: string;
  Icon: typeof Laptop;
}

const DIAGNOSE_SUB_TABS: DiagnoseSubItem[] = [
  { id: "lab", label: "71 Tests & 12 Guided (By Problem)", Icon: Laptop },
  { id: "battery", label: "Battery Truth", Icon: BatteryCharging },
  { id: "locks", label: "Locks & History", Icon: ShieldAlert },
  { id: "capacity", label: "SSD Capacity Verify", Icon: HardDrive },
  { id: "benchmarks", label: "Benchmarks & Sustained Stress", Icon: Zap },
  { id: "utilities", label: "System (Drivers, Firmware & Win11)", Icon: Wrench },
  { id: "network", label: "Network Problems", Icon: Network },
  { id: "ai", label: "Diagnostic Advisor", Icon: Bot },
];

interface QuickJumpItem {
  key: string;
  label: string;
  group: string;
  tab: MainMenuId;
  sub?: DiagnoseSubTabId;
  Icon: typeof Home;
}

const QUICK_JUMPS: QuickJumpItem[] = [
  { key: "dashboard", label: "Dashboard — Is this laptop healthy?", group: "Menu", tab: "dashboard", Icon: Home },
  { key: "diagnose-lab", label: "Diagnose — 71 Tests & 12 Guided (By Symptom)", group: "Diagnose", tab: "diagnose", sub: "lab", Icon: Laptop },
  { key: "diagnose-bench", label: "Benchmarks & Thermal Stress", group: "Diagnose", tab: "diagnose", sub: "benchmarks", Icon: Zap },
  { key: "diagnose-sys", label: "System — Drivers, Firmware & Win11 Eligibility", group: "Diagnose", tab: "diagnose", sub: "utilities", Icon: Wrench },
  { key: "diagnose-net", label: "Network Diagnostics", group: "Diagnose", tab: "diagnose", sub: "network", Icon: Network },
  { key: "diagnose-ai", label: "Diagnostic Advisor", group: "Diagnose", tab: "diagnose", sub: "ai", Icon: Bot },
  { key: "monitor", label: "Monitor — Live Sensors, Alerts & Trends", group: "Menu", tab: "monitor", Icon: Activity },
  { key: "problems", label: "Problems — Worst First & Retest", group: "Menu", tab: "problems", Icon: AlertTriangle },
  { key: "reports", label: "Reports — SHA-256 Sealed Proof & Exports", group: "Menu", tab: "reports", Icon: FileCheck2 },
  { key: "settings", label: "Settings — Language, Region, Units & Theme", group: "Menu", tab: "settings", Icon: SettingsIcon },
];

const DARK_TEXT_ACCENTS = new Set(["#19d67c", "#10b981", "#06b6d4", "#f59e0b"]);

export default function App() {
  const [activeTab, setActiveTab] = useState<MainMenuId>("dashboard");
  const [diagnoseSubTab, setDiagnoseSubTab] = useState<DiagnoseSubTabId>("lab");
  const [diagnoseSymptom, setDiagnoseSymptom] = useState<ProblemGroupId | null>(null);
  const [prefs, setPrefs] = useState<AppPreferences>(() => loadAppPreferences());
  const [theme, setTheme] = useState<"dark" | "light">(() => {
    try {
      const saved = localStorage.getItem("probiq_theme");
      return saved === "light" ? "light" : "dark";
    } catch {
      return "dark";
    }
  });
  const [accentColor, setAccentColor] = useState("#19d67c");
  const [refreshIntervalMs, setRefreshIntervalMs] = useState(1500);
  const [collapsed, setCollapsed] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [cmdQuery, setCmdQuery] = useState("");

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
  }, [prefs]);

  useEffect(() => {
    document.documentElement.style.setProperty("--accent", accentColor);
    document.documentElement.style.setProperty("--accent-hover", accentColor + "dd");
    document.documentElement.style.setProperty("--accent-glow", accentColor + "22");
    document.documentElement.style.setProperty(
      "--accent-fg",
      DARK_TEXT_ACCENTS.has(accentColor.toLowerCase()) ? "#04120a" : "#ffffff"
    );
  }, [accentColor]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCmdOpen((o) => !o);
        setCmdQuery("");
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

  const navigate = (
    tab: MainMenuId,
    opts?: { sub?: DiagnoseSubTabId; symptom?: ProblemGroupId }
  ) => {
    setActiveTab(tab);
    if (opts?.sub) setDiagnoseSubTab(opts.sub);
    if (opts?.symptom !== undefined) {
      setDiagnoseSymptom(opts.symptom);
    } else if (tab !== "diagnose") {
      setDiagnoseSymptom(null);
    }
  };

  const filteredCommands = useMemo(() => {
    const q = cmdQuery.trim().toLowerCase();
    if (!q) return QUICK_JUMPS;
    return QUICK_JUMPS.filter(
      (n) => n.label.toLowerCase().includes(q) || n.group.toLowerCase().includes(q)
    );
  }, [cmdQuery]);

  const currentNav = NAV_ITEMS.find((n) => n.id === activeTab);

  return (
    <div
      className="flex h-screen w-screen overflow-hidden"
      style={{ background: "var(--bg-primary)", color: "var(--text-primary)" }}
    >
      {toast && (
        <div
          className="fixed bottom-4 right-4 z-50 px-4 py-2.5 rounded-lg text-xs font-medium shadow-lg flex items-center gap-3"
          style={{
            background: "var(--bg-card)",
            border: "1px solid var(--border)",
          }}
        >
          <span>{toast}</span>
          <button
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
            className="card w-full max-w-lg overflow-hidden shadow-2xl"
            style={{ background: "var(--bg-secondary)" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2.5 px-4 py-3 border-b" style={{ borderColor: "var(--border)" }}>
              <Search size={15} color="var(--text-muted)" />
              <input
                autoFocus
                type="text"
                value={cmdQuery}
                onChange={(e) => setCmdQuery(e.target.value)}
                placeholder="Jump to Dashboard, Diagnose, Monitor, Problems, Reports, Settings..."
                className="w-full bg-transparent outline-none text-sm"
                style={{ color: "var(--text-primary)" }}
              />
              <span className="text-[11px] font-mono-num" style={{ color: "var(--text-muted)" }}>
                ESC
              </span>
            </div>
            <div className="p-2 max-h-80 overflow-y-auto space-y-1">
              {filteredCommands.map((item) => {
                const Icon = item.Icon;
                const isSelected =
                  activeTab === item.tab && (!item.sub || diagnoseSubTab === item.sub);
                return (
                  <button
                    key={item.key}
                    onClick={() => {
                      navigate(item.tab, { sub: item.sub });
                      setCmdOpen(false);
                    }}
                    className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm cursor-pointer text-left"
                    style={{
                      background: isSelected ? "var(--bg-hover)" : "transparent",
                    }}
                  >
                    <div className="flex items-center gap-2.5">
                      <Icon size={15} color="var(--text-secondary)" />
                      <span className="font-medium">{item.label}</span>
                    </div>
                    <span className="text-[11px]" style={{ color: "var(--text-muted)" }}>
                      {item.group}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Sidebar (6 Menus Only) */}
      <aside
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
            <Activity size={18} />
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

        <nav className="flex-1 space-y-1.5 overflow-y-auto">
          {NAV_ITEMS.map(({ id, labelKey, subKey, Icon }) => {
            const active = activeTab === id;
            const label = t(prefs.language, labelKey);
            const subtitle = t(prefs.language, subKey);
            return (
              <button
                key={id}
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
                  color={active ? "var(--bg-primary)" : "var(--text-secondary)"}
                />
                {!collapsed && (
                  <div className="min-w-0 leading-tight">
                    <div className="text-[13.5px] font-bold truncate">{label}</div>
                    <div
                      className="text-[11px] truncate"
                      style={{
                        color: active ? "var(--bg-primary)" : "var(--text-muted)",
                        opacity: active ? 0.8 : 1,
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
                  Dark black
                </button>
                <button
                  type="button"
                  className={theme === "light" ? "on" : ""}
                  onClick={() => setTheme("light")}
                >
                  Light white
                </button>
              </div>
            </div>
          ) : (
            <button
              onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
              className="w-full btn-secondary justify-center text-xs"
              title={theme === "dark" ? "Switch to Light white theme" : "Switch to Dark black theme"}
            >
              {theme === "dark" ? <Sun size={14} /> : <Moon size={14} />}
            </button>
          )}

          <button
            onClick={() => setCollapsed((c) => !c)}
            className="w-full btn-secondary justify-center text-xs"
            title={collapsed ? "Expand Sidebar" : "Collapse Sidebar"}
          >
            {collapsed ? <ChevronRight size={14} /> : <ChevronLeft size={14} />}
            {!collapsed && <span>Collapse</span>}
          </button>

          {!collapsed && (
            <div
              className="text-[11px] font-mono-num text-center"
              style={{ color: "var(--text-muted)" }}
            >
              Probiq v2.5.0
            </div>
          )}
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <header
          className="h-12 px-6 border-b flex items-center justify-between shrink-0 text-xs"
          style={{
            background: "var(--bg-secondary)",
            borderColor: "var(--border)",
            color: "var(--text-secondary)",
          }}
        >
          <div className="flex items-center gap-3">
            <span className="font-semibold" style={{ color: "var(--text-primary)" }}>
              {currentNav ? `${t(prefs.language, currentNav.labelKey)} — ${t(prefs.language, currentNav.subKey)}` : "Probiq"}
            </span>
            <span style={{ color: "var(--border)" }}>|</span>
            <span className="font-mono-num" style={{ color: isTauriRuntime() ? "var(--green)" : "var(--yellow)" }}>
              {isTauriRuntime() ? "Desktop Native IPC" : "Desktop UI Preview"}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
              className="btn-secondary py-1 px-2.5 text-xs"
              title="Toggle Dark black / Light white theme"
            >
              {theme === "dark" ? <Sun size={13} /> : <Moon size={13} />}
              <span>{theme === "dark" ? "Light" : "Dark"}</span>
            </button>

            <button
              onClick={() => {
                setCmdOpen(true);
                setCmdQuery("");
              }}
              className="btn-secondary py-1 px-2.5 text-xs"
            >
              <Command size={12} /> Quick Jump
              <span className="font-mono-num text-[10px]" style={{ color: "var(--text-muted)" }}>
                Ctrl+K
              </span>
            </button>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto">
          {activeTab === "dashboard" && (
            <HomeHub prefs={prefs} onNavigate={navigate} />
          )}

          {activeTab === "diagnose" && (
            <div>
              <div
                className="px-6 py-2.5 border-b flex flex-wrap items-center gap-2"
                style={{
                  background: "var(--bg-secondary)",
                  borderColor: "var(--border)",
                }}
              >
                {DIAGNOSE_SUB_TABS.map(({ id, label, Icon }) => {
                  const active = diagnoseSubTab === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setDiagnoseSubTab(id)}
                      className={active ? "btn-primary py-1.5 px-3 text-xs" : "btn-secondary py-1.5 px-3 text-xs"}
                    >
                      <Icon size={13} />
                      {label}
                    </button>
                  );
                })}
              </div>

              {diagnoseSubTab === "lab" && (
                <LaptopTestLab
                  onToast={showToast}
                  initialSymptom={diagnoseSymptom}
                  prefs={prefs}
                />
              )}
              {diagnoseSubTab === "battery" && <BatteryTruthPanel />}
              {diagnoseSubTab === "locks" && <LockHistoryPanel />}
              {diagnoseSubTab === "capacity" && <CapacityVerifyTest onToast={showToast} />}
              {diagnoseSubTab === "benchmarks" && <Benchmarks onToast={showToast} />}
              {diagnoseSubTab === "utilities" && <Utilities onToast={showToast} />}
              {diagnoseSubTab === "network" && <NetworkSuite onToast={showToast} />}
              {diagnoseSubTab === "ai" && <AiAssistant onToast={showToast} />}
            </div>
          )}

          {activeTab === "monitor" && (
            <MonitorHub
              refreshIntervalMs={refreshIntervalMs}
              prefs={prefs}
              onOpenDiagnose={() => navigate("diagnose", { sub: "lab" })}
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
