import { useEffect, useState } from "react";
import { HardDrive, Lock, RefreshCw } from "lucide-react";
import { isTauriRuntime, runToolkitTool } from "../../services/backend";

export interface DiskPartitionSelection {
  disk: string;
  partition: string;
  letter: string;
}

interface DiskMapProps {
  onSelectPartition?: (sel: DiskPartitionSelection) => void;
}

interface ParsedPart {
  disk: string;
  partition: string;
  letter: string;
  sizeText: string;
  sizeGb: number;
  roleFs: string;
  label: string;
  protected: boolean;
}

interface ParsedDisk {
  number: string;
  model: string;
  sizeText: string;
  style: string;
  bus: string;
  role: string;
  freeText: string;
}

function parseSizeToGb(s: string): number {
  const m = s.match(/([\d.]+)\s*(TiB|TB|GiB|GB|MiB|MB)/i);
  if (!m) return 1;
  const n = Number(m[1]);
  if (!Number.isFinite(n) || n <= 0) return 1;
  const u = m[2].toLowerCase();
  if (u === "tib" || u === "tb") return n * 1024;
  if (u === "mib" || u === "mb") return Math.max(0.2, n / 1024);
  return n;
}

export default function DiskMap({ onSelectPartition }: DiskMapProps) {
  const [disks, setDisks] = useState<ParsedDisk[]>([]);
  const [parts, setParts] = useState<ParsedPart[]>([]);
  const [loading, setLoading] = useState(false);

  const load = async () => {
    if (!isTauriRuntime()) return;
    setLoading(true);
    try {
      const [dRes, pRes] = await Promise.all([
        runToolkitTool("disk_list", {}),
        runToolkitTool("part_list", {}),
      ]);
      setDisks(
        dRes.rows.map((r) => ({
          number: r[0] ?? "",
          model: r[1] ?? "Disk",
          sizeText: r[2] ?? "",
          style: r[3] ?? "",
          bus: r[4] ?? "",
          role: r[5] ?? "",
          freeText: r[6] ?? "",
        }))
      );
      setParts(
        pRes.rows.map((r) => ({
          disk: r[0] ?? "",
          partition: r[1] ?? "",
          letter: (r[2] ?? "").trim(),
          sizeText: r[3] ?? "",
          sizeGb: parseSizeToGb(r[3] ?? ""),
          roleFs: r[4] ?? "",
          label: r[5] ?? "",
          protected: (r[6] ?? "").toLowerCase() === "protected",
        }))
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  if (!isTauriRuntime()) {
    return (
      <div className="card p-4 text-xs" style={{ color: "var(--text-muted)" }}>
        <strong>Visual DiskMap:</strong> Available inside the Probiq desktop app (reads live disks and partitions safely via PowerShell Storage).
      </div>
    );
  }

  return (
    <div className="card p-4 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-bold text-sm">
          <HardDrive size={16} color="var(--accent)" aria-hidden="true" />
          Visual Disk &amp; Partition Map
        </div>
        <button
          type="button"
          onClick={load}
          disabled={loading}
          className="btn-secondary py-1 px-2.5 text-xs"
        >
          <RefreshCw size={12} className={loading ? "animate-spin" : ""} aria-hidden="true" /> Refresh
        </button>
      </div>

      {disks.length === 0 ? (
        <div className="text-xs" style={{ color: "var(--text-muted)" }}>
          {loading ? "Loading disk layout..." : "No disk layout returned."}
        </div>
      ) : (
        disks.map((d) => {
          const dParts = parts.filter((p) => p.disk === d.number);
          const totalGb = Math.max(
            1,
            dParts.reduce((acc, p) => acc + p.sizeGb, 0)
          );
          return (
            <div key={d.number} className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-bold">
                  Disk {d.number}: {d.model} ({d.sizeText})
                </span>
                <span style={{ color: "var(--text-muted)" }}>
                  {d.style} · {d.bus} · {d.role} · Free: {d.freeText}
                </span>
              </div>

              <div
                className="flex w-full rounded-lg overflow-hidden border min-h-12"
                style={{ borderColor: "var(--border)", background: "var(--bg-secondary)" }}
                role="group"
                aria-label={`Partitions on Disk ${d.number}`}
              >
                {dParts.map((p) => {
                  const pct = Math.max(8, (p.sizeGb / totalGb) * 100);
                  return (
                    <button
                      key={`${p.disk}-${p.partition}`}
                      type="button"
                      onClick={() =>
                        onSelectPartition?.({
                          disk: p.disk,
                          partition: p.partition,
                          letter: p.letter,
                        })
                      }
                      style={{
                        width: `${pct}%`,
                        background: p.protected
                          ? "repeating-linear-gradient(45deg, var(--bg-card), var(--bg-card) 6px, rgba(245,158,11,0.16) 6px, rgba(245,158,11,0.16) 12px)"
                          : "rgba(25,214,124,0.14)",
                        borderRight: "1px solid var(--border)",
                        color: "var(--text-primary)",
                      }}
                      className="p-2 text-left text-[11px] cursor-pointer hover:opacity-90 min-w-0"
                    >
                      <div className="font-bold truncate flex items-center gap-1">
                        {p.protected && <Lock size={11} color="var(--warning)" aria-hidden="true" />}
                        <span>
                          {p.letter ? `${p.letter}:` : `P${p.partition}`} {p.label}
                        </span>
                      </div>
                      <div className="truncate" style={{ color: "var(--text-muted)" }}>
                        {p.sizeText} · {p.protected ? "Protected" : "Editable"}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })
      )}

      {/* Accessible table alternative for screen readers */}
      {parts.length > 0 && (
        <details className="text-xs">
          <summary className="cursor-pointer font-semibold" style={{ color: "var(--text-muted)" }}>
            Accessible partition table view
          </summary>
          <div className="overflow-x-auto mt-2 rounded-lg border" style={{ borderColor: "var(--border)" }}>
            <table className="w-full text-left border-collapse">
              <caption className="sr-only">Disks and partitions list</caption>
              <thead>
                <tr style={{ background: "var(--bg-secondary)" }}>
                  <th scope="col" className="px-2 py-1.5">Disk</th>
                  <th scope="col" className="px-2 py-1.5">Part</th>
                  <th scope="col" className="px-2 py-1.5">Letter</th>
                  <th scope="col" className="px-2 py-1.5">Size</th>
                  <th scope="col" className="px-2 py-1.5">Role / FS</th>
                  <th scope="col" className="px-2 py-1.5">Safety</th>
                </tr>
              </thead>
              <tbody>
                {parts.map((p) => (
                  <tr key={`tbl-${p.disk}-${p.partition}`} className="border-t" style={{ borderColor: "var(--border)" }}>
                    <td className="px-2 py-1.5">{p.disk}</td>
                    <td className="px-2 py-1.5">{p.partition}</td>
                    <td className="px-2 py-1.5">{p.letter || "—"}</td>
                    <td className="px-2 py-1.5">{p.sizeText}</td>
                    <td className="px-2 py-1.5">{p.roleFs}</td>
                    <td className="px-2 py-1.5">{p.protected ? "Protected" : "Editable"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </div>
  );
}
