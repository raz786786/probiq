import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  BarChart3,
  Cpu,
  Flame,
  HardDrive,
  History,
  MemoryStick,
  Monitor,
  Play,
  RotateCcw,
  Square,
  Trash2,
} from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  clearBenchmarkHistory,
  collectSystemIdentity,
  getCoreTempSpread,
  getLiveTelemetry,
  getReferenceScores,
  isStressRunning,
  loadBenchmarkHistory,
  runCpuBenchmark,
  runRamBenchmark,
  runSsdSlcCliffTest,
  runStorageBenchmark,
  runSustainedStressProfile,
  saveBenchmarkRun,
  startCpuStress,
  stopCpuStress,
} from "../services/backend";
import { MODEL_BASELINES, matchModelBaseline } from "../data/modelBaselines";
import type { BenchmarkResult, CoreTempSpread, SustainedStressResult, SystemIdentity } from "../types/hardware";

interface BenchmarksProps {
  onToast: (msg: string) => void;
}

type SubTab = "run" | "compare" | "stress" | "history";

interface GpuAdapterInfo {
  kind: string;
  renderer: string;
}

const BENCHMARK_STORAGE_KEY = "probiq_last_benchmarks_v1";

function loadSavedBenchmarks(): {
  latest: Record<string, BenchmarkResult>;
  gpuInfo: GpuAdapterInfo | null;
} {
  try {
    let raw = localStorage.getItem(BENCHMARK_STORAGE_KEY);
    if (!raw) {
      const legacy = localStorage.getItem("vitalengine_last_benchmarks_v1");
      if (legacy) {
        raw = legacy;
        localStorage.setItem(BENCHMARK_STORAGE_KEY, legacy);
      }
    }
    if (!raw) return { latest: {}, gpuInfo: null };
    const parsed = JSON.parse(raw) as {
      latest?: Record<string, BenchmarkResult>;
      gpuInfo?: GpuAdapterInfo | null;
    };
    return {
      latest: parsed.latest ?? {},
      gpuInfo: parsed.gpuInfo ?? null,
    };
  } catch {
    return { latest: {}, gpuInfo: null };
  }
}

function classifyGpuRenderer(renderer: string): string {
  if (/nvidia|geforce|rtx|gtx|quadro|radeon\s+rx|arc\s+a\d/i.test(renderer)) {
    return "Dedicated GPU (dGPU)";
  }
  if (/intel|uhd|iris|radeon\(tm\)\s*graphics|vega|apple/i.test(renderer)) {
    return "Integrated GPU (iGPU)";
  }
  return "Active WebGL GPU";
}

function gradeColor(grade: string): string {
  if (grade === "S" || grade === "A") return "var(--green)";
  if (grade === "B") return "var(--accent)";
  if (grade === "C") return "var(--yellow)";
  return "var(--red)";
}

