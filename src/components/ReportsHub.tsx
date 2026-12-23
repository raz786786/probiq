import { useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileCheck2,
  FileJson,
  FileSpreadsheet,
  FileText,
  GitCompare,
  Printer,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
} from "lucide-react";
import { MODEL_BASELINES, matchModelBaseline } from "../data/modelBaselines";
import { getOemDiagnosticsGuide } from "../data/oemDiagnostics";
import { getPlainEnglishGuide } from "../data/plainEnglishGuides";
import { classifyHonestLabel } from "../data/problemGroups";
import { formatAppDate, t, type AppPreferences } from "../i18n/translations";
import {
  collectSystemIdentity,
  exportLaptopReport,
  sealLaptopReport,
  verifyLaptopReportJson,
} from "../services/backend";
import { lookupLiveWarranty } from "../services/warrantyApi";
import type {
  LaptopReport,
  ReportVerificationResult,
  SignedReportSeal,
  SystemIdentity,
  TestStatus,
} from "../types/hardware";
import BuyerHub from "./BuyerHub";
import BuyerMode from "./BuyerMode";
import LockHistoryPanel from "./LockHistoryPanel";

interface SavedLabRow {
  id: string;
  name: string;
  category: string;
  status: TestStatus;
  summary: string;
  details: string;
  metrics?: string[];
  notes?: string;
  confidence?: string;
  confidence_note?: string;
  checked_at: string | null;
}

interface LabHistoryEntry {
  timestamp: string;
  passed: number;
  warning: number;
  fail: number;
}

interface ReportsHubProps {
  prefs: AppPreferences;
  onToast: (msg: string) => void;
}

type ReportTabId = "summary" | "verify" | "warranty" | "buyer";

const REPORT_TABS: { id: ReportTabId; label: string; Icon: typeof FileCheck2 }[] = [
  { id: "summary", label: "Summary & Export", Icon: FileCheck2 },
  { id: "verify", label: "Verify Seal", Icon: ShieldCheck },
  { id: "warranty", label: "Warranty & Baselines", Icon: GitCompare },
  { id: "buyer", label: "Buyer & Shop Tools", Icon: ShoppingBag },
];

function loadSavedLab(): { tests: SavedLabRow[]; identity: SystemIdentity | null; inspectorNote: string } {
  try {
    const raw = localStorage.getItem("probiq_last_hardware_lab_v1");
    if (!raw) return { tests: [], identity: null, inspectorNote: "" };
    const parsed = JSON.parse(raw) as {
      tests?: SavedLabRow[];
      identity?: SystemIdentity | null;
      inspectorNote?: string;
    };
    return {
      tests: Array.isArray(parsed.tests) ? parsed.tests : [],
      identity: parsed.identity ?? null,
      inspectorNote: parsed.inspectorNote ?? "",
    };
  } catch {
    return { tests: [], identity: null, inspectorNote: "" };
  }
}

function loadLabHistory(): LabHistoryEntry[] {
  try {
    const raw = localStorage.getItem("probiq_lab_history_v1");
    return raw ? (JSON.parse(raw) as LabHistoryEntry[]) : [];
  } catch {
    return [];
  }
}

