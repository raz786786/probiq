use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CpuInfo {
    pub brand: String,
    pub vendor: String,
    pub physical_cores: usize,
    pub logical_cores: usize,
    pub frequency_mhz: u64,
    pub arch: String,
    pub global_usage_percent: f32,
    pub per_core_usage: Vec<f32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MemoryInfo {
    pub total_bytes: u64,
    pub used_bytes: u64,
    pub available_bytes: u64,
    pub swap_total_bytes: u64,
    pub swap_used_bytes: u64,
    pub usage_percent: f32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DiskInfo {
    pub name: String,
    pub mount_point: String,
    pub file_system: String,
    pub kind: String,
    pub total_bytes: u64,
    pub available_bytes: u64,
    pub used_percent: f32,
    pub is_removable: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GpuInfo {
    pub name: String,
    pub vendor: String,
    pub details: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NetworkIfaceInfo {
    pub name: String,
    pub mac_address: String,
    pub received_bytes: u64,
    pub transmitted_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SensorInfo {
    pub label: String,
    pub temperature_c: Option<f32>,
    pub critical_c: Option<f32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SystemOverview {
    pub os_name: String,
    pub os_version: String,
    pub kernel_version: String,
    pub host_name: String,
    pub uptime_seconds: u64,
    pub cpu: CpuInfo,
    pub memory: MemoryInfo,
    pub disks: Vec<DiskInfo>,
    pub gpus: Vec<GpuInfo>,
    pub networks: Vec<NetworkIfaceInfo>,
    pub sensors: Vec<SensorInfo>,
    pub battery: BatteryHealth,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LiveTelemetry {
    pub timestamp_ms: i64,
    pub cpu_usage_percent: f32,
    pub per_core_usage: Vec<f32>,
    pub cpu_freq_mhz: u64,
    pub memory_usage_percent: f32,
    pub memory_used_bytes: u64,
    pub swap_usage_percent: f32,
    pub max_temp_c: Option<f32>,
    pub net_rx_bytes: u64,
    pub net_tx_bytes: u64,
    pub battery_percent: Option<f32>,
    pub ac_plugged: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BatteryHealth {
    pub present: bool,
    pub status: String, // "pass" | "warning" | "fail" | "na"
    pub state: String,
    pub charge_percent: Option<f32>,
    pub health_percent: Option<f32>,
    pub wear_percent: Option<f32>,
    pub design_capacity_wh: Option<f32>,
    pub full_charge_capacity_wh: Option<f32>,
    pub cycle_count: Option<u32>,
    pub voltage_v: Option<f32>,
    pub energy_rate_w: Option<f32>,
    pub temperature_c: Option<f32>,
    pub vendor: Option<String>,
    pub model: Option<String>,
    pub technology: Option<String>,
    pub ac_plugged: bool,
    pub summary: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StorageProbeResult {
    pub status: String, // "pass" | "warning" | "fail"
    pub write_mb_s: f64,
    pub read_mb_s: f64,
    pub integrity_verified: bool,
    pub test_size_mb: usize,
    pub low_space_mounts: Vec<String>,
    pub disks: Vec<DiskInfo>,
    pub summary: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ThermalBurstResult {
    pub status: String, // "pass" | "warning" | "fail"
    pub baseline_temp_c: Option<f32>,
    pub peak_temp_c: Option<f32>,
    pub baseline_cpu_percent: f32,
    pub peak_cpu_percent: f32,
    pub burst_duration_ms: u64,
    pub ops_per_sec: f64,
    pub sensor_available: bool,
    pub summary: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ConnectivityProbeResult {
    pub status: String, // "pass" | "warning" | "fail"
    pub active_interfaces: Vec<NetworkIfaceInfo>,
    pub internet_reachable: bool,
    pub latency_ms: Option<u64>,
    pub wifi_detected: bool,
    pub bluetooth_detected: bool,
    pub summary: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SystemIdentity {
    pub status: String, // "pass" | "warning" | "fail"
    pub os_platform: String,
    pub os_name: String,
    pub os_version: String,
    pub kernel_version: String,
    pub arch: String,
    pub host_name: String,
    pub manufacturer: String,
    pub model: String,
    #[serde(default)]
    pub serial_number: String,
    pub cpu_brand: String,
    pub total_memory_gb: f64,
    pub gpus: Vec<GpuInfo>,
    pub summary: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LaptopTestItem {
    pub id: String,
    pub name: String,
    pub category: String,
    pub kind: String,   // "auto" | "interactive"
    pub status: String, // "pending" | "running" | "pass" | "warning" | "fail" | "skipped" | "na"
    pub summary: String,
    pub details: String,
    pub notes: String,
    #[serde(default)]
    pub plain_explanation: String,
    #[serde(default)]
    pub confidence: String, // "verified" | "consistent" | "not_checked" | "cannot_verify"
    #[serde(default)]
    pub confidence_note: String,
    pub checked_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LaptopReport {
    pub report_id: String,
    pub generated_at: String,
    pub inspector_note: String,
    #[serde(default)]
    pub app_version: String,
    #[serde(default)]
    pub profile_version: String,
    #[serde(default)]
    pub profile_name: String,
    #[serde(default)]
    pub duration_ms: u64,
    #[serde(default)]
    pub conditions: String,
    #[serde(default)]
    pub run_by_user: String,
    #[serde(default)]
    pub skipped_summary: Vec<String>,
    #[serde(default)]
    pub full_profile_certified: bool,
    pub identity: SystemIdentity,
    pub tests: Vec<LaptopTestItem>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExportReportResult {
    pub path: String,
    pub format: String,
    pub bytes_written: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BenchmarkMetric {
    pub name: String,
    pub value: f64,
    pub unit: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BenchmarkResult {
    pub id: String,
    pub category: String,
    pub score: u32,
    pub grade: String,
    pub tier: String,
    pub duration_ms: u64,
    pub timestamp: String,
    pub metrics: Vec<BenchmarkMetric>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DiagnosticIssue {
    pub severity: String, // "critical" | "warning" | "info"
    pub component: String,
    pub title: String,
    pub description: String,
    pub recommendation: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ScoreAdjustment {
    pub label: String,
    pub points: i32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DiagnosticsReport {
    pub generated_at: String,
    pub health_score: u32,
    pub grade: String,
    pub issues: Vec<DiagnosticIssue>,
    pub deductions: Vec<ScoreAdjustment>,
    pub commendations: Vec<ScoreAdjustment>,
    pub recent_events: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UtilityItem {
    pub id: String,
    pub name: String,
    pub description: String,
    pub category: String,
    pub supported_os: String,
    pub available_on_current_os: bool,
    pub risk: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UtilityRunResult {
    pub id: String,
    pub success: bool,
    pub summary: String,
    pub output: String,
    pub duration_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PingResult {
    pub host: String,
    pub port: u16,
    pub reachable: bool,
    pub latency_ms: Option<f64>,
    pub timestamp_ms: i64,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PortScanEntry {
    pub port: u16,
    pub service: String,
    pub open: bool,
    pub latency_ms: Option<f64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SpeedTestResult {
    pub download_mbps: f64,
    pub bytes_downloaded: usize,
    pub duration_ms: u64,
    pub latency_ms: Option<f64>,
    pub server: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AiConfig {
    pub provider: String,
    pub model: String,
    pub api_key: String,
    pub base_url: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AiMessage {
    pub role: String,
    pub content: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AiReply {
    pub provider: String,
    pub model: String,
    pub content: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CoreTempReading {
    pub label: String,
    pub temp_c: f32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CoreTempSpread {
    pub min_c: Option<f32>,
    pub max_c: Option<f32>,
    pub delta_c: Option<f32>,
    pub sensor_count: usize,
    pub sensors: Vec<CoreTempReading>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AutoHardwareTestResult {
    pub id: String,
    pub name: String,
    pub category: String,
    pub status: String, // "pass" | "warning" | "fail" | "na"
    pub summary: String,
    pub details: String,
    pub metrics: Vec<String>,
    pub duration_ms: u64,
    #[serde(default)]
    pub confidence: String,
    #[serde(default)]
    pub confidence_note: String,
}
