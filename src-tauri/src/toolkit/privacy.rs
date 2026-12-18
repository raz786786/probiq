use crate::toolkit::{na_result, ToolkitResult};
use std::collections::HashMap;
use std::time::Instant;

pub const KNOWN_IDS: &[&str] = &[
    "privacy_score",
    "apply_recommended",
    "revert_all_tweaks",
    "telemetry_level",
    "advertising_id",
    "tailored_experiences",
    "start_suggestions",
    "bing_start_search",
    "activity_history",
    "lock_screen_tips",
    "windows_tips",
    "feedback_prompts",
    "app_launch_tracking",
    "copilot_off",
    "recall_off",
    "widgets_off",
    "show_file_extensions",
    "show_hidden_files",
    "classic_context_menu",
    "taskbar_left",
    "end_task_taskbar",
    "game_dvr_off",
    "sticky_keys_prompt",
    "mouse_acceleration_off",
    "gpu_scheduling",
    "fast_startup",
    "bloatware_detect",
    "remove_appx",
];

pub fn run(id: &str, _params: &HashMap<String, String>, started: Instant) -> ToolkitResult {
    na_result(id, "Pending Phase 4 module implementation.", started)
}
