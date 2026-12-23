export type TestStatus =
  | "pending"
  | "running"
  | "pass"
  | "warning"
  | "fail"
  | "skipped"
  | "na";

export interface CpuInfo {
  brand: string;
  vendor: string;
  physical_cores: number;
  logical_cores: number;
  frequency_mhz: number;
  arch: string;
  global_usage_percent: number;
  per_core_usage: number[];
}

export interface MemoryInfo {
  total_bytes: number;
  used_bytes: number;
  available_bytes: number;
  swap_total_bytes: number;
  swap_used_bytes: number;
  usage_percent: number;
}

export interface DiskInfo {
  name: string;
  mount_point: string;
  file_system: string;
  kind: string;
  total_bytes: number;
  available_bytes: number;
  used_percent: number;
  is_removable: boolean;
}

export interface GpuInfo {
  name: string;
  vendor: string;
  details: string;
}

export interface NetworkIfaceInfo {
  name: string;
  mac_address: string;
  received_bytes: number;
  transmitted_bytes: number;
}

export interface SensorInfo {
  label: string;
  temperature_c: number | null;
  critical_c: number | null;
}

export interface BatteryHealth {
  present: boolean;
  status: TestStatus;
  state: string;
  charge_percent: number | null;
  health_percent: number | null;
  wear_percent: number | null;
  design_capacity_wh: number | null;
  full_charge_capacity_wh: number | null;
  cycle_count: number | null;
  voltage_v: number | null;
  energy_rate_w: number | null;
  temperature_c: number | null;
  vendor: string | null;
  model: string | null;
  technology: string | null;
  ac_plugged: boolean;
  summary: string;
}

export interface SystemOverview {
  os_name: string;
  os_version: string;
  kernel_version: string;
  host_name: string;
  uptime_seconds: number;
  cpu: CpuInfo;
  memory: MemoryInfo;
  disks: DiskInfo[];
  gpus: GpuInfo[];
  networks: NetworkIfaceInfo[];
  sensors: SensorInfo[];
  battery: BatteryHealth;
}

export interface LiveTelemetry {
  timestamp_ms: number;
  cpu_usage_percent: number;
  per_core_usage: number[];
  cpu_freq_mhz: number;
  memory_usage_percent: number;
  memory_used_bytes: number;
  swap_usage_percent: number;
  max_temp_c: number | null;
  net_rx_bytes: number;
  net_tx_bytes: number;
  battery_percent: number | null;
  ac_plugged: boolean | null;
}

export interface StorageProbeResult {
  status: TestStatus;
  write_mb_s: number;
  read_mb_s: number;
  integrity_verified: boolean;
  test_size_mb: number;
  low_space_mounts: string[];
  disks: DiskInfo[];
  summary: string;
}

export interface ThermalBurstResult {
  status: TestStatus;
  baseline_temp_c: number | null;
  peak_temp_c: number | null;
  baseline_cpu_percent: number;
  peak_cpu_percent: number;
  burst_duration_ms: number;
  ops_per_sec: number;
  sensor_available: boolean;
  summary: string;
}

export interface ConnectivityProbeResult {
  status: TestStatus;
  active_interfaces: NetworkIfaceInfo[];
  internet_reachable: boolean;
  latency_ms: number | null;
  wifi_detected: boolean;
  bluetooth_detected: boolean;
  summary: string;
}

export interface SystemIdentity {
  status: TestStatus;
  os_platform: string;
  os_name: string;
  os_version: string;
  kernel_version: string;
  arch: string;
  host_name: string;
  manufacturer: string;
  model: string;
  serial_number?: string;
  cpu_brand: string;
  total_memory_gb: number;
  gpus: GpuInfo[];
  summary: string;
}

export type ConfidenceLevel = "verified" | "consistent" | "not_checked" | "cannot_verify";

export interface LaptopTestItem {
  id: string;
  name: string;
  category: string;
  kind: "auto" | "interactive";
  status: TestStatus;
  summary: string;
  details: string;
  notes: string;
  plain_explanation?: string;
  confidence?: ConfidenceLevel;
  confidence_note?: string;
  checked_at: string | null;
}

export interface LaptopReport {
  report_id: string;
  generated_at: string;
  inspector_note: string;
  app_version?: string;
  profile_version?: string;
  profile_name?: string;
  duration_ms?: number;
  conditions?: string;
  run_by_user?: string;
  skipped_summary?: string[];
  full_profile_certified?: boolean;
  identity: SystemIdentity;
  tests: LaptopTestItem[];
}

export interface SignedReportSeal {
  report_id: string;
  generated_at: string;
  app_version: string;
  profile_version: string;
  tier: string;
  sha256_hex: string;
  signature_hex: string;
  public_key_hex: string;
  qr_svg: string;
  qr_payload: string;
  signer_label: string;
  canonical_json: string;
}

export interface ReportVerificationResult {
  matched: boolean;
  message: string;
  expected_sha256: string;
  recomputed_sha256: string;
  signature_valid: boolean;
  signer_label: string;
  generated_at: string;
}

export interface LockAuditCheckRow {
  id: string;
  label: string;
  status: string;
  confidence: ConfidenceLevel;
  value: string;
  note: string;
}

export interface LockAuditSummary {
  mdm_status: string;
  computrace_status: string;
  win11_eligible: boolean;
  win11_note: string;
  bios_release_date: string;
  battery_cycle_count: number | null;
  age_flag: string;
  checks: LockAuditCheckRow[];
}

