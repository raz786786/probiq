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
  checked_at: string | null;
}

export interface LaptopReport {
  report_id: string;
  generated_at: string;
  inspector_note: string;
  identity: SystemIdentity;
  tests: LaptopTestItem[];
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
}