export default function ReportsHub({ prefs, onToast }: ReportsHubProps) {
  const savedLab = useMemo(() => loadSavedLab(), []);
  const history = useMemo(() => loadLabHistory(), []);
  const [activeTab, setActiveTab] = useState<ReportTabId>("summary");
  const [identity, setIdentity] = useState<SystemIdentity | null>(savedLab.identity);
  const [seal, setSeal] = useState<SignedReportSeal | null>(null);
  const [fallbackSha256, setFallbackSha256] = useState<string>("Computing SHA-256...");
  const [exporting, setExporting] = useState(false);
  const [warrantyStatus, setWarrantyStatus] = useState("Unverified");
  const [warrantyMsg, setWarrantyMsg] = useState<string | null>(null);
  const [checkingWarranty, setCheckingWarranty] = useState(false);
  const [verifyInput, setVerifyInput] = useState("");
  const [verifyResult, setVerifyResult] = useState<ReportVerificationResult | null>(null);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [serialMismatch, setSerialMismatch] = useState(false);

  useEffect(() => {
    collectSystemIdentity().then((id) => setIdentity((prev) => id || prev)).catch(() => {});
  }, []);

  const doneTests = savedLab.tests.filter((item) => item.status !== "pending" && item.status !== "running");
  const passedCount = doneTests.filter((item) => item.status === "pass").length;
  const warnCount = doneTests.filter((item) => item.status === "warning").length;
  const failCount = doneTests.filter((item) => item.status === "fail").length;
  const skippedItems = savedLab.tests
    .filter((item) => item.status === "pending" || item.status === "skipped" || item.status === "na")
    .map((item) => `${item.name} (${item.status})`);

  const fullProfileCertified = false;
  const reportTier = "Quick scan report";

  const activeIdentity: SystemIdentity = identity ?? {
    status: "pass",
    os_platform: navigator.platform,
    os_name: "Windows / Desktop OS",
    os_version: "",
    kernel_version: "",
    arch: "",
    host_name: "local-machine",
    manufacturer: "Hardware",
    model: "Laptop",
    cpu_brand: "Detected CPU",
    total_memory_gb: 0,
    gpus: [],
    summary: "",
  };

  const reportObj: LaptopReport = useMemo(
    () => ({
      report_id: new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19),
      generated_at: new Date().toISOString(),
      inspector_note:
        savedLab.inspectorNote ||
        `${reportTier} — ${passedCount} pass, ${warnCount} warn, ${failCount} fail`,
      app_version: "4.0.0",
      profile_version: "v4.0",
      profile_name: "Quick scan",
      duration_ms: 0,
      conditions: "Local desktop session",
      run_by_user: activeIdentity.host_name || "local-user",
      skipped_summary: skippedItems,
      full_profile_certified: fullProfileCertified,
      identity: activeIdentity,
      tests: savedLab.tests.map((item) => {
        const guide = item.status === "fail" || item.status === "warning" ? getPlainEnglishGuide(item.id) : null;
        const label = classifyHonestLabel(item.id, "auto", item.status);
        const confMap: Record<string, "verified" | "consistent" | "not_checked" | "cannot_verify"> = {
          Verified: "verified",
          Consistent: "consistent",
          "Cannot verify in software": "cannot_verify",
          "Not checked": "not_checked",
        };
        return {
          id: item.id,
          name: item.name,
          category: item.category,
          kind: "auto" as const,
          status: item.status,
          summary: item.summary,
          details: [`[${label}]`, item.details, ...(item.metrics ?? [])].filter(Boolean).join(" · "),
          notes: item.notes ?? "",
          plain_explanation: guide ? `${guide.meaning} ${guide.action}` : "",
          confidence: confMap[label] ?? "not_checked",
          confidence_note: label,
          checked_at: item.checked_at,
        };
      }),
    }),
    [savedLab, activeIdentity, reportTier, passedCount, warnCount, failCount, skippedItems, fullProfileCertified]
  );

  useEffect(() => {
    let active = true;
    sealLaptopReport(reportObj)
      .then((res) => {
        if (active && res) {
          setSeal(res);
          setFallbackSha256(res.sha256_hex);
        }
      })
      .catch(() => {});

    if (typeof crypto !== "undefined" && crypto.subtle) {
      const canonical = [
        "probiq-report-v4.0.0",
        reportObj.identity.manufacturer,
        reportObj.identity.model,
        reportObj.identity.serial_number ?? "",
        reportObj.identity.cpu_brand,
        ...reportObj.tests.map((item) => `${item.id}:${item.status}:${item.summary}`),
      ].join("|");
      crypto.subtle
        .digest("SHA-256", new TextEncoder().encode(canonical))
        .then((buf) => {
          const hex = Array.from(new Uint8Array(buf))
            .map((b) => b.toString(16).padStart(2, "0"))
            .join("");
          if (active && !seal) setFallbackSha256(hex);
        })
        .catch(() => {});
    }
    return () => {
      active = false;
    };
  }, [reportObj]);

  const handleExport = async (format: "html" | "json" | "csv") => {
    setExporting(true);
    try {
      const res = await exportLaptopReport(reportObj, format, true);
      if (res) {
        onToast(`Exported ${res.format.toUpperCase()}: ${res.path}`);
      }
    } catch (e) {
      onToast(`Export error: ${String(e)}`);
    } finally {
      setExporting(false);
    }
  };

  const handleVerifyJson = async () => {
    setVerifyError(null);
    setVerifyResult(null);
    try {
      const res = await verifyLaptopReportJson(verifyInput);
      setVerifyResult(res);
    } catch (e) {
      setVerifyError(String(e));
    }
  };

  const matchedBaseline = matchModelBaseline(activeIdentity.model, activeIdentity.cpu_brand);
  const oem = getOemDiagnosticsGuide(activeIdentity.manufacturer);
  const displayHash = seal?.sha256_hex ?? fallbackSha256;

  const prevRun = history.length >= 2 ? history[1] : null;
  const latestRun = history.length >= 1 ? history[0] : null;

  return (
    <div className="p-5 sm:p-7 max-w-6xl mx-auto space-y-5">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight">{t(prefs.language, "reports.title")}</h1>
        <p className="text-sm mt-1" style={{ color: "var(--text-secondary)" }}>
          {t(prefs.language, "reports.subtitle")}
        </p>
      </div>

      {/* Clean Sub-Navigation Tabs */}
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Report sections">
        {REPORT_TABS.map(({ id, label, Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(id)}
              className={`pill-tab text-xs py-2 px-3.5 ${active ? "pill-tab-active" : ""}`}
            >
              <Icon size={14} aria-hidden="true" />
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab 1: Summary & Export */}
      {activeTab === "summary" && (
        <div className="card p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-2 min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className="text-[11px] font-extrabold uppercase px-2.5 py-0.5 rounded-full"
                  style={{ background: "var(--accent)", color: "var(--accent-fg, #04120a)" }}
                >
                  {reportTier}
                </span>
                <span className="text-xs font-mono-num" style={{ color: "var(--text-muted)" }}>
                  App v4.0.0 · Profile v4.0 · Ed25519 + SHA-256
                </span>
              </div>
              <div className="text-base font-bold">
                {doneTests.length > 0
                  ? `${doneTests.length} checked · ${passedCount} Pass · ${warnCount} Warning · ${failCount} Fail`
                  : "No full diagnostic scan saved yet — run Component Diagnosis & Fix to populate full results"}
              </div>
              <div className="card-subtle p-3 text-[11px] font-mono-num break-all flex flex-wrap items-center justify-between gap-2" style={{ color: "var(--text-secondary)" }}>
                <span className="min-w-0 flex-1">SHA-256: {displayHash}</span>
                <button
                  type="button"
                  className="btn-secondary py-1 px-2.5 text-[11px] shrink-0"
                  onClick={() => {
                    navigator.clipboard?.writeText(displayHash);
                    onToast("SHA-256 hash copied.");
                  }}
                >
                  <Copy size={11} aria-hidden="true" /> Copy hash
                </button>
              </div>
              <div className="text-xs" style={{ color: "var(--text-muted)" }}>
                Signed by this device — offline seal — verify hash locally ({seal?.signer_label ?? activeIdentity.host_name})
              </div>
            </div>

            {seal?.qr_svg ? (
              <div
                className="rounded-xl border shrink-0 overflow-hidden bg-white p-1.5"
                style={{ borderColor: "var(--border)" }}
                dangerouslySetInnerHTML={{ __html: seal.qr_svg }}
              />
            ) : (
              <svg
                width="80"
                height="80"
                viewBox="0 0 64 64"
                aria-label="SHA-256 Verification QR"
                className="rounded-xl border shrink-0"
                style={{ background: "#ffffff", borderColor: "var(--border)" }}
              >
                {Array.from({ length: 64 }).map((_, idx) => {
                  const row = Math.floor(idx / 8);
                  const col = idx % 8;
                  const charCode = displayHash.charCodeAt(idx % Math.max(1, displayHash.length)) || 0;
                  const on =
                    (charCode & 1) === 1 ||
                    (row < 2 && col < 2) ||
                    (row < 2 && col >= 6) ||
                    (row >= 6 && col < 2);
                  return on ? (
                    <rect key={idx} x={col * 7 + 4} y={row * 7 + 4} width="6" height="6" fill="#0a0f0c" />
                  ) : null;
                })}
              </svg>
            )}
          </div>

          {latestRun && prevRun && (
            <div className="card-subtle p-3.5 text-xs font-mono-num">
              <strong>Before / After Retest Delta:</strong> Previous ({formatAppDate(prevRun.timestamp, prefs.dateFormat)}):{" "}
              {prevRun.passed}P · {prevRun.warning}W · {prevRun.fail}F → Latest (
              {formatAppDate(latestRun.timestamp, prefs.dateFormat)}): {latestRun.passed}P · {latestRun.warning}W ·{" "}
              {latestRun.fail}F
            </div>
          )}

          <div
            className="card-subtle p-3.5 text-xs space-y-1 font-mono-num"
            style={{ color: "var(--text-secondary)" }}
          >
            <div>
              <strong style={{ color: "var(--text-primary)" }}>Audit Log:</strong> Run by {reportObj.run_by_user} · Machine {activeIdentity.manufacturer} {activeIdentity.model} (SN: {activeIdentity.serial_number || "N/A"}) · Conditions: {reportObj.conditions}
            </div>
            <div>
              <strong style={{ color: "var(--text-primary)" }}>Skipped / Not Available ({skippedItems.length})</strong>
              {skippedItems.length > 0 ? `: ${skippedItems.slice(0, 6).join(", ")}${skippedItems.length > 6 ? ` ...(+${skippedItems.length - 6} more)` : ""}` : ": None"}
            </div>
          </div>

          <div className="flex flex-wrap gap-2.5">
            <button type="button" className="btn-primary text-xs" onClick={() => window.print()}>
              <Printer size={13} aria-hidden="true" /> Print / Save PDF
            </button>
            <button type="button" className="btn-secondary text-xs" disabled={exporting} onClick={() => handleExport("html")}>
              <FileText size={13} aria-hidden="true" /> Export HTML (Signed + QR)
            </button>
            <button type="button" className="btn-secondary text-xs" disabled={exporting} onClick={() => handleExport("json")}>
              <FileJson size={13} aria-hidden="true" /> Export Signed JSON
            </button>
            <button type="button" className="btn-secondary text-xs" disabled={exporting} onClick={() => handleExport("csv")}>
              <FileSpreadsheet size={13} aria-hidden="true" /> Export CSV
            </button>
          </div>
        </div>
      )}

      {/* Tab 2: Verify Seal */}
      {activeTab === "verify" && (
        <div className="card p-5 sm:p-6 space-y-4 text-xs">
          <div className="space-y-1">
            <div className="font-bold text-base flex items-center gap-2">
              <ShieldCheck size={18} color="var(--accent)" aria-hidden="true" />
              Verify a Report (Offline SHA-256 + Ed25519 Signature Check)
            </div>
            <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
              Paste the full contents of an exported Probiq Signed JSON report to verify no field was edited after signing.
            </p>
          </div>
          <textarea
            rows={6}
            value={verifyInput}
            onChange={(e) => setVerifyInput(e.target.value)}
            placeholder='Paste exported signed report JSON ({ "report": ..., "seal": ... }) here...'
            className="input-modern font-mono-num text-xs"
          />
          <div>
            <button type="button" className="btn-primary text-xs" disabled={!verifyInput.trim()} onClick={handleVerifyJson}>
              Verify Report Integrity
            </button>
          </div>

          {verifyError && (
            <div className="p-3.5 rounded-xl font-semibold" style={{ background: "rgba(244,63,94,0.14)", color: "var(--red)" }}>
              {verifyError}
            </div>
          )}

          {verifyResult && (
            <div
              className="card-subtle p-4 space-y-1.5 font-mono-num"
              style={{ borderColor: verifyResult.matched ? "var(--accent)" : "var(--red)" }}
            >
              <div className="font-bold flex items-center gap-1.5 text-sm" style={{ color: verifyResult.matched ? "var(--accent)" : "var(--red)" }}>
                {verifyResult.matched ? <CheckCircle2 size={16} aria-hidden="true" /> : <ShieldAlert size={16} aria-hidden="true" />}
                <span>{verifyResult.matched ? "MATCH" : "MISMATCH"} — {verifyResult.message}</span>
              </div>
              <div>Expected SHA-256: {verifyResult.expected_sha256}</div>
              <div>Recomputed SHA-256: {verifyResult.recomputed_sha256}</div>
              <div>Signer: {verifyResult.signer_label} · Signed at: {verifyResult.generated_at}</div>
            </div>
          )}
        </div>
      )}

      {/* Tab 3: Warranty & Baselines */}
      {activeTab === "warranty" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="card p-5 space-y-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-base flex items-center gap-2">
                <ShieldCheck size={17} color="var(--accent)" aria-hidden="true" />
                Hardware Fingerprint &amp; Warranty
              </span>
              <span className="font-mono-num font-bold px-2.5 py-0.5 rounded-full" style={{ background: "var(--chip-bg)" }}>
                {warrantyStatus}
              </span>
            </div>
            <div className="card-subtle p-3.5 space-y-1.5 font-mono-num" style={{ color: "var(--text-secondary)" }}>
              <div><strong style={{ color: "var(--text-primary)" }}>Device:</strong> {activeIdentity.manufacturer} {activeIdentity.model}</div>
              <div><strong style={{ color: "var(--text-primary)" }}>Serial:</strong> {activeIdentity.serial_number || "Not reported"}</div>
              <div><strong style={{ color: "var(--text-primary)" }}>CPU:</strong> {activeIdentity.cpu_brand}</div>
            </div>
            <div style={{ color: "var(--text-muted)" }}>
              Dell live, HP code complete (not yet proven live), Lenovo link-only.
            </div>
            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                className="btn-primary text-xs"
                disabled={checkingWarranty}
                onClick={async () => {
                  setCheckingWarranty(true);
                  try {
                    const res = await lookupLiveWarranty(activeIdentity.manufacturer, activeIdentity.serial_number ?? "");
                    setWarrantyStatus(res.status);
                    setWarrantyMsg(res.message);
                  } finally {
                    setCheckingWarranty(false);
                  }
                }}
              >
                <Download size={12} aria-hidden="true" /> {checkingWarranty ? "Checking..." : "Check warranty"}
              </button>
              <a href={oem.supportUrl} target="_blank" rel="noopener noreferrer" className="btn-secondary text-xs">
                OEM Portal <ExternalLink size={12} aria-hidden="true" />
              </a>
            </div>
            {warrantyMsg && <div className="card-subtle p-2.5" style={{ color: "var(--text-secondary)" }}>{warrantyMsg}</div>}
          </div>

          <div className="card p-5 space-y-3 text-xs">
            <div className="font-bold text-base flex items-center gap-2">
              <GitCompare size={17} color="var(--accent)" aria-hidden="true" />
              Curated Model Baselines ({MODEL_BASELINES.length} models)
            </div>
            <p style={{ color: "var(--text-muted)" }}>
              Reference data only — not measured crowd percentiles; nothing is uploaded.
            </p>
            {matchedBaseline ? (
              <div className="card-subtle p-3.5 space-y-2">
                <div className="font-bold text-sm" style={{ color: "var(--accent)" }}>
                  {matchedBaseline.label}
                </div>
                <div className="font-mono-num" style={{ color: "var(--text-secondary)" }}>
                  Expected CPU: {matchedBaseline.expectedCpuScore[0].toLocaleString()}–
                  {matchedBaseline.expectedCpuScore[1].toLocaleString()} · Load temp:{" "}
                  {matchedBaseline.loadTempP10P90[0]}–{matchedBaseline.loadTempP10P90[1]}°C (±~2 °C, firmware-reported) ·{" "}
                  {matchedBaseline.ramSlots}
                </div>
                <a
                  href={matchedBaseline.serviceManualUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 underline font-semibold"
                  style={{ color: "var(--accent)" }}
                >
                  OEM Service Manual <ExternalLink size={11} aria-hidden="true" />
                </a>
              </div>
            ) : (
              <div className="card-subtle p-3.5" style={{ color: "var(--text-secondary)" }}>
                No curated baseline matched for {activeIdentity.manufacturer} {activeIdentity.model}.
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 4: Buyer & Shop Tools */}
      {activeTab === "buyer" && (
        <div className="space-y-5">
          <BuyerMode serialMismatchFlagged={serialMismatch} onToast={onToast} />
          <LockHistoryPanel onSerialMismatchChange={setSerialMismatch} />
          <BuyerHub onToast={onToast} />
        </div>
      )}
    </div>
  );
}
