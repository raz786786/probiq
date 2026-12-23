import { invoke } from "@tauri-apps/api/core";
import { save } from "@tauri-apps/plugin-dialog";
import type {
  AiConfig,
  AiMessage,
  AiReply,
  AutoHardwareTestResult,
  BatteryHealth,
  BenchmarkResult,
  CapacityVerifyResult,
  ConnectivityProbeResult,
  CoreTempSpread,
  DiagnosticsReport,
  ElevationStatus,
  ExportReportResult,
  InstalledApp,
  LaptopReport,
  LeftoverItem,
  LeftoverRemoveOutcome,
  LiveTelemetry,
  LockAuditSummary,
  PingResult,
  PortScanEntry,
  ReportVerificationResult,
  ScanDeltaSummary,
  ScanHistoryEntry,
  SignedReportSeal,
  SpeedTestResult,
  StorageProbeResult,
  SustainedStressResult,
  SystemIdentity,
  SystemOverview,
  ThermalBurstResult,
  ToolPlan,
  ToolkitResult,
  UndoEntry,
  UninstallOutcome,
  UninstallRequest,
  UtilityItem,
  UtilityRunResult,
} from "../types/hardware";

export const isTauriRuntime = (): boolean =>
  typeof window !== "undefined" && Boolean(window.__TAURI_INTERNALS__);

const previewOverview: SystemOverview = {
  os_name: "Preview Mode (Browser)",
  os_version: "Cross-Platform Web Preview",
  kernel_version: "demo",
  host_name: "probiq-preview",
  uptime_seconds: 14820,
  cpu: {
    brand: "Demo Multi-Core Processor (Run inside Tauri for live hardware)",
    vendor: "x86_64",
    physical_cores: 8,
    logical_cores: 16,
    frequency_mhz: 3600,
    arch: "x86_64",
    global_usage_percent: 24.5,
    per_core_usage: [22, 31, 18, 42, 15, 29, 20, 19, 14, 28, 33, 21, 17, 25, 22, 18],
  },
  memory: {
    total_bytes: 16 * 1024 ** 3,
    used_bytes: 7.4 * 1024 ** 3,
    available_bytes: 8.6 * 1024 ** 3,
    swap_total_bytes: 4 * 1024 ** 3,
    swap_used_bytes: 0.4 * 1024 ** 3,
    usage_percent: 46.2,
  },
  disks: [
    {
      name: "NVMe SSD",
      mount_point: "/",
      file_system: "NTFS / APFS / ext4",
      kind: "SSD",
      total_bytes: 512 * 1024 ** 3,
      available_bytes: 280 * 1024 ** 3,
      used_percent: 45.3,
      is_removable: false,
    },
  ],
  gpus: [
    {
      name: "Integrated / Discrete GPU (Preview)",
      vendor: "Preview",
      details: "Launch `npm run tauri dev` for live OS GPU detection",
    },
  ],
  networks: [
    {
      name: "Wi-Fi",
      mac_address: "00:00:00:00:00:00",
      received_bytes: 1_240_000_000,
      transmitted_bytes: 340_000_000,
    },
  ],
  sensors: [{ label: "CPU Package", temperature_c: 52.0, critical_c: 100.0 }],
  battery: {
    present: true,
    status: "pass",
    state: "Charging",
    charge_percent: 82,
    health_percent: 91.4,
    wear_percent: 8.6,
    design_capacity_wh: 56.0,
    full_charge_capacity_wh: 51.2,
    cycle_count: 112,
    voltage_v: 11.8,
    energy_rate_w: 18.4,
    temperature_c: 31.2,
    vendor: "Preview Battery",
    model: "VE-BAT01",
    technology: "LithiumIon",
    ac_plugged: true,
    summary: "Battery Health 91.4% (Wear 8.6%) · Charge 82% · State: Charging",
  },
};

export async function getSystemOverview(): Promise<SystemOverview> {
  if (!isTauriRuntime()) return previewOverview;
  return invoke<SystemOverview>("get_system_overview");
}

