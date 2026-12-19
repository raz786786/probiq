use crate::toolkit::{na_result, safety, validate, ToolkitResult};
use std::collections::HashMap;
use std::time::Instant;

pub const KNOWN_IDS: &[&str] = &[
    "disk_list",
    "part_list",
    "disk_smart_counters",
    "volume_scan",
    "trim_status",
    "alignment_check",
    "bitlocker_status_all",
    "mbr2gpt_validate",
    "change_drive_letter",
    "set_volume_label",
    "optimize_drive",
    "enable_trim",
    "clear_readonly_flag",
    "set_disk_online",
    "fix_volume",
    "extend_partition",
    "shrink_partition",
    "create_partition",
    "format_volume",
    "delete_partition",
    "wipe_disk",
    "initialize_disk",
    "wipe_free_space",
];

pub fn safety_outcome(res: Result<Option<String>, String>) -> Option<String> {
    match res {
        Ok(None) => None,
        Ok(Some(reason)) => Some(reason),
        Err(err) => Some(format!("Safety check could not run: {}", err)),
    }
}

pub fn check_erase_plan(
    id: &str,
    params: &HashMap<String, String>,
) -> (Vec<String>, Option<String>) {
    match id {
        "format_volume" => {
            let letter = match params.get("letter").map(|s| validate::validate_drive_letter(s)) {
                Some(Ok(l)) => l,
                Some(Err(e)) => return (vec![], Some(e)),
                None => return (vec![], Some("Drive letter is required.".to_string())),
            };
            if let Some(reason) = safety_outcome(safety::volume_is_protected(&letter)) {
                return (vec![], Some(reason));
            }
            let fs = params.get("filesystem").map(|s| s.as_str()).unwrap_or("exFAT");
            let label = params.get("label").map(|s| s.as_str()).unwrap_or("PROBIQ");
            (
                vec![
                    format!("Target volume: {}:\\", letter),
                    format!("Format as: {} (Label: '{}')", fs, label),
                    "All files on this non-system partition will be permanently erased.".to_string(),
                ],
                None,
            )
        }
        "delete_partition" | "extend_partition" | "shrink_partition" => {
            let disk = match params.get("disk").map(|s| validate::validate_disk_number(s)) {
                Some(Ok(d)) => d,
                Some(Err(e)) => return (vec![], Some(e)),
                None => return (vec![], Some("Disk number is required.".to_string())),
            };
            let part = match params.get("partition").map(|s| validate::validate_number(s, 1, 128)) {
                Some(Ok(p)) => p as u32,
                Some(Err(e)) => return (vec![], Some(e)),
                None => return (vec![], Some("Partition number is required.".to_string())),
            };
            if let Some(reason) = safety_outcome(safety::partition_is_protected(disk, part)) {
                return (vec![], Some(reason));
            }
            (
                vec![
                    format!("Operation: {} on Disk {} Partition {}", id, disk, part),
                    "Verified non-system, non-boot, and non-EFI/MSR/Recovery partition.".to_string(),
                ],
                None,
            )
        }
        "wipe_disk" | "initialize_disk" | "create_partition" => {
            let disk = match params.get("disk").map(|s| validate::validate_disk_number(s)) {
                Some(Ok(d)) => d,
                Some(Err(e)) => return (vec![], Some(e)),
                None => return (vec![], Some("Disk number is required.".to_string())),
            };
            if let Some(reason) = safety_outcome(safety::disk_is_protected(disk)) {
                return (vec![], Some(reason));
            }
            (
                vec![
                    format!("Operation: {} on non-system Disk {}", id, disk),
                    "Confirmed Disk does not hold the running OS or boot partition.".to_string(),
                ],
                None,
            )
        }
        _ => (vec![format!("Action: {}", id)], None),
    }
}

pub fn run(id: &str, _params: &HashMap<String, String>, started: Instant) -> ToolkitResult {
    na_result(id, "Pending Phase 3 module implementation.", started)
}

#[cfg(test)]
mod tests {
    use super::safety_outcome;

    #[test]
    fn safety_outcome_fails_closed_on_error_and_blocks_some() {
        assert_eq!(safety_outcome(Ok(None)), None);
        assert_eq!(
            safety_outcome(Ok(Some("Blocked: OS disk".to_string()))),
            Some("Blocked: OS disk".to_string())
        );
        let err_res = safety_outcome(Err("PowerShell probe failed".to_string()));
        assert!(err_res.is_some());
        assert!(err_res.unwrap().contains("Safety check could not run"));
    }
}