export interface CapacityVerifyResult {
  drive_path: string;
  labelled_bytes: number;
  tested_bytes: number;
  verified_bytes: number;
  percent_verified: number;
  sampled_only: boolean;
  counterfeit_flag: boolean;
  confidence: ConfidenceLevel;
  verdict_line: string;
  duration_ms: number;
}

export interface ScanHistoryEntry {
  id: string;
  fingerprint: string;
  timestamp: string;
  app_version: string;
  profile_version: string;
  profile_name: string;
  duration_ms: number;
  conditions: string;
  passed: number;
  warning: number;
  fail: number;
  battery_health_pct: number | null;
  max_temp_c: number | null;
  boot_time_sec: number | null;
}

export interface ScanDeltaSummary {
  latest_id: string;
  previous_id: string;
  same_profile: boolean;
  profile_note: string;
  passed_delta: number;
  warning_delta: number;
  fail_delta: number;
  battery_health_delta: number | null;
  temp_delta_c: number | null;
}

export interface SustainedStressResult {
  profile: string;
  duration_ms: number;
  loops_completed: number;
  stability_percent: number;
  stability_passed: boolean;
  loop_fps: number[];
  total_errors: number;
  failing_component: string | null;
  per_core_errors: { core: number; errors: number }[];
  vram_note: string;
  apple_silicon_note: string | null;
  psu_suspect: boolean;
  summary: string;
}

export interface ExportReportResult {
  path: string;
  format: string;
  bytes_written: number;
}

export interface BenchmarkMetric {
  name: string;
  value: number;
  unit: string;
}

export interface BenchmarkResult {
  id: string;
  category: string;
  score: number;
  grade: string;
  tier: string;
  duration_ms: number;
  timestamp: string;
  metrics: BenchmarkMetric[];
}

export interface DiagnosticIssue {
  severity: "critical" | "warning" | "info";
  component: string;
  title: string;
  description: string;
  recommendation: string;
}

export interface ScoreAdjustment {
  label: string;
  points: number;
}

export interface DiagnosticsReport {
  generated_at: string;
  health_score: number;
  grade: string;
  issues: DiagnosticIssue[];
  deductions: ScoreAdjustment[];
  commendations: ScoreAdjustment[];
  recent_events: string[];
}

export interface UtilityItem {
  id: string;
  name: string;
  description: string;
  category: string;
  supported_os: string;
  available_on_current_os: boolean;
  risk: string;
}

export interface UtilityRunResult {
  id: string;
  success: boolean;
  summary: string;
  output: string;
  duration_ms: number;
}

export interface PingResult {
  host: string;
  port: number;
  reachable: boolean;
  latency_ms: number | null;
  timestamp_ms: number;
  error: string | null;
}

export interface PortScanEntry {
  port: number;
  service: string;
  open: boolean;
  latency_ms: number | null;
}

export interface SpeedTestResult {
  download_mbps: number;
  bytes_downloaded: number;
  duration_ms: number;
  latency_ms: number | null;
  server: string;
}

export interface AiConfig {
  provider: "offline" | "gemini" | "groq" | "openrouter" | "nvidia" | "custom";
  model: string;
  api_key: string;
  base_url: string;
}

export interface AiMessage {
  role: "user" | "assistant";
  content: string;
}

export interface AiReply {
  provider: string;
  model: string;
  content: string;
}

export interface CoreTempReading {
  label: string;
  temp_c: number;
}

export interface CoreTempSpread {
  min_c: number | null;
  max_c: number | null;
  delta_c: number | null;
  sensor_count: number;
  sensors: CoreTempReading[];
}

export interface AutoHardwareTestResult {
  id: string;
  name: string;
  category: string;
  status: TestStatus;
  summary: string;
  details: string;
  metrics: string[];
  duration_ms: number;
  confidence?: ConfidenceLevel;
  confidence_note?: string;
}

export type ToolkitStatus = "pass" | "warn" | "fail" | "info" | "na";

export interface ToolkitResult {
  id: string;
  status: ToolkitStatus;
  summary: string;
  explanation: string;
  columns: string[];
  rows: string[][];
  raw: string;
  undo_id: string | null;
  needs_admin: boolean;
  duration_ms: number;
}

export interface ToolPlan {
  token: string;
  id: string;
  preview: string[];
  confirm_phrase: string;
  blocked_reason: string | null;
}

export interface UndoEntry {
  undo_id: string;
  tool_id: string;
  created: string;
  description: string;
  kind: string;
  data: unknown;
  reverted: boolean;
}

export interface ElevationStatus {
  elevated: boolean;
  os: string;
  note: string;
}

export interface InstalledApp {
  id: string;
  name: string;
  publisher: string;
  version: string;
  install_date: string;
  size_mb: number;
  source: string;
  uninstall_string: string;
  quiet_uninstall_string: string;
  install_location: string;
  package_full_name: string;
}

export interface UninstallRequest {
  id: string;
  name: string;
  source: string;
  uninstall_string: string;
  quiet_uninstall_string: string;
  package_full_name: string;
  prefer_quiet: boolean;
}

export interface UninstallOutcome {
  id: string;
  name: string;
  ok: boolean;
  message: string;
}

export interface LeftoverItem {
  path: string;
  kind: string;
  app_name: string;
  size_kb: number;
  confidence: "High" | "Medium" | "Low" | string;
  reason: string;
}

export interface LeftoverRemoveOutcome {
  path: string;
  ok: boolean;
  message: string;
}
