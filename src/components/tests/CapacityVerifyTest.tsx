import { useEffect, useState } from "react";
import { AlertTriangle, HardDrive, ShieldCheck } from "lucide-react";
import { getSystemOverview, runCapacityVerify } from "../../services/backend";
import type { CapacityVerifyResult, DiskInfo } from "../../types/hardware";

export default function CapacityVerifyTest({
  onToast,
}: {
  onToast: (msg: string) => void;
}) {
  const [disks, setDisks] = useState<DiskInfo[]>([]);
  const [selectedMount, setSelectedMount] = useState("");
  const [writeMb, setWriteMb] = useState(512);
  const [sampledOnly, setSampledOnly] = useState(true);
  const [confirmEmpty, setConfirmEmpty] = useState(false);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<CapacityVerifyResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getSystemOverview()
      .then((ov) => setDisks(ov.disks))
      .catch(() => {});
  }, []);

  const isSys = (d: DiskInfo) =>
    d.mount_point === "/" ||
    d.mount_point.toUpperCase().startsWith("C:");

  const selectedDisk = disks.find((d) => d.mount_point === selectedMount);
  const estMinutes = Math.max(0.1, (writeMb / 1024) * 0.4).toFixed(1);

  const handleRun = async () => {
    if (!selectedMount || !confirmEmpty) return;
    setRunning(true);
    setError(null);
    try {
      const labelledGb = selectedDisk
        ? Math.round(selectedDisk.total_bytes / 1000 ** 3)
        : 64;
      const res = await runCapacityVerify(
        selectedMount,
        writeMb,
        labelledGb,
        sampledOnly
      );
      setResult(res);
      onToast(res.verdict_line);
    } catch (e) {
      setError(String(e));
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="p-6 max-w-5xl mx-auto space-y-5">
      <div>
        <h2 className="text-xl font-bold tracking-tight flex items-center gap-2">
          <HardDrive size={20} color="var(--accent)" />
          Full-Write Storage Capacity Verification (H2testw / F3-Style)
        </h2>
        <p className="text-xs mt-1" style={{ color: "var(--text-secondary)" }}>
          Reprogrammed fake SSD/USB controllers lie to Windows and SMART. Full write+read writes unique verifiable blocks and reads every block back. Runs on empty external/secondary drives only — system drives are blocked.
        </p>
      </div>

      <div className="card p-5 space-y-4 text-xs">
        <div>
          <div className="font-bold mb-2">Select Target Drive (System drive is disabled)</div>
          <div className="space-y-2">
            {disks.map((d) => {
              const disabled = isSys(d);
              const sizeGb = Math.round(d.total_bytes / 1000 ** 3);
              return (
                <label
                  key={d.mount_point}
                  className="flex items-center justify-between gap-2 p-3 rounded-lg border"
                  style={{
                    background: "var(--bg-secondary)",
                    borderColor: selectedMount === d.mount_point ? "var(--accent)" : "var(--border)",
                    opacity: disabled ? 0.55 : 1,
                    cursor: disabled ? "not-allowed" : "pointer",
                  }}
                >
                  <div className="flex items-center gap-2.5">
                    <input
                      type="radio"
                      name="cap_drive"
                      disabled={disabled}
                      checked={selectedMount === d.mount_point}
                      onChange={() => setSelectedMount(d.mount_point)}
                    />
                    <span>
                      <strong>{d.mount_point}</strong> ({d.name || d.kind}) — {sizeGb} GB
                    </span>
                  </div>
                  <span className="font-mono-num" style={{ color: disabled ? "var(--red)" : "var(--text-muted)" }}>
                    {disabled ? "Disabled — System Drive Cannot Be Selected" : "Eligible secondary/external"}
                  </span>
                </label>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block font-bold mb-1" style={{ color: "var(--text-muted)" }}>
              Verification Mode
            </label>
            <select
              value={sampledOnly ? "sampled" : "full"}
              onChange={(e) => setSampledOnly(e.target.value === "sampled")}
              className="w-full px-3 py-2 rounded border"
              style={{ background: "var(--input-bg, var(--bg-primary))", borderColor: "var(--border)", color: "var(--text-primary)" }}
            >
              <option value="sampled">Sampled quick probe (Sampled check only — not proof of capacity)</option>
              <option value="full">Full write+read verification (Required to mark Verified)</option>
            </select>
          </div>
          <div>
            <label className="block font-bold mb-1" style={{ color: "var(--text-muted)" }}>
              Test Size (MB) — Est. time ~{estMinutes} min
            </label>
            <input
              type="number"
              min={64}
              value={writeMb}
              onChange={(e) => setWriteMb(Math.max(64, Number(e.target.value) || 64))}
              className="w-full px-3 py-2 rounded border"
              style={{ background: "var(--input-bg, var(--bg-primary))", borderColor: "var(--border)", color: "var(--text-primary)" }}
            />
          </div>
        </div>

        <div
          className="p-3 rounded-lg flex items-start gap-2"
          style={{ background: "rgba(245, 158, 11, 0.13)", border: "1px solid var(--yellow)" }}
        >
          <AlertTriangle size={16} color="var(--yellow)" className="shrink-0 mt-0.5" />
          <span>
            <strong>Destructive warning:</strong> Ensure the selected external drive is empty before writing test blocks. Probiq will never label a quick sample as Verified capacity.
          </span>
        </div>

        <label className="flex items-center gap-2 font-semibold cursor-pointer">
          <input
            type="checkbox"
            checked={confirmEmpty}
            onChange={(e) => setConfirmEmpty(e.target.checked)}
          />
          <span>I confirm the selected non-system drive is empty and safe to test.</span>
        </label>

        <button
          type="button"
          className="btn-primary text-xs"
          disabled={!selectedMount || !confirmEmpty || running}
          onClick={handleRun}
        >
          {running ? "Writing & Reading Back Blocks..." : "Start Capacity Verification"}
        </button>

        {error && (
          <div className="p-3 rounded-lg font-semibold" style={{ background: "rgba(244,63,94,0.12)", color: "var(--red)" }}>
            {error}
          </div>
        )}

        {result && (
          <div
            className="p-4 rounded-xl space-y-1.5"
            style={{
              background: "var(--bg-secondary)",
              border: `1px solid ${result.counterfeit_flag ? "var(--red)" : "var(--accent)"}`,
            }}
          >
            <div className="flex items-center gap-2 font-bold text-sm">
              <ShieldCheck size={16} color={result.counterfeit_flag ? "var(--red)" : "var(--accent)"} />
              <span>{result.verdict_line}</span>
            </div>
            <div className="font-mono-num" style={{ color: "var(--text-secondary)" }}>
              Confidence: {result.confidence.replace("_", " ")} · Read-back: {result.percent_verified.toFixed(1)}% · Duration: {result.duration_ms} ms
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
