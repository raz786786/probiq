use crate::ai;
use crate::benchmarks::{self, StressState};
use crate::diagnostics;
use crate::hardware_tests;
use crate::models::{
    AiConfig, AiMessage, AiReply, AutoHardwareTestResult, BatteryHealth, BenchmarkResult,
    ConnectivityProbeResult, CoreTempSpread, DiagnosticsReport, ExportReportResult, LaptopReport,
    LiveTelemetry, PingResult, PortScanEntry, SpeedTestResult, StorageProbeResult, SystemIdentity,
    SystemOverview, ThermalBurstResult, UtilityItem, UtilityRunResult,
};
use crate::network;
use crate::platform;
use crate::report;
use crate::utilities;
use tauri::State;

#[tauri::command]
pub async fn get_system_overview() -> Result<SystemOverview, String> {
    tokio::task::spawn_blocking(platform::collect_system_overview)
        .await
        .map_err(|e| format!("System overview task failed: {}", e))
}

#[tauri::command]
pub async fn get_live_telemetry() -> Result<LiveTelemetry, String> {
    tokio::task::spawn_blocking(platform::collect_live_telemetry)
        .await
        .map_err(|e| format!("Live telemetry task failed: {}", e))
}

#[tauri::command]
pub async fn get_core_temp_spread() -> Result<CoreTempSpread, String> {
    tokio::task::spawn_blocking(platform::collect_core_temp_spread)
        .await
        .map_err(|e| format!("Core temp spread task failed: {}", e))
}

#[tauri::command]
pub async fn get_battery_health() -> Result<BatteryHealth, String> {
    tokio::task::spawn_blocking(platform::collect_battery_health)
        .await
        .map_err(|e| format!("Battery health task failed: {}", e))
}

#[tauri::command]
pub async fn run_storage_quick_probe() -> Result<StorageProbeResult, String> {
    tokio::task::spawn_blocking(platform::run_storage_quick_probe)
        .await
        .map_err(|e| format!("Storage probe task failed: {}", e))
}

#[tauri::command]
pub async fn run_thermal_burst_probe() -> Result<ThermalBurstResult, String> {
    tokio::task::spawn_blocking(platform::run_thermal_burst_probe)
        .await
        .map_err(|e| format!("Thermal probe task failed: {}", e))
}

#[tauri::command]
pub async fn run_connectivity_probe() -> Result<ConnectivityProbeResult, String> {
    tokio::task::spawn_blocking(platform::run_connectivity_probe)
        .await
        .map_err(|e| format!("Connectivity probe task failed: {}", e))
}

#[tauri::command]
pub async fn collect_system_identity() -> Result<SystemIdentity, String> {
    tokio::task::spawn_blocking(platform::collect_system_identity)
        .await
        .map_err(|e| format!("System identity task failed: {}", e))
}

#[tauri::command]
pub async fn export_laptop_report(
    report: LaptopReport,
    format: String,
    output_path: Option<String>,
) -> Result<ExportReportResult, String> {
    tokio::task::spawn_blocking(move || report::export_report(report, format, output_path))
        .await
        .map_err(|e| format!("Export report task failed: {}", e))?
}

#[tauri::command]
pub fn render_laptop_report_html(report: LaptopReport) -> String {
    report::render_html_report(&report)
}

// ── Phase 2: Benchmarks & Stress ──────────────────────────────────────────────

#[tauri::command]
pub fn get_reference_scores() -> serde_json::Value {
    benchmarks::get_reference_scores()
}

#[tauri::command]
pub async fn run_cpu_benchmark() -> Result<BenchmarkResult, String> {
    tokio::task::spawn_blocking(benchmarks::run_cpu_benchmark)
        .await
        .map_err(|e| format!("CPU benchmark failed: {}", e))
}

#[tauri::command]
pub async fn run_ram_benchmark() -> Result<BenchmarkResult, String> {
    tokio::task::spawn_blocking(benchmarks::run_ram_benchmark)
        .await
        .map_err(|e| format!("RAM benchmark failed: {}", e))
}

#[tauri::command]
pub async fn run_storage_benchmark() -> Result<BenchmarkResult, String> {
    tokio::task::spawn_blocking(benchmarks::run_storage_benchmark)
        .await
        .map_err(|e| format!("Storage benchmark failed: {}", e))?
}

#[tauri::command]
pub async fn run_ssd_slc_cliff_test(size_gb: u32) -> Result<BenchmarkResult, String> {
    tokio::task::spawn_blocking(move || benchmarks::run_ssd_slc_cliff_test(size_gb))
        .await
        .map_err(|e| format!("SSD SLC cliff test failed: {}", e))?
}

#[tauri::command]
pub async fn run_usb_port_speed_test(mount_path: String) -> Result<BenchmarkResult, String> {
    tokio::task::spawn_blocking(move || benchmarks::run_usb_port_speed_test(mount_path))
        .await
        .map_err(|e| format!("USB port speed test failed: {}", e))?
}

#[tauri::command]
pub fn save_benchmark_run(run: BenchmarkResult) -> Result<Vec<BenchmarkResult>, String> {
    benchmarks::save_benchmark_run(run)
}

