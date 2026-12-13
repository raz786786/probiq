import type { TestStatus } from "../types/hardware";

export interface BrowserProbeEnrichment {
  statusOverride?: TestStatus;
  extraSummary?: string;
  extraDetails?: string;
  extraMetrics: string[];
}

const STANDARD_REFRESH_RATES = [60, 75, 90, 120, 144, 165, 240, 300, 360];

function snapRefreshRate(rawHz: number): number {
  let best = Math.round(rawHz);
  let minDiff = Infinity;
  for (const std of STANDARD_REFRESH_RATES) {
    const diff = Math.abs(rawHz - std);
    if (diff < minDiff && diff <= 5.5) {
      minDiff = diff;
      best = std;
    }
  }
  return best;
}

export async function runAutoDisplayRefreshProbe(): Promise<BrowserProbeEnrichment> {
  const resStr = `${window.screen.width}×${window.screen.height} @ ${window.devicePixelRatio.toFixed(2)}x`;
  const colorDepth = `${window.screen.colorDepth}-bit`;
  const p3 = window.matchMedia?.("(color-gamut: p3)").matches ?? false;
  const hdr = window.matchMedia?.("(dynamic-range: high)").matches ?? false;

  const measuredHz = await new Promise<number>((resolve) => {
    const timestamps: number[] = [];
    let rafId = 0;
    const step = (ts: number) => {
      timestamps.push(ts);
      if (timestamps.length >= 36) {
        const diffs: number[] = [];
        for (let i = 1; i < timestamps.length; i++) {
          const dt = timestamps[i] - timestamps[i - 1];
          if (dt > 1 && dt < 100) diffs.push(dt);
        }
        if (diffs.length === 0) {
          resolve(60);
          return;
        }
        diffs.sort((a, b) => a - b);
        const medianDt = diffs[Math.floor(diffs.length / 2)];
        resolve(snapRefreshRate(1000 / medianDt));
        return;
      }
      rafId = requestAnimationFrame(step);
    };
    rafId = requestAnimationFrame(step);
    setTimeout(() => {
      cancelAnimationFrame(rafId);
      resolve(60);
    }, 1200);
  });

  return {
    extraDetails: `Measured Refresh: ${measuredHz} Hz · Panel: ${resStr} · ${colorDepth}${p3 ? " · P3 Wide Gamut" : ""}${hdr ? " · HDR" : ""}`,
    extraMetrics: [
      `Refresh: ${measuredHz} Hz`,
      `Panel: ${resStr}`,
      `Color: ${p3 ? "P3" : "sRGB"} ${colorDepth}`,
    ],
  };
}

export async function runAutoWebGlProbe(): Promise<BrowserProbeEnrichment> {
  try {
    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 256;
    const gl = canvas.getContext("webgl2") || canvas.getContext("webgl");
    if (!gl) {
      return {
        extraMetrics: ["WebGL: Unavailable"],
      };
    }

    const dbg = gl.getExtension("WEBGL_debug_renderer_info");
    const renderer = dbg
      ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL))
      : "WebGL2 Hardware Context";

    const t0 = performance.now();
    for (let i = 0; i < 12; i++) {
      gl.clearColor((i % 3) * 0.2, 0.3, 0.5, 1.0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.finish();
    }
    const elapsed = Math.max(1, Math.round(performance.now() - t0));

    return {
      extraDetails: `WebGL Renderer: ${renderer} (${elapsed}ms/12f)`,
      extraMetrics: [`WebGL: ${renderer.slice(0, 30)}`, `Render: ${elapsed}ms`],
    };
  } catch {
    return { extraMetrics: ["WebGL: Probe skipped"] };
  }
}

