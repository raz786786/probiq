use crate::toolkit::{na_result, ToolkitResult};
use std::collections::HashMap;
use std::time::Instant;

pub const KNOWN_IDS: &[&str] = &[
    "sysinfo_summary",
    "cpu_details",
    "memory_modules",
    "gpu_details",
    "storage_devices",
    "monitors_edid",
    "usb_devices",
    "pci_devices",
    "problem_devices",
    "audio_devices",
    "network_adapters_detail",
    "os_details",
    "export_full_inventory",
];

pub fn run(id: &str, _params: &HashMap<String, String>, started: Instant) -> ToolkitResult {
    na_result(id, "Pending Phase 3 module implementation.", started)
}
