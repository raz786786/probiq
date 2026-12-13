import { useEffect, useRef, useState } from "react";
import { Camera, Check, Square, X } from "lucide-react";
import type { TestStatus } from "../../types/hardware";

interface WebcamTestProps {
  onComplete: (status: TestStatus, summary: string, details: string) => void;
}

export default function WebcamTest({ onComplete }: WebcamTestProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [active, setActive] = useState(false);
  const [resolution, setResolution] = useState<string>("Not started");
  const [error, setError] = useState<string | null>(null);

  const stopCamera = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setActive(false);
  };

  useEffect(() => () => stopCamera(), []);

  const startCamera = async () => {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 1280 }, height: { ideal: 720 } },
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
      const track = stream.getVideoTracks()[0];
      const settings = track.getSettings();
      setResolution(
        `${settings.width ?? "?"}×${settings.height ?? "?"} @ ${Math.round(settings.frameRate ?? 30)} fps (${track.label || "Camera"})`
      );
      setActive(true);
    } catch (e) {
      setError(`Webcam unavailable or permission denied: ${String(e)}`);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {!active ? (
          <button className="btn-primary" onClick={startCamera}>
            <Camera size={14} /> Start Webcam Feed
          </button>
        ) : (
          <button className="btn-secondary" onClick={stopCamera}>
            <Square size={14} /> Stop Camera
          </button>
        )}
        <span className="text-xs" style={{ color: "var(--text-secondary)" }}>
          Stream: <strong style={{ color: "var(--text-primary)" }}>{resolution}</strong>
        </span>
      </div>

      {error && (
        <div className="p-3 rounded-lg text-xs" style={{ background: "rgba(239,68,68,0.12)", color: "var(--red)" }}>
          {error}
        </div>
      )}

      <div
        className="rounded-xl overflow-hidden flex items-center justify-center"
        style={{
          height: 240,
          background: "var(--bg-primary)",
          border: "1px solid var(--border)",
        }}
      >
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className={active ? "h-full w-full object-contain" : "hidden"}
        />
        {!active && (
          <span className="text-xs" style={{ color: "var(--text-muted)" }}>
            Click "Start Webcam Feed" to inspect image clarity, focus, and frame rate.
          </span>
        )}
      </div>

      <div className="flex flex-wrap gap-2 pt-2 border-t" style={{ borderColor: "var(--border)" }}>
        <button
          className="btn-primary"
          style={{ background: "var(--green)" }}
          onClick={() => {
            stopCamera();
            onComplete("pass", `Webcam verified (${resolution})`, "Video feed crisp and functional");
          }}
        >
          <Check size={14} /> Mark Webcam Passed
        </button>
        <button
          className="btn-secondary"
          style={{ color: "var(--red)" }}
          onClick={() => {
            stopCamera();
            onComplete("fail", "Webcam failed or missing", error ?? "No usable video feed");
          }}
        >
          <X size={14} /> Mark Webcam Failed
        </button>
      </div>
    </div>
  );
}