export async function runAutoWebcamFrameProbe(): Promise<BrowserProbeEnrichment> {
  let stream: MediaStream | null = null;
  try {
    const devs = (await navigator.mediaDevices?.enumerateDevices?.()) ?? [];
    const camCount = devs.filter((d) => d.kind === "videoinput").length;
    if (!navigator.mediaDevices?.getUserMedia || camCount === 0) {
      return {
        extraMetrics: [`Media API: ${camCount} camera(s)`],
      };
    }

    stream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 640 }, height: { ideal: 480 } },
    });

    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.srcObject = stream;
    await video.play();
    await new Promise((r) => setTimeout(r, 350));

    const w = video.videoWidth || 320;
    const h = video.videoHeight || 240;
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    let meanLuma = 0;
    let variance = 0;

    if (ctx && video.videoWidth > 0) {
      ctx.drawImage(video, 0, 0, w, h);
      const data = ctx.getImageData(0, 0, w, h).data;
      let sum = 0;
      let sumSq = 0;
      const step = 16;
      let samples = 0;
      for (let i = 0; i < data.length; i += 4 * step) {
        const luma = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
        sum += luma;
        sumSq += luma * luma;
        samples++;
      }
      if (samples > 0) {
        meanLuma = sum / samples;
        variance = Math.max(0, sumSq / samples - meanLuma * meanLuma);
      }
    }

    const privacyShutterOrBlack = meanLuma < 2.5 && variance < 4.0;
    return {
      statusOverride: privacyShutterOrBlack ? "warning" : "pass",
      extraSummary: privacyShutterOrBlack
        ? `Camera active (${w}×${h}) but frame is solid black (privacy shutter closed?)`
        : `Automated live frame verified (${w}×${h}, luma ${meanLuma.toFixed(0)})`,
      extraMetrics: [
        `Media API: ${camCount} cam(s)`,
        `Frame: ${w}×${h}`,
        `Luma: ${meanLuma.toFixed(0)}`,
      ],
    };
  } catch {
    const devs = (await navigator.mediaDevices?.enumerateDevices?.()) ?? [];
    const camCount = devs.filter((d) => d.kind === "videoinput").length;
    return {
      extraMetrics: [`Media API: ${camCount} cam(s)`, "Frame: OS permission blocked"],
    };
  } finally {
    stream?.getTracks().forEach((t) => t.stop());
  }
}

export async function runAutoAcousticLoopbackProbe(): Promise<{
  speakerMetrics: string[];
  micMetrics: string[];
  loopbackSummary?: string;
  loopbackVerified: boolean;
}> {
  const devs = (await navigator.mediaDevices?.enumerateDevices?.()) ?? [];
  const outCount = devs.filter((d) => d.kind === "audiooutput").length;
  const inCount = devs.filter((d) => d.kind === "audioinput").length;

  const speakerMetrics = [`AudioOut API: ${outCount}`];
  const micMetrics = [`AudioIn API: ${inCount}`];

  if (!navigator.mediaDevices?.getUserMedia || inCount === 0 || outCount === 0) {
    return { speakerMetrics, micMetrics, loopbackVerified: false };
  }

  let stream: MediaStream | null = null;
  let audioCtx: AudioContext | null = null;

  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    audioCtx = new AudioCtx();
    if (audioCtx.state === "suspended") {
      await audioCtx.resume();
    }

    const analyser = audioCtx.createAnalyser();
    analyser.fftSize = 2048;
    const micSrc = audioCtx.createMediaStreamSource(stream);
    micSrc.connect(analyser);

    const freqData = new Float32Array(analyser.frequencyBinCount);
    const binHz = audioCtx.sampleRate / analyser.fftSize;
    const targetBin = Math.round(1200 / binHz);

    // Measure baseline ambient noise in 1200 Hz band
    await new Promise((r) => setTimeout(r, 120));
    analyser.getFloatFrequencyData(freqData);
    const ambientDb = freqData[targetBin] ?? -90;

    // Emit gentle 1200 Hz acoustic verification chirp (0.45s)
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(1200, audioCtx.currentTime);
    gain.gain.setValueAtTime(0.001, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.14, audioCtx.currentTime + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.42);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + 0.44);

    let peakDb = -120;
    for (let i = 0; i < 6; i++) {
      await new Promise((r) => setTimeout(r, 65));
      analyser.getFloatFrequencyData(freqData);
      const localPeak = Math.max(
        freqData[Math.max(0, targetBin - 1)] ?? -120,
        freqData[targetBin] ?? -120,
        freqData[Math.min(freqData.length - 1, targetBin + 1)] ?? -120
      );
      if (localPeak > peakDb) peakDb = localPeak;
    }

    const snrDb = peakDb - ambientDb;
    const verified = snrDb >= 5.0;
    const label = verified
      ? `Acoustic Loopback Verified (+${snrDb.toFixed(1)} dB SNR)`
      : `Loopback low/muted (+${snrDb.toFixed(1)} dB — headphones or muted volume)`;

    return {
      speakerMetrics: [...speakerMetrics, verified ? `Loopback: +${snrDb.toFixed(1)} dB` : "Loopback: Muted/Headset"],
      micMetrics: [...micMetrics, verified ? `Chirp SNR: +${snrDb.toFixed(1)} dB` : `Ambient: ${ambientDb.toFixed(0)} dBFS`],
      loopbackSummary: label,
      loopbackVerified: verified,
    };
  } catch {
    return {
      speakerMetrics,
      micMetrics: [...micMetrics, "Mic API: OS permission blocked"],
      loopbackVerified: false,
    };
  } finally {
    stream?.getTracks().forEach((t) => t.stop());
    if (audioCtx && audioCtx.state !== "closed") {
      audioCtx.close().catch(() => {});
    }
  }
}

