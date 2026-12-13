import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  Bot,
  ChevronLeft,
  ChevronRight,
  Command,
  Laptop,
  LayoutDashboard,
  Moon,
  Network,
  Search,
  Settings as SettingsIcon,
  Stethoscope,
  Sun,
  Wrench,
  Zap,
} from "lucide-react";
import AiAssistant from "./components/AiAssistant";
import Benchmarks from "./components/Benchmarks";
import Dashboard from "./components/Dashboard";
import Diagnostics from "./components/Diagnostics";
import LaptopTestLab from "./components/LaptopTestLab";
import NetworkSuite from "./components/NetworkSuite";
import Settings from "./components/Settings";
import Utilities from "./components/Utilities";
import { isTauriRuntime } from "./services/backend";

type TabId =
  | "dashboard"
  | "laptop-lab"
  | "benchmarks"
  | "diagnostics"
  | "utilities"
  | "network"
  | "ai"
  | "settings";

interface NavItem {
  id: TabId;
  label: string;
  group: string;
  Icon: typeof LayoutDashboard;
  shortcut: string;
  badge?: string;
}

const NAV_ITEMS: NavItem[] = [
  { id: "dashboard", label: "Overview", group: "Inspection", Icon: LayoutDashboard, shortcut: "1" },
  { id: "laptop-lab", label: "Hardware Lab (63)", group: "Inspection", Icon: Laptop, shortcut: "2", badge: "AUTO" },
  { id: "benchmarks", label: "Benchmarks & Stress", group: "Analysis", Icon: Zap, shortcut: "3" },
  { id: "diagnostics", label: "Health & Logs", group: "Analysis", Icon: Stethoscope, shortcut: "4" },
  { id: "utilities", label: "OS Utilities", group: "Toolkit", Icon: Wrench, shortcut: "5" },
  { id: "network", label: "Network Suite", group: "Toolkit", Icon: Network, shortcut: "6" },
  { id: "ai", label: "AI Advisor", group: "Toolkit", Icon: Bot, shortcut: "7" },
  { id: "settings", label: "Settings", group: "System", Icon: SettingsIcon, shortcut: "8" },
];

const GROUPS = ["Inspection", "Analysis", "Toolkit", "System"];