export async function getLiveTelemetry(): Promise<LiveTelemetry> {
  if (!isTauriRuntime()) {
    const cpu = 18 + Math.random() * 22;
    return {
      timestamp_ms: Date.now(),
      cpu_usage_percent: Math.round(cpu * 10) / 10,
      per_core_usage: previewOverview.cpu.per_core_usage.map(() =>
        Math.round((10 + Math.random() * 45) * 10) / 10
      ),
      cpu_freq_mhz: 3600,
      memory_usage_percent: 46.2,
      memory_used_bytes: previewOverview.memory.used_bytes,
      swap_usage_percent: 10,
      max_temp_c: 52,
      net_rx_bytes: 1_240_000_000,
      net_tx_bytes: 340_000_000,
      battery_percent: 82,
      ac_plugged: true,
    };
  }
  return invoke<LiveTelemetry>("get_live_telemetry");
}

export async function getBatteryHealth(): Promise<BatteryHealth> {
  if (!isTauriRuntime()) return previewOverview.battery;
  return invoke<BatteryHealth>("get_battery_health");
}

export async function getCoreTempSpread(): Promise<CoreTempSpread> {
  if (!isTauriRuntime()) {
    return {
      min_c: 54.0,
      max_c: 61.5,
      delta_c: 7.5,
      sensor_count: 4,
      sensors: [
        { label: "Core 0", temp_c: 54.0 },
        { label: "Core 1", temp_c: 58.2 },
        { label: "Core 2", temp_c: 61.5 },
        { label: "Core 3", temp_c: 56.0 },
      ],
    };
  }
  return invoke<CoreTempSpread>("get_core_temp_spread");
}

export async function runStorageQuickProbe(): Promise<StorageProbeResult> {
  if (!isTauriRuntime()) {
    return {
      status: "pass",
      write_mb_s: 1420,
      read_mb_s: 2890,
      integrity_verified: true,
      test_size_mb: 16,
      low_space_mounts: [],
      disks: previewOverview.disks,
      summary: "Write 1420 MB/s · Read 2890 MB/s · 16 MB Integrity: Verified",
    };
  }
  return invoke<StorageProbeResult>("run_storage_quick_probe");
}

export async function runThermalBurstProbe(): Promise<ThermalBurstResult> {
  if (!isTauriRuntime()) {
    return {
      status: "pass",
      baseline_temp_c: 51,
      peak_temp_c: 68,
      baseline_cpu_percent: 18,
      peak_cpu_percent: 96,
      burst_duration_ms: 1800,
      ops_per_sec: 48_500_000,
      sensor_available: true,
      summary: "CPU Burst 48.50M ops/s · Temp 51.0°C → 68.0°C (Headroom OK)",
    };
  }
  return invoke<ThermalBurstResult>("run_thermal_burst_probe");
}

export async function runConnectivityProbe(): Promise<ConnectivityProbeResult> {
  if (!isTauriRuntime()) {
    return {
      status: "pass",
      active_interfaces: previewOverview.networks,
      internet_reachable: true,
      latency_ms: 18,
      wifi_detected: true,
      bluetooth_detected: true,
      summary: "1 interface(s) · Internet: Online (18 ms) · Wi-Fi: Detected · Bluetooth: Detected",
    };
  }
  return invoke<ConnectivityProbeResult>("run_connectivity_probe");
}

export async function collectSystemIdentity(): Promise<SystemIdentity> {
  if (!isTauriRuntime()) {
    return {
      status: "pass",
      os_platform: "preview",
      os_name: "Preview OS",
      os_version: "2.0",
      kernel_version: "demo",
      arch: "x86_64",
      host_name: "probiq-preview",
      manufacturer: "Preview Laptop",
      model: "Probiq Reference",
      serial_number: "PRV-0001-DEMO",
      cpu_brand: previewOverview.cpu.brand,
      total_memory_gb: 16,
      gpus: previewOverview.gpus,
      summary: "Preview Laptop Probiq Reference · 16.0 GB RAM",
    };
  }
  return invoke<SystemIdentity>("collect_system_identity");
}

