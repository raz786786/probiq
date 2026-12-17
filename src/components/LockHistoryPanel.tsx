import { useEffect, useState } from "react";
import { AlertTriangle, ExternalLink, RefreshCw, ShieldAlert, ShieldCheck } from "lucide-react";
import { invoke } from "@tauri-apps/api/core";
import { collectSystemIdentity, isTauriRuntime, runLockAudit } from "../services/backend";
import type { LockAuditSummary, SystemIdentity } from "../types/hardware";

interface SerialTripleResult {
  sticker_vs_bios: string;
  bios_vs_oem: string;
  sticker_vs_oem: string;
  all_matched: boolean;
  ship_date_note: string;
}

const OEM_LINKS = [
  { label: "Dell Warranty / Support", url: "https://www.dell.com/support/home" },
  { label: "HP Warranty Check", url: "https://support.hp.com/checkwarranty" },
  { label: "Lenovo Warranty Lookup", url: "https://pcsupport.lenovo.com/warrantylookup" },
  { label: "Apple Coverage Check", url: "https://checkcoverage.apple.com/" },
];

export default function LockHistoryPanel({
  onSerialMismatchChange,
}: {
  onSerialMismatchChange?: (mismatch: boolean) => void;
}) {
  const [identity, setIdentity] = useState<SystemIdentity | null>(null);
  const [summary, setSummary] = useState<LockAuditSummary | null>(null);
  const [loading, setLoading] = useState(true);

  const [biosPwAnswer, setBiosPwAnswer] = useState<"not_checked" | "clear" | "locked">("not_checked");
  const [stickerSerial, setStickerSerial] = useState("");
  const [oemSerial, setOemSerial] = useState("");
  const [oemShipDate, setOemShipDate] = useState("");
  const [claimedAge, setClaimedAge] = useState("");
  const [tripleResult, setTripleResult] = useState<SerialTripleResult | null>(null);

  const loadAudit = async () => {
    setLoading(true);
    try {
      const id = await collectSystemIdentity().catch(() => null);
      if (id) setIdentity(id);
      const res = await runLockAudit(id?.cpu_brand ?? "", "", true, true);
      setSummary(res);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAudit();
  }, []);

  const checkTripleMatch = async () => {
    const bios = identity?.serial_number ?? "";
    if (isTauriRuntime()) {
      const res = await invoke<SerialTripleResult>("evaluate_serial_triple_match_cmd", {
        chassisSticker: stickerSerial,
        biosSerial: bios,
        oemPortalSerial: oemSerial,
        oemShipDate,
        sellerClaimedAge: claimedAge,
      });
      setTripleResult(res);
      const anyMismatch =
        res.sticker_vs_bios === "MISMATCH" ||
        res.bios_vs_oem === "MISMATCH" ||
        res.sticker_vs_oem === "MISMATCH";
      onSerialMismatchChange?.(anyMismatch);
    } else {
      const norm = (s: string) => s.trim().toUpperCase();
      const cmp = (a: string, b: string) =>
        !a || !b ? "NOT CHECKED" : a === b ? "MATCH" : "MISMATCH";
      const s1 = cmp(norm(stickerSerial), norm(bios));
      const s2 = cmp(norm(bios), norm(oemSerial));
      const s3 = cmp(norm(stickerSerial), norm(oemSerial));
      const res: SerialTripleResult = {
        sticker_vs_bios: s1,
        bios_vs_oem: s2,
        sticker_vs_oem: s3,
        all_matched: s1 === "MATCH" && s2 === "MATCH" && s3 === "MATCH",
        ship_date_note: `OEM ship date: ${oemShipDate || "Not entered"} vs Seller claimed age: ${claimedAge || "Not entered"}`,
      };
      setTripleResult(res);
      onSerialMismatchChange?.(s1 === "MISMATCH" || s2 === "MISMATCH" || s3 === "MISMATCH");
    }
  };

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold tracking-tight flex items-center gap-2">
            <ShieldAlert size={20} color="var(--accent)" />
            Locks &amp; Ownership History Panel
          </h2>
          <p className="text-xs mt-1" style={{ color: "var(--text-secondary)" }}>
            Detects MDM / Autopilot enrollment, Computrace/Absolute persistence, Win11 eligibility, cycle age, and Serial Triple-Match. User answers render &ldquo;Consistent with seller&apos;s claim&rdquo; at most, never Verified/PASS.
          </p>
        </div>
        <button type="button" className="btn-secondary text-xs" onClick={loadAudit} disabled={loading}>
          <RefreshCw size={13} className={loading ? "animate-spin" : ""} /> Refresh Locks Audit
        </button>
      </div>

      {/* System Read Rows */}
      <div className="space-y-2.5">
        {(summary?.checks ?? []).map((row) => (
          <div
            key={row.id}
            className="card p-4 space-y-1.5 text-xs"
            style={{
              borderLeft: `4px solid ${
                row.status === "enrolled" || row.status === "activated"
                  ? "var(--red)"
                  : row.confidence === "verified" || row.confidence === "consistent"
                    ? "var(--accent)"
                    : "var(--yellow)"
              }`,
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-sm">{row.label}</span>
              <span
                className="font-mono-num font-bold uppercase px-2 py-0.5 rounded"
                style={{ background: "var(--bg-secondary)" }}
              >
                {row.confidence.replace("_", " ")} · {row.status}
              </span>
            </div>
            <div>{row.value}</div>
            <div style={{ color: "var(--text-muted)" }}>{row.note}</div>
          </div>
        ))}
      </div>

      {/* BIOS Password Guided Check */}
      <div className="card p-4 space-y-2 text-xs">
        <div className="font-bold text-sm">
          BIOS / Supervisor Password Check (Cannot verify in software)
        </div>
        <p style={{ color: "var(--text-secondary)" }}>
          Reboot and enter BIOS (Dell <strong>F2</strong>, HP <strong>F10</strong>, Lenovo <strong>F1 / Enter</strong>) and try changing any setting. Note: on ThinkPad / EliteBook / Latitude, this password lives in a separate security/EC chip — a CMOS-battery pull does NOT clear it.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={biosPwAnswer}
            onChange={(e) => setBiosPwAnswer(e.target.value as "not_checked" | "clear" | "locked")}
            className="px-3 py-1.5 rounded border text-xs"
            style={{
              background: "var(--input-bg, var(--bg-primary))",
              borderColor: "var(--border)",
              color: "var(--text-primary)",
            }}
          >
            <option value="not_checked">Not checked yet</option>
            <option value="clear">User entered BIOS &amp; edited setting (Consistent with unlocked)</option>
            <option value="locked">Supervisor password requested — Walk Away</option>
          </select>
          <span className="font-mono-num font-semibold" style={{ color: biosPwAnswer === "locked" ? "var(--red)" : "var(--text-muted)" }}>
            {biosPwAnswer === "clear"
              ? "Label: Consistent with seller's claim (never automatic PASS)"
              : biosPwAnswer === "locked"
                ? "LOCKED — Walk Away"
                : "Label: Cannot verify in software"}
          </span>
        </div>
      </div>

      {/* Serial Triple-Match */}
      <div className="card p-4 space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="font-bold text-sm flex items-center gap-2">
            <ShieldCheck size={16} color="var(--accent)" />
            Serial Triple-Match (Chassis Sticker = BIOS = OEM Portal)
          </div>
          <div className="flex flex-wrap gap-2">
            {OEM_LINKS.map((l) => (
              <a
                key={l.label}
                href={l.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 underline text-[11px]"
                style={{ color: "var(--accent)" }}
              >
                {l.label} <ExternalLink size={10} />
              </a>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div>
            <label className="block mb-1" style={{ color: "var(--text-muted)" }}>
              Chassis Sticker Serial (from photo)
            </label>
            <input
              type="text"
              value={stickerSerial}
              onChange={(e) => setStickerSerial(e.target.value)}
              placeholder="Enter bottom sticker SN"
              className="w-full px-2.5 py-1.5 rounded border outline-none"
              style={{ background: "var(--input-bg, var(--bg-primary))", borderColor: "var(--border)", color: "var(--text-primary)" }}
            />
          </div>
          <div>
            <label className="block mb-1" style={{ color: "var(--text-muted)" }}>
              BIOS Detected Serial
            </label>
            <input
              type="text"
              value={identity?.serial_number || "Not detected"}
              readOnly
              className="w-full px-2.5 py-1.5 rounded border outline-none font-mono-num"
              style={{ background: "var(--bg-secondary)", borderColor: "var(--border)", color: "var(--text-primary)" }}
            />
          </div>
          <div>
            <label className="block mb-1" style={{ color: "var(--text-muted)" }}>
              OEM Portal Result Serial
            </label>
            <input
              type="text"
              value={oemSerial}
              onChange={(e) => setOemSerial(e.target.value)}
              placeholder="Paste OEM lookup SN"
              className="w-full px-2.5 py-1.5 rounded border outline-none"
              style={{ background: "var(--input-bg, var(--bg-primary))", borderColor: "var(--border)", color: "var(--text-primary)" }}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div>
            <label className="block mb-1" style={{ color: "var(--text-muted)" }}>
              OEM Ship Date
            </label>
            <input
              type="text"
              value={oemShipDate}
              onChange={(e) => setOemShipDate(e.target.value)}
              placeholder="e.g. 2023-08-14"
              className="w-full px-2.5 py-1.5 rounded border outline-none"
              style={{ background: "var(--input-bg, var(--bg-primary))", borderColor: "var(--border)", color: "var(--text-primary)" }}
            />
          </div>
          <div>
            <label className="block mb-1" style={{ color: "var(--text-muted)" }}>
              Seller&apos;s Claimed Age
            </label>
            <input
              type="text"
              value={claimedAge}
              onChange={(e) => setClaimedAge(e.target.value)}
              placeholder="e.g. 4 months old"
              className="w-full px-2.5 py-1.5 rounded border outline-none"
              style={{ background: "var(--input-bg, var(--bg-primary))", borderColor: "var(--border)", color: "var(--text-primary)" }}
            />
          </div>
        </div>

        <button type="button" className="btn-primary text-xs" onClick={checkTripleMatch}>
          Compare Triple-Match Pairs
        </button>

        {tripleResult && (
          <div
            className="p-3 rounded-lg space-y-1 font-mono-num"
            style={{
              background: "var(--bg-secondary)",
              border: `1px solid ${
                tripleResult.sticker_vs_bios === "MISMATCH" ||
                tripleResult.bios_vs_oem === "MISMATCH" ||
                tripleResult.sticker_vs_oem === "MISMATCH"
                  ? "var(--red)"
                  : "var(--accent)"
              }`,
            }}
          >
            <div className="flex flex-wrap gap-4">
              <span style={{ color: tripleResult.sticker_vs_bios === "MISMATCH" ? "var(--red)" : "inherit" }}>
                Sticker vs BIOS: <strong>{tripleResult.sticker_vs_bios}</strong>
              </span>
              <span style={{ color: tripleResult.bios_vs_oem === "MISMATCH" ? "var(--red)" : "inherit" }}>
                BIOS vs OEM: <strong>{tripleResult.bios_vs_oem}</strong>
              </span>
              <span style={{ color: tripleResult.sticker_vs_oem === "MISMATCH" ? "var(--red)" : "inherit" }}>
                Sticker vs OEM: <strong>{tripleResult.sticker_vs_oem}</strong>
              </span>
            </div>
            <div>{tripleResult.ship_date_note}</div>
            {(tripleResult.sticker_vs_bios === "MISMATCH" ||
              tripleResult.bios_vs_oem === "MISMATCH" ||
              tripleResult.sticker_vs_oem === "MISMATCH") && (
              <div className="flex items-center gap-1.5 font-bold" style={{ color: "var(--red)" }}>
                <AlertTriangle size={13} /> MISMATCH detected — swapped motherboard or sticker! Certified verdict blocked.
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
