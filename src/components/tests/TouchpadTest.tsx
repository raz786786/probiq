import { useRef, useState } from "react";
import { Check, RotateCcw, X } from "lucide-react";
import type { TestStatus } from "../../types/hardware";

interface TouchpadTestProps {
  onComplete: (status: TestStatus, summary: string, details: string) => void;
}

export default function TouchpadTest({ onComplete }: TouchpadTestProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [leftClicks, setLeftClicks] = useState(0);
  const [rightClicks, setRightClicks] = useState(0);
  const [middleClicks, setMiddleClicks] = useState(0);
  const [scrollEvents, setScrollEvents] = useState(0);
  const [moveEvents, setMoveEvents] = useState(0);

  const drawPoint = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = ((clientX - rect.left) / rect.width) * canvas.width;
    const y = ((clientY - rect.top) / rect.height) * canvas.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "#3b82f6";
    ctx.beginPath();
    ctx.arc(x, y, 4, 0, Math.PI * 2);
    ctx.fill();
  };

  const reset = () => {
    setLeftClicks(0);
    setRightClicks(0);
    setMiddleClicks(0);
    setScrollEvents(0);
    setMoveEvents(0);
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (canvas && ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap gap-3">
          <span>
            Tracking Points: <strong>{moveEvents}</strong>
          </span>
          <span>
            Left Clicks: <strong style={{ color: "var(--green)" }}>{leftClicks}</strong>
          </span>
          <span>
            Right Clicks: <strong style={{ color: "var(--accent)" }}>{rightClicks}</strong>
          </span>
          <span>
            Middle Clicks: <strong>{middleClicks}</strong>
          </span>
          <span>
            Scroll / 2-Finger Gestures: <strong style={{ color: "var(--cyan)" }}>{scrollEvents}</strong>
          </span>
        </div>
        <button className="btn-secondary" onClick={reset}>
          <RotateCcw size={14} /> Clear Pad
        </button>
      </div>

      <canvas
        ref={canvasRef}
        width={800}
        height={240}
        onMouseMove={(e) => {
          setMoveEvents((n) => n + 1);
          drawPoint(e.clientX, e.clientY);
        }}
        onMouseDown={(e) => {
          if (e.button === 0) setLeftClicks((n) => n + 1);
          if (e.button === 1) setMiddleClicks((n) => n + 1);
          if (e.button === 2) setRightClicks((n) => n + 1);
        }}
        onContextMenu={(e) => e.preventDefault()}
        onWheel={(e) => {
          e.preventDefault();
          setScrollEvents((n) => n + 1);
        }}
        className="w-full h-56 rounded-xl cursor-crosshair"
        style={{
          background: "var(--bg-primary)",
          border: "1px dashed var(--border)",
        }}
      />
      <p className="text-xs" style={{ color: "var(--text-muted)" }}>
        Move your cursor across the entire box to verify smooth tracking, test left/right clicks, and scroll with two fingers.
      </p>

      <div className="flex flex-wrap gap-2 pt-2 border-t" style={{ borderColor: "var(--border)" }}>
        <button
          className="btn-primary"
          style={{ background: "var(--green)" }}
          onClick={() =>
            onComplete(
              "pass",
              `Touchpad verified (L:${leftClicks} R:${rightClicks} Scroll:${scrollEvents})`,
              `Pointer tracking samples: ${moveEvents}`
            )
          }
        >
          <Check size={14} /> Mark Touchpad Passed
        </button>
        <button
          className="btn-secondary"
          style={{ color: "var(--red)" }}
          onClick={() =>
            onComplete(
              "fail",
              "Touchpad or click button malfunction",
              `Recorded L:${leftClicks} R:${rightClicks} Scroll:${scrollEvents}`
            )
          }
        >
          <X size={14} /> Mark Touchpad Failed
        </button>
      </div>
    </div>
  );
}
