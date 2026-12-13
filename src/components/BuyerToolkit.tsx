import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  ExternalLink,
  HardDrive,
  Laptop,
  Play,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  XOctagon,
} from "lucide-react";
import { OEM_DIAG_GUIDES, getOemDiagnosticsGuide } from "../data/oemDiagnostics";
import { getSystemOverview, launchBuiltinDiag } from "../services/backend";
import type { SystemIdentity, SystemOverview, TestStatus } from "../types/hardware";

interface BuyerToolkitProps {
  identity: SystemIdentity | null;
  testStatuses: Record<string, { status: TestStatus; summary: string; details: string }>;
  onRunProbe: (id: string) => Promise<TestStatus>;
  onRunCounterfeitSsd: (advBus: string, advGb: number) => Promise<TestStatus>;
  onToast: (msg: string) => void;
}

interface SpecMismatch {
  field: string;
  advertised: string;
  actual: string;
  ok: boolean;
  note: string;
}

const WIPE_CHECKLIST_KEY = "probiq_wipe_checklist_v1";

const WIPE_STEPS = [
  {
    id: "oem_key",
    label: "Verify genuine Windows activation (not KMS volume crack) before wiping",
  },
  {
    id: "no_mdm",
    label: "Confirm MDM / Autopilot / BitLocker / Computrace shows Clean Ownership",
  },
  {
    id: "backup_drivers",
    label: "Note OEM Wi-Fi/storage drivers or model number before formatting",
  },
  {
    id: "usb_installer",
    label: "Create a fresh USB installer using official Windows Media Creation Tool",
  },
  {
    id: "wipe_partitions",
    label: "Delete all existing seller partitions during Setup to clear leftovers/bloatware",
  },
  {
    id: "recheck_probiq",
    label: "Re-run Probiq after clean Windows install to confirm all drivers & activation",
  },
];

