import { useState } from "react";
import { Check, Fingerprint, Monitor, ShieldCheck, X } from "lucide-react";
import type { TestStatus } from "../../types/hardware";

interface BiometricsSensorsTestProps {
  onComplete: (status: TestStatus, summary: string, details: string) => void;
}

export default function BiometricsSensorsTest({ onComplete }: BiometricsSensorsTestProps) {
  const [webAuthnResult, setWebAuthnResult] = useState<string | null>(null);
  const [checks, setChecks] = useState<Record<string, boolean>>({});

  const runPasskeyPlatformCheck = async () => {
    try {
      const avail =
        typeof window.PublicKeyCredential !== "undefined" &&
        typeof window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable === "function"
          ? await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()
          : false;
      setWebAuthnResult(
        avail
          ? "Platform biometric authenticator available (Windows Hello / Touch ID). Confirm live enrollment in OS Sign-in settings; Probiq never accesses or stores raw fingerprint data."
          : "No WebAuthn platform biometric authenticator reported (test fingerprint/PIN directly in Windows Sign-in options)."
      );
    } catch {
      setWebAuthnResult("WebAuthn availability check blocked in current context.");
    }
  };

  const toggle = (id: string) => {
    setChecks((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div className="space-y-4">
      <div
        className="p-3.5 rounded-xl text-xs space-y-1.5"
        style={{ background: "var(--bg-primary)", border: "1px solid var(--border)" }}
      >
        <div className="font-semibold flex items-center gap-2">
          <Fingerprint size={14} color="var(--accent)" />
          Biometrics, External Display (HDMI/DP), SD Card &amp; Secondary I/O
        </div>
        <p style={{ color: "var(--text-secondary)" }}>
          Privacy notice: Probiq / WebAuthn never reads raw fingerprint templates or camera biometrics — OS Hello handles verification privately on-device.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="btn-primary py-1.5 px-3 text-xs" onClick={runPasskeyPlatformCheck}>
          <ShieldCheck size={13} /> Probe Platform Authenticator (WebAuthn)
        </button>
        {webAuthnResult && (
          <span className="text-xs" style={{ color: "var(--text-secondary)" }}>
            {webAuthnResult}
          </span>
        )}
      </div>

      <div className="p-3 rounded-xl space-y-2 text-xs" style={{ background: "var(--bg-primary)", border: "1px solid var(--border)" }}>
        <div className="font-semibold flex items-center gap-1.5">
          <Monitor size={13} color="var(--accent)" /> Secondary Ports &amp; Sensor Walkthrough:
        </div>
        {[
          { id: "fp", label: "Fingerprint reader or IR Face Hello: enrolls a finger/face in 2–6 taps in Windows Sign-in options" },
          { id: "hdmi", label: "HDMI / DisplayPort / USB-C Alt-Mode: outputs clean image & audio to an external monitor without flicker" },
          { id: "sd", label: "SD / microSD reader (if present): mounts card cleanly without disconnecting or capping unexpectedly" },
          { id: "eth", label: "RJ-45 Ethernet (if present): latches cleanly and links at 1000 Mbps (not stuck at 100 Mbps)" },
        ].map((item) => (
          <label key={item.id} className="flex items-start gap-2 cursor-pointer" style={{ color: "var(--text-secondary)" }}>
            <input
              type="checkbox"
              checked={Boolean(checks[item.id])}
              onChange={() => toggle(item.id)}
              className="mt-0.5"
            />
            <span>{item.label}</span>
          </label>
        ))}
      </div>

      <div className="flex flex-wrap gap-2 pt-2 border-t" style={{ borderColor: "var(--border)" }}>
        <button
          className="btn-primary"
          style={{ background: "var(--green)" }}
          onClick={() =>
            onComplete(
              "pass",
              `Biometrics & secondary I/O verified (${Object.values(checks).filter(Boolean).length}/4 confirmed)`,
              webAuthnResult ?? "Confirmed via guided Walkthrough"
            )
          }
        >
          <Check size={14} /> Mark Biometrics &amp; Ports Passed
        </button>
        <button
          className="btn-secondary"
          style={{ color: "var(--red)" }}
          onClick={() =>
            onComplete(
              "fail",
              "Biometric sensor, HDMI/DP out, or SD/Ethernet port defect",
              "One or more secondary hardware interfaces failed manual verification"
            )
          }
        >
          <X size={14} /> Secondary Port / Biometric Failed
        </button>
      </div>
    </div>
  );
}
