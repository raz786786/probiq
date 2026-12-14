import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  Bot,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Command,
  GitCompare,
  Home,
  Laptop,
  Moon,
  Network,
  Search,
  ShoppingBag,
  Stethoscope,
  Store,
  Sun,
  Wrench,
  Zap,
} from "lucide-react";
import AiAssistant from "./components/AiAssistant";
import Benchmarks from "./components/Benchmarks";
import BuyerHub from "./components/BuyerHub";
import CompareHub from "./components/CompareHub";
import Diagnostics from "./components/Diagnostics";
import HomeHub, { type CheckSubTabId, type MainMenuId } from "./components/HomeHub";
import LaptopTestLab from "./components/LaptopTestLab";
import NetworkSuite from "./components/NetworkSuite";
import ShopHub from "./components/ShopHub";
import Utilities from "./components/Utilities";
import { isTauriRuntime } from "./services/backend";

interface NavItem {
  id: MainMenuId;
  label: string;
  subtitle: string;
  Icon: typeof Home;
}

const NAV_ITEMS: NavItem[] = [
  { id: "home", label: "Home", subtitle: "Start here", Icon: Home },
  { id: "check", label: "Check", subtitle: "71 tests · 12 guided", Icon: CheckCircle2 },
  { id: "buyer", label: "Buyer", subtitle: "Verify + find prices", Icon: ShoppingBag },
  { id: "compare", label: "Compare", subtitle: "Model baselines", Icon: GitCompare },
  { id: "shop", label: "Shop", subtitle: "Warranty + settings", Icon: Store },
];

interface CheckSubItem {
  id: CheckSubTabId;
  label: string;
  Icon: typeof Laptop;
}

const CHECK_SUB_TABS: CheckSubItem[] = [
  { id: "lab", label: "71 Tests & 12 Guided", Icon: Laptop },
  { id: "benchmarks", label: "Benchmarks & Stress", Icon: Zap },
  { id: "diagnostics", label: "Health & Logs", Icon: Stethoscope },
  { id: "utilities", label: "OS Utilities", Icon: Wrench },
  { id: "network", label: "Network Suite", Icon: Network },
  { id: "ai", label: "AI Advisor", Icon: Bot },
];

interface QuickJumpItem {
  key: string;
  label: string;
  group: string;
  tab: MainMenuId;
  sub?: CheckSubTabId;
  Icon: typeof Home;
}

const QUICK_JUMPS: QuickJumpItem[] = [
  { key: "home", label: "Home — Start here & live hardware", group: "Menu", tab: "home", Icon: Home },
  { key: "check-lab", label: "Check — 71 Hardware Tests & 12 Guided", group: "Check", tab: "check", sub: "lab", Icon: Laptop },
  { key: "check-bench", label: "Benchmarks & Stress (CPU / GPU / Thermal)", group: "Check", tab: "check", sub: "benchmarks", Icon: Zap },
  { key: "check-diag", label: "Health & Logs (System Events & Score)", group: "Check", tab: "check", sub: "diagnostics", Icon: Stethoscope },
  { key: "check-util", label: "OS Utilities (Maintenance & Cleanup)", group: "Check", tab: "check", sub: "utilities", Icon: Wrench },
  { key: "check-net", label: "Network Suite (Speed, Ping, DNS & Ports)", group: "Check", tab: "check", sub: "network", Icon: Network },
  { key: "check-ai", label: "AI Advisor (Hardware Diagnostic Report)", group: "Check", tab: "check", sub: "ai", Icon: Bot },
  { key: "buyer", label: "Buyer — Price Finder & Seller Listing Verifier", group: "Buyer", tab: "buyer", Icon: ShoppingBag },
  { key: "compare", label: "Compare — 12 Curated Model Baselines", group: "Compare", tab: "compare", Icon: GitCompare },
  { key: "shop", label: "Shop & Settings — Warranty Lookup & API Keys", group: "Shop", tab: "shop", Icon: Store },
];

const DARK_TEXT_ACCENTS = new Set(["#19d67c", "#10b981", "#06b6d4", "#f59e0b"]);

export default function App() {
  const [activeTab, setActiveTab] = useState<MainMenuId>("home");
  const [checkSubTab, setCheckSubTab] = useState<CheckSubTabId>("lab");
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

  const navigate = (tab: MainMenuId, checkSub?: CheckSubTabId) => {
    setActiveTab(tab);
    if (checkSub) setCheckSubTab(checkSub);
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
                placeholder="Jump to module (Home, Check, Price Finder, Benchmarks, Settings)..."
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
                  activeTab === item.tab && (!item.sub || checkSubTab === item.sub);
                return (
                  <button
                    key={item.key}
                    onClick={() => {
                      navigate(item.tab, item.sub);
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

      {/* Sidebar */}
      <aside
        className="flex flex-col shrink-0 border-r"
        style={{
          width: collapsed ? 72 : 244,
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
                Know what&apos;s inside
              </div>
            </div>
          )}
        </div>

        <nav className="flex-1 space-y-1.5 overflow-y-auto">
          {NAV_ITEMS.map(({ id, label, subtitle, Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                onClick={() => setActiveTab(id)}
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
              Probiq v2.3.0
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
              {currentNav?.label} — {currentNav?.subtitle}
            </span>
            <span style={{ color: "var(--border)" }}>|</span>
            <span className="font-mono-num" style={{ color: isTauriRuntime() ? "var(--green)" : "var(--yellow)" }}>
              {isTauriRuntime() ? "Rust Native IPC" : "Browser Preview"}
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
          {activeTab === "home" && (
            <HomeHub refreshIntervalMs={refreshIntervalMs} onNavigate={navigate} />
          )}

          {activeTab === "check" && (
            <div>
              <div
                className="px-6 py-2.5 border-b flex flex-wrap items-center gap-2"
                style={{
                  background: "var(--bg-secondary)",
                  borderColor: "var(--border)",
                }}
              >
                {CHECK_SUB_TABS.map(({ id, label, Icon }) => {
                  const active = checkSubTab === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setCheckSubTab(id)}
                      className={active ? "btn-primary py-1.5 px-3 text-xs" : "btn-secondary py-1.5 px-3 text-xs"}
                    >
                      <Icon size={13} />
                      {label}
                    </button>
                  );
                })}
              </div>

              {checkSubTab === "lab" && <LaptopTestLab onToast={showToast} />}
              {checkSubTab === "benchmarks" && <Benchmarks onToast={showToast} />}
              {checkSubTab === "diagnostics" && <Diagnostics />}
              {checkSubTab === "utilities" && <Utilities onToast={showToast} />}
              {checkSubTab === "network" && <NetworkSuite onToast={showToast} />}
              {checkSubTab === "ai" && <AiAssistant onToast={showToast} />}
            </div>
          )}

          {activeTab === "buyer" && <BuyerHub onToast={showToast} />}

          {activeTab === "compare" && <CompareHub onToast={showToast} />}

          {activeTab === "shop" && (
            <ShopHub
              theme={theme}
              onThemeChange={setTheme}
              accentColor={accentColor}
              onAccentChange={setAccentColor}
              refreshIntervalMs={refreshIntervalMs}
              onRefreshIntervalChange={setRefreshIntervalMs}
              onOpenShopMode={() => navigate("check", "lab")}
              onToast={showToast}
            />
          )}
        </main>
      </div>
    </div>
  );
}