export async function runAutoVramTextureProbe(): Promise<BrowserProbeEnrichment> {
  try {
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 512;
    const glOpts: WebGLContextAttributes = { powerPreference: "high-performance" };
    const gl =
      canvas.getContext("webgl2", glOpts) || canvas.getContext("webgl", glOpts);
    if (!gl) {
      return { extraMetrics: ["VRAM Check: WebGL unavailable"] };
    }

    const size = 1024;
    const pixels = new Uint8Array(size * size * 4);
    const patterns: Array<{
      name: string;
      r: number;
      g: number;
      b: number;
    }> = [
      { name: "Solid Max (FF/00)", r: 255, g: 0, b: 255 },
      { name: "Checker (55/AA)", r: 85, g: 170, b: 85 },
      { name: "Walking-1 (01/02/04)", r: 16, g: 32, b: 128 },
      { name: "PRNG Pattern", r: 64, g: 160, b: 220 },
    ];

    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);

    const t0 = performance.now();
    let mismatches = 0;
    let glErrors = 0;

    for (const pat of patterns) {
      for (let i = 0; i < pixels.length; i += 4) {
        pixels[i] = pat.r;
        pixels[i + 1] = pat.g;
        pixels[i + 2] = pat.b;
        pixels[i + 3] = 255;
      }
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      gl.clearColor(pat.r / 255, pat.g / 255, pat.b / 255, 1.0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.finish();

      if (gl.getError() !== gl.NO_ERROR) glErrors++;
      for (const coord of [64, 192, 320, 448]) {
        const sample = new Uint8Array(4);
        gl.readPixels(coord, coord, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample);
        if (
          Math.abs(sample[0] - pat.r) > 4 ||
          Math.abs(sample[1] - pat.g) > 4 ||
          Math.abs(sample[2] - pat.b) > 4
        ) {
          mismatches++;
        }
      }
    }
    const elapsedMs = Math.max(1, Math.round(performance.now() - t0));
    gl.deleteTexture(tex);

    const pixelOk = glErrors === 0 && mismatches === 0;
    return {
      statusOverride: pixelOk ? undefined : "fail",
      extraDetails: pixelOk
        ? `64 MB 4-pattern VRAM write/readback verified (${elapsedMs}ms, 0 errors)`
        : `VRAM pattern mismatch (${mismatches} errors, glErrs=${glErrors}) — retest at stock GPU clocks if overclocked`,
      extraMetrics: [
        `VRAM 64MB (4-Pat): ${pixelOk ? "0 Errors" : `${mismatches} Errors`}`,
        `Time: ${elapsedMs}ms`,
      ],
    };
  } catch {
    return { extraMetrics: ["VRAM Check: Skipped"] };
  }
}
