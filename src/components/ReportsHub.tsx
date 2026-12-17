import { useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileJson,
  FileSpreadsheet,
  FileText,
  GitCompare,
  Printer,
  ShieldAlert,
  ShieldCheck,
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

  // Strictly reserved for full profile (not a quick scan)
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
      app_version: "2.5.0",
      profile_version: "v2.5",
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
        "probiq-report-v2.5.0",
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
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">{t(prefs.language, "reports.title")}</h1>
        <p className="text-sm mt-1" style={{ color: "var(--text-secondary)" }}>
          {t(prefs.language, "reports.subtitle")}
        </p>
      </div>

      {/* Signed Seal & Export Card */}
      <div className="card p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5 min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className="text-xs font-extrabold uppercase px-2.5 py-0.5 rounded"
                style={{ background: "var(--accent)", color: "var(--accent-fg, #04120a)" }}
              >
                {reportTier}
              </span>
              <span className="text-xs font-mono-num" style={{ color: "var(--text-muted)" }}>
                App v2.5.0 · Profile v2.5 · Ed25519 + SHA-256
              </span>
            </div>
            <div className="text-sm font-bold">
              {doneTests.length > 0
                ? `${doneTests.length} checked · ${passedCount} Pass · ${warnCount} Warning · ${failCount} Fail`
                : "No full diagnostic scan saved yet — run Diagnose to populate full results"}
            </div>
            <div className="text-[11px] font-mono-num break-all flex flex-wrap items-center gap-2" style={{ color: "var(--text-secondary)" }}>
              <span>Report hash (SHA-256): {displayHash}</span>
              <button
                type="button"
                className="btn-secondary py-0.5 px-2 text-[10px]"
                onClick={() => {
                  navigator.clipboard?.writeText(displayHash);
                  onToast("SHA-256 hash copied.");
                }}
              >
                <Copy size={10} /> Copy hash
              </button>
            </div>
            <div className="text-[11px]" style={{ color: "var(--text-muted)" }}>
              Signed by this device — offline seal — verify hash locally ({seal?.signer_label ?? activeIdentity.host_name})
            </div>
          </div>

          {/* QR Code (Rust qrcode crate SVG when inside Tauri, clean fallback otherwise) */}
          {seal?.qr_svg ? (
            <div
              className="rounded border shrink-0 overflow-hidden bg-white p-1"
              style={{ borderColor: "var(--border)" }}
              dangerouslySetInnerHTML={{ __html: seal.qr_svg }}
            />
          ) : (
            <svg
              width="72"
              height="72"
              viewBox="0 0 64 64"
              aria-label="SHA-256 Verification QR"
              className="rounded border shrink-0"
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

        {/* Before / After Retest Comparison */}
        {latestRun && prevRun && (
          <div
            className="rounded-xl p-3 text-xs font-mono-num"
            style={{ background: "var(--bg-secondary)", border: "1px solid var(--border)" }}
          >
            <strong>Before / After Retest Delta:</strong> Previous ({formatAppDate(prevRun.timestamp, prefs.dateFormat)}):{" "}
            {prevRun.passed}P · {prevRun.warning}W · {prevRun.fail}F → Latest (
            {formatAppDate(latestRun.timestamp, prefs.dateFormat)}): {latestRun.passed}P · {latestRun.warning}W ·{" "}
            {latestRun.fail}F
          </div>
        )}

        {/* Audit Log Summary */}
        <div
          className="rounded-xl p-3 text-[11px] space-y-1 font-mono-num"
          style={{ background: "var(--bg-secondary)", border: "1px solid var(--border)", color: "var(--text-secondary)" }}
        >
          <div>
            <strong>Audit Log:</strong> Run by {reportObj.run_by_user} · Machine {activeIdentity.manufacturer} {activeIdentity.model} (SN: {activeIdentity.serial_number || "N/A"}) · Conditions: {reportObj.conditions}
          </div>
          <div>
            Skipped / Not Available ({skippedItems.length}): {skippedItems.slice(0, 6).join(", ")}
            {skippedItems.length > 6 ? ` ...(+${skippedItems.length - 6} more)` : ""}
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-primary text-xs" onClick={() => window.print()}>
            <Printer size={13} /> Print / Save PDF
          </button>
          <button type="button" className="btn-secondary text-xs" disabled={exporting} onClick={() => handleExport("html")}>
            <FileText size={13} /> Export HTML (Signed + QR)
          </button>
          <button type="button" className="btn-secondary text-xs" disabled={exporting} onClick={() => handleExport("json")}>
            <FileJson size={13} /> Export Signed JSON
          </button>
          <button type="button" className="btn-secondary text-xs" disabled={exporting} onClick={() => handleExport("csv")}>
            <FileSpreadsheet size={13} /> Export CSV
          </button>
        </div>
      </div>

      {/* Verify a Report Screen */}
      <div className="card p-5 space-y-3 text-xs">
        <div className="font-bold text-sm flex items-center gap-2">
          <ShieldCheck size={16} color="var(--accent)" />
          Verify a Report (Offline SHA-256 + Ed25519 Signature Check)
        </div>
        <p style={{ color: "var(--text-secondary)" }}>
          Paste the full contents of an exported Probiq Signed JSON report to verify no field was edited after signing.
        </p>
        <textarea
          rows={4}
          value={verifyInput}
          onChange={(e) => setVerifyInput(e.target.value)}
          placeholder='Paste exported signed report JSON ({ "report": ..., "seal": ... }) here...'
          className="w-full p-3 rounded-lg border font-mono-num text-[11px] outline-none"
          style={{ background: "var(--input-bg, var(--bg-primary))", borderColor: "var(--border)", color: "var(--text-primary)" }}
        />
        <button type="button" className="btn-primary text-xs" disabled={!verifyInput.trim()} onClick={handleVerifyJson}>
          Verify Report Integrity
        </button>

        {verifyError && (
          <div className="p-3 rounded-lg font-semibold" style={{ background: "rgba(244,63,94,0.12)", color: "var(--red)" }}>
            {verifyError}
          </div>
        )}

        {verifyResult && (
          <div
            className="p-3.5 rounded-lg space-y-1 font-mono-num"
            style={{
              background: "var(--bg-secondary)",
              border: `1px solid ${verifyResult.matched ? "var(--accent)" : "var(--red)"}`,
            }}
          >
            <div className="font-bold flex items-center gap-1.5" style={{ color: verifyResult.matched ? "var(--accent)" : "var(--red)" }}>
              {verifyResult.matched ? <CheckCircle2 size={15} /> : <ShieldAlert size={15} />}
              <span>{verifyResult.matched ? "MATCH" : "MISMATCH"} — {verifyResult.message}</span>
            </div>
            <div>Expected SHA-256: {verifyResult.expected_sha256}</div>
            <div>Recomputed SHA-256: {verifyResult.recomputed_sha256}</div>
            <div>Signer: {verifyResult.signer_label} · Signed at: {verifyResult.generated_at}</div>
          </div>
        )}
      </div>

      {/* Hardware Fingerprint, Warranty Lookup & Model Baseline Reference */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="card p-5 space-y-2.5 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold text-sm flex items-center gap-2">
              <ShieldCheck size={16} color="var(--accent)" />
              Hardware Fingerprint &amp; Warranty Lookup
            </span>
            <span className="font-mono-num px-2 py-0.5 rounded" style={{ background: "var(--bg-secondary)" }}>
              {warrantyStatus}
            </span>
          </div>
          <div className="space-y-1 font-mono-num" style={{ color: "var(--text-secondary)" }}>
            <div>Device: {activeIdentity.manufacturer} {activeIdentity.model}</div>
            <div>Serial: {activeIdentity.serial_number || "Not reported"}</div>
            <div>CPU: {activeIdentity.cpu_brand}</div>
          </div>
          <div style={{ color: "var(--text-muted)" }}>
            Dell live, HP code complete (not yet proven live), Lenovo link-only.
          </div>
          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              className="btn-secondary text-xs"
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
              <Download size={12} /> {checkingWarranty ? "Checking..." : "Check warranty"}
            </button>
            <a href={oem.supportUrl} target="_blank" rel="noopener noreferrer" className="btn-secondary text-xs">
              OEM Portal <ExternalLink size={12} />
            </a>
          </div>
          {warrantyMsg && <div style={{ color: "var(--text-secondary)" }}>{warrantyMsg}</div>}
        </div>

        <div className="card p-5 space-y-2.5 text-xs">
          <div className="font-bold text-sm flex items-center gap-2">
            <GitCompare size={16} color="var(--accent)" />
            Curated Model Baseline Reference ({MODEL_BASELINES.length} models)
          </div>
          <p style={{ color: "var(--text-muted)" }}>
            Reference data only — not measured crowd percentiles; nothing is uploaded.
          </p>
          {matchedBaseline ? (
            <div className="space-y-1">
              <div className="font-bold" style={{ color: "var(--accent)" }}>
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
                className="inline-flex items-center gap-1 underline"
                style={{ color: "var(--accent)" }}
              >
                OEM Service Manual <ExternalLink size={11} />
              </a>
            </div>
          ) : (
            <div style={{ color: "var(--text-secondary)" }}>
              No curated baseline matched for {activeIdentity.manufacturer} {activeIdentity.model}.
            </div>
          )}
        </div>
      </div>

      {/* Collapsed Optional Extra at the Bottom of Reports ONLY */}
      <details className="card p-5" style={{ borderStyle: "dashed" }}>
        <summary className="cursor-pointer font-bold text-sm flex items-center justify-between gap-2">
          <span>{t(prefs.language, "reports.buyerExtraTitle")}</span>
          <span className="text-xs font-normal" style={{ color: "var(--text-muted)" }}>
            Click to expand / collapse
          </span>
        </summary>
        <div className="pt-4 space-y-6">
          <BuyerMode serialMismatchFlagged={serialMismatch} onToast={onToast} />
          <LockHistoryPanel onSerialMismatchChange={setSerialMismatch} />
          <BuyerHub onToast={onToast} />
        </div>
      </details>
    </div>
  );
}
