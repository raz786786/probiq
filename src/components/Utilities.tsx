import { useEffect, useMemo, useState } from "react";
import { Play, Search, Terminal, Wrench } from "lucide-react";
import { listUtilities, runUtility } from "../services/backend";
import type { UtilityItem, UtilityRunResult } from "../types/hardware";

interface UtilitiesProps {
  onToast: (msg: string) => void;
}

const CATEGORIES = ["all", "cleaner", "network", "processes", "power", "system"];

export default function Utilities({ onToast }: UtilitiesProps) {
  const [items, setItems] = useState<UtilityItem[]>([]);
  const [category, setCategory] = useState("all");
  const [query, setQuery] = useState("");
  const [runningId, setRunningId] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<UtilityRunResult | null>(null);

  useEffect(() => {
    listUtilities().then(setItems).catch(() => {});
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((u) => {
      if (category !== "all" && u.category !== category) return false;
      if (!q) return true;
      return (
        u.name.toLowerCase().includes(q) ||
        u.description.toLowerCase().includes(q) ||
        u.category.toLowerCase().includes(q)
      );
    });
  }, [items, category, query]);

  const handleRun = async (u: UtilityItem) => {
    setRunningId(u.id);
    try {
      const res = await runUtility(u.id);
      setLastResult(res);
      onToast(`${u.name}: ${res.summary}`);
    } catch (e) {
      onToast(`Utility error: ${String(e)}`);
    } finally {
      setRunningId(null);
    }
  };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">OS-Aware Utilities Hub</h1>
          <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
            Cross-platform system tools + native Windows, Linux & macOS adapters
          </p>
        </div>

        <div
          className="flex items-center gap-2 px-3 py-2 rounded-xl w-full sm:w-72"
          style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}
        >
          <Search size={15} color="var(--text-muted)" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search utilities..."
            className="bg-transparent outline-none text-sm w-full"
            style={{ color: "var(--text-primary)" }}
          />
        </div>
      </div>

      {/* Category Pills */}
      <div className="flex flex-wrap gap-2">
        {CATEGORIES.map((c) => (
          <button
            key={c}
            onClick={() => setCategory(c)}
            className={category === c ? "btn-primary" : "btn-secondary"}
          >
            {c.toUpperCase()}
          </button>
        ))}
      </div>

      {/* Utilities Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {filtered.map((u) => (
          <div
            key={u.id}
            className="card p-4 flex flex-col justify-between gap-3"
            style={{ opacity: u.available_on_current_os ? 1 : 0.55 }}
          >
            <div className="space-y-1.5">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 font-semibold text-sm">
                  <Wrench size={14} color="var(--accent)" />
                  <span>{u.name}</span>
                </div>
                <span
                  className="text-[10px] font-bold px-2 py-0.5 rounded-full uppercase whitespace-nowrap shrink-0"
                  style={{
                    background: "var(--bg-hover)",
                    color: u.available_on_current_os ? "var(--cyan)" : "var(--text-muted)",
                  }}
                >
                  {u.supported_os === "all" ? "All OS" : u.supported_os}
                </span>
              </div>
              <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                {u.description}
              </p>
            </div>

            <div className="flex items-center justify-between pt-2 border-t" style={{ borderColor: "var(--border)" }}>
              <span className="text-[11px] uppercase" style={{ color: "var(--text-muted)" }}>
                {u.category} · {u.risk}
              </span>
              <button
                className="btn-primary"
                disabled={!u.available_on_current_os || runningId !== null}
                onClick={() => handleRun(u)}
              >
                <Play size={12} />
                {runningId === u.id
                  ? "Running..."
                  : u.available_on_current_os
                  ? "Run"
                  : "Other OS"}
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Output Console */}
      {lastResult && (
        <div className="card p-5 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <div className="flex items-center gap-2 font-semibold">
              <Terminal size={15} color={lastResult.success ? "var(--green)" : "var(--red)"} />
              <span>
                {lastResult.id} — {lastResult.summary}
              </span>
            </div>
            <span style={{ color: "var(--text-muted)" }}>{lastResult.duration_ms} ms</span>
          </div>
          <pre
            className="p-3.5 rounded-xl text-xs font-mono overflow-x-auto max-h-64 overflow-y-auto whitespace-pre-wrap"
            style={{ background: "var(--bg-primary)", border: "1px solid var(--border)" }}
          >
            {lastResult.output}
          </pre>
        </div>
      )}
    </div>
  );
}
