import { useEffect, useRef, useState } from "react";
import { Gamepad2, MousePointerClick, PenTool, Play, Square, Volume2 } from "lucide-react";

interface InteractiveMediaToolProps {
  toolId: string;
}

export default function InteractiveMediaTool({ toolId }: InteractiveMediaToolProps) {
  if (toolId === "gradient_banding_test") return <GradientBandingTest />;
  if (toolId === "motion_ghosting_test") return <MotionGhostingTest />;
  if (toolId === "speaker_sweep_test") return <SpeakerSweepTest />;
  if (toolId === "mouse_click_test") return <MouseClickTest />;
  if (toolId === "gamepad_test") return <GamepadTest />;
  if (toolId === "pen_pressure_test") return <PenPressureTest />;
  return null;
}

function GradientBandingTest() {
  return (
    <div className="card p-4 space-y-3">
      <div className="text-sm font-bold">6-bit vs 8-bit/10-bit Smooth Gradient Ramps</div>
      <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
        Smooth panels fade continuously without vertical stripes or color steps. Visible bars indicate 6-bit FRC banding or aggressive compression.
      </p>
      <div className="space-y-2 rounded-lg overflow-hidden border" style={{ borderColor: "var(--border)" }}>
        <div className="h-14" style={{ background: "linear-gradient(90deg, #000000, #ffffff)" }} />
        <div className="h-10" style={{ background: "linear-gradient(90deg, #000000, #ff0000)" }} />
        <div className="h-10" style={{ background: "linear-gradient(90deg, #000000, #00ff00)" }} />
        <div className="h-10" style={{ background: "linear-gradient(90deg, #000000, #0000ff)" }} />
        <div className="h-10" style={{ background: "linear-gradient(90deg, #101010, #282828)" }} />
      </div>
    </div>
  );
}

function MotionGhostingTest() {
  const [speed, setSpeed] = useState(480);
  const boxRef = useRef<HTMLDivElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    let x = 0;
    const step = (now: number) => {
      const dt = (now - last) / 1000;
      last = now;
      const w = (trackRef.current?.clientWidth ?? 600) - 56;
      x = (x + speed * dt) % Math.max(1, w);
      if (boxRef.current) {
        boxRef.current.style.transform = `translateX(${x}px)`;
      }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [speed]);

  return (
    <div className="card p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-sm font-bold">Motion Blur &amp; Panel Ghosting Track</div>
        <label className="text-xs flex items-center gap-2">
          Speed: {speed} px/s
          <input
            type="range"
            min={240}
            max={960}
            step={60}
            value={speed}
            onChange={(e) => setSpeed(Number(e.target.value))}
          />
        </label>
      </div>
      <div ref={trackRef} className="relative h-20 rounded-lg overflow-hidden border" style={{ background: "#1e293b", borderColor: "var(--border)" }}>
        <div
          ref={boxRef}
          className="absolute top-3 left-0 w-14 h-14 rounded-lg flex items-center justify-center text-xs font-extrabold"
          style={{ background: "#19d67c", color: "#04120a" }}
        >
          60+
        </div>
      </div>
      <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
        Follow the green block with your eyes. Long dark trails = slow pixel response; bright halo behind block = overshoot.
      </p>
    </div>
  );
}

function SpeakerSweepTest() {
  const [playing, setPlaying] = useState(false);
  const [freq, setFreq] = useState(0);
  const ctxRef = useRef<AudioContext | null>(null);

  const stop = () => {
    try {
      ctxRef.current?.close();
    } catch {
      // Ignore close error
    }
    ctxRef.current = null;
    setPlaying(false);
    setFreq(0);
  };

  const playChannel = (pan: number, startHz: number, endHz: number, secs: number) => {
    stop();
    const ctx = new AudioContext();
    ctxRef.current = ctx;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const panner = ctx.createStereoPanner();
    panner.pan.value = pan;
    gain.gain.value = 0.2;
    osc.type = "sine";
    osc.frequency.setValueAtTime(startHz, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(endHz, ctx.currentTime + secs);
    osc.connect(panner).connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + secs);
    setPlaying(true);
    setFreq(startHz);
    osc.onended = () => stop();
  };

  useEffect(() => stop, []);

  return (
    <div className="card p-4 space-y-3">
      <div className="flex items-center gap-2 text-sm font-bold">
        <Volume2 size={16} color="var(--accent)" aria-hidden="true" />
        Speaker Stereo &amp; 20 Hz–20 kHz Frequency Sweep
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn-secondary text-xs" onClick={() => playChannel(-1, 440, 440, 1.5)}>
          <Play size={12} aria-hidden="true" /> Left Speaker
        </button>
        <button type="button" className="btn-secondary text-xs" onClick={() => playChannel(1, 440, 440, 1.5)}>
          <Play size={12} aria-hidden="true" /> Right Speaker
        </button>
        <button type="button" className="btn-primary text-xs" onClick={() => playChannel(0, 40, 16000, 6)}>
          <Play size={12} aria-hidden="true" /> Full Sweep (40 Hz–16 kHz)
        </button>
        {playing && (
          <button type="button" className="btn-secondary text-xs" onClick={stop}>
            <Square size={12} aria-hidden="true" /> Stop
          </button>
        )}
      </div>
      <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
        {playing ? `Playing sweep starting at ${freq} Hz... Listen for buzzing cones or rattling hinges.` : "Start at moderate volume. Buzzing at low tones indicates a torn cone or loose screw."}
      </p>
    </div>
  );
}

