import { useCallback, useEffect, useState } from "react";
import { Copy, ExternalLink, Search } from "lucide-react";
import {
  collectSystemIdentity,
  getSystemOverview,
  runCounterfeitSsdAudit,
  runHardwareTest,
} from "../services/backend";
import {
  PRICE_COUNTRIES,
  buildMarketplaceListings,
  buildPriceSearchQuery,
  type MarketplaceLink,
  type PriceCountryCode,
  type PriceMatchMode,
} from "../services/priceFinder";
import type { SystemIdentity, TestStatus } from "../types/hardware";
import BuyerToolkit from "./BuyerToolkit";

interface BuyerHubProps {
  onToast: (msg: string) => void;
}

export default function BuyerHub({ onToast }: BuyerHubProps) {
  const [identity, setIdentity] = useState<SystemIdentity | null>(null);
  const [testStatuses, setTestStatuses] = useState<
    Record<string, { status: TestStatus; summary: string; details: string }>
  >({});

  // Live listing Price Finder state (prefilled from real detected specs, editable)
  const [country, setCountry] = useState<PriceCountryCode>("PK");
  const [matchBy, setMatchBy] = useState<PriceMatchMode>("cpu-gpu");
  const [modelName, setModelName] = useState("");
  const [cpuName, setCpuName] = useState("");
  const [gpuName, setGpuName] = useState("");
  const [ramGb, setRamGb] = useState("");
  const [searchResult, setSearchResult] = useState<{
    query: string;
    scoreBreakdown: string;
    error?: string;
    listings: MarketplaceLink[];
    countryLabel: string;
  } | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([
      collectSystemIdentity().catch(() => null),
      getSystemOverview().catch(() => null),
    ]).then(([id, ov]) => {
      if (!active) return;
      if (id) setIdentity(id);

      const detectedModel = [id?.manufacturer, id?.model].filter(Boolean).join(" ").trim();
      const detectedCpu = ov?.cpu.brand || id?.cpu_brand || "";
      const gpus = ov?.gpus?.length ? ov.gpus : id?.gpus ?? [];
      const detectedGpu = gpus
        .map((g) => g.name)
        .filter(Boolean)
        .join(" ");
      const detectedRam = ov?.memory.total_bytes
        ? String(Math.round(ov.memory.total_bytes / 1024 ** 3))
        : id?.total_memory_gb
          ? String(Math.round(id.total_memory_gb))
          : "";

      if (detectedModel) setModelName((prev) => prev || detectedModel);
      if (detectedCpu) setCpuName((prev) => prev || detectedCpu);
      if (detectedGpu) setGpuName((prev) => prev || detectedGpu);
      if (detectedRam) setRamGb((prev) => prev || detectedRam);
    });
    return () => {
      active = false;
    };
  }, []);

  const handleRunProbe = useCallback(async (id: string): Promise<TestStatus> => {
    try {
      const res = await runHardwareTest(id);
      setTestStatuses((prev) => ({
        ...prev,
        [id]: { status: res.status, summary: res.summary, details: res.details },
      }));
      return res.status;
    } catch (e) {
      setTestStatuses((prev) => ({
        ...prev,
        [id]: { status: "warning", summary: String(e), details: "" },
      }));
      return "warning";
    }
  }, []);

  const handleCounterfeitSsd = useCallback(
    async (advBus: string, advGb: number): Promise<TestStatus> => {
      try {
        const res = await runCounterfeitSsdAudit(advBus, advGb);
        setTestStatuses((prev) => ({
          ...prev,
          counterfeit_ssd_audit: {
            status: res.status,
            summary: res.summary,
            details: res.details,
          },
        }));
        return res.status;
      } catch (e) {
        setTestStatuses((prev) => ({
          ...prev,
          counterfeit_ssd_audit: { status: "warning", summary: String(e), details: "" },
        }));
        return "warning";
      }
    },
    []
  );

  const runSearch = () => {
    const built = buildPriceSearchQuery({
      mode: matchBy,
      model: modelName,
      cpu: cpuName,
      gpu: gpuName,
      ramGb,
    });
    const countryLabel =
      PRICE_COUNTRIES.find((c) => c.code === country)?.label ?? country;

    if (built.error) {
      setSearchResult({
        query: "",
        scoreBreakdown: built.scoreBreakdown,
        error: built.error,
        listings: [],
        countryLabel,
      });
      return;
    }

    setSearchResult({
      query: built.query,
      scoreBreakdown: built.scoreBreakdown,
      listings: buildMarketplaceListings(country, built.query),
      countryLabel,
    });
  };

  const copySearchWords = () => {
    const built = buildPriceSearchQuery({
      mode: matchBy,
      model: modelName,
      cpu: cpuName,
      gpu: gpuName,
      ramGb,
    });
    if (!built.query) {
      onToast(built.error ?? "Enter search specs first.");
      return;
    }
    navigator.clipboard
      ?.writeText(built.query)
      .then(() => onToast(`Copied search query: "${built.query}"`))
      .catch(() => onToast("Unable to copy to clipboard."));
  };

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Buyer Tools &amp; Price Finder</h1>
        <p className="text-sm mt-1" style={{ color: "var(--text-secondary)" }}>
          Find real marketplace listings from your detected specs, then verify the seller&apos;s listing against what is actually inside.
        </p>
      </div>

      {/* Section 1: Price Finder */}
      <div
        className="card p-5 space-y-4"
        style={{ borderColor: "var(--accent)" }}
      >
        <div>
          <h2 className="text-lg font-bold">Find this laptop for sale</h2>
          <p className="text-xs mt-1" style={{ color: "var(--text-secondary)" }}>
            Pick your country and how to match. Probiq builds search links from your detected specs (editable below) and opens live marketplace listings in your browser — no invented prices.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <div>
            <label
              htmlFor="pf-country"
              className="block font-bold uppercase tracking-wider mb-1.5"
              style={{ color: "var(--text-muted)" }}
            >
              Country
            </label>
            <select
              id="pf-country"
              value={country}
              onChange={(e) => setCountry(e.target.value as PriceCountryCode)}
              className="w-full px-3 py-2 rounded-lg outline-none text-xs"
              style={{
                background: "var(--input-bg, var(--bg-primary))",
                border: "1px solid var(--border)",
                color: "var(--text-primary)",
              }}
            >
              {PRICE_COUNTRIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="pf-match"
              className="block font-bold uppercase tracking-wider mb-1.5"
              style={{ color: "var(--text-muted)" }}
            >
              Match by
            </label>
            <select
              id="pf-match"
              value={matchBy}
              onChange={(e) => setMatchBy(e.target.value as PriceMatchMode)}
              className="w-full px-3 py-2 rounded-lg outline-none text-xs"
              style={{
                background: "var(--input-bg, var(--bg-primary))",
                border: "1px solid var(--border)",
                color: "var(--text-primary)",
              }}
            >
              <option value="cpu-gpu">Same CPU + GPU (best)</option>
              <option value="model">Same model name</option>
              <option value="cpu">Same CPU only (more results)</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="pf-model"
              className="block font-bold uppercase tracking-wider mb-1.5"
              style={{ color: "var(--text-muted)" }}
            >
              Model name
            </label>
            <input
              id="pf-model"
              type="text"
              value={modelName}
              onChange={(e) => setModelName(e.target.value)}
              placeholder="e.g. Dell Inspiron 5559"
              className="w-full px-3 py-2 rounded-lg outline-none text-xs"
              style={{
                background: "var(--input-bg, var(--bg-primary))",
                border: "1px solid var(--border)",
                color: "var(--text-primary)",
              }}
            />
          </div>

          <div>
            <label
              htmlFor="pf-cpu"
              className="block font-bold uppercase tracking-wider mb-1.5"
              style={{ color: "var(--text-muted)" }}
            >
              CPU
            </label>
            <input
              id="pf-cpu"
              type="text"
              value={cpuName}
              onChange={(e) => setCpuName(e.target.value)}
              placeholder="e.g. i7-6500U"
              className="w-full px-3 py-2 rounded-lg outline-none text-xs"
              style={{
                background: "var(--input-bg, var(--bg-primary))",
                border: "1px solid var(--border)",
                color: "var(--text-primary)",
              }}
            />
          </div>

          <div>
            <label
              htmlFor="pf-gpu"
              className="block font-bold uppercase tracking-wider mb-1.5"
              style={{ color: "var(--text-muted)" }}
            >
              GPU
            </label>
            <input
              id="pf-gpu"
              type="text"
              value={gpuName}
              onChange={(e) => setGpuName(e.target.value)}
              placeholder="e.g. Radeon R5 M335"
              className="w-full px-3 py-2 rounded-lg outline-none text-xs"
              style={{
                background: "var(--input-bg, var(--bg-primary))",
                border: "1px solid var(--border)",
                color: "var(--text-primary)",
              }}
            />
          </div>

          <div>
            <label
              htmlFor="pf-ram"
              className="block font-bold uppercase tracking-wider mb-1.5"
              style={{ color: "var(--text-muted)" }}
            >
              RAM (GB)
            </label>
            <input
              id="pf-ram"
              type="number"
              value={ramGb}
              onChange={(e) => setRamGb(e.target.value)}
              placeholder="e.g. 16"
              className="w-full px-3 py-2 rounded-lg outline-none text-xs"
              style={{
                background: "var(--input-bg, var(--bg-primary))",
                border: "1px solid var(--border)",
                color: "var(--text-primary)",
              }}
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <button type="button" className="btn-primary text-xs" onClick={runSearch}>
            <Search size={14} /> Search listings
          </button>
          <button type="button" className="btn-secondary text-xs" onClick={copySearchWords}>
            <Copy size={14} /> Copy search words
          </button>
        </div>

        {searchResult && (
          <div className="space-y-3 pt-2">
            {searchResult.error ? (
              <div
                className="rounded-xl p-3.5 text-xs font-semibold"
                style={{
                  background: "rgba(245, 158, 11, 0.13)",
                  border: "1px solid rgba(245, 158, 11, 0.45)",
                  color: "var(--text-primary)",
                }}
              >
                {searchResult.error}
              </div>
            ) : (
              <>
                <div
                  className="rounded-xl p-3.5 text-xs space-y-1"
                  style={{
                    background: "rgba(25, 214, 124, 0.13)",
                    border: "1px solid rgba(25, 214, 124, 0.45)",
                    color: "var(--text-primary)",
                  }}
                >
                  <div className="font-semibold">
                    Searching for: <span className="font-mono-num">&ldquo;{searchResult.query}&rdquo;</span> in{" "}
                    {searchResult.countryLabel}
                  </div>
                  <div className="font-mono-num font-bold" style={{ color: "var(--accent)" }}>
                    Match score parts: {searchResult.scoreBreakdown} · listings under 60 are weak matches
                  </div>
                </div>

                <div className="space-y-2">
                  {searchResult.listings.map((item) => (
                    <div
                      key={item.name}
                      className="rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3"
                      style={{
                        background: "var(--bg-secondary)",
                        border: "1px solid var(--border)",
                      }}
                    >
                      <div>
                        <div className="font-bold text-sm">{item.name}</div>
                        <div className="text-xs" style={{ color: "var(--text-secondary)" }}>
                          {item.note}
                        </div>
                      </div>
                      <a
                        href={item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn-secondary text-xs"
                      >
                        Open listings <ExternalLink size={12} />
                      </a>
                    </div>
                  ))}
                </div>

                <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                  Tip: on eBay, &ldquo;sold listings&rdquo; show what buyers actually paid — that is the honest price, not the asking price. Probiq never scrapes or buys anything for you.
                </p>
              </>
            )}
          </div>
        )}
      </div>

      {/* Section 2: Listing Verifier & Buyer Toolkit */}
      <BuyerToolkit
        identity={identity}
        testStatuses={testStatuses}
        onRunProbe={handleRunProbe}
        onRunCounterfeitSsd={handleCounterfeitSsd}
        onToast={onToast}
      />
    </div>
  );
}
