import { useEffect, useRef, useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { Check, HardDrive, PlugZap, X } from "lucide-react";
import { getBatteryHealth, isTauriRuntime, runUsbPortSpeedTest } from "../../services/backend";
import type { BenchmarkResult, TestStatus } from "../../types/hardware";

interface PortsTestProps {
  onComplete: (status: TestStatus, summary: string, details: string) => void;
}

export default function PortsTest({ onComplete }: PortsTestProps) {
  const [acState, setAcState] = useState<string>("Checking...");
  const [acTransitions, setAcTransitions] = useState(0);
  const [mediaEvents, setMediaEvents] = useState(0);
  const [eventsLog, setEventsLog] = useState<string[]>([]);
  const [usbTesting, setUsbTesting] = useState(false);
  const [usbResult, setUsbResult] = useState<BenchmarkResult | null>(null);
  const [usbPath, setUsbPath] = useState("");
  const lastAcRef = useRef<boolean | null>(null);

  useEffect(() => {
    let active = true;
    const pollAc = async () => {
      try {
        const bat = await getBatteryHealth();
        if (!active) return;
        setAcState(
          bat.present
            ? bat.ac_plugged
              ? "AC Charger Connected"
              : "Running on Battery"
            : "AC Desktop (No Battery)"
        );
        if (lastAcRef.current !== null && lastAcRef.current !== bat.ac_plugged) {
          setAcTransitions((c) => c + 1);
          setEventsLog((l) => [
            `${new Date().toLocaleTimeString()}: Charger ${
              bat.ac_plugged ? "Plugged In" : "Unplugged"
            }`,
            ...l.slice(0, 8),
          ]);
        }
        lastAcRef.current = bat.ac_plugged;
      } catch {
        // Ignore
      }
    };
    pollAc();
    const id = setInterval(pollAc, 1500);

    const onDeviceChange = () => {
      setMediaEvents((c) => c + 1);
      setEventsLog((l) => [
        `${new Date().toLocaleTimeString()}: Audio/USB media device change detected`,
        ...l.slice(0, 8),
      ]);
    };
    navigator.mediaDevices?.addEventListener?.("devicechange", onDeviceChange);

    return () => {
      active = false;
      clearInterval(id);
      navigator.mediaDevices?.removeEventListener?.("devicechange", onDeviceChange);
    };
  }, []);

  const handleUsbSpeedTest = async () => {
    let targetDir = usbPath.trim();
    if (isTauriRuntime() && !targetDir) {
      const picked = await open({
        directory: true,
        multiple: false,
        title: "Select Mounted USB Drive Folder (e.g. E:\\)",
      });
      if (typeof picked === "string" && picked.trim()) {
        targetDir = picked.trim();
        setUsbPath(targetDir);
      } else {
        return;
      }
    }
    if (!targetDir && !isTauriRuntime()) {
      targetDir = "E:\\";
    }
    setUsbTesting(true);
    try {
      const res = await runUsbPortSpeedTest(targetDir);
      setUsbResult(res);
      setEventsLog((l) => [
        `${new Date().toLocaleTimeString()}: USB Speed (${targetDir}) -> ${res.tier}`,
        ...l.slice(0, 8),
      ]);
    } catch (e) {
      setEventsLog((l) => [
        `${new Date().toLocaleTimeString()}: USB Speed Error -> ${String(e)}`,
        ...l.slice(0, 8),
      ]);
    } finally {
      setUsbTesting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div
        className="p-3.5 rounded-xl space-y-2.5"
        style={{ background: "var(--bg-primary)", border: "1px solid var(--border)" }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-xs font-semibold">Per-Port USB Speed Verifier (64 MB Xorshift64* Payload)</div>
            <div className="text-[11px]" style={{ color: "var(--text-secondary)" }}>
              Writes/reads high-entropy uncompressible data and queries OS disk bus type. Tiers reflect throughput-inferred USB class (2.0 ~40 MB/s vs 3.x/USB4).
            </div>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={usbPath}
              onChange={(e) => setUsbPath(e.target.value)}
              placeholder="Optional drive path (e.g. E:\)"
              className="px-2.5 py-1 rounded text-xs w-44 outline-none"
              style={{
                background: "var(--bg-card)",
                border: "1px solid var(--border)",
                color: "var(--text-primary)",
              }}
            />
            <button
              className="btn-primary py-1.5 px-3 text-xs"
              disabled={usbTesting}
              onClick={handleUsbSpeedTest}
            >
              <HardDrive size={13} /> {usbTesting ? "Testing USB..." : "Test USB Port Speed"}
            </button>
          </div>
        </div>
        {usbResult && (
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs pt-1 border-t" style={{ borderColor: "var(--border)" }}>
            <strong style={{ color: "var(--accent)" }}>{usbResult.tier}</strong>
            <div className="flex gap-3 font-mono-num">
              {usbResult.metrics.map((m) => (
                <span key={m.name}>
                  {m.name}: <strong>{m.value} {m.unit}</strong>
                </span>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="p-3.5 rounded-xl" style={{ background: "var(--bg-hover)" }}>
          <div className="text-xs" style={{ color: "var(--text-muted)" }}>
            Power Port State
          </div>
          <div className="font-semibold text-sm mt-1 flex items-center gap-1.5">
            <PlugZap size={15} color="var(--green)" /> {acState}
          </div>
        </div>
        <div className="p-3.5 rounded-xl" style={{ background: "var(--bg-hover)" }}>
          <div className="text-xs" style={{ color: "var(--text-muted)" }}>
            Charger Plug/Unplug Events
          </div>
          <div className="font-semibold text-lg mt-0.5">{acTransitions}</div>
        </div>
        <div className="p-3.5 rounded-xl" style={{ background: "var(--bg-hover)" }}>
          <div className="text-xs" style={{ color: "var(--text-muted)" }}>
            USB / Audio Jack Hot-Plug Events
          </div>
          <div className="font-semibold text-lg mt-0.5">{mediaEvents}</div>
        </div>
      </div>

      <div
        className="p-3.5 rounded-xl text-xs space-y-1 min-h-24"
        style={{ background: "var(--bg-primary)", border: "1px solid var(--border)" }}
      >
        <div className="font-semibold mb-1" style={{ color: "var(--text-secondary)" }}>
          Live Hot-Plug Activity Log (Unplug/replug charger, USB mic/cam, or 3.5mm headset):
        </div>
        {eventsLog.length === 0 ? (
          <div style={{ color: "var(--text-muted)" }}>Waiting for port or charger state changes...</div>
        ) : (
          eventsLog.map((entry, idx) => <div key={idx}>{entry}</div>)
        )}
      </div>

      <div className="flex flex-wrap gap-2 pt-2 border-t" style={{ borderColor: "var(--border)" }}>
        <button
          className="btn-primary"
          style={{ background: "var(--green)" }}
          onClick={() =>
            onComplete(
              "pass",
              `Ports & charging verified (${acState})`,
              `AC transitions: ${acTransitions}, Device hot-plugs: ${mediaEvents}`
            )
          }
        >
          <Check size={14} /> Mark Ports & Charging Passed
        </button>
        <button
          className="btn-secondary"
          style={{ color: "var(--red)" }}
          onClick={() =>
            onComplete(
              "fail",
              "Port or charging fault detected",
              `State: ${acState}, AC transitions: ${acTransitions}`
            )
          }
        >
          <X size={14} /> Mark Ports Failed
        </button>
      </div>
    </div>
  );
}
