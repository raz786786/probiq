use crate::toolkit::{make_result, na_result, ToolkitResult};
use std::collections::HashMap;
use std::time::Instant;

pub const KNOWN_IDS: &[&str] = &[
    "reset_audio_stack",
    "reset_bluetooth",
    "restart_wifi_adapter",
    "camera_privacy",
    "mic_privacy",
    "cache_latency_ladder",
    "memory_pattern_test",
    "boot_time_history",
    "battery_drain_rate",
    "sensor_log_csv",
    "gpu_engine_usage",
    "disk_activity",
    "net_throughput_live",
    "process_signers",
    "display_info",
    "gradient_banding_test",
    "motion_ghosting_test",
    "speaker_sweep_test",
    "mouse_click_test",
    "gamepad_test",
    "pen_pressure_test",
    "sell_prep_checklist",
    "device_age_summary",
    "reset_this_pc",
];

pub fn run(id: &str, _params: &HashMap<String, String>, started: Instant) -> ToolkitResult {
    match id {
        "gradient_banding_test"
        | "motion_ghosting_test"
        | "speaker_sweep_test"
        | "mouse_click_test"
        | "gamepad_test"
        | "pen_pressure_test" => make_result(
            id,
            "info",
            "Interactive test — runs in the window",
            "Use the interactive hardware tester right above this output.",
            vec![],
            vec![],
            String::new(),
            None,
            started,
        ),
        _ => na_result(id, "Pending Phase 5 module implementation.", started),
    }
}