export async function renderLaptopReportHtml(report: LaptopReport): Promise<string> {
  if (!isTauriRuntime()) {
    return `<html><body><h1>${report.report_id}</h1><p>Preview HTML Report</p></body></html>`;
  }
  return invoke<string>("render_laptop_report_html", { report });
}

export async function exportLaptopReport(
  report: LaptopReport,
  format: "html" | "json" | "csv",
  promptSaveDialog = true
): Promise<ExportReportResult | null> {
  if (!isTauriRuntime()) {
    let content = "";
    if (format === "json") {
      content = JSON.stringify(report, null, 2);
    } else if (format === "csv") {
      const csvCell = (v: string) => `"${v.replace(/"/g, '""')}"`;
      content =
        "Category,Subsystem,Kind,Status,Summary,Details,PlainExplanation,Notes,CheckedAt\n" +
        report.tests
          .map((t) =>
            [
              t.category,
              t.name,
              t.kind,
              t.status,
              t.summary,
              t.details,
              t.plain_explanation ?? "",
              t.notes,
              t.checked_at ?? "",
            ]
              .map(csvCell)
              .join(",")
          )
          .join("\n");
    } else {
      content = await renderLaptopReportHtml(report);
    }
    const blob = new Blob([content], {
      type: format === "json" ? "application/json" : format === "csv" ? "text/csv" : "text/html",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Probiq_Report_${report.report_id}.${format}`;
    a.click();
    URL.revokeObjectURL(url);
    return {
      path: `Downloads/Probiq_Report_${report.report_id}.${format}`,
      format,
      bytes_written: content.length,
    };
  }

  let outputPath: string | null = null;
  if (promptSaveDialog) {
    outputPath = await save({
      defaultPath: `Probiq_Report_${report.report_id}.${format}`,
      filters: [
        format === "html"
          ? { name: "HTML Inspection Certificate", extensions: ["html"] }
          : format === "csv"
            ? { name: "CSV Diagnostic Export", extensions: ["csv"] }
            : { name: "JSON Report", extensions: ["json"] },
      ],
    });
    if (!outputPath) {
      return null;
    }
  }

  return invoke<ExportReportResult>("export_laptop_report", {
    report,
    format,
    outputPath,
  });
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const idx = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / Math.pow(1024, idx);
  return `${value.toFixed(idx >= 2 ? 1 : 0)} ${units[idx]}`;
}

export function formatUptime(seconds: number): string {
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  if (days > 0) return `${days}d ${hours}h ${mins}m`;
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${mins}m`;
}

// ── Phase 2: Benchmarks & Stress ──────────────────────────────────────────────

export async function getReferenceScores(): Promise<Record<string, unknown>> {
  if (!isTauriRuntime()) return {};
  return invoke<Record<string, unknown>>("get_reference_scores");
}

export async function runCpuBenchmark(): Promise<BenchmarkResult> {
  if (!isTauriRuntime()) {
    return {
      id: `cpu-${Date.now()}`,
      category: "CPU",
      score: 64200,
      grade: "B",
      tier: "High",
      duration_ms: 1450,
      timestamp: new Date().toISOString(),
      metrics: [
        { name: "Single-Core Integer & Primes", value: 382.4, unit: "M ops/s" },
        { name: "Multi-Core Mandelbrot", value: 1020.5, unit: "M iters/s" },
        { name: "SHA-256 Hashing", value: 1850.0, unit: "MB/s" },
      ],
    };
  }
  return invoke<BenchmarkResult>("run_cpu_benchmark");
}

export async function runRamBenchmark(): Promise<BenchmarkResult> {
  if (!isTauriRuntime()) {
    return {
      id: `ram-${Date.now()}`,
      category: "RAM",
      score: 58400,
      grade: "B",
      tier: "High",
      duration_ms: 720,
      timestamp: new Date().toISOString(),
      metrics: [
        { name: "Sequential Read Bandwidth", value: 44.2, unit: "GB/s" },
        { name: "Sequential Write Bandwidth", value: 38.6, unit: "GB/s" },
        { name: "Memory Copy Bandwidth", value: 34.1, unit: "GB/s" },
        { name: "Random Access Latency", value: 64.2, unit: "ns" },
      ],
    };
  }
  return invoke<BenchmarkResult>("run_ram_benchmark");
}

export async function runStorageBenchmark(): Promise<BenchmarkResult> {
  if (!isTauriRuntime()) {
    return {
      id: `ssd-${Date.now()}`,
      category: "SSD",
      score: 61500,
      grade: "B",
      tier: "High",
      duration_ms: 1120,
      timestamp: new Date().toISOString(),
      metrics: [
        { name: "Sequential Read (64 MB)", value: 3450.0, unit: "MB/s" },
        { name: "Sequential Write (64 MB)", value: 2680.0, unit: "MB/s" },
        { name: "Random 4K Read", value: 62400, unit: "IOPS" },
      ],
    };
  }
  return invoke<BenchmarkResult>("run_storage_benchmark");
}

export async function runSsdSlcCliffTest(sizeGb: number): Promise<BenchmarkResult> {
  if (!isTauriRuntime()) {
    return {
      id: `ssd-slc-${Date.now()}`,
      category: "SSD-SLC",
      score: 52000,
      grade: "C",
      tier: "SLC Cliff @ 1.2GB (Workload Fit)",
      duration_ms: 3400,
      timestamp: new Date().toISOString(),
      metrics: [
        { name: "Burst Write", value: 2950.0, unit: "MB/s" },
        { name: "Post-Cliff Sustained", value: 185.0, unit: "MB/s" },
        { name: "SLC Cliff Point", value: 1.2, unit: "GB" },
      ],
    };
  }
  return invoke<BenchmarkResult>("run_ssd_slc_cliff_test", { sizeGb });
}

export async function runUsbPortSpeedTest(mountPath: string): Promise<BenchmarkResult> {
  if (!isTauriRuntime()) {
    return {
      id: `usb-${Date.now()}`,
      category: "USB",
      score: 48000,
      grade: "C",
      tier: "USB 3.0 / 3.2 Gen1 (5 Gbps)",
      duration_ms: 950,
      timestamp: new Date().toISOString(),
      metrics: [
        { name: "USB Sustained Read", value: 380.0, unit: "MB/s" },
        { name: "USB Sustained Write", value: 220.0, unit: "MB/s" },
      ],
    };
  }
  return invoke<BenchmarkResult>("run_usb_port_speed_test", { mountPath });
}

export async function saveBenchmarkRun(run: BenchmarkResult): Promise<BenchmarkResult[]> {
  if (!isTauriRuntime()) return [run];
  return invoke<BenchmarkResult[]>("save_benchmark_run", { run });
}

export async function loadBenchmarkHistory(): Promise<BenchmarkResult[]> {
  if (!isTauriRuntime()) return [];
  return invoke<BenchmarkResult[]>("load_benchmark_history");
}

export async function clearBenchmarkHistory(): Promise<void> {
  if (!isTauriRuntime()) return;
  return invoke<void>("clear_benchmark_history");
}

export async function startCpuStress(durationSecs: number): Promise<boolean> {
  if (!isTauriRuntime()) return true;
  return invoke<boolean>("start_cpu_stress", { durationSecs });
}

export async function stopCpuStress(): Promise<void> {
  if (!isTauriRuntime()) return;
  return invoke<void>("stop_cpu_stress");
}

export async function isStressRunning(): Promise<boolean> {
  if (!isTauriRuntime()) return false;
  return invoke<boolean>("is_stress_running");
}

// ── Phase 2: Diagnostics ──────────────────────────────────────────────────────

export async function runFullDiagnostics(): Promise<DiagnosticsReport> {
  if (!isTauriRuntime()) {
    return {
      generated_at: new Date().toISOString(),
      health_score: 92,
      grade: "S",
      issues: [],
      deductions: [{ label: "Preview mode sample", points: -8 }],
      commendations: [
        { label: "Healthy memory headroom (46.2% used)", points: 0 },
        { label: "All storage volumes have healthy free-space margins", points: 0 },
      ],
      recent_events: ["Preview mode — launch `npm run tauri dev` for live OS event logs."],
    };
  }
  return invoke<DiagnosticsReport>("run_full_diagnostics");
}

// ── Phase 2: Utilities ────────────────────────────────────────────────────────

export async function listUtilities(): Promise<UtilityItem[]> {
  if (!isTauriRuntime()) {
    return [
      {
        id: "temp_audit",
        name: "Temp Folder Audit",
        description: "Scan OS temp directory size and stale file count",
        category: "cleaner",
        supported_os: "all",
        available_on_current_os: true,
        risk: "safe",
      },
      {
        id: "flush_dns",
        name: "Flush DNS Resolver Cache",
        description: "Clear local DNS cache across Windows, Linux, or macOS",
        category: "network",
        supported_os: "all",
        available_on_current_os: true,
        risk: "safe",
      },
    ];
  }
  return invoke<UtilityItem[]>("list_utilities");
}

export async function runUtility(id: string): Promise<UtilityRunResult> {
  if (!isTauriRuntime()) {
    return {
      id,
      success: true,
      summary: `Preview run for ${id}`,
      output: "Run `npm run tauri dev` to execute native OS utilities.",
      duration_ms: 12,
    };
  }
  return invoke<UtilityRunResult>("run_utility", { id });
}

// ── Phase 2: Network Suite ────────────────────────────────────────────────────

export async function pingHost(host: string, port?: number): Promise<PingResult> {
  if (!isTauriRuntime()) {
    return {
      host,
      port: port ?? 443,
      reachable: true,
      latency_ms: Math.round((12 + Math.random() * 14) * 10) / 10,
      timestamp_ms: Date.now(),
      error: null,
    };
  }
  return invoke<PingResult>("ping_host", { host, port: port ?? null });
}

export async function scanPorts(host: string, ports: number[]): Promise<PortScanEntry[]> {
  if (!isTauriRuntime()) {
    return ports.map((p) => ({
      port: p,
      service: p === 443 ? "HTTPS" : p === 80 ? "HTTP" : "TCP",
      open: p === 80 || p === 443,
      latency_ms: p === 80 || p === 443 ? 18.2 : null,
    }));
  }
  return invoke<PortScanEntry[]>("scan_ports", { host, ports });
}

export async function runSpeedTest(): Promise<SpeedTestResult> {
  if (!isTauriRuntime()) {
    return {
      download_mbps: 184.5,
      bytes_downloaded: 5_000_000,
      duration_ms: 217,
      latency_ms: 14.2,
      server: "Cloudflare Edge (Preview)",
    };
  }
  return invoke<SpeedTestResult>("run_speed_test");
}

// ── Phase 2: AI Assistant ─────────────────────────────────────────────────────

export async function getAiConfig(): Promise<AiConfig> {
  if (!isTauriRuntime()) {
    return {
      provider: "offline",
      model: "local-diagnostic-advisor",
      api_key: "",
      base_url: "",
    };
  }
  return invoke<AiConfig>("get_ai_config");
}

export async function saveAiConfig(config: AiConfig): Promise<AiConfig> {
  if (!isTauriRuntime()) return config;
  return invoke<AiConfig>("save_ai_config", { config });
}

export async function sendAiMessage(
  messages: AiMessage[],
  includeHardwareContext: boolean
): Promise<AiReply> {
  if (!isTauriRuntime()) {
    return {
      provider: "offline",
      model: "local-diagnostic-advisor",
      content:
        "**Preview Mode:** Launch `npm run tauri dev` for live local diagnostics and cloud LLM integration.",
    };
  }
  return invoke<AiReply>("send_ai_message", {
    messages,
    includeHardwareContext,
  });
}

// ── Automated 16-Subsystem Hardware Test Suite ────────────────────────────────

export async function runHardwareTest(testId: string): Promise<AutoHardwareTestResult> {
  if (!isTauriRuntime()) {
    return {
      id: testId,
      name: testId.toUpperCase(),
      category: "Hardware",
      status: "pass",
      summary: `Preview automated check passed for ${testId}`,
      details: "Launch `npm run tauri dev` for native OS hardware probing.",
      metrics: ["Preview Mode"],
      duration_ms: 45,
    };
  }
  return invoke<AutoHardwareTestResult>("run_hardware_test", { testId });
}

export async function runAllHardwareTests(): Promise<AutoHardwareTestResult[]> {
  if (!isTauriRuntime()) return [];
  return invoke<AutoHardwareTestResult[]>("run_all_hardware_tests");
}

export async function runCounterfeitSsdAudit(
  advertisedBus?: string,
  advertisedGb?: number
): Promise<AutoHardwareTestResult> {
  if (!isTauriRuntime()) {
    return runHardwareTest("counterfeit_ssd_check");
  }
  return invoke<AutoHardwareTestResult>("run_counterfeit_ssd_audit", {
    advertisedBus: advertisedBus ?? null,
    advertisedGb: advertisedGb ?? null,
  });
}

export async function launchBuiltinDiag(tool: "msinfo32" | "mdsched"): Promise<string> {
  if (!isTauriRuntime()) {
    return `Preview mode: run \`${tool}\` directly on Windows.`;
  }
  return invoke<string>("launch_builtin_diag", { tool });
}

export async function sealLaptopReport(report: LaptopReport): Promise<SignedReportSeal | null> {
  if (!isTauriRuntime()) return null;
  return invoke<SignedReportSeal>("seal_laptop_report", { report });
}

export async function verifyLaptopReportJson(
  jsonInput: string
): Promise<ReportVerificationResult> {
  if (!isTauriRuntime()) {
    const parsed = JSON.parse(jsonInput) as { report?: LaptopReport; seal?: SignedReportSeal };
    if (!parsed.report || !parsed.seal) {
      throw new Error("Invalid signed report JSON: missing report or seal object.");
    }
    return {
      matched: false,
      message: "Run verification inside the desktop app for Ed25519 + canonical SHA-256 verification.",
      expected_sha256: parsed.seal.sha256_hex ?? "",
      recomputed_sha256: "",
      signature_valid: false,
      signer_label: parsed.seal.signer_label ?? "",
      generated_at: parsed.seal.generated_at ?? "",
    };
  }
  return invoke<ReportVerificationResult>("verify_laptop_report_json", { jsonInput });
}

export async function runLockAudit(
  cpuBrand: string,
  biosReleaseDate: string,
  tpmReady: boolean,
  secureBoot: boolean
): Promise<LockAuditSummary> {
  if (!isTauriRuntime()) {
    return {
      mdm_status: "Not checked — run inside desktop app for dsregcmd /status",
      computrace_status: "Not checked — could not read in browser preview",
      win11_eligible: tpmReady && secureBoot,
      win11_note: "Run inside desktop app (Win10 support ended 14 Oct 2025)",
      bios_release_date: biosReleaseDate || "Unknown",
      battery_cycle_count: null,
      age_flag: "Not checked in preview",
      checks: [],
    };
  }
  return invoke<LockAuditSummary>("run_lock_audit_cmd", {
    cpuBrand,
    biosReleaseDate,
    tpmReady,
    secureBoot,
  });
}

export async function isSystemDrive(mountPoint: string): Promise<boolean> {
  if (!isTauriRuntime()) {
    const t = mountPoint.trim().toUpperCase();
    return t === "/" || t.startsWith("C:");
  }
  return invoke<boolean>("is_system_drive_cmd", { mountPoint });
}

export async function runCapacityVerify(
  drivePath: string,
  writeMb: number,
  labelledGb: number,
  sampledOnly: boolean
): Promise<CapacityVerifyResult> {
  if (!isTauriRuntime()) {
    throw new Error("Capacity write+read verification requires the native desktop app.");
  }
  return invoke<CapacityVerifyResult>("run_capacity_verify_cmd", {
    drivePath,
    writeMb,
    labelledGb,
    sampledOnly,
  });
}

export async function saveScanHistoryEntry(entry: ScanHistoryEntry): Promise<void> {
  if (!isTauriRuntime()) return;
  return invoke("save_scan_history_cmd", { entry });
}

export async function listScanHistory(fingerprint: string): Promise<ScanHistoryEntry[]> {
  if (!isTauriRuntime()) return [];
  return invoke<ScanHistoryEntry[]>("list_scan_history_cmd", { fingerprint });
}

export async function migrateLegacyHistory(
  fingerprint: string,
  legacy: { timestamp: string; passed: number; warning: number; fail: number; dedMin?: number; dedMax?: number }[]
): Promise<number> {
  if (!isTauriRuntime()) return 0;
  return invoke<number>("migrate_legacy_history_cmd", { fingerprint, legacy });
}

export async function compareScans(
  latest: ScanHistoryEntry,
  previous: ScanHistoryEntry
): Promise<ScanDeltaSummary> {
  return invoke<ScanDeltaSummary>("compare_scans_cmd", { latest, previous });
}

export async function runSustainedStressProfile(profile: string): Promise<SustainedStressResult> {
  if (!isTauriRuntime()) {
    const fps = Array.from({ length: 20 }, (_, i) => 60 - (i % 2) * 0.4);
    return {
      profile,
      duration_ms: 850,
      loops_completed: 20,
      stability_percent: 99.3,
      stability_passed: true,
      loop_fps: fps,
      total_errors: 0,
      failing_component: null,
      per_core_errors: [{ core: 0, errors: 0 }],
      vram_note:
        "VRAM transfer errors are NOT detectable in software (GPU retransmits silently); full-chip fill stress tests memory controller load only.",
      apple_silicon_note: null,
      psu_suspect: false,
      summary: "Preview sustained stress simulation — run inside desktop app for real CPU/GPU loops.",
    };
  }
  return invoke<SustainedStressResult>("run_sustained_stress_cmd", { profile });
}

// ── Probiq 4.0 Universal Toolkit ──────────────────────────────────────────────

export async function runToolkitTool(
  id: string,
  params: Record<string, string>,
  planToken?: string | null,
  confirm?: string | null
): Promise<ToolkitResult> {
  if (!isTauriRuntime()) {
    return {
      id,
      status: "info",
      summary: "Preview mode — run the desktop app for real results",
      explanation: `Browser preview mode does not execute OS hardware/system actions for '${id}'. Launch the desktop app (or run 'npm run tauri dev') for live results.`,
      columns: ["Tool ID", "Mode"],
      rows: [[id, "Browser Preview Stub"]],
      raw: "",
      undo_id: null,
      needs_admin: false,
      duration_ms: 4,
    };
  }
  return invoke<ToolkitResult>("run_toolkit_tool", {
    id,
    params,
    planToken: planToken ?? null,
    confirm: confirm ?? null,
  });
}

export async function planToolkitTool(
  id: string,
  params: Record<string, string>
): Promise<ToolPlan> {
  if (!isTauriRuntime()) {
    return {
      token: "preview-plan-token",
      id,
      preview: [
        `Preview mode plan for '${id}'`,
        "Desktop app checks OS disk/partition safety rules before running.",
      ],
      confirm_phrase: `CONFIRM ${id.toUpperCase()}`,
      blocked_reason: null,
    };
  }
  return invoke<ToolPlan>("plan_toolkit_tool", { id, params });
}

export async function listUndoLog(): Promise<UndoEntry[]> {
  if (!isTauriRuntime()) return [];
  return invoke<UndoEntry[]>("list_undo_log");
}

export async function undoToolkitChange(undoId: string): Promise<string> {
  if (!isTauriRuntime()) {
    return "Preview mode — undo requires desktop app.";
  }
  return invoke<string>("undo_toolkit_change", { undoId });
}

export async function getElevationStatus(): Promise<ElevationStatus> {
  if (!isTauriRuntime()) {
    return {
      elevated: false,
      os: "windows",
      note: "Browser preview mode — desktop administrator elevation unavailable.",
    };
  }
  return invoke<ElevationStatus>("get_elevation_status");
}

export async function relaunchAsAdmin(): Promise<string> {
  if (!isTauriRuntime()) {
    throw new Error("Restart as administrator is only available inside the desktop app.");
  }
  return invoke<string>("relaunch_as_admin");
}

const PREVIEW_APPS: InstalledApp[] = [
  {
    id: "preview-1",
    name: "Demo Video Editor",
    publisher: "Example Studio",
    version: "4.2.1",
    install_date: "20260412",
    size_mb: 1240.5,
    source: "Registry (64-bit)",
    uninstall_string: '"C:\\Program Files\\DemoVideo\\uninstall.exe" /S',
    quiet_uninstall_string: '"C:\\Program Files\\DemoVideo\\uninstall.exe" /S',
    install_location: "C:\\Program Files\\DemoVideo",
    package_full_name: "",
  },
  {
    id: "preview-2",
    name: "Sample Chat App",
    publisher: "Demo Corp",
    version: "2.8.0",
    install_date: "20260901",
    size_mb: 412.2,
    source: "User",
    uninstall_string: '"C:\\Users\\Demo\\AppData\\Local\\SampleChat\\Uninstall.exe"',
    quiet_uninstall_string: "",
    install_location: "C:\\Users\\Demo\\AppData\\Local\\SampleChat",
    package_full_name: "",
  },
  {
    id: "preview-3",
    name: "ClipViewer.App",
    publisher: "CN=Example",
    version: "1.5.0.0",
    install_date: "",
    size_mb: 0,
    source: "Microsoft Store",
    uninstall_string: "",
    quiet_uninstall_string: "",
    install_location: "C:\\Program Files\\WindowsApps\\ClipViewer",
    package_full_name: "ClipViewer.App_1.5.0.0_x64__demo",
  },
];

export async function scanInstalledApps(): Promise<InstalledApp[]> {
  if (!isTauriRuntime()) {
    return PREVIEW_APPS;
  }
  return invoke<InstalledApp[]>("scan_installed_apps_cmd");
}

export async function uninstallApps(items: UninstallRequest[]): Promise<UninstallOutcome[]> {
  if (!isTauriRuntime()) {
    return items.map((i) => ({
      id: i.id,
      name: i.name,
      ok: true,
      message: "Preview mode: uninstall simulated (no real app removed).",
    }));
  }
  return invoke<UninstallOutcome[]>("uninstall_apps_cmd", { items });
}

export async function scanAppLeftovers(
  appNames: string[],
  installLocations: string[]
): Promise<LeftoverItem[]> {
  if (!isTauriRuntime()) {
    return appNames.slice(0, 2).map((appName, idx) => ({
      path:
        installLocations[idx] ||
        `C:\\Users\\Demo\\AppData\\Local\\${appName.replace(/\s+/g, "")}`,
      kind: "folder",
      app_name: appName,
      size_kb: 42800 - idx * 12000,
      confidence: idx === 0 ? "High" : "Medium",
      reason: idx === 0 ? "Exact former install folder (preview)" : "Partial app name match (preview)",
    }));
  }
  return invoke<LeftoverItem[]>("scan_app_leftovers_cmd", { appNames, installLocations });
}

export async function removeAppLeftovers(paths: string[]): Promise<LeftoverRemoveOutcome[]> {
  if (!isTauriRuntime()) {
    return paths.map((path) => ({
      path,
      ok: true,
      message: "Preview mode: simulated move to Recycle Bin.",
    }));
  }
  return invoke<LeftoverRemoveOutcome[]>("remove_app_leftovers_cmd", { paths });
}