#[tauri::command]
pub fn load_benchmark_history() -> Vec<BenchmarkResult> {
    benchmarks::load_benchmark_history()
}

#[tauri::command]
pub fn clear_benchmark_history() -> Result<(), String> {
    benchmarks::clear_benchmark_history()
}

#[tauri::command]
pub fn start_cpu_stress(state: State<StressState>, duration_secs: u64) -> bool {
    benchmarks::start_cpu_stress(&state, duration_secs)
}

#[tauri::command]
pub fn stop_cpu_stress(state: State<StressState>) {
    benchmarks::stop_cpu_stress(&state);
}

#[tauri::command]
pub fn is_stress_running(state: State<StressState>) -> bool {
    benchmarks::is_stress_running(&state)
}

// ── Phase 2: Diagnostics ──────────────────────────────────────────────────────

#[tauri::command]
pub async fn run_full_diagnostics() -> Result<DiagnosticsReport, String> {
    tokio::task::spawn_blocking(diagnostics::run_full_diagnostics)
        .await
        .map_err(|e| format!("Diagnostics scan failed: {}", e))
}

// ── Phase 2: Utilities ────────────────────────────────────────────────────────

#[tauri::command]
pub fn list_utilities() -> Vec<UtilityItem> {
    utilities::list_utilities()
}

#[tauri::command]
pub async fn run_utility(id: String) -> Result<UtilityRunResult, String> {
    tokio::task::spawn_blocking(move || utilities::run_utility(&id))
        .await
        .map_err(|e| format!("Utility execution failed: {}", e))
}

#[tauri::command]
pub async fn kill_process(pid: u32) -> Result<String, String> {
    tokio::task::spawn_blocking(move || utilities::kill_process(pid))
        .await
        .map_err(|e| format!("Process termination failed: {}", e))?
}

// ── Phase 2: Network Suite ────────────────────────────────────────────────────

#[tauri::command]
pub async fn ping_host(host: String, port: Option<u16>) -> Result<PingResult, String> {
    tokio::task::spawn_blocking(move || network::ping_host(&host, port))
        .await
        .map_err(|e| format!("Ping failed: {}", e))
}

#[tauri::command]
pub async fn scan_ports(host: String, ports: Vec<u16>) -> Vec<PortScanEntry> {
    network::scan_ports(host, ports).await
}

#[tauri::command]
pub async fn run_speed_test() -> Result<SpeedTestResult, String> {
    network::run_speed_test().await
}

// ── Phase 2: AI Assistant ─────────────────────────────────────────────────────

#[tauri::command]
pub fn get_ai_config() -> AiConfig {
    ai::get_ai_config()
}

#[tauri::command]
pub fn save_ai_config(config: AiConfig) -> Result<AiConfig, String> {
    ai::save_ai_config(config)
}

#[tauri::command]
pub async fn send_ai_message(
    messages: Vec<AiMessage>,
    include_hardware_context: bool,
) -> Result<AiReply, String> {
    ai::send_ai_message(messages, include_hardware_context).await
}

// ── Automated 16-Subsystem Hardware Test Suite ────────────────────────────────

#[tauri::command]
pub async fn run_hardware_test(test_id: String) -> Result<AutoHardwareTestResult, String> {
    tokio::task::spawn_blocking(move || hardware_tests::run_hardware_test(&test_id))
        .await
        .map_err(|e| format!("Hardware test failed: {}", e))?
}

#[tauri::command]
pub async fn run_counterfeit_ssd_audit(
    advertised_bus: Option<String>,
    advertised_gb: Option<u64>,
) -> Result<AutoHardwareTestResult, String> {
    tokio::task::spawn_blocking(move || hardware_tests::run_counterfeit_ssd_audit(advertised_bus, advertised_gb))
        .await
        .map_err(|e| format!("Counterfeit SSD audit failed: {}", e))?
}

#[tauri::command]
pub async fn run_all_hardware_tests() -> Result<Vec<AutoHardwareTestResult>, String> {
    tokio::task::spawn_blocking(hardware_tests::run_all_hardware_tests)
        .await
        .map_err(|e| format!("Hardware test suite failed: {}", e))
}

#[tauri::command]
pub fn launch_builtin_diag(tool: String) -> Result<String, String> {
    #[cfg(target_os = "windows")]
    {
        match tool.as_str() {
            "msinfo32" => {
                std::process::Command::new("msinfo32.exe")
                    .spawn()
                    .map_err(|e| format!("Failed to launch msinfo32: {}", e))?;
                Ok("Launched Windows System Information (msinfo32)".into())
            }
            "mdsched" => {
                std::process::Command::new("mdsched.exe")
                    .spawn()
                    .map_err(|e| format!("Failed to launch mdsched: {}", e))?;
                Ok("Launched Windows Memory Diagnostic (mdsched)".into())
            }
            _ => Err("Unsupported built-in diagnostic tool".into()),
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = tool;
        Err("Windows msinfo32/mdsched launcher is only available on Windows".into())
    }
}