export default function App() {
  const [activeTab, setActiveTab] = useState<TabId>("dashboard");
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [accentColor, setAccentColor] = useState("#2563eb");
  const [refreshIntervalMs, setRefreshIntervalMs] = useState(1500);
  const [collapsed, setCollapsed] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [cmdQuery, setCmdQuery] = useState("");

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

  useEffect(() => {
    document.documentElement.style.setProperty("--accent", accentColor);
    document.documentElement.style.setProperty("--accent-hover", accentColor + "dd");
    document.documentElement.style.setProperty("--accent-glow", accentColor + "22");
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

  const filteredCommands = useMemo(() => {
    const q = cmdQuery.trim().toLowerCase();
    if (!q) return NAV_ITEMS;
    return NAV_ITEMS.filter(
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
                placeholder="Jump to module (Hardware Lab, Benchmarks, Network, Settings)..."
                className="w-full bg-transparent outline-none text-sm"
                style={{ color: "var(--text-primary)" }}
              />
              <span className="text-[11px] font-mono-num" style={{ color: "var(--text-muted)" }}>
                ESC
              </span>
            </div>
            <div className="p-2 max-h-72 overflow-y-auto space-y-1">
              {filteredCommands.map((item) => {
                const Icon = item.Icon;
                return (
                  <button
                    key={item.id}
                    onClick={() => {
                      setActiveTab(item.id);
                      setCmdOpen(false);
                    }}
                    className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm cursor-pointer text-left"
                    style={{
                      background: activeTab === item.id ? "var(--bg-hover)" : "transparent",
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

      {/* Sidebar */}
      <aside
        className="flex flex-col shrink-0 border-r"
        style={{
          width: collapsed ? 64 : 228,
          background: "var(--bg-secondary)",
          borderColor: "var(--border)",
          padding: "14px 10px",
        }}
      >
        <div className="flex items-center gap-2.5 px-2 mb-5 min-h-9">
          <div
            className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
            style={{ background: "var(--accent)", color: "#ffffff" }}
          >
            <Activity size={17} />
          </div>
          {!collapsed && (
            <div className="overflow-hidden">
              <div className="font-bold text-sm tracking-tight leading-tight">Probiq</div>
              <div className="text-[11px] font-mono-num" style={{ color: "var(--text-muted)" }}>
                Know what&apos;s inside
              </div>
            </div>
          )}
        </div>

        <nav className="flex-1 space-y-4 overflow-y-auto">
          {GROUPS.map((group) => (
            <div key={group} className="space-y-0.5">
              {!collapsed && (
                <div
                  className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider"
                  style={{ color: "var(--text-muted)" }}
                >
                  {group}
                </div>
              )}
              {NAV_ITEMS.filter((i) => i.group === group).map(({ id, label, Icon, badge }) => {
                const active = activeTab === id;
                return (
                  <button
                    key={id}
                    onClick={() => setActiveTab(id)}
                    title={collapsed ? label : undefined}
                    className="w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-[13px] cursor-pointer transition-colors"
                    style={{
                      background: active ? "var(--bg-hover)" : "transparent",
                      color: active ? "var(--text-primary)" : "var(--text-secondary)",
                      fontWeight: active ? 600 : 500,
                      borderLeft: active ? "2px solid var(--accent)" : "2px solid transparent",
                    }}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Icon
                        size={16}
                        className="shrink-0"
                        color={active ? "var(--accent)" : "var(--text-secondary)"}
                      />
                      {!collapsed && <span className="truncate">{label}</span>}
                    </div>
                    {!collapsed && badge && (
                      <span
                        className="text-[10px] font-mono-num font-bold px-1.5 py-0.5 rounded"
                        style={{
                          background: "var(--accent-glow)",
                          color: "var(--accent)",
                        }}
                      >
                        {badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="pt-3 border-t space-y-1.5" style={{ borderColor: "var(--border)" }}>
          <button
            onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
            className="w-full btn-secondary justify-center text-xs"
            title="Toggle Theme"
          >
            {theme === "dark" ? <Sun size={14} /> : <Moon size={14} />}
            {!collapsed && <span>{theme === "dark" ? "Light Surface" : "Dark Surface"}</span>}
          </button>

          <button
            onClick={() => setCollapsed((c) => !c)}
            className="w-full btn-secondary justify-center text-xs"
            title={collapsed ? "Expand Sidebar" : "Collapse Sidebar"}
          >
            {collapsed ? <ChevronRight size={14} /> : <ChevronLeft size={14} />}
            {!collapsed && <span>Collapse</span>}
          </button>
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
              {currentNav?.label}
            </span>
            <span style={{ color: "var(--border)" }}>|</span>
            <span className="font-mono-num" style={{ color: isTauriRuntime() ? "var(--green)" : "var(--yellow)" }}>
              {isTauriRuntime() ? "Rust Native IPC" : "Browser Preview"}
            </span>
          </div>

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
        </header>

        <main className="flex-1 overflow-y-auto">
          {activeTab === "dashboard" && (
            <Dashboard
              refreshIntervalMs={refreshIntervalMs}
              onOpenLaptopLab={() => setActiveTab("laptop-lab")}
            />
          )}
          {activeTab === "laptop-lab" && <LaptopTestLab onToast={showToast} />}
          {activeTab === "benchmarks" && <Benchmarks onToast={showToast} />}
          {activeTab === "diagnostics" && <Diagnostics />}
          {activeTab === "utilities" && <Utilities onToast={showToast} />}
          {activeTab === "network" && <NetworkSuite onToast={showToast} />}
          {activeTab === "ai" && <AiAssistant onToast={showToast} />}
          {activeTab === "settings" && (
            <Settings
              theme={theme}
              onThemeChange={setTheme}
              accentColor={accentColor}
              onAccentChange={setAccentColor}
              refreshIntervalMs={refreshIntervalMs}
              onRefreshIntervalChange={setRefreshIntervalMs}
            />
          )}
        </main>
      </div>
    </div>
  );
}
