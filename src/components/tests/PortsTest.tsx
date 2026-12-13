import { useEffect, useRef, useState } from "react";
import { Check, PlugZap, X } from "lucide-react";
import { getBatteryHealth } from "../../services/backend";
import type { TestStatus } from "../../types/hardware";

interface PortsTestProps {
  onComplete: (status: TestStatus, summary: string, details: string) => void;
}

export default function PortsTest({ onComplete }: PortsTestProps) {
  const [acState, setAcState] = useState<string>("Checking...");
  const [acTransitions, setAcTransitions] = useState(0);
  const [mediaEvents, setMediaEvents] = useState(0);
  const [eventsLog, setEventsLog] = useState<string[]>([]);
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

  return (
    <div className="space-y-4">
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
