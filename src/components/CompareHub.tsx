import { useEffect, useMemo, useState } from "react";
import { Copy, ExternalLink, GitCompare, Search } from "lucide-react";
import { MODEL_BASELINES, matchModelBaseline } from "../data/modelBaselines";
import { collectSystemIdentity, getSystemOverview } from "../services/backend";
import type { SystemIdentity, SystemOverview } from "../types/hardware";

interface CompareHubProps {
  onToast: (msg: string) => void;
}

export default function CompareHub({ onToast }: CompareHubProps) {
  const [identity, setIdentity] = useState<SystemIdentity | null>(null);
  const [overview, setOverview] = useState<SystemOverview | null>(null);
  const [search, setSearch] = useState("");
  const [copyMsg, setCopyMsg] = useState<string | null>(null);

  useEffect(() => {
    collectSystemIdentity().then(setIdentity).catch(() => {});
    getSystemOverview().then(setOverview).catch(() => {});
  }, []);

  const matched = useMemo(() => {
    if (!identity) return null;
    return matchModelBaseline(identity.model, identity.cpu_brand);
  }, [identity]);

  const filteredBaselines = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return MODEL_BASELINES;
    return MODEL_BASELINES.filter(
      (b) =>
        b.label.toLowerCase().includes(q) ||
        b.matchTokens.some((t) => t.toLowerCase().includes(q)) ||
        b.ramSlots.toLowerCase().includes(q)
    );
  }, [search]);

  const copyBaselineJson = () => {
    const ramGb = overview?.memory.total_bytes
      ? Math.round(overview.memory.total_bytes / 1024 ** 3)
      : identity?.total_memory_gb ?? null;
    const storageGb = overview
      ? Math.round(
          overview.disks
            .filter((d) => !d.is_removable)
            .reduce((acc, d) => acc + d.total_bytes, 0) /
            1000 ** 3
        )
      : null;

    const payload = {
      manufacturer: identity?.manufacturer ?? "Unknown",
      model: identity?.model ?? "Unknown",
      cpu: overview?.cpu.brand ?? identity?.cpu_brand ?? "Unknown",
      gpus: (overview?.gpus ?? identity?.gpus ?? []).map((g) => g.name),
      ram_gb: ramGb,
      storage_gb: storageGb,
      baseline: "curated-12-models",
      matched_baseline_id: matched?.id ?? null,
    };

    const json = JSON.stringify(payload, null, 2);
    navigator.clipboard
      ?.writeText(json)
      .then(() => {
        const msg =
          "Copied — nothing was sent anywhere. Sharing to a database is not built yet.";
        setCopyMsg(msg);
        onToast("Anonymised baseline JSON copied locally.");
      })
      .catch(() => onToast("Failed to copy JSON."));
  };

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
          <GitCompare size={22} color="var(--accent)" />
          Curated model baselines ({MODEL_BASELINES.length} models)
        </h1>
        <p className="text-sm mt-1" style={{ color: "var(--text-secondary)" }}>
          These are curated baselines — not measured percentiles from contributed scans. No scans have been uploaded; sharing is not built yet.
        </p>
      </div>

      {/* Matched unit summary */}
      <div className="card p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-bold text-base">
              This laptop:{" "}
              {identity
                ? `${identity.manufacturer} ${identity.model}`.trim()
                : "Detecting model..."}
            </h2>
            <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
              {identity?.cpu_brand || "Waiting for system identity"}
            </p>
          </div>
          <button
            type="button"
            className="btn-secondary text-xs"
            onClick={copyBaselineJson}
          >
            <Copy size={13} /> Copy anonymised baseline JSON
          </button>
        </div>

        {copyMsg && (
          <div className="text-xs font-medium" style={{ color: "var(--accent)" }}>
            {copyMsg}
          </div>
        )}

        {matched ? (
          <div
            className="rounded-xl p-4 space-y-2 text-xs"
            style={{
              background: "var(--bg-secondary)",
              border: "1px solid var(--accent)",
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-sm">Matched: {matched.label}</span>
              <a
                href={matched.serviceManualUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 underline font-semibold"
                style={{ color: "var(--accent)" }}
              >
                OEM Service Manual <ExternalLink size={12} />
              </a>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono-num">
              <div>
                <span style={{ color: "var(--text-muted)" }}>CPU Score:</span>{" "}
                {matched.expectedCpuScore[0].toLocaleString()}–
                {matched.expectedCpuScore[1].toLocaleString()}
              </div>
              <div>
                <span style={{ color: "var(--text-muted)" }}>Battery Wear:</span>{" "}
                {matched.batteryWearP10P90[0]}–{matched.batteryWearP10P90[1]}%
              </div>
              <div>
                <span style={{ color: "var(--text-muted)" }}>Load Temp:</span>{" "}
                {matched.loadTempP10P90[0]}–{matched.loadTempP10P90[1]}°C
              </div>
              <div>
                <span style={{ color: "var(--text-muted)" }}>OEM Charger:</span>{" "}
                {matched.oemChargerWattage}W
              </div>
            </div>
            <div style={{ color: "var(--text-secondary)" }}>
              <strong>Used market note:</strong> {matched.typicalUsedPricePkr} ·{" "}
              <strong>RAM:</strong> {matched.ramSlots} · <strong>M.2:</strong>{" "}
              {matched.m2Slots} slot(s)
            </div>
            <ul className="list-disc pl-4 space-y-0.5" style={{ color: "var(--text-secondary)" }}>
              {matched.knownTraps.map((trap) => (
                <li key={trap}>{trap}</li>
              ))}
            </ul>
          </div>
        ) : (
          <div
            className="rounded-xl p-3.5 text-xs"
            style={{
              background: "var(--bg-secondary)",
              border: "1px dashed var(--border)",
              color: "var(--text-secondary)",
            }}
          >
            <strong>No curated baseline yet for this model.</strong> Browse the{" "}
            {MODEL_BASELINES.length} reference models below to compare expected score, thermal, battery wear, and upgradeability ranges.
          </div>
        )}
      </div>

      {/* Reference list */}
      <div className="card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-bold text-base">All {MODEL_BASELINES.length} curated reference models</h2>
          <div className="relative w-full sm:w-72">
            <Search
              size={14}
              className="absolute left-3 top-1/2 -translate-y-1/2"
              color="var(--text-muted)"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter models (e.g. T480, EliteBook, XPS)..."
              className="w-full pl-8 pr-3 py-1.5 rounded-lg text-xs outline-none"
              style={{
                background: "var(--input-bg, var(--bg-primary))",
                border: "1px solid var(--border)",
                color: "var(--text-primary)",
              }}
            />
          </div>
        </div>

        <div className="space-y-2.5">
          {filteredBaselines.map((b) => (
            <div
              key={b.id}
              className="rounded-xl p-4 space-y-1.5 text-xs"
              style={{
                background: "var(--bg-secondary)",
                border:
                  matched?.id === b.id
                    ? "1px solid var(--accent)"
                    : "1px solid var(--border)",
              }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-bold text-sm">{b.label}</div>
                <div className="flex items-center gap-3">
                  <span className="font-mono-num" style={{ color: "var(--accent)" }}>
                    {b.typicalUsedPricePkr}
                  </span>
                  <a
                    href={b.serviceManualUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 underline"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    Manual <ExternalLink size={11} />
                  </a>
                </div>
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1 font-mono-num" style={{ color: "var(--text-secondary)" }}>
                <span>CPU: {b.expectedCpuScore[0].toLocaleString()}–{b.expectedCpuScore[1].toLocaleString()}</span>
                <span>Wear: {b.batteryWearP10P90[0]}–{b.batteryWearP10P90[1]}%</span>
                <span>Temp: {b.loadTempP10P90[0]}–{b.loadTempP10P90[1]}°C (max {b.maxSafeLoadTempC}°C)</span>
                <span>Charger: {b.oemChargerWattage}W</span>
                <span>RAM: {b.ramSlots}</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