export default function Benchmarks({ onToast }: BenchmarksProps) {
  const initialSaved = useMemo(() => loadSavedBenchmarks(), []);
  const [subTab, setSubTab] = useState<SubTab>("run");
  const [runningKey, setRunningKey] = useState<string | null>(null);
  const [latest, setLatest] = useState<Record<string, BenchmarkResult>>(initialSaved.latest);
  const [gpuInfo, setGpuInfo] = useState<GpuAdapterInfo | null>(initialSaved.gpuInfo);
  const [history, setHistory] = useState<BenchmarkResult[]>([]);
  const [refScores, setRefScores] = useState<Record<string, unknown>>({});

  // Stress & SLC cliff state
  const [stressActive, setStressActive] = useState(false);
  const [combinedPowerMode, setCombinedPowerMode] = useState(true);
  const [stressDuration, setStressDuration] = useState(20);
  const [stressPoints, setStressPoints] = useState<
    { time: string; cpu: number; temp: number | null; battery: number | null }[]
  >([]);
  const [slcConsent, setSlcConsent] = useState(false);
  const [slcSizeGb, setSlcSizeGb] = useState<2 | 4 | 8>(2);
  const [slcRunning, setSlcRunning] = useState(false);
  const [slcResult, setSlcResult] = useState<BenchmarkResult | null>(null);
  const [coreSpread, setCoreSpread] = useState<CoreTempSpread | null>(null);
  const [stressStartMs, setStressStartMs] = useState<number | null>(null);
  const [watchdogTripped, setWatchdogTripped] = useState(false);
  const [sysIdentity, setSysIdentity] = useState<SystemIdentity | null>(null);
  const [selectedBaselineId, setSelectedBaselineId] = useState<string>("");
  const [sustainedProfile, setSustainedProfile] = useState<"sustained_20m" | "quick_10m" | "overnight">("sustained_20m");
  const [sustainedRunning, setSustainedRunning] = useState(false);
  const [sustainedResult, setSustainedResult] = useState<SustainedStressResult | null>(null);

  const refreshHistory = async () => {
    try {
      const h = await loadBenchmarkHistory();
      setHistory(h);
    } catch {
      // Ignore
    }
  };

  useEffect(() => {
    refreshHistory();
    getReferenceScores().then(setRefScores).catch(() => {});
    collectSystemIdentity()
      .then((id) => {
        setSysIdentity(id);
        const matched = matchModelBaseline(id.model, id.cpu_brand);
        if (matched) setSelectedBaselineId(matched.id);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    try {
      if (Object.keys(latest).length > 0) {
        localStorage.setItem(
          BENCHMARK_STORAGE_KEY,
          JSON.stringify({ latest, gpuInfo })
        );
      }
    } catch {
      // Ignore storage quota errors
    }
  }, [latest, gpuInfo]);

  useEffect(() => {
    if (!stressActive || !combinedPowerMode) return;
    let raf = 0;
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 512;
    const gl = canvas.getContext("webgl2", { powerPreference: "high-performance" }) || canvas.getContext("webgl");
    if (gl) {
      const vs = gl.createShader(gl.VERTEX_SHADER)!;
      gl.shaderSource(vs, "attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}");
      gl.compileShader(vs);
      const fs = gl.createShader(gl.FRAGMENT_SHADER)!;
      gl.shaderSource(fs, "precision mediump float;uniform float u;void main(){vec2 uv=gl_FragCoord.xy/512.0;float v=0.0;for(int i=0;i<64;i++){v+=sin(uv.x*float(i+1)+u)*cos(uv.y*float(i+1)-u);}gl_FragColor=vec4(fract(v),fract(v*0.5),0.7,1.0);}");
      gl.compileShader(fs);
      const prog = gl.createProgram()!;
      gl.attachShader(prog, vs);
      gl.attachShader(prog, fs);
      gl.linkProgram(prog);
      gl.useProgram(prog);
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      const loc = gl.getAttribLocation(prog, "p");
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
      const uLoc = gl.getUniformLocation(prog, "u");
      let f = 0;
      const tick = () => {
        if (!stressActive) return;
        gl.uniform1f(uLoc, f++ * 0.05);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        gl.finish();
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    }
    return () => cancelAnimationFrame(raf);
  }, [stressActive, combinedPowerMode]);

  useEffect(() => {
    if (!stressActive) return;
    const poll = setInterval(async () => {
      try {
        const [active, snap, spread] = await Promise.all([
          isStressRunning(),
          getLiveTelemetry(),
          getCoreTempSpread(),
        ]);
        setCoreSpread(spread);
        setStressPoints((prev) => [
          ...prev.slice(-30),
          {
            time: new Date(snap.timestamp_ms).toLocaleTimeString([], {
              hour12: false,
              minute: "2-digit",
              second: "2-digit",
            }),
            cpu: Number(snap.cpu_usage_percent.toFixed(1)),
            temp: snap.max_temp_c,
            battery: snap.battery_percent,
          },
        ]);
        if (snap.max_temp_c != null && snap.max_temp_c >= 95) {
          await stopCpuStress();
          setStressActive(false);
          setWatchdogTripped(true);
          onToast(`Thermal safety auto-stop triggered at ${snap.max_temp_c.toFixed(1)}°C (>= 95°C limit).`);
          return;
        }
        if (snap.ac_plugged === false && snap.battery_percent != null && snap.battery_percent <= 15) {
          await stopCpuStress();
          setStressActive(false);
          onToast(`Battery safety floor reached (${snap.battery_percent.toFixed(0)}% unplugged <= 15%). Stress stopped.`);
          return;
        }
        if (!active) {
          setStressActive(false);
          onToast(combinedPowerMode ? "Combined CPU+GPU Power stress test completed." : "CPU stress test completed.");
        }
      } catch {
        // Ignore
      }
    }, 1000);
    return () => clearInterval(poll);
  }, [stressActive, combinedPowerMode, onToast]);

  const runGpuWebBenchmark = async (): Promise<BenchmarkResult> => {
    const start = performance.now();
    const canvas = document.createElement("canvas");
    canvas.width = 1024;
    canvas.height = 1024;
    const glOpts: WebGLContextAttributes = { powerPreference: "high-performance" };
    const gl =
      (canvas.getContext("webgl2", glOpts) as WebGL2RenderingContext | null) ||
      (canvas.getContext("webgl", glOpts) as WebGLRenderingContext | null);

    let rendererName = "2D Software Canvas";
    let frames = 0;
    if (gl) {
      const dbg = gl.getExtension("WEBGL_debug_renderer_info");
      rendererName = String(
        (dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : null) ||
          gl.getParameter(gl.RENDERER) ||
          "WebGL GPU"
      );
      const vsSrc = `attribute vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }`;
      const fsSrc = `precision mediump float; uniform float u;
        void main(){
          vec2 uv = gl_FragCoord.xy / 1024.0;
          float v = 0.0;
          for(int i=0;i<96;i++){
            v += sin(uv.x * float(i+1) + u) * cos(uv.y * float(i+1) - u);
          }
          gl_FragColor = vec4(fract(v), fract(v*0.5), 0.7, 1.0);
        }`;
      const compile = (type: number, src: string) => {
        const s = gl.createShader(type)!;
        gl.shaderSource(s, src);
        gl.compileShader(s);
        return s;
      };
      const prog = gl.createProgram()!;
      gl.attachShader(prog, compile(gl.VERTEX_SHADER, vsSrc));
      gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, fsSrc));
      gl.linkProgram(prog);
      gl.useProgram(prog);

      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(
        gl.ARRAY_BUFFER,
        new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
        gl.STATIC_DRAW
      );
      const loc = gl.getAttribLocation(prog, "p");
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
      const uLoc = gl.getUniformLocation(prog, "u");

      const endAt = performance.now() + 1100;
      while (performance.now() < endAt) {
        gl.uniform1f(uLoc, frames * 0.05);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        gl.finish();
        frames++;
      }
    } else {
      const ctx2d = canvas.getContext("2d");
      const endAt = performance.now() + 900;
      while (performance.now() < endAt) {
        if (ctx2d) {
          ctx2d.fillStyle = `hsl(${frames % 360}, 70%, 50%)`;
          ctx2d.fillRect(0, 0, 1024, 1024);
        }
        frames++;
      }
    }

    const gpuKind = classifyGpuRenderer(rendererName);
    setGpuInfo({ kind: gpuKind, renderer: rendererName });

    const elapsedMs = Math.max(100, Math.round(performance.now() - start));
    const fps = (frames / elapsedMs) * 1000;
    const score = Math.min(100000, Math.max(4000, Math.round((fps / 120) * 75000)));
    const grade =
      score >= 85000 ? "S" : score >= 70000 ? "A" : score >= 55000 ? "B" : score >= 40000 ? "C" : "D";
    const tier =
      score >= 75000 ? "Flagship" : score >= 55000 ? "High" : score >= 30000 ? "Mid" : "Entry";

    const run: BenchmarkResult = {
      id: `gpu-${Date.now()}`,
      category: "GPU",
      score,
      grade,
      tier,
      duration_ms: elapsedMs,
      timestamp: new Date().toISOString(),
      metrics: [
        { name: gl ? "WebGL Shader (1024×1024)" : "2D Canvas Throughput", value: Math.round(fps * 10) / 10, unit: "FPS" },
        { name: "Rendered Frames", value: frames, unit: "frames" },
      ],
    };
    await saveBenchmarkRun(run);
    return run;
  };

  const executeBench = async (kind: "CPU" | "RAM" | "SSD" | "GPU") => {
    setRunningKey(kind);
    try {
      let res: BenchmarkResult;
      if (kind === "CPU") res = await runCpuBenchmark();
      else if (kind === "RAM") res = await runRamBenchmark();
      else if (kind === "SSD") res = await runStorageBenchmark();
      else res = await runGpuWebBenchmark();

      setLatest((prev) => ({ ...prev, [kind]: res }));
      await refreshHistory();
      onToast(`${kind} Benchmark complete: ${res.score.toLocaleString()} (Grade ${res.grade})`);
    } catch (e) {
      onToast(`${kind} Benchmark error: ${String(e)}`);
    } finally {
      setRunningKey(null);
    }
  };

  const runAll = async () => {
    setLatest({});
    setGpuInfo(null);
    for (const k of ["CPU", "RAM", "SSD", "GPU"] as const) {
      await executeBench(k);
    }
  };

  const resetBenchmarks = () => {
    setLatest({});
    setGpuInfo(null);
    localStorage.removeItem(BENCHMARK_STORAGE_KEY);
    onToast("Saved benchmark results cleared.");
  };

  const compareData = useMemo(() => {
    const cpuRef = (refScores as { CPU?: { reference_hardware?: Record<string, { score: number }> } })?.CPU?.reference_hardware ?? {};
    const entries = Object.entries(cpuRef)
      .slice(0, 6)
      .map(([name, val]) => ({ name: name.replace("Intel Core ", "").replace("AMD ", ""), score: val.score }));
    if (latest.CPU) {
      entries.unshift({ name: "Your CPU", score: latest.CPU.score });
    }
    return entries;
  }, [refScores, latest]);

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Rust Benchmark & Stress Suite</h1>
          <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
            Multi-threaded Rust CPU, RAM, Storage & WebGL GPU workloads normalized to 0–100,000
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            className="btn-secondary"
            disabled={runningKey !== null || Object.keys(latest).length === 0}
            onClick={resetBenchmarks}
          >
            <RotateCcw size={13} /> Reset
          </button>
          <button className="btn-primary" disabled={runningKey !== null} onClick={runAll}>
            <Play size={14} /> {runningKey ? `Running ${runningKey}...` : "Run Full Suite"}
          </button>
        </div>
      </div>

      {/* Subtabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: "run" as const, label: "Run Benchmarks", Icon: Activity },
          { id: "compare" as const, label: "Compare Reference", Icon: BarChart3 },
          { id: "stress" as const, label: "CPU Stress Test", Icon: Flame },
          { id: "history" as const, label: `History (${history.length})`, Icon: History },
        ].map(({ id, label, Icon }) => (
          <button
            key={id}
            onClick={() => setSubTab(id)}
            className={subTab === id ? "btn-primary" : "btn-secondary"}
          >
            <Icon size={14} /> {label}
          </button>
        ))}
      </div>

      {subTab === "run" && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {[
            { key: "CPU" as const, title: "CPU Compute & Crypto", desc: "Single-core primes, multi-core Mandelbrot, SHA-256", Icon: Cpu },
            { key: "RAM" as const, title: "Memory Bandwidth & Latency", desc: "64 MB sequential read/write/copy & random stride ns", Icon: MemoryStick },
            { key: "SSD" as const, title: "Storage I/O & 4K IOPS", desc: "64 MB synced write/read throughput & random 4K IOPS", Icon: HardDrive },
            { key: "GPU" as const, title: "GPU Shader Render", desc: "WebGL2 fragment shader FPS & frame pacing", Icon: Monitor },
          ].map(({ key, title, desc, Icon }) => {
            const res = latest[key];
            const isRunning = runningKey === key;
            return (
              <div key={key} className="card p-5 space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div
                      className="w-10 h-10 rounded-xl flex items-center justify-center"
                      style={{ background: "var(--accent-glow)", color: "var(--accent)" }}
                    >
                      <Icon size={19} />
                    </div>
                    <div>
                      <h2 className="font-semibold text-base">{title}</h2>
                      <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                        {desc}
                      </p>
                    </div>
                  </div>
                  <button
                    className="btn-primary"
                    disabled={runningKey !== null}
                    onClick={() => executeBench(key)}
                  >
                    <Play size={13} /> {isRunning ? "Running..." : "Run"}
                  </button>
                </div>

                {res ? (
                  <div className="space-y-3 pt-2 border-t" style={{ borderColor: "var(--border)" }}>
                    <div className="flex items-center justify-between">
                      <div>
                        <span className="text-2xl font-bold">{res.score.toLocaleString()}</span>
                        <span className="text-xs ml-2" style={{ color: "var(--text-muted)" }}>
                          / 100,000 · {res.tier} · {res.duration_ms} ms
                        </span>
                      </div>
                      <span
                        className="text-lg font-extrabold px-3 py-1 rounded-xl"
                        style={{
                          background: "var(--bg-hover)",
                          color: gradeColor(res.grade),
                          border: "1px solid var(--border)",
                        }}
                      >
                        Grade {res.grade}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {res.metrics.map((m) => (
                        <div
                          key={m.name}
                          className="p-2.5 rounded-lg text-xs"
                          style={{ background: "var(--bg-hover)" }}
                        >
                          <div style={{ color: "var(--text-muted)" }}>{m.name}</div>
                          <div className="font-bold text-sm mt-0.5">
                            {m.value} {m.unit}
                          </div>
                        </div>
                      ))}
                    </div>
                    {key === "GPU" && gpuInfo && (
                      <div
                        className="p-2.5 rounded-lg text-xs flex flex-wrap items-center justify-between gap-2"
                        style={{
                          background: "var(--bg-primary)",
                          border: "1px solid var(--border)",
                        }}
                      >
                        <span
                          className="font-semibold"
                          style={{
                            color: gpuInfo.kind.includes("dGPU")
                              ? "var(--green)"
                              : "var(--accent)",
                          }}
                        >
                          {gpuInfo.kind}
                        </span>
                        <span
                          className="font-mono-num truncate max-w-full"
                          title={gpuInfo.renderer}
                          style={{ color: "var(--text-secondary)" }}
                        >
                          {gpuInfo.renderer}
                        </span>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="text-xs pt-2" style={{ color: "var(--text-muted)" }}>
                    Click Run to execute native {key} benchmark.
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {subTab === "run" && (
        <div className="card p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-semibold text-base">
                Opt-In Sustained NVMe SLC-Cache Cliff Test (2–8 GB)
              </h2>
              <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                Writes continuous incompressible chunks to expose QLC/DRAM-less cache drops (e.g., 3,000 MB/s burst → 160 MB/s sustained). Note: an SLC cliff reflects workload fit, not a dying drive.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {([2, 4, 8] as const).map((gb) => (
                <button
                  key={gb}
                  disabled={slcRunning}
                  className={slcSizeGb === gb ? "btn-primary" : "btn-secondary"}
                  onClick={() => setSlcSizeGb(gb)}
                >
                  {gb} GB
                </button>
              ))}
              <button
                className="btn-primary"
                disabled={!slcConsent || slcRunning || runningKey !== null}
                onClick={async () => {
                  setSlcRunning(true);
                  try {
                    const res = await runSsdSlcCliffTest(slcSizeGb);
                    setSlcResult(res);
                    await refreshHistory();
                    onToast(`SLC Cliff Test (${slcSizeGb} GB) done: ${res.tier}`);
                  } catch (e) {
                    onToast(`SLC Cliff error: ${String(e)}`);
                  } finally {
                    setSlcRunning(false);
                  }
                }}
              >
                <HardDrive size={14} /> {slcRunning ? `Writing ${slcSizeGb} GB...` : `Run ${slcSizeGb} GB Cliff Test`}
              </button>
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs cursor-pointer" style={{ color: "var(--text-secondary)" }}>
            <input
              type="checkbox"
              checked={slcConsent}
              onChange={(e) => setSlcConsent(e.target.checked)}
            />
            <span>
              I understand this test temporarily writes <strong>{slcSizeGb} GB</strong> of data to my drive (consuming {slcSizeGb} GB of TBW) and requires at least {slcSizeGb + 2} GB free space.
            </span>
          </label>

          {slcResult && (
            <div className="pt-2 border-t flex flex-wrap items-center justify-between gap-3" style={{ borderColor: "var(--border)" }}>
              <div className="text-xs font-semibold">
                Result: <span style={{ color: "var(--accent)" }}>{slcResult.tier}</span> ({slcResult.duration_ms} ms)
              </div>
              <div className="flex flex-wrap gap-3 text-xs font-mono-num">
                {slcResult.metrics.map((m) => (
                  <span key={m.name}>
                    {m.name}: <strong>{m.value} {m.unit}</strong>
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {subTab === "compare" && (() => {
        const matched = sysIdentity ? matchModelBaseline(sysIdentity.model, sysIdentity.cpu_brand) : null;
        const activeModel = MODEL_BASELINES.find((m) => m.id === selectedBaselineId) ?? null;
        const cpuScore = latest.CPU?.score ?? null;
        const cpuWithinExpected =
          activeModel &&
          cpuScore != null &&
          cpuScore >= activeModel.expectedCpuScore[0] &&
          cpuScore <= activeModel.expectedCpuScore[1];
        const cpuBelowExpected = activeModel && cpuScore != null && cpuScore < activeModel.expectedCpuScore[0];
        return (
        <div className="space-y-4">
          <div className="card p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-semibold text-base">CPU Reference Comparison</h2>
                <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                  Compare your score against reference processors in <code>data/reference_scores.json</code>.
                </p>
              </div>
              {!latest.CPU && (
                <button className="btn-primary" onClick={() => executeBench("CPU")}>
                  <Play size={14} /> Run CPU Benchmark
                </button>
              )}
            </div>
            <div style={{ width: "100%", height: 300 }}>
              <ResponsiveContainer>
                <BarChart data={compareData} layout="vertical" margin={{ left: 30, right: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis type="number" domain={[0, 100000]} stroke="var(--text-muted)" fontSize={11} />
                  <YAxis type="category" dataKey="name" width={140} stroke="var(--text-secondary)" fontSize={11} />
                  <Tooltip
                    contentStyle={{
                      background: "var(--bg-card)",
                      border: "1px solid var(--border)",
                      borderRadius: 10,
                      fontSize: 12,
                    }}
                  />
                  <Bar dataKey="score" fill="var(--accent)" radius={[0, 6, 6, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="card p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-semibold text-sm">Curated Model Baselines ({MODEL_BASELINES.length} models)</h3>
                <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                  Detected: <strong>{sysIdentity ? `${sysIdentity.manufacturer} ${sysIdentity.model}` : "Detecting..."}</strong>
                  {matched ? " (Auto-matched)" : " — No curated baseline for this model yet; pick a reference below."}
                </p>
                <p className="text-[11px] mt-0.5" style={{ color: "var(--text-muted)" }}>
                  These are curated estimate ranges from Probiq&apos;s model table ({MODEL_BASELINES.length} models), not measured percentiles from contributed scans. No scans have been uploaded — sharing is not built yet.
                </p>
              </div>
              <select
                value={selectedBaselineId}
                onChange={(e) => setSelectedBaselineId(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg text-xs outline-none"
                style={{
                  background: "var(--bg-primary)",
                  border: "1px solid var(--border)",
                  color: "var(--text-primary)",
                }}
              >
                <option value="">-- Select a reference model --</option>
                {MODEL_BASELINES.map((m) => (
                  <option key={m.id} value={m.id}>{m.label}</option>
                ))}
              </select>
            </div>
            {activeModel ? (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                  <div className="p-2.5 rounded-lg" style={{ background: "var(--bg-hover)" }}>
                    <div style={{ color: "var(--text-muted)" }}>Curated CPU Range</div>
                    <div className="font-bold font-mono-num mt-0.5">
                      {activeModel.expectedCpuScore[0].toLocaleString()} – {activeModel.expectedCpuScore[1].toLocaleString()}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg" style={{ background: "var(--bg-hover)" }}>
                    <div style={{ color: "var(--text-muted)" }}>Curated Est. Wear / Temp</div>
                    <div className="font-bold font-mono-num mt-0.5">
                      {activeModel.batteryWearP10P90[0]}–{activeModel.batteryWearP10P90[1]}% · {activeModel.loadTempP10P90[0]}–{activeModel.loadTempP10P90[1]}°C
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg" style={{ background: "var(--bg-hover)" }}>
                    <div style={{ color: "var(--text-muted)" }}>RAM / M.2 Upgradability</div>
                    <div className="font-bold mt-0.5">
                      {activeModel.ramSlots} · {activeModel.m2Slots} M.2
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg" style={{ background: "var(--bg-hover)" }}>
                    <div style={{ color: "var(--text-muted)" }}>Your CPU vs Curated ({activeModel.oemChargerWattage}W)</div>
                    <div
                      className="font-bold mt-0.5"
                      style={{
                        color: cpuBelowExpected ? "var(--red)" : cpuWithinExpected ? "var(--green)" : "var(--text-primary)",
                      }}
                    >
                      {cpuScore == null
                        ? "Run CPU Bench"
                        : cpuBelowExpected
                          ? `${cpuScore.toLocaleString()} (Below Curated Range)`
                          : `${cpuScore.toLocaleString()} (Within/Above Curated Range)`}
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]" style={{ color: "var(--text-muted)" }}>
                  <span>Curated estimate updated {activeModel.lastUpdated} · Not measured percentiles; no serial or personal data copied:</span>
                  <button
                    type="button"
                    className="btn-secondary py-1 px-2.5 text-[11px]"
                    onClick={() => {
                      const anon = {
                        model: sysIdentity?.model ?? activeModel.label,
                        cpu: sysIdentity?.cpu_brand ?? "",
                        ramGb: sysIdentity?.total_memory_gb ?? 0,
                        cpuScore,
                        copiedAt: new Date().toISOString(),
                      };
                      navigator.clipboard?.writeText(JSON.stringify(anon, null, 2));
                      onToast("Copied — nothing was sent anywhere. Sharing to a database is not built yet.");
                    }}
                  >
                    Copy Anonymised Baseline JSON
                  </button>
                </div>
                <ul className="list-disc pl-5 text-xs space-y-1" style={{ color: "var(--text-secondary)" }}>
                  {activeModel.knownTraps.map((trap, idx) => (
                    <li key={idx}>{trap}</li>
                  ))}
                </ul>
              </>
            ) : (
              <div className="p-3 rounded-lg text-xs" style={{ background: "var(--bg-hover)", color: "var(--text-muted)" }}>
                No baseline for this model yet — pick a reference model above, or opt in to share anonymized specs (no serials).
              </div>
            )}
          </div>
        </div>
        );
      })()}

      {subTab === "stress" && (
        <div className="card p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="font-semibold text-base">
                {combinedPowerMode ? "Combined CPU + GPU Power Stress Test" : "Multi-Core CPU Thermal Stress Test"}
              </h2>
              <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                Saturates CPU + GPU simultaneously to expose weak power bricks, VRM throttling, or cooling faults. Auto-stops at 95°C.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                disabled={stressActive}
                className={combinedPowerMode ? "btn-primary" : "btn-secondary"}
                onClick={() => setCombinedPowerMode((v) => !v)}
              >
                {combinedPowerMode ? "CPU + GPU Power Mode" : "CPU Only Mode"}
              </button>
              {[
                { sec: 15, label: "15s" },
                { sec: 30, label: "30s" },
                { sec: 60, label: "60s" },
                { sec: 600, label: "10m Paste Test" },
              ].map((opt) => (
                <button
                  key={opt.sec}
                  disabled={stressActive}
                  className={stressDuration === opt.sec ? "btn-primary" : "btn-secondary"}
                  onClick={() => setStressDuration(opt.sec)}
                >
                  {opt.label}
                </button>
              ))}
              {!stressActive ? (
                <button
                  className="btn-primary"
                  style={{ background: "var(--red)" }}
                  onClick={async () => {
                    setStressPoints([]);
                    setWatchdogTripped(false);
                    setStressStartMs(Date.now());
                    const started = await startCpuStress(stressDuration);
                    if (started) {
                      setStressActive(true);
                      onToast(`Stress test started (${stressDuration === 600 ? "10 min Thermal-Paste Protocol" : `${stressDuration}s`})`);
                    }
                  }}
                >
                  <Flame size={14} /> Start Stress
                </button>
              ) : (
                <button
                  className="btn-secondary"
                  onClick={async () => {
                    await stopCpuStress();
                    setStressActive(false);
                    onToast("CPU stress test stopped.");
                  }}
                >
                  <Square size={14} /> Stop
                </button>
              )}
            </div>
          </div>

          <div style={{ width: "100%", height: 240 }}>
            <ResponsiveContainer>
              <AreaChart data={stressPoints}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis dataKey="time" stroke="var(--text-muted)" fontSize={11} />
                <YAxis domain={[0, 100]} stroke="var(--text-muted)" fontSize={11} unit="%" />
                <Tooltip
                  contentStyle={{
                    background: "var(--bg-card)",
                    border: "1px solid var(--border)",
                    borderRadius: 10,
                    fontSize: 12,
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="cpu"
                  name="CPU Load %"
                  stroke="#ef4444"
                  fill="rgba(239,68,68,0.22)"
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>

          {coreSpread && (() => {
            const elapsedSecs = stressStartMs ? Math.round((Date.now() - stressStartMs) / 1000) : 0;
            const delta = coreSpread.delta_c ?? 0;
            const maxC = coreSpread.max_c ?? 0;
            let diag = elapsedSecs < 30 && stressActive ? `Warming Up (${elapsedSecs}s / 30s min)` : "Healthy Thermal Interface";
            let diagColor = elapsedSecs < 30 && stressActive ? "var(--accent)" : "var(--green)";
            let diagMsg = elapsedSecs < 30 && stressActive
              ? "Allow at least 30s (or full 10 min Paste Test) for heatsink saturation before judging core-to-core thermal paste delta."
              : "Temperatures are balanced across exposed sensors without severe thermal runaway.";
            if (watchdogTripped || (maxC >= 93 && elapsedSecs <= 25)) {
              diag = "Dead Fan / Blocked Heatsink (Inferred from Temp)";
              diagColor = "var(--red)";
              diagMsg = "Temperature spiked past >=93°C rapidly or hit the 95°C Rust watchdog. Physically confirm fan spin/exhaust airflow immediately.";
            } else if (elapsedSecs >= 30 && delta >= 12) {
              diag = "Uneven / Dried Thermal Paste";
              diagColor = "var(--yellow)";
              diagMsg = `Core-to-core spread is ${delta.toFixed(1)}°C (>=12°C gap at ${elapsedSecs}s). Classic pump-out or dried paste needing cleaning + repaste.`;
            } else if (elapsedSecs >= 30 && maxC >= 90 && delta < 10) {
              diag = "Clogged Dust / Weak Airflow";
              diagColor = "var(--yellow)";
              diagMsg = `All cores uniformly hot (${maxC.toFixed(1)}°C with ${delta.toFixed(1)}°C spread) — clean fin dust/vents first, then retest.`;
            }
            return (
              <div
                className="p-3.5 rounded-xl space-y-1.5 text-xs"
                style={{ background: "var(--bg-primary)", border: "1px solid var(--border)" }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold">
                    Thermal-Paste vs Dust Diagnosis ({elapsedSecs}s / {stressDuration}s):{" "}
                    <strong style={{ color: diagColor }}>{diag}</strong>
                  </span>
                  <span className="font-mono-num" style={{ color: "var(--text-secondary)" }}>
                    Min: {coreSpread.min_c?.toFixed(0) ?? "N/A"}°C · Max: {coreSpread.max_c?.toFixed(0) ?? "N/A"}°C · Core Delta:{" "}
                    <strong>{coreSpread.delta_c?.toFixed(0) ?? "N/A"}°C</strong> (±~2 °C, firmware-reported · {coreSpread.sensor_count} sensors)
                  </span>
                </div>
                <p style={{ color: "var(--text-secondary)" }}>{diagMsg}</p>
              </div>
            );
          })()}

          {/* Sustained 20-min Stress with Error Counts & 20-Loop Stability % */}
          <div
            className="p-4 rounded-xl space-y-3 text-xs"
            style={{ background: "var(--bg-secondary)", border: "1px solid var(--border)" }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-bold text-sm">
                  Sustained Error-Counting Stress &amp; 20-Loop Stability (≥97% Pass)
                </h3>
                <p style={{ color: "var(--text-secondary)" }}>
                  Tests per-core CPU arithmetic/cache errors, full-chip memory controller fill, combined PSU load, and 20-loop FPS stability (fpsLow / fpsHigh × 100).
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {[
                  { id: "sustained_20m" as const, label: "Sustained (20 min)" },
                  { id: "quick_10m" as const, label: "Quick (10 min)" },
                  { id: "overnight" as const, label: "Overnight" },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={sustainedRunning}
                    onClick={() => setSustainedProfile(opt.id)}
                    className={sustainedProfile === opt.id ? "btn-primary py-1 px-2.5 text-xs" : "btn-secondary py-1 px-2.5 text-xs"}
                  >
                    {opt.label}
                  </button>
                ))}
                <button
                  type="button"
                  disabled={sustainedRunning}
                  className="btn-primary py-1 px-3 text-xs"
                  onClick={async () => {
                    setSustainedRunning(true);
                    try {
                      const res = await runSustainedStressProfile(sustainedProfile);
                      setSustainedResult(res);
                      onToast(res.summary);
                    } finally {
                      setSustainedRunning(false);
                    }
                  }}
                >
                  <Play size={12} /> {sustainedRunning ? "Running Stress..." : "Run Sustained Profile"}
                </button>
              </div>
            </div>

            {sustainedResult && (
              <div className="space-y-2.5 pt-2 border-t" style={{ borderColor: "var(--border)" }}>
                <div className="flex flex-wrap items-center justify-between gap-2 font-mono-num">
                  <strong style={{ color: sustainedResult.stability_passed && sustainedResult.total_errors === 0 ? "var(--green)" : "var(--red)" }}>
                    {sustainedResult.summary}
                  </strong>
                  <span>
                    Errors: {sustainedResult.total_errors} · Stability: {sustainedResult.stability_percent.toFixed(1)}% ({sustainedResult.loops_completed}/20 loops)
                  </span>
                </div>
                <div style={{ color: "var(--text-muted)" }}>{sustainedResult.vram_note}</div>
                {sustainedResult.apple_silicon_note && (
                  <div style={{ color: "var(--yellow)" }}>{sustainedResult.apple_silicon_note}</div>
                )}
                {sustainedResult.loop_fps.length > 0 && (
                  <div style={{ width: "100%", height: 140 }}>
                    <ResponsiveContainer>
                      <BarChart data={sustainedResult.loop_fps.map((fps, idx) => ({ loop: `L${idx + 1}`, fps: Number(fps.toFixed(1)) }))}>
                        <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                        <XAxis dataKey="loop" stroke="var(--text-muted)" fontSize={10} />
                        <YAxis stroke="var(--text-muted)" fontSize={10} />
                        <Bar dataKey="fps" fill="var(--accent)" isAnimationActive={false} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {subTab === "history" && (
        <div className="card p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold text-base">Saved Benchmark Runs</h2>
            <button
              className="btn-secondary"
              onClick={async () => {
                await clearBenchmarkHistory();
                setHistory([]);
                onToast("Benchmark history cleared.");
              }}
            >
              <Trash2 size={14} /> Clear History
            </button>
          </div>

          {history.length === 0 ? (
            <p className="text-sm" style={{ color: "var(--text-muted)" }}>
              No saved benchmark runs yet. Run any benchmark above to record history.
            </p>
          ) : (
            <div className="space-y-2">
              {history.map((run) => (
                <div
                  key={run.id}
                  className="p-3.5 rounded-xl flex flex-wrap items-center justify-between gap-3"
                  style={{ background: "var(--bg-hover)" }}
                >
                  <div>
                    <div className="font-semibold text-sm">
                      {run.category} · {run.score.toLocaleString()} ({run.tier})
                    </div>
                    <div className="text-xs" style={{ color: "var(--text-muted)" }}>
                      {new Date(run.timestamp).toLocaleString()} · {run.duration_ms} ms
                    </div>
                  </div>
                  <span className="font-bold text-sm" style={{ color: gradeColor(run.grade) }}>
                    Grade {run.grade}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
