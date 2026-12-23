import { useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  FolderSearch,
  Package,
  RefreshCw,
  Search,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import {
  isTauriRuntime,
  removeAppLeftovers,
  scanAppLeftovers,
  scanInstalledApps,
  uninstallApps,
} from "../services/backend";
import type {
  InstalledApp,
  LeftoverItem,
  UninstallOutcome,
} from "../types/hardware";

interface BulkUninstallerProps {
  onToast: (msg: string) => void;
}

type SourceFilter = "all" | "desktop" | "store";
type SortMode = "size" | "name";

function formatSizeMb(mb: number): string {
  if (!mb || mb <= 0) return "—";
  if (mb >= 1024) return `${(mb / 1024).toFixed(2)} GB`;
  return `${mb.toFixed(mb >= 100 ? 0 : 1)} MB`;
}

function formatSizeKb(kb: number): string {
  if (kb >= 1024 * 1024) return `${(kb / (1024 * 1024)).toFixed(2)} GB`;
  if (kb >= 1024) return `${(kb / 1024).toFixed(1)} MB`;
  return `${kb} KB`;
}

export default function BulkUninstaller({ onToast }: BulkUninstallerProps) {
  const [apps, setApps] = useState<InstalledApp[]>([]);
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>("all");
  const [sortMode, setSortMode] = useState<SortMode>("size");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [preferQuiet, setPreferQuiet] = useState(true);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [uninstalling, setUninstalling] = useState(false);
  const [outcomes, setOutcomes] = useState<UninstallOutcome[]>([]);

  const [leftovers, setLeftovers] = useState<LeftoverItem[]>([]);
  const [selectedLeftovers, setSelectedLeftovers] = useState<Set<string>>(new Set());
  const [scanningLeftovers, setScanningLeftovers] = useState(false);
  const [removingLeftovers, setRemovingLeftovers] = useState(false);

  const loadApps = async () => {
    setScanning(true);
    setError(null);
    try {
      const list = await scanInstalledApps();
      setApps(list);
      setSelectedIds(new Set());
      if (isTauriRuntime()) {
        onToast(`Found ${list.length} installed app(s).`);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setScanning(false);
    }
  };

  useEffect(() => {
    loadApps();
  }, []);

  const filteredApps = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = apps.filter((app) => {
      if (sourceFilter === "store" && app.source !== "Microsoft Store") return false;
      if (sourceFilter === "desktop" && app.source === "Microsoft Store") return false;
      if (!q) return true;
      return (
        app.name.toLowerCase().includes(q) ||
        app.publisher.toLowerCase().includes(q) ||
        app.source.toLowerCase().includes(q)
      );
    });
    return [...list].sort((a, b) => {
      if (sortMode === "name") return a.name.toLowerCase().localeCompare(b.name.toLowerCase());
      return b.size_mb - a.size_mb || a.name.toLowerCase().localeCompare(b.name.toLowerCase());
    });
  }, [apps, query, sourceFilter, sortMode]);

  const selectedApps = useMemo(
    () => apps.filter((a) => selectedIds.has(a.id)),
    [apps, selectedIds]
  );

  const totalSelectedMb = useMemo(
    () => selectedApps.reduce((sum, a) => sum + (a.size_mb || 0), 0),
    [selectedApps]
  );

  const toggleApp = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleUninstall = async () => {
    if (selectedApps.length === 0) return;
    setUninstalling(true);
    setConfirmOpen(false);
    try {
      const reqs = selectedApps.map((a) => ({
        id: a.id,
        name: a.name,
        source: a.source,
        uninstall_string: a.uninstall_string,
        quiet_uninstall_string: a.quiet_uninstall_string,
        package_full_name: a.package_full_name,
        prefer_quiet: preferQuiet,
      }));
      const res = await uninstallApps(reqs);
      setOutcomes(res);
      const okCount = res.filter((r) => r.ok).length;
      onToast(`Finished: ${okCount}/${res.length} app(s) removed.`);

      // Automatically scan leftovers for removed apps
      const okNames = selectedApps.map((a) => a.name);
      const okLocs = selectedApps.map((a) => a.install_location);
      setScanningLeftovers(true);
      const found = await scanAppLeftovers(okNames, okLocs);
      setLeftovers(found);
      setSelectedLeftovers(
        new Set(found.filter((f) => f.confidence === "High").map((f) => f.path))
      );
      setScanningLeftovers(false);
      await loadApps();
    } catch (e) {
      onToast(`Uninstall error: ${String(e)}`);
    } finally {
      setUninstalling(false);
    }
  };

  const handleScanLeftoversForSelected = async () => {
    if (selectedApps.length === 0) return;
    setScanningLeftovers(true);
    try {
      const found = await scanAppLeftovers(
        selectedApps.map((a) => a.name),
        selectedApps.map((a) => a.install_location)
      );
      setLeftovers(found);
      setSelectedLeftovers(
        new Set(found.filter((f) => f.confidence === "High").map((f) => f.path))
      );
      onToast(`Found ${found.length} leftover folder(s).`);
    } finally {
      setScanningLeftovers(false);
    }
  };

  const handleRecycleLeftovers = async () => {
    const targets = [...selectedLeftovers];
    if (targets.length === 0) return;
    setRemovingLeftovers(true);
    try {
      const res = await removeAppLeftovers(targets);
      const okSet = new Set(res.filter((r) => r.ok).map((r) => r.path));
      setLeftovers((prev) => prev.filter((item) => !okSet.has(item.path)));
      setSelectedLeftovers(new Set());
      onToast(`Moved ${okSet.size}/${res.length} leftover item(s) to Recycle Bin.`);
    } finally {
      setRemovingLeftovers(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Info + Scan */}
      <div className="card p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <div
            className="w-11 h-11 rounded-2xl flex items-center justify-center shrink-0"
            style={{ background: "rgba(139, 92, 246, 0.14)" }}
          >
            <Package size={21} color="#8b5cf6" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2 className="text-lg font-extrabold tracking-tight flex flex-wrap items-center gap-2">
              Bulk Uninstaller &amp; Leftover Cleaner
              <span
                className="text-[11px] font-mono-num font-bold px-2 py-0.5 rounded-full"
                style={{ background: "var(--chip-bg)", color: "var(--text-secondary)" }}
              >
                {apps.length} apps
              </span>
            </h2>
            <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
              Native Rust scanner (RBU-style) — removes desktop &amp; Store apps together, then moves leftover folders safely to the Recycle Bin.
            </p>
          </div>
        </div>

        <button
          type="button"
          className="btn-secondary text-xs py-2 px-3.5"
          disabled={scanning}
          onClick={loadApps}
        >
          <RefreshCw size={13} className={scanning ? "animate-spin" : ""} aria-hidden="true" />
          {scanning ? "Scanning..." : "Rescan Apps"}
        </button>
      </div>

      {/* Filters */}
      <div className="card p-4 flex flex-col lg:flex-row gap-3 lg:items-center justify-between">
        <div className="relative flex-1">
          <Search
            size={15}
            className="absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            color="var(--text-muted)"
            aria-hidden="true"
          />
          <input
            type="text"
            aria-label="Search installed apps"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search installed apps or publishers..."
            className="input-modern pl-10 text-xs"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(["all", "desktop", "store"] as SourceFilter[]).map((src) => (
            <button
              key={src}
              type="button"
              onClick={() => setSourceFilter(src)}
              className={`pill-tab text-xs capitalize ${sourceFilter === src ? "pill-tab-active" : ""}`}
            >
              {src === "all" ? "All sources" : src === "store" ? "Microsoft Store" : "Desktop"}
            </button>
          ))}
          <select
            aria-label="Sort apps"
            value={sortMode}
            onChange={(e) => setSortMode(e.target.value as SortMode)}
            className="input-modern text-xs w-auto py-1.5"
          >
            <option value="size">Largest first</option>
            <option value="name">Name (A–Z)</option>
          </select>
        </div>
      </div>

      {/* Selection Action Bar */}
      {selectedApps.length > 0 && (
        <div
          className="card p-4 flex flex-wrap items-center justify-between gap-3"
          style={{ borderColor: "var(--purple)", background: "rgba(139, 92, 246, 0.10)" }}
        >
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <span className="font-bold text-sm">
              {selectedApps.length} selected
              {totalSelectedMb > 0 ? ` (${formatSizeMb(totalSelectedMb)})` : ""}
            </span>
            <label className="inline-flex items-center gap-1.5 cursor-pointer" style={{ color: "var(--text-secondary)" }}>
              <input
                type="checkbox"
                checked={preferQuiet}
                onChange={(e) => setPreferQuiet(e.target.checked)}
              />
              Prefer quiet uninstall (no extra popups)
            </label>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="btn-secondary text-xs py-1.5 px-3"
              disabled={scanningLeftovers}
              onClick={handleScanLeftoversForSelected}
            >
              <FolderSearch size={13} aria-hidden="true" />
              {scanningLeftovers ? "Scanning..." : "Check Leftovers"}
            </button>
            <button
              type="button"
              className="btn-primary text-xs py-1.5 px-3.5"
              disabled={uninstalling}
              style={{ background: "var(--danger)", color: "#ffffff" }}
              onClick={() => setConfirmOpen(true)}
            >
              <Trash2 size={13} aria-hidden="true" />
              {uninstalling ? "Uninstalling..." : `Uninstall Selected (${selectedApps.length})`}
            </button>
          </div>
        </div>
      )}

      {/* Confirmation Box */}
      {confirmOpen && (
        <div
          className="card p-4 space-y-3 text-xs"
          style={{ borderColor: "var(--danger)", background: "rgba(244, 63, 94, 0.10)" }}
        >
          <div className="font-bold text-sm flex items-center gap-2" style={{ color: "var(--danger)" }}>
            <ShieldAlert size={16} aria-hidden="true" />
            Uninstall {selectedApps.length} app(s)?
          </div>
          <div style={{ color: "var(--text-secondary)" }}>
            {selectedApps.map((a) => a.name).join(", ")}. Afterward, Probiq will scan for leftover folders and let you review them before moving anything to the Recycle Bin.
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="btn-primary text-xs py-1.5 px-3.5"
              style={{ background: "var(--danger)", color: "#ffffff" }}
              onClick={handleUninstall}
            >
              Yes, Uninstall Now
            </button>
            <button
              type="button"
              className="btn-secondary text-xs py-1.5 px-3"
              onClick={() => setConfirmOpen(false)}
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {error && (
        <div className="card p-4 text-xs" style={{ color: "var(--danger)" }}>
          {error}
        </div>
      )}

      {/* App List */}
      <div className="card overflow-hidden">
        <div className="max-h-[420px] overflow-y-auto divide-y" style={{ borderColor: "var(--border)" }}>
          {filteredApps.length === 0 ? (
            <div className="p-8 text-center text-xs" style={{ color: "var(--text-muted)" }}>
              {scanning ? "Scanning installed programs..." : "No matching apps found."}
            </div>
          ) : (
            filteredApps.map((app) => {
              const checked = selectedIds.has(app.id);
              return (
                <label
                  key={app.id}
                  className="px-4 py-3 flex items-center justify-between gap-3 cursor-pointer hover:bg-[var(--bg-hover)]"
                  style={{
                    background: checked ? "var(--accent-soft)" : "transparent",
                    borderColor: "var(--border)",
                  }}
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleApp(app.id)}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold text-sm truncate">{app.name}</div>
                      <div className="text-[11px] truncate" style={{ color: "var(--text-muted)" }}>
                        {app.publisher || "Unknown publisher"}
                        {app.version ? ` · v${app.version}` : ""}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5 shrink-0">
                    <span
                      className="hidden sm:inline text-[10.5px] font-semibold px-2 py-0.5 rounded-full"
                      style={{
                        background:
                          app.source === "Microsoft Store"
                            ? "rgba(6, 182, 212, 0.14)"
                            : "var(--chip-bg)",
                        color:
                          app.source === "Microsoft Store"
                            ? "var(--cyan)"
                            : "var(--text-secondary)",
                      }}
                    >
                      {app.source}
                    </span>
                    <span className="font-mono-num text-xs font-semibold w-20 text-right" style={{ color: "var(--text-secondary)" }}>
                      {formatSizeMb(app.size_mb)}
                    </span>
                  </div>
                </label>
              );
            })
          )}
        </div>
      </div>

      {/* Outcomes */}
      {outcomes.length > 0 && (
        <div className="card p-4 space-y-2 text-xs">
          <div className="font-bold text-sm">Uninstall results</div>
          {outcomes.map((o) => (
            <div key={o.id} className="card-subtle px-3 py-2 flex items-center justify-between gap-3">
              <span className="font-semibold flex items-center gap-2">
                {o.ok ? (
                  <CheckCircle2 size={14} color="var(--green)" aria-hidden="true" />
                ) : (
                  <ShieldAlert size={14} color="var(--red)" aria-hidden="true" />
                )}
                {o.name}
              </span>
              <span style={{ color: "var(--text-secondary)" }}>{o.message}</span>
            </div>
          ))}
        </div>
      )}

      {/* Leftovers Review */}
      {leftovers.length > 0 && (
        <div className="card p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-bold text-sm flex items-center gap-2">
                <FolderSearch size={16} color="var(--cyan)" aria-hidden="true" />
                Leftover Folders Found ({leftovers.length})
              </h3>
              <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                Review each item below. Selected items move safely to the Recycle Bin so you can restore them anytime.
              </p>
            </div>
            <button
              type="button"
              className="btn-primary text-xs py-1.5 px-3.5"
              disabled={removingLeftovers || selectedLeftovers.size === 0}
              onClick={handleRecycleLeftovers}
            >
              <Trash2 size={13} aria-hidden="true" />
              {removingLeftovers
                ? "Moving..."
                : `Move ${selectedLeftovers.size} to Recycle Bin`}
            </button>
          </div>

          <div className="space-y-1.5">
            {leftovers.map((item) => {
              const checked = selectedLeftovers.has(item.path);
              const isHigh = item.confidence === "High";
              return (
                <label
                  key={item.path}
                  className="card-subtle px-3.5 py-2.5 flex items-center justify-between gap-3 cursor-pointer text-xs"
                >
                  <div className="flex items-start gap-2.5 min-w-0 flex-1">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setSelectedLeftovers((prev) => {
                          const next = new Set(prev);
                          if (next.has(item.path)) next.delete(item.path);
                          else next.add(item.path);
                          return next;
                        })
                      }
                      className="mt-0.5"
                    />
                    <div className="min-w-0">
                      <div className="font-mono-num truncate font-semibold">{item.path}</div>
                      <div style={{ color: "var(--text-muted)" }}>
                        {item.app_name} · {item.reason}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className="text-[10.5px] font-bold px-2 py-0.5 rounded-full"
                      style={{
                        background: isHigh ? "rgba(16, 185, 129, 0.14)" : "rgba(245, 158, 11, 0.14)",
                        color: isHigh ? "var(--green)" : "var(--yellow)",
                      }}
                    >
                      {item.confidence}
                    </span>
                    <span className="font-mono-num w-16 text-right" style={{ color: "var(--text-secondary)" }}>
                      {formatSizeKb(item.size_kb)}
                    </span>
                  </div>
                </label>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
