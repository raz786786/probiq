use crate::toolkit::{na_result, ToolkitResult};
use std::collections::HashMap;
use std::time::Instant;

pub const KNOWN_IDS: &[&str] = &[
    "startup_apps",
    "startup_toggle",
    "scheduled_tasks_nonms",
    "scheduled_task_toggle",
    "services_nonms",
    "service_startup",
    "boot_slowdowns",
    "unsigned_autoruns",
    "get_autoruns",
];

pub fn run(id: &str, _params: &HashMap<String, String>, started: Instant) -> ToolkitResult {
    na_result(id, "Pending Phase 4 module implementation.", started)
}
