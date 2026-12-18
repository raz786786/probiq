use crate::toolkit::{na_result, ToolkitResult};
use std::collections::HashMap;
use std::time::Instant;

pub const KNOWN_IDS: &[&str] = &[
    "winget_status",
    "installed_apps",
    "upgradable_apps",
    "upgrade_app",
    "upgrade_all",
    "install_app",
    "uninstall_app",
    "leftover_scan",
    "runtimes_check",
    "get_official_tool",
];

pub fn run(id: &str, _params: &HashMap<String, String>, started: Instant) -> ToolkitResult {
    na_result(id, "Pending Phase 4 module implementation.", started)
}