export default function BuyerToolkit({
  identity,
  testStatuses,
  onRunProbe,
  onRunCounterfeitSsd,
  onToast,
}: BuyerToolkitProps) {
  const [overview, setOverview] = useState<SystemOverview | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  // Feature 1: One-Click Spec Verifier
  const [advCpu, setAdvCpu] = useState("");
  const [advRamGb, setAdvRamGb] = useState("");
  const [advStorageGb, setAdvStorageGb] = useState("");
  const [advStorageType, setAdvStorageType] = useState<"Any" | "NVMe" | "SATA SSD" | "HDD">("Any");
  const [advGpu, setAdvGpu] = useState("");
  const [specReport, setSpecReport] = useState<SpecMismatch[] | null>(null);

  // Feature 2: Counterfeit SSD Check
  const [advSsdBus, setAdvSsdBus] = useState<"NVMe" | "SATA">("NVMe");
  const [advSsdSizeGb, setAdvSsdSizeGb] = useState<string>("512");

  // Feature 3: Fresh-Install / Wipe Checklist
  const [wipeChecked, setWipeChecked] = useState<Record<string, boolean>>(() => {
    try {
      const raw = localStorage.getItem(WIPE_CHECKLIST_KEY);
      return raw ? (JSON.parse(raw) as Record<string, boolean>) : {};
    } catch {
      return {};
    }
  });

  // Feature 4: OEM Diagnostics Guide
  const [oemBrandKey, setOemBrandKey] = useState<string>("");

  // Feature 5: Ownership / Lock Audit confirmations
  const [biosPwdChecked, setBiosPwdChecked] = useState(false);
  const [serialMatchesSticker, setSerialMatchesSticker] = useState(false);

  useEffect(() => {
    getSystemOverview().then(setOverview).catch(() => {});
  }, []);

  useEffect(() => {
    if (identity?.manufacturer && !oemBrandKey) {
      setOemBrandKey(getOemDiagnosticsGuide(identity.manufacturer).brandKey);
    }
  }, [identity, oemBrandKey]);

  useEffect(() => {
    try {
      localStorage.setItem(WIPE_CHECKLIST_KEY, JSON.stringify(wipeChecked));
    } catch {
      // Ignore
    }
  }, [wipeChecked]);

  const liveRamGb = overview ? Math.round(overview.memory.total_bytes / 1024 ** 3) : 0;
  const totalStorageGb = useMemo(() => {
    if (!overview) return 0;
    const sumBytes = overview.disks
      .filter((d) => !d.is_removable)
      .reduce((acc, d) => acc + d.total_bytes, 0);
    return Math.round(sumBytes / 1000 ** 3);
  }, [overview]);

  const gpuSummary = useMemo(() => {
    if (!overview || overview.gpus.length === 0) return "Integrated / Unknown";
    return overview.gpus.map((g) => g.name).join(" + ");
  }, [overview]);

  const runSpecVerification = () => {
    const rows: SpecMismatch[] = [];
    const actualCpu = overview?.cpu.brand ?? identity?.cpu_brand ?? "Unknown CPU";
    if (advCpu.trim()) {
      const normAct = actualCpu.toLowerCase();
      const tokens = advCpu
        .toLowerCase()
        .split(/[\s,-]+/)
        .filter((t) => t.length >= 2);
      const ok = tokens.every((tok) => normAct.includes(tok));
      rows.push({
        field: "CPU",
        advertised: advCpu.trim(),
        actual: actualCpu,
        ok,
        note: ok ? "Advertised CPU matches hardware" : "Mismatch: CPU model does not match listing!",
      });
    }

    const reqRam = Number(advRamGb);
    if (reqRam > 0) {
      const ok = liveRamGb >= reqRam - 1;
      rows.push({
        field: "RAM",
        advertised: `${reqRam} GB`,
        actual: `${liveRamGb} GB`,
        ok,
        note: ok ? "RAM capacity meets or exceeds listing" : `Missing ${reqRam - liveRamGb} GB of advertised RAM!`,
      });
    }

    const reqStorage = Number(advStorageGb);
    if (reqStorage > 0) {
      const minExpected = reqStorage * 0.85;
      const okCap = totalStorageGb >= minExpected;
      const diskKinds = overview?.disks.map((d) => d.kind).join(", ") || "Disk";
      const ssdCheckText = testStatuses.counterfeit_ssd_check?.summary ?? "";
      const typeMismatch =
        (advStorageType === "NVMe" && ssdCheckText.toLowerCase().includes("sata")) ||
        (advStorageType === "SATA SSD" && diskKinds.toLowerCase().includes("hdd"));
      const ok = okCap && !typeMismatch;
      rows.push({
        field: "Storage",
        advertised: `${reqStorage} GB ${advStorageType === "Any" ? "" : advStorageType}`.trim(),
        actual: `${totalStorageGb} GB (${diskKinds})`,
        ok,
        note: typeMismatch
          ? "Bus/drive type mismatch vs listing!"
          : okCap
            ? "Drive capacity matches (allow ~7% GiB/GB formatting margin)"
            : `Actual capacity (${totalStorageGb} GB) is lower than advertised ${reqStorage} GB!`,
      });
    }

    if (advGpu.trim()) {
      const normGpu = gpuSummary.toLowerCase();
      const tokens = advGpu
        .toLowerCase()
        .split(/[\s,-]+/)
        .filter((t) => t.length >= 2);
      const ok = tokens.every((tok) => normGpu.includes(tok));
      rows.push({
        field: "GPU",
        advertised: advGpu.trim(),
        actual: gpuSummary,
        ok,
        note: ok ? "GPU matches listing" : "Dedicated GPU missing or weaker model than advertised!",
      });
    }

    if (rows.length === 0) {
      onToast("Enter at least one seller listing spec (CPU, RAM, Storage, or GPU) to verify.");
      return;
    }
    setSpecReport(rows);
    const mismatches = rows.filter((r) => !r.ok).length;
    onToast(
      mismatches === 0
        ? "Spec Verifier: All checked seller specs match live hardware!"
        : `Spec Verifier: Found ${mismatches} listing mismatch(es)!`
    );
  };

  const ssdProbe = testStatuses.counterfeit_ssd_check;
  const freshProbe = testStatuses.fresh_install_audit;
  const stolenProbe = testStatuses.stolen_lock_audit;
  const mdmProbe = testStatuses.bitlocker_mdm;
  const biosProbe = testStatuses.bios_firmware_audit;
  const oemProbe = testStatuses.oem_driver_bios_audit;

  const oemGuide =
    OEM_DIAG_GUIDES.find((g) => g.brandKey === oemBrandKey) ??
    getOemDiagnosticsGuide(identity?.manufacturer ?? "");

  // Unified Ownership Verdict
  const lockSignals = [stolenProbe, mdmProbe, biosProbe, oemProbe].filter(Boolean);
  const anyFail = lockSignals.some((x) => x.status === "fail");
  const anyWarn = lockSignals.some((x) => x.status === "warning");
  const ownershipVerdict = anyFail
    ? {
        tier: "LOCKED / STOLEN RISK — DO NOT BUY",
        color: "var(--red)",
        bg: "rgba(220, 38, 38, 0.1)",
        Icon: XOctagon,
        msg: "Corporate MDM, Autopilot tenant, or critical driver/board lock detected.",
      }
    : anyWarn || !biosPwdChecked || !serialMatchesSticker
      ? {
          tier: "VERIFY BEFORE PAYING",
          color: "var(--yellow)",
          bg: "rgba(217, 119, 6, 0.1)",
          Icon: AlertTriangle,
          msg:
            anyWarn
              ? "Warning flag detected (BitLocker, Computrace service, or blank serial) — confirm BIOS Security & bottom sticker serial before paying."
              : "Run the audit and check both BIOS Supervisor Password and bottom-sticker serial boxes to confirm.",
        }
      : {
          tier: "CLEAN OWNERSHIP VERIFIED",
          color: "var(--green)",
          bg: "rgba(22, 163, 74, 0.1)",
          Icon: ShieldCheck,
          msg: "No corporate MDM/Autopilot lock, clean BIOS ownership, and serial confirmed.",
        };

  return (
    <div className="space-y-4">
      {/* Banner */}
      <div
        className="p-4 rounded-xl flex flex-wrap items-center justify-between gap-3"
        style={{ background: "var(--bg-secondary)", border: "1px solid var(--border)" }}
      >
        <div>
          <h2 className="text-sm font-bold flex items-center gap-2">
            <ClipboardCheck size={16} color="var(--accent)" />
            Used-Laptop Buyer Toolkit (5 Reddit Buyer-Requested Features)
          </h2>
          <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
            Compare against seller listing, detect fake/swapped SSDs, audit fresh Windows installs, launch OEM pre-boot diagnostics, and confirm stolen/MDM locks.
          </p>
        </div>
        <div className="text-xs font-mono-num" style={{ color: "var(--text-secondary)" }}>
          {overview ? `${overview.cpu.brand} · ${liveRamGb}GB RAM · ${totalStorageGb}GB Storage` : "Reading hardware..."}
        </div>
      </div>

      {/* 1. One-Click Spec Verifier */}
      <div className="card p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold flex items-center gap-2">
              <Laptop size={15} color="var(--accent)" /> 1. One-Click Listing Spec Verifier
            </h3>
            <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
              Type what the seller advertised (e.g., i5-1145G7, 16 GB RAM, 512 GB NVMe, RTX 3060) to catch downgraded specs instantly.
            </p>
          </div>
          <button type="button" className="btn-primary py-1.5 px-3 text-xs" onClick={runSpecVerification}>
            <Play size={13} /> Verify Seller Listing
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2 text-xs">
          <input
            type="text"
            value={advCpu}
            onChange={(e) => setAdvCpu(e.target.value)}
            placeholder="Advertised CPU (e.g. i5 11th / Ryzen 5)"
            className="px-2.5 py-1.5 rounded-lg outline-none"
            style={{ background: "var(--bg-primary)", border: "1px solid var(--border)", color: "var(--text-primary)" }}
          />
          <input
            type="number"
            value={advRamGb}
            onChange={(e) => setAdvRamGb(e.target.value)}
            placeholder="RAM GB (e.g. 16)"
            className="px-2.5 py-1.5 rounded-lg outline-none"
            style={{ background: "var(--bg-primary)", border: "1px solid var(--border)", color: "var(--text-primary)" }}
          />
          <input
            type="number"
            value={advStorageGb}
            onChange={(e) => setAdvStorageGb(e.target.value)}
            placeholder="Storage GB (e.g. 512)"
            className="px-2.5 py-1.5 rounded-lg outline-none"
            style={{ background: "var(--bg-primary)", border: "1px solid var(--border)", color: "var(--text-primary)" }}
          />
          <select
            value={advStorageType}
            onChange={(e) => setAdvStorageType(e.target.value as "Any" | "NVMe" | "SATA SSD" | "HDD")}
            className="px-2.5 py-1.5 rounded-lg outline-none"
            style={{ background: "var(--bg-primary)", border: "1px solid var(--border)", color: "var(--text-primary)" }}
          >
            <option value="Any">Any Storage Type</option>
            <option value="NVMe">Advertised NVMe</option>
            <option value="SATA SSD">Advertised SATA SSD</option>
            <option value="HDD">Advertised HDD</option>
          </select>
          <input
            type="text"
            value={advGpu}
            onChange={(e) => setAdvGpu(e.target.value)}
            placeholder="Advertised GPU (e.g. RTX 3060)"
            className="px-2.5 py-1.5 rounded-lg outline-none"
            style={{ background: "var(--bg-primary)", border: "1px solid var(--border)", color: "var(--text-primary)" }}
          />
        </div>

        <div className="text-[11px] font-mono-num" style={{ color: "var(--text-muted)" }}>
          Actual Detected: {overview?.cpu.brand ?? "..."} · {liveRamGb} GB RAM · {totalStorageGb} GB Disk · {gpuSummary} · {window.screen.width}×{window.screen.height}
        </div>

        {specReport && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
            {specReport.map((r) => (
              <div
                key={r.field}
                className="p-2.5 rounded-lg text-xs"
                style={{
                  background: r.ok ? "rgba(22, 163, 74, 0.08)" : "rgba(220, 38, 38, 0.1)",
                  borderLeft: `3px solid ${r.ok ? "var(--green)" : "var(--red)"}`,
                }}
              >
                <div className="font-bold flex items-center justify-between">
                  <span>{r.field}: {r.ok ? "MATCH" : "MISMATCH"}</span>
                  <span className="font-mono-num text-[11px]">{r.advertised} vs {r.actual}</span>
                </div>
                <div style={{ color: "var(--text-secondary)" }}>{r.note}</div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 2. Counterfeit SSD Check & 3. Fresh-Install Audit */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="card p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold flex items-center gap-2">
                <HardDrive size={15} color="var(--accent)" /> 2. Counterfeit SSD &amp; Bus Verifier
              </h3>
              <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                Checks NVMe vs SATA bus, real GiB capacity, and runs a 4 MB multi-offset aliasing check.
              </p>
            </div>
            <button
              type="button"
              className="btn-primary py-1.5 px-3 text-xs"
              disabled={busyKey !== null}
              onClick={async () => {
                setBusyKey("ssd");
                await onRunCounterfeitSsd(advSsdBus, Number(advSsdSizeGb));
                setBusyKey(null);
              }}
            >
              <RefreshCw size={12} className={busyKey === "ssd" ? "animate-spin" : ""} /> Run SSD Authenticity
            </button>
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            <select
              value={advSsdBus}
              onChange={(e) => setAdvSsdBus(e.target.value as "NVMe" | "SATA")}
              className="px-2.5 py-1 rounded outline-none"
              style={{ background: "var(--bg-primary)", border: "1px solid var(--border)", color: "var(--text-primary)" }}
            >
              <option value="NVMe">Seller promised NVMe SSD</option>
              <option value="SATA">Seller promised SATA SSD</option>
            </select>
            <select
              value={advSsdSizeGb}
              onChange={(e) => setAdvSsdSizeGb(e.target.value)}
              className="px-2.5 py-1 rounded outline-none"
              style={{ background: "var(--bg-primary)", border: "1px solid var(--border)", color: "var(--text-primary)" }}
            >
              <option value="256">256 GB</option>
              <option value="512">512 GB</option>
              <option value="1000">1 TB</option>
              <option value="2000">2 TB</option>
            </select>
          </div>
          {ssdProbe && ssdProbe.status !== "pending" && (
            <div
              className="p-3 rounded-lg text-xs space-y-1"
              style={{ background: "var(--bg-primary)", border: "1px solid var(--border)" }}
            >
              <div className="font-semibold">
                Status: <strong style={{ color: ssdProbe.status === "pass" ? "var(--green)" : ssdProbe.status === "fail" ? "var(--red)" : "var(--yellow)" }}>
                  {ssdProbe.status.toUpperCase()}
                </strong> — {ssdProbe.summary}
              </div>
              {advSsdBus === "NVMe" && ssdProbe.summary.toLowerCase().includes("sata") && (
                <div className="font-semibold" style={{ color: "var(--red)" }}>
                  Mismatch Warning: Seller advertised NVMe, but primary bus reports SATA!
                </div>
              )}
              {Number(advSsdSizeGb) > totalStorageGb * 1.15 && totalStorageGb > 0 && (
                <div className="font-semibold" style={{ color: "var(--red)" }}>
                  Capacity Warning: Advertised {advSsdSizeGb} GB, detected {totalStorageGb} GB!
                </div>
              )}
              <div style={{ color: "var(--text-muted)" }}>{ssdProbe.details}</div>
            </div>
          )}
        </div>

        {/* 3. Fresh-Install / Wipe Checklist */}
        <div className="card p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold flex items-center gap-2">
                <CheckCircle2 size={15} color="var(--accent)" /> 3. Fresh-Install / Clean Wipe Checklist
              </h3>
              <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                Checks Windows activation, OS age &amp; leftover seller user accounts before signing in.
              </p>
            </div>
            <button
              type="button"
              className="btn-primary py-1.5 px-3 text-xs"
              disabled={busyKey !== null}
              onClick={async () => {
                setBusyKey("fresh");
                await onRunProbe("fresh_install_audit");
                setBusyKey(null);
              }}
            >
              <RefreshCw size={12} className={busyKey === "fresh" ? "animate-spin" : ""} /> Check OS State
            </button>
          </div>
          {freshProbe && freshProbe.status !== "pending" && (
            <div className="p-2.5 rounded-lg text-xs" style={{ background: "var(--bg-primary)", border: "1px solid var(--border)" }}>
              <strong>{freshProbe.status.toUpperCase()}:</strong> {freshProbe.summary}
            </div>
          )}
          <div className="space-y-1.5">
            {WIPE_STEPS.map((s) => (
              <label key={s.id} className="flex items-start gap-2 text-xs cursor-pointer" style={{ color: "var(--text-secondary)" }}>
                <input
                  type="checkbox"
                  checked={Boolean(wipeChecked[s.id])}
                  onChange={(e) => setWipeChecked((p) => ({ ...p, [s.id]: e.target.checked }))}
                  className="mt-0.5"
                />
                <span>{s.label}</span>
              </label>
            ))}
          </div>
        </div>
      </div>

      {/* 4. OEM Pre-Boot Diagnostics Launcher & 5. Unified Ownership Audit */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="card p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold flex items-center gap-2">
                <Terminal size={15} color="var(--accent)" /> 4. OEM Pre-Boot Diagnostics Guide
              </h3>
              <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                Exact pre-boot hardware diagnostic key for {identity?.manufacturer || "your laptop"} + safe Windows utilities.
              </p>
            </div>
            <select
              value={oemGuide.brandKey}
              onChange={(e) => setOemBrandKey(e.target.value)}
              className="px-2 py-1 rounded text-xs outline-none"
              style={{ background: "var(--bg-primary)", border: "1px solid var(--border)", color: "var(--text-primary)" }}
            >
              {OEM_DIAG_GUIDES.map((g) => (
                <option key={g.brandKey} value={g.brandKey}>{g.brandLabel}</option>
              ))}
            </select>
          </div>

          <div className="p-3 rounded-lg space-y-2 text-xs" style={{ background: "var(--bg-primary)", border: "1px solid var(--border)" }}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong>{oemGuide.suiteName}</strong>
              <span className="px-2 py-0.5 rounded font-mono-num font-bold" style={{ background: "var(--bg-hover)", color: "var(--accent)" }}>
                Boot Key: {oemGuide.bootKey}
              </span>
            </div>
            <ol className="list-decimal pl-4 space-y-1" style={{ color: "var(--text-secondary)" }}>
              {oemGuide.steps.map((st, idx) => (
                <li key={idx}>{st}</li>
              ))}
            </ol>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                className="btn-secondary py-1 px-2.5 text-xs"
                onClick={() => {
                  navigator.clipboard?.writeText(`${oemGuide.suiteName} (${oemGuide.bootKey}):\n${oemGuide.steps.join("\n")}`);
                  onToast("OEM diagnostic boot instructions copied!");
                }}
              >
                <Copy size={11} /> Copy Boot Steps
              </button>
              <button
                type="button"
                className="btn-secondary py-1 px-2.5 text-xs"
                onClick={() => launchBuiltinDiag("msinfo32").then(onToast).catch((e) => onToast(String(e)))}
              >
                System Info (msinfo32)
              </button>
              <button
                type="button"
                className="btn-secondary py-1 px-2.5 text-xs"
                onClick={() => launchBuiltinDiag("mdsched").then(onToast).catch((e) => onToast(String(e)))}
              >
                Memory Diag (mdsched)
              </button>
              <a
                href={oemGuide.supportUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 underline ml-auto"
                style={{ color: "var(--accent)" }}
              >
                <ExternalLink size={11} /> OEM Lookup
              </a>
            </div>
          </div>
        </div>

        {/* 5. Unified Ownership / Stolen / Lock Audit Verdict */}
        <div className="card p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold flex items-center gap-2">
                <ShieldAlert size={15} color="var(--accent)" /> 5. Unified Ownership &amp; Lock Verdict
              </h3>
              <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                Combines MDM/Autopilot, BitLocker, Computrace, SMBIOS serial, and BIOS password into one buy/walk-away verdict.
              </p>
            </div>
            <button
              type="button"
              className="btn-primary py-1.5 px-3 text-xs"
              disabled={busyKey !== null}
              onClick={async () => {
                setBusyKey("lock");
                await onRunProbe("stolen_lock_audit");
                await onRunProbe("deep_ownership_lock");
                await onRunProbe("bitlocker_mdm");
                await onRunProbe("bios_firmware_audit");
                await onRunProbe("oem_driver_bios_audit");
                setBusyKey(null);
                onToast("Ownership & corporate lock audit completed.");
              }}
            >
              <Play size={12} /> Run Ownership Audit
            </button>
          </div>

          <div
            className="p-3 rounded-xl flex items-start gap-2.5 text-xs"
            style={{ background: ownershipVerdict.bg, border: `1px solid ${ownershipVerdict.color}` }}
          >
            <ownershipVerdict.Icon size={18} color={ownershipVerdict.color} className="shrink-0 mt-0.5" />
            <div>
              <div className="font-bold" style={{ color: ownershipVerdict.color }}>
                {ownershipVerdict.tier}
              </div>
              <div style={{ color: "var(--text-primary)" }}>{ownershipVerdict.msg}</div>
            </div>
          </div>

          <div className="space-y-1.5 text-xs">
            <div className="font-mono-num" style={{ color: "var(--text-secondary)" }}>
              BIOS Serial: <strong>{identity?.serial_number || "Not reported yet"}</strong>
            </div>
            <label className="flex items-center gap-2 cursor-pointer" style={{ color: "var(--text-secondary)" }}>
              <input
                type="checkbox"
                checked={serialMatchesSticker}
                onChange={(e) => setSerialMatchesSticker(e.target.checked)}
              />
              <span>BIOS serial matches the sticker on the laptop&apos;s bottom cover</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer" style={{ color: "var(--text-secondary)" }}>
              <input
                type="checkbox"
                checked={biosPwdChecked}
                onChange={(e) => setBiosPwdChecked(e.target.checked)}
              />
              <span>Verified BIOS/Supervisor password is NOT locked (entered BIOS Security menu)</span>
            </label>
          </div>
        </div>
      </div>
    </div>
  );
}
