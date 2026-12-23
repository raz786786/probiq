mod ai;
mod benchmarks;
mod capacity_verify;
mod commands;
mod diagnostics;
mod hardware_tests;
mod lock_audit;
mod models;
mod network;
mod platform;
mod report;
mod report_seal;
mod scan_history;
mod toolkit;
mod uninstaller;
mod utilities;

use benchmarks::StressState;
use toolkit::plans::PlanStore;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(StressState::default())
        .manage(PlanStore::default())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .invoke_handler(tauri::generate_handler![
            commands::get_system_overview,
            commands::get_live_telemetry,
            commands::get_core_temp_spread,
            commands::get_battery_health,
            commands::run_storage_quick_probe,
            commands::run_thermal_burst_probe,
            commands::run_connectivity_probe,
            commands::collect_system_identity,
            commands::export_laptop_report,
            commands::render_laptop_report_html,
            commands::seal_laptop_report,
            commands::verify_laptop_report_json,
            commands::run_lock_audit_cmd,
            commands::evaluate_serial_triple_match_cmd,
            commands::run_capacity_verify_cmd,
            commands::is_system_drive_cmd,
            commands::save_scan_history_cmd,
            commands::list_scan_history_cmd,
            commands::migrate_legacy_history_cmd,
            commands::compare_scans_cmd,
            commands::run_sustained_stress_cmd,
            commands::get_reference_scores,
            commands::run_cpu_benchmark,
            commands::run_ram_benchmark,
            commands::run_storage_benchmark,
            commands::run_ssd_slc_cliff_test,
            commands::run_usb_port_speed_test,
            commands::save_benchmark_run,
            commands::load_benchmark_history,
            commands::clear_benchmark_history,
            commands::start_cpu_stress,
            commands::stop_cpu_stress,
            commands::is_stress_running,
            commands::run_full_diagnostics,
            commands::list_utilities,
            commands::run_utility,
            commands::kill_process,
            commands::ping_host,
            commands::scan_ports,
            commands::run_speed_test,
            commands::get_ai_config,
            commands::save_ai_config,
            commands::send_ai_message,
            commands::run_hardware_test,
            commands::run_counterfeit_ssd_audit,
            commands::run_all_hardware_tests,
            commands::launch_builtin_diag,
            commands::run_toolkit_tool,
            commands::plan_toolkit_tool,
            commands::list_undo_log,
            commands::undo_toolkit_change,
            commands::get_elevation_status,
            commands::relaunch_as_admin,
            commands::scan_installed_apps_cmd,
            commands::uninstall_apps_cmd,
            commands::scan_app_leftovers_cmd,
            commands::remove_app_leftovers_cmd,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Probiq");
}