function MouseClickTest() {
  const [clicks, setClicks] = useState(0);
  const [chatter, setChatter] = useState(0);
  const [lastDelta, setLastDelta] = useState<number | null>(null);
  const lastRef = useRef<number>(0);

  return (
    <div className="card p-4 space-y-3">
      <div className="flex items-center gap-2 text-sm font-bold">
        <MousePointerClick size={16} color="var(--accent)" aria-hidden="true" />
        Mouse Micro-Switch Chatter (&lt;80 ms double-click) Detector
      </div>
      <button
        type="button"
        onMouseDown={() => {
          const now = performance.now();
          if (lastRef.current > 0) {
            const delta = Math.round(now - lastRef.current);
            setLastDelta(delta);
            if (delta < 80) setChatter((c) => c + 1);
          }
          lastRef.current = now;
          setClicks((c) => c + 1);
        }}
        className="w-full h-28 rounded-xl border-2 border-dashed cursor-pointer font-bold text-sm"
        style={{ background: "var(--bg-secondary)", borderColor: chatter > 0 ? "var(--danger)" : "var(--accent)" }}
      >
        Click rapidly here to test switch health
      </button>
      <div className="flex flex-wrap gap-4 text-xs font-mono-num">
        <span>Clicks: <strong>{clicks}</strong></span>
        <span>Last gap: <strong>{lastDelta != null ? `${lastDelta} ms` : "—"}</strong></span>
        <span style={{ color: chatter > 0 ? "var(--danger)" : "var(--success)" }}>
          Chatter faults (&lt;80 ms): <strong>{chatter}</strong>
        </span>
        <button type="button" className="btn-secondary py-0.5 px-2 text-xs" onClick={() => { setClicks(0); setChatter(0); setLastDelta(null); lastRef.current = 0; }}>
          Reset
        </button>
      </div>
    </div>
  );
}

function GamepadTest() {
  const [padText, setPadText] = useState("Connect or press any button on a USB/Bluetooth controller...");
  useEffect(() => {
    const id = setInterval(() => {
      const pads = navigator.getGamepads?.() ?? [];
      const active = pads.find((p) => p);
      if (!active) {
        setPadText("No gamepad detected yet. Press a button after connecting.");
        return;
      }
      const axes = active.axes.map((a) => a.toFixed(2)).join(", ");
      const btns = active.buttons.filter((b) => b.pressed).length;
      setPadText(`${active.id} — Axes: [${axes}] · Buttons pressed: ${btns}`);
    }, 150);
    return () => clearInterval(id);
  }, []);

  return (
    <div className="card p-4 space-y-2">
      <div className="flex items-center gap-2 text-sm font-bold">
        <Gamepad2 size={16} color="var(--accent)" aria-hidden="true" />
        Gamepad Stick Drift &amp; Button Reader
      </div>
      <div className="p-3 rounded-lg text-xs font-mono-num" style={{ background: "var(--bg-secondary)" }}>
        {padText}
      </div>
    </div>
  );
}

function PenPressureTest() {
  const [info, setInfo] = useState("Draw or touch the pad below with a stylus or mouse...");
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);

  return (
    <div className="card p-4 space-y-2">
      <div className="flex items-center gap-2 text-sm font-bold">
        <PenTool size={16} color="var(--accent)" aria-hidden="true" />
        Stylus &amp; Pen Pressure / Tilt Canvas
      </div>
      <canvas
        ref={canvasRef}
        width={640}
        height={180}
        onPointerDown={(e) => {
          drawingRef.current = true;
          setInfo(`type=${e.pointerType} pressure=${e.pressure.toFixed(2)} tiltX=${e.tiltX}° tiltY=${e.tiltY}°`);
        }}
        onPointerUp={() => { drawingRef.current = false; }}
        onPointerMove={(e) => {
          if (!drawingRef.current || !canvasRef.current) return;
          const rect = canvasRef.current.getBoundingClientRect();
          const ctx = canvasRef.current.getContext("2d");
          if (!ctx) return;
          const x = ((e.clientX - rect.left) / rect.width) * canvasRef.current.width;
          const y = ((e.clientY - rect.top) / rect.height) * canvasRef.current.height;
          ctx.fillStyle = "#19d67c";
          const r = Math.max(2, e.pressure * 10);
          ctx.beginPath();
          ctx.arc(x, y, r, 0, Math.PI * 2);
          ctx.fill();
          setInfo(`type=${e.pointerType} pressure=${e.pressure.toFixed(2)} tiltX=${e.tiltX}° tiltY=${e.tiltY}°`);
        }}
        className="w-full rounded-lg border touch-none"
        style={{ background: "#0c0e10", borderColor: "var(--border)" }}
      />
      <div className="flex items-center justify-between text-xs font-mono-num">
        <span>{info}</span>
        <button
          type="button"
          className="btn-secondary py-0.5 px-2 text-xs"
          onClick={() => {
            const ctx = canvasRef.current?.getContext("2d");
            if (ctx && canvasRef.current) ctx.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
          }}
        >
          Clear
        </button>
      </div>
    </div>
  );
}
