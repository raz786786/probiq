use crate::toolkit::{na_result, ToolkitResult};
use std::collections::HashMap;
use std::time::Instant;

pub const KNOWN_IDS: &[&str] = &[
    "winre_status",
    "winre_enable",
    "restart_to_bios",
    "restart_advanced_startup",
    "cancel_restart",
    "create_recovery_drive",
    "bcd_summary",
    "removable_drives",
    "get_windows_media",
    "get_ventoy",
    "get_rufus",
    "get_memtest",
];

pub fn run(id: &str, _params: &HashMap<String, String>, started: Instant) -> ToolkitResult {
    na_result(id, "Pending Phase 5 module implementation.", started)
}
