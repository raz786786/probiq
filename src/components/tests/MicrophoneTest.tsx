import { useEffect, useRef, useState } from "react";
import { Check, Mic, Square, Volume2, X } from "lucide-react";
import type { TestStatus } from "../../types/hardware";

interface MicrophoneTestProps {
  onComplete: (status: TestStatus, summary: string, details: string) => void;
}

export default function MicrophoneTest({ onComplete }: MicrophoneTestProps) {
  const [listening, setListening] = useState(false);
  const [recording, setRecording] = useState(false);
  const [level, setLevel] = useState(0);
  const [peakLevel, setPeakLevel] = useState(0);
  const [recordedUrl, setRecordedUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);

  const stopAll = () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setListening(false);
    setRecording(false);
  };

  useEffect(() => () => stopAll(), []);

  const startMonitor = async () => {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      setListening(true);

      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);

      const data = new Uint8Array(analyser.frequencyBinCount);
      const tick = () => {
        analyser.getByteFrequencyData(data);
        const avg = data.reduce((a, b) => a + b, 0) / data.length;
        const pct = Math.min(100, Math.round((avg / 128) * 100));
        setLevel(pct);
        setPeakLevel((prev) => Math.max(prev, pct));
        rafRef.current = requestAnimationFrame(tick);
      };
      tick();
    } catch (e) {
      setError(`Microphone access denied or unavailable: ${String(e)}`);
    }
  };

  const recordSample = () => {
    if (!streamRef.current) return;
    const chunks: BlobPart[] = [];
    const rec = new MediaRecorder(streamRef.current);
    recorderRef.current = rec;
    rec.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data);
    };
    rec.onstop = () => {
      const blob = new Blob(chunks, { type: "audio/webm" });
      if (recordedUrl) URL.revokeObjectURL(recordedUrl);
      setRecordedUrl(URL.createObjectURL(blob));
      setRecording(false);
    };
    setRecording(true);
    rec.start();
    setTimeout(() => {
      if (rec.state === "recording") rec.stop();
    }, 3000);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        {!listening ? (
          <button className="btn-primary" onClick={startMonitor}>
            <Mic size={14} /> Enable Microphone Meter
          </button>
        ) : (
          <>
            <button className="btn-secondary" onClick={stopAll}>
              <Square size={14} /> Stop Mic
            </button>
            <button className="btn-primary" disabled={recording} onClick={recordSample}>
              <Volume2 size={14} /> {recording ? "Recording (3s)..." : "Record 3s Playback Clip"}
            </button>
          </>
        )}
        <span className="text-xs" style={{ color: "var(--text-secondary)" }}>
          Peak Input Level: <strong>{peakLevel}%</strong>
        </span>
      </div>

      {error && (
        <div className="p-3 rounded-lg text-xs" style={{ background: "rgba(239,68,68,0.12)", color: "var(--red)" }}>
          {error}
        </div>
      )}

      <div className="p-4 rounded-xl space-y-2" style={{ background: "var(--bg-primary)", border: "1px solid var(--border)" }}>
        <div className="flex justify-between text-xs" style={{ color: "var(--text-secondary)" }}>
          <span>Live Input Level</span>
          <span>{level}%</span>
        </div>
        <div className="w-full h-3 rounded-full overflow-hidden" style={{ background: "var(--border)" }}>
          <div
            className="h-full transition-all duration-75"
            style={{
              width: `${level}%`,
              background: level > 70 ? "var(--green)" : "var(--accent)",
            }}
          />
        </div>
      </div>

      {recordedUrl && (
        <div className="p-3 rounded-xl flex items-center justify-between gap-3" style={{ background: "var(--bg-hover)" }}>
          <span className="text-xs font-medium">3-Second Playback Sample:</span>
          <audio controls src={recordedUrl} className="h-8" />
        </div>
      )}

      <div className="flex flex-wrap gap-2 pt-2 border-t" style={{ borderColor: "var(--border)" }}>
        <button
          className="btn-primary"
          style={{ background: "var(--green)" }}
          onClick={() => {
            stopAll();
            onComplete("pass", `Microphone verified (Peak ${peakLevel}%)`, "Input level and playback confirmed");
          }}
        >
          <Check size={14} /> Mark Mic Passed
        </button>
        <button
          className="btn-secondary"
          style={{ color: "var(--red)" }}
          onClick={() => {
            stopAll();
            onComplete("fail", "Microphone failed or unavailable", error ?? "No input signal detected");
          }}
        >
          <X size={14} /> Mark Mic Failed
        </button>
      </div>
    </div>
  );
}
