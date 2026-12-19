use crate::toolkit::ps::{run_cmd, run_ps_json, run_ps_text};
use crate::toolkit::{fail_result, make_result, na_result, safety, undo, validate, ToolkitResult};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::time::Instant;

#[cfg(test)]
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

fn s(v: &Value, key: &str) -> String {
    match v.get(key) {
        Some(Value::String(x)) => x.trim().to_string(),
        Some(Value::Number(n)) => n.to_string(),
        Some(Value::Bool(b)) => b.to_string(),
        _ => String::new(),
    }
}

fn human_bytes(bytes: u64) -> String {
    const GIB: f64 = 1024.0 * 1024.0 * 1024.0;
    const MIB: f64 = 1024.0 * 1024.0;
    if bytes as f64 >= GIB {
        format!("{:.1} GiB", bytes as f64 / GIB)
    } else {
        format!("{:.1} MiB", bytes as f64 / MIB)
    }
}

pub fn decode_gpt_role(gpt_type: &str) -> &'static str {
    match safety::normalize_guid(gpt_type).as_str() {
        safety::GPT_EFI_SYSTEM => "EFI System",
        safety::GPT_MICROSOFT_RESERVED => "MSR",
        safety::GPT_WINDOWS_RECOVERY => "Recovery",
        "ebd0a0a2-b9e5-4433-87c0-68b6b72699c7" => "Basic Data",
        _ => "Partition",
    }
}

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
            #[cfg(target_os = "windows")]
            if let Ok(sz) = query_partition_size_by_letter(&letter) {
                if let Err(e) = safety::validate_fat32_size(fs, sz) {
                    return (vec![], Some(e));
                }
            }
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

#[cfg(target_os = "windows")]
fn query_partition_size_by_letter(letter: &str) -> Result<u64, String> {
    let val = run_ps_json(
        "[pscustomobject]@{ Size = [uint64](Get-Partition -DriveLetter $env:PROBIQ_P_LETTER -ErrorAction Stop).Size }",
        &[("PROBIQ_P_LETTER", letter)],
        8,
    )?;
    val.as_array()
        .and_then(|a| a.first())
        .and_then(|o| o.get("Size"))
        .and_then(|v| v.as_u64())
        .ok_or_else(|| format!("Could not read size of volume {}:\\", letter))
}

#[cfg(target_os = "windows")]
fn query_disk_style(disk: u32) -> Result<String, String> {
    let d_str = disk.to_string();
    let val = run_ps_json(
        "[pscustomobject]@{ Style = [string](Get-Disk -Number ([int]$env:PROBIQ_P_DISK) -ErrorAction Stop).PartitionStyle }",
        &[("PROBIQ_P_DISK", &d_str)],
        8,
    )?;
    Ok(val
        .as_array()
        .and_then(|a| a.first())
        .map(|o| s(o, "Style"))
        .unwrap_or_default())
}

pub fn run(id: &str, params: &HashMap<String, String>, started: Instant) -> ToolkitResult {
    match id {
        "disk_list" => disk_list(id, started),
        "part_list" => part_list(id, started),
        "disk_smart_counters" => disk_smart_counters(id, started),
        "volume_scan" => volume_scan(id, params, started),
        "trim_status" => trim_status(id, started),
        "alignment_check" => alignment_check(id, started),
        "bitlocker_status_all" => bitlocker_status_all(id, started),
        "mbr2gpt_validate" => mbr2gpt_validate(id, params, started),
        "change_drive_letter" => change_drive_letter(id, params, started),
        "set_volume_label" => set_volume_label(id, params, started),
        "optimize_drive" => optimize_drive(id, params, started),
        "enable_trim" => enable_trim(id, started),
        "clear_readonly_flag" => clear_readonly_flag(id, params, started),
        "set_disk_online" => set_disk_online(id, params, started),
        "fix_volume" => fix_volume(id, params, started),
        "extend_partition" => extend_partition(id, params, started),
        "shrink_partition" => shrink_partition(id, params, started),
        "create_partition" => create_partition(id, params, started),
        "format_volume" => format_volume(id, params, started),
        "delete_partition" => delete_partition(id, params, started),
        "wipe_disk" => wipe_disk(id, params, started),
        "initialize_disk" => initialize_disk(id, params, started),
        "wipe_free_space" => wipe_free_space(id, params, started),
        _ => na_result(id, "Unknown disks tool.", started),
    }
}

/// Row contract for ToolRunner disk select:
/// [Number, Model, Size(human), PartitionStyle, BusType, IsBoot/IsSystem, Free]
fn disk_list(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(target_os = "windows")]
    {
        let script = r#"Get-Disk | Select-Object Number, FriendlyName, Size, PartitionStyle, BusType, IsBoot, IsSystem, IsOffline, IsReadOnly, LargestFreeExtent | Sort-Object Number"#;
        match run_ps_json(script, &[], 10) {
            Ok(val) => {
                let raw = val.to_string();
                let rows: Vec<Vec<String>> = val
                    .as_array()
                    .into_iter()
                    .flatten()
                    .map(|o| {
                        let sz = o.get("Size").and_then(|v| v.as_u64()).unwrap_or(0);
                        let free = o.get("LargestFreeExtent").and_then(|v| v.as_u64()).unwrap_or(0);
                        let boot = o.get("IsBoot").and_then(|v| v.as_bool()).unwrap_or(false);
                        let sys = o.get("IsSystem").and_then(|v| v.as_bool()).unwrap_or(false);
                        let role = if boot || sys { "System/Boot" } else { "Data" };
                        vec![
                            s(o, "Number"),
                            s(o, "FriendlyName"),
                            human_bytes(sz),
                            s(o, "PartitionStyle"),
                            s(o, "BusType"),
                            role.to_string(),
                            human_bytes(free),
                        ]
                    })
                    .collect();
                make_result(
                    id,
                    "pass",
                    format!("{} physical disk(s) listed", rows.len()),
                    "Shows physical disk index, model, capacity, GPT/MBR layout, bus, OS protection status, and largest unallocated gap.",
                    vec!["Disk".into(), "Model".into(), "Size".into(), "Style".into(), "Bus".into(), "Role".into(), "Free Space".into()],
                    rows,
                    raw,
                    None,
                    started,
                )
            }
            Err(e) => fail_result(id, e, started),
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        match crate::toolkit::ps::run_sh("lsblk -J -o NAME,MODEL,SIZE,PTTYPE,TRAN || diskutil list", &[], 10) {
            Ok((true, out)) => make_result(id, "info", "Listed physical disks", "OS disk topology.", vec!["Output".into()], vec![vec![out.clone()]], out, None, started),
            Ok((false, err)) | Err(err) => fail_result(id, err, started),
        }
    }
}

/// Row contract for ToolRunner drive_letter select:
/// [Disk, Partition, Letter, Size(human), Role/FS, Label, Protected]
fn part_list(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(target_os = "windows")]
    {
        let sys_letter = safety::system_drive_letter().to_string();
        let script = r#"
$sysDisk = (Get-Partition -DriveLetter $env:PROBIQ_SYS_DL -ErrorAction SilentlyContinue).DiskNumber
Get-Partition | Sort-Object DiskNumber, PartitionNumber | ForEach-Object {
  $v = Get-Volume -Partition $_ -ErrorAction SilentlyContinue
  [pscustomobject]@{
    DiskNumber = $_.DiskNumber
    PartitionNumber = $_.PartitionNumber
    DriveLetter = [string]$_.DriveLetter
    Size = [uint64]$_.Size
    Offset = [uint64]$_.Offset
    GptType = [string]$_.GptType
    IsSystem = [bool]$_.IsSystem
    IsBoot = [bool]$_.IsBoot
    IsActive = [bool]$_.IsActive
    OnSysDisk = ($null -ne $sysDisk -and $_.DiskNumber -eq $sysDisk)
    FileSystem = if ($v) { [string]$v.FileSystem } else { '' }
    Label = if ($v) { [string]$v.FileSystemLabel } else { '' }
  }
}
"#;
        match run_ps_json(script, &[("PROBIQ_SYS_DL", &sys_letter)], 12) {
            Ok(val) => {
                let raw = val.to_string();
                let sys_ch = safety::system_drive_letter();
                let rows: Vec<Vec<String>> = val
                    .as_array()
                    .into_iter()
                    .flatten()
                    .map(|o| {
                        let sz = o.get("Size").and_then(|v| v.as_u64()).unwrap_or(0);
                        let gpt = s(o, "GptType");
                        let fs = s(o, "FileSystem");
                        let role = decode_gpt_role(&gpt);
                        let role_fs = if fs.is_empty() {
                            role.to_string()
                        } else {
                            format!("{} · {}", fs, role)
                        };
                        let dl = s(o, "DriveLetter");
                        let prot = safety::check_partition_fields_protected(
                            o.get("IsSystem").and_then(|v| v.as_bool()).unwrap_or(false),
                            o.get("IsBoot").and_then(|v| v.as_bool()).unwrap_or(false),
                            o.get("IsActive").and_then(|v| v.as_bool()).unwrap_or(false),
                            &gpt,
                            if dl.is_empty() { None } else { Some(&dl) },
                            sys_ch,
                            o.get("OnSysDisk").and_then(|v| v.as_bool()).unwrap_or(false),
                            false,
                        );
                        vec![
                            s(o, "DiskNumber"),
                            s(o, "PartitionNumber"),
                            dl,
                            human_bytes(sz),
                            role_fs,
                            s(o, "Label"),
                            if prot.is_some() { "Protected".into() } else { "Editable".into() },
                        ]
                    })
                    .collect();
                make_result(
                    id,
                    "pass",
                    format!("{} partition(s) mapped across all disks", rows.len()),
                    "Protected partitions (system disk, EFI, MSR, Recovery) are locked from delete/format inside Probiq.",
                    vec!["Disk".into(), "Part".into(), "Letter".into(), "Size".into(), "FS / Role".into(), "Label".into(), "Safety".into()],
                    rows,
                    raw,
                    None,
                    started,
                )
            }
            Err(e) => fail_result(id, e, started),
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        na_result(id, "Detailed partition table helper is Windows-only.", started)
    }
}

fn disk_smart_counters(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(target_os = "windows")]
    {
        let script = r#"
Get-PhysicalDisk | Sort-Object DeviceId | ForEach-Object {
  $rc = $_ | Get-StorageReliabilityCounter -ErrorAction SilentlyContinue
  if ($rc) {
    [pscustomobject]@{
      Model = $_.FriendlyName
      TempC = $rc.Temperature
      WearPct = $rc.Wear
      Hours = $rc.PowerOnHours
      ReadErr = $rc.ReadErrorsTotal
      WriteErr = $rc.WriteErrorsTotal
    }
  } else {
    [pscustomobject]@{ Model = $_.FriendlyName; TempC = 'N/A'; WearPct = 'N/A'; Hours = 'N/A'; ReadErr = 'N/A'; WriteErr = 'N/A' }
  }
}
"#;
        match run_ps_json(script, &[], 12) {
            Ok(val) => {
                let raw = val.to_string();
                let rows: Vec<Vec<String>> = val
                    .as_array()
                    .into_iter()
                    .flatten()
                    .map(|o| vec![s(o, "Model"), s(o, "TempC"), s(o, "WearPct"), s(o, "Hours"), s(o, "ReadErr"), s(o, "WriteErr")])
                    .collect();
                make_result(
                    id,
                    "pass",
                    format!("Read reliability counters for {} drive(s)", rows.len()),
                    "Hardware-reported SSD/HDD temperature, wear %, power-on hours, and read/write errors.",
                    vec!["Model".into(), "Temp °C".into(), "Wear %".into(), "Hours".into(), "Read Err".into(), "Write Err".into()],
                    rows,
                    raw,
                    None,
                    started,
                )
            }
            Err(e) => fail_result(id, e, started),
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        na_result(id, "StorageReliabilityCounter requires Windows.", started)
    }
}

fn volume_scan(id: &str, params: &HashMap<String, String>, started: Instant) -> ToolkitResult {
    #[cfg(target_os = "windows")]
    {
        let letter = match params.get("letter").map(|v| validate::validate_drive_letter(v)) {
            Some(Ok(l)) => l,
            Some(Err(e)) => return fail_result(id, e, started),
            None => return fail_result(id, "Drive letter is required.", started),
        };
        let (ok, out) = match run_ps_text("Repair-Volume -DriveLetter $env:PROBIQ_P_LETTER -Scan", &[("PROBIQ_P_LETTER", &letter)], 180) {
            Ok(x) => x,
            Err(e) => return fail_result(id, e, started),
        };
        let status = if !ok { "fail" } else if out.to_lowercase().contains("noerrorsfound") { "pass" } else { "warn" };
        make_result(
            id,
            status,
            format!("Volume {}: scan result: {}", letter, out.lines().next().unwrap_or("done")),
            "Read-only Repair-Volume scan completed without altering any files.",
            vec!["Volume".into(), "Result".into()],
            vec![vec![format!("{}:\\", letter), out.clone()]],
            out,
            None,
            started,
        )
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = params;
        na_result(id, "Repair-Volume requires Windows.", started)
    }
}

fn trim_status(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(target_os = "windows")]
    {
        match run_cmd("fsutil", &["behavior", "query", "DisableDeleteNotify"], &[], 8) {
            Ok((ok, _, out)) => {
                let enabled = out.contains("= 0");
                let status = if !ok { "warn" } else if enabled { "pass" } else { "warn" };
                make_result(
                    id,
                    status,
                    if enabled { "SSD TRIM is enabled" } else { "SSD TRIM may be disabled" },
                    "DisableDeleteNotify = 0 means Windows actively sends TRIM commands to SSDs.",
                    vec!["fsutil output".into()],
                    vec![vec![out.clone()]],
                    out,
                    None,
                    started,
                )
            }
            Err(e) => fail_result(id, e, started),
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        na_result(id, "fsutil TRIM query requires Windows.", started)
    }
}

fn alignment_check(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(target_os = "windows")]
    {
        let script = r#"Get-Partition | Sort-Object DiskNumber, PartitionNumber | Select-Object DiskNumber, PartitionNumber, DriveLetter, Offset"#;
        match run_ps_json(script, &[], 8) {
            Ok(val) => {
                let raw = val.to_string();
                let mut misaligned = 0usize;
                let rows: Vec<Vec<String>> = val
                    .as_array()
                    .into_iter()
                    .flatten()
                    .map(|o| {
                        let off = o.get("Offset").and_then(|v| v.as_u64()).unwrap_or(0);
                        let ok = off % 4096 == 0;
                        if !ok { misaligned += 1; }
                        vec![
                            s(o, "DiskNumber"),
                            s(o, "PartitionNumber"),
                            s(o, "DriveLetter"),
                            off.to_string(),
                            if ok { "Aligned (4K)".into() } else { "Misaligned".into() },
                        ]
                    })
                    .collect();
                make_result(
                    id,
                    if misaligned == 0 { "pass" } else { "warn" },
                    if misaligned == 0 { "All partitions are 4K-aligned".into() } else { format!("{} misaligned partition(s) found", misaligned) },
                    "4K alignment (Offset divisible by 4096) keeps SSD write performance optimal.",
                    vec!["Disk".into(), "Part".into(), "Letter".into(), "Offset (bytes)".into(), "Status".into()],
                    rows,
                    raw,
                    None,
                    started,
                )
            }
            Err(e) => fail_result(id, e, started),
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        na_result(id, "Partition 4K alignment check is Windows-only.", started)
    }
}

fn bitlocker_status_all(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(target_os = "windows")]
    {
        let script = r#"Get-BitLockerVolume | Select-Object MountPoint, ProtectionStatus, LockStatus, VolumeStatus, EncryptionPercentage"#;
        match run_ps_json(script, &[], 10) {
            Ok(val) => {
                let raw = val.to_string();
                let rows: Vec<Vec<String>> = val
                    .as_array()
                    .into_iter()
                    .flatten()
                    .map(|o| vec![s(o, "MountPoint"), s(o, "ProtectionStatus"), s(o, "LockStatus"), s(o, "VolumeStatus"), format!("{}%", s(o, "EncryptionPercentage"))])
                    .collect();
                make_result(
                    id,
                    "info",
                    format!("Checked BitLocker status on {} volume(s)", rows.len()),
                    "Locked volumes cannot be formatted or wiped until unlocked.",
                    vec!["Volume".into(), "Protection".into(), "Lock".into(), "Status".into(), "Encrypted".into()],
                    rows,
                    raw,
                    None,
                    started,
                )
            }
            Err(e) => fail_result(id, e, started),
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        na_result(id, "BitLocker requires Windows.", started)
    }
}

fn mbr2gpt_validate(id: &str, params: &HashMap<String, String>, started: Instant) -> ToolkitResult {
    #[cfg(target_os = "windows")]
    {
        let disk = match params.get("disk").map(|v| validate::validate_disk_number(v)) {
            Some(Ok(d)) => d.to_string(),
            Some(Err(e)) => return fail_result(id, e, started),
            None => "0".to_string(),
        };
        let arg_disk = format!("/disk:{}", disk);
        match run_cmd("mbr2gpt", &["/validate", &arg_disk, "/allowFullOS"], &[], 20) {
            Ok((ok, _, out)) => make_result(
                id,
                if ok { "pass" } else { "warn" },
                if ok { format!("Disk {} can convert MBR -> GPT for Windows 11", disk) } else { format!("Disk {} cannot convert right now", disk) },
                "Read-only mbr2gpt /validate check — no disk data was modified.",
                vec!["Disk".into(), "Validation Output".into()],
                vec![vec![disk, out.clone()]],
                out,
                None,
                started,
            ),
            Err(e) => fail_result(id, e, started),
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = params;
        na_result(id, "MBR2GPT requires Windows.", started)
    }
}

fn change_drive_letter(id: &str, params: &HashMap<String, String>, started: Instant) -> ToolkitResult {
    #[cfg(target_os = "windows")]
    {
        let cur = match params.get("letter").map(|v| validate::validate_drive_letter(v)) {
            Some(Ok(l)) => l,
            Some(Err(e)) => return fail_result(id, e, started),
            None => return fail_result(id, "Current drive letter is required.", started),
        };
        let next = match params.get("new_letter").map(|v| validate::validate_drive_letter(v)) {
            Some(Ok(l)) => l,
            Some(Err(e)) => return fail_result(id, e, started),
            None => return fail_result(id, "New drive letter is required.", started),
        };
        if cur.eq_ignore_ascii_case(&safety::system_drive_letter().to_string()) {
            return fail_result(id, "Blocked: cannot change the Windows system drive letter.", started);
        }
        match run_ps_text(
            "Set-Partition -DriveLetter $env:PROBIQ_CUR -NewDriveLetter $env:PROBIQ_NEXT",
            &[("PROBIQ_CUR", &cur), ("PROBIQ_NEXT", &next)],
            12,
        ) {
            Ok((true, out)) => {
                let undo_id = undo::record(
                    id,
                    &format!("Changed drive letter {}: -> {}:", cur, next),
                    "drive_letter",
                    json!({ "current_letter": next, "previous_letter": cur }),
                )
                .ok();
                make_result(id, "pass", format!("Changed {}: to {}:", cur, next), "Previous drive letter recorded in Undo history.", vec!["From".into(), "To".into()], vec![vec![format!("{}:", cur), format!("{}:", next)]], out, undo_id, started)
            }
            Ok((false, err)) | Err(err) => fail_result(id, err, started),
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = params;
        na_result(id, "Set-Partition requires Windows.", started)
    }
}

fn set_volume_label(id: &str, params: &HashMap<String, String>, started: Instant) -> ToolkitResult {
    #[cfg(target_os = "windows")]
    {
        let letter = match params.get("letter").map(|v| validate::validate_drive_letter(v)) {
            Some(Ok(l)) => l,
            Some(Err(e)) => return fail_result(id, e, started),
            None => return fail_result(id, "Drive letter is required.", started),
        };
        let label = match params.get("label").map(|v| validate::validate_label(v)) {
            Some(Ok(l)) => l,
            Some(Err(e)) => return fail_result(id, e, started),
            None => String::new(),
        };
        let prev = run_ps_json(
            "[pscustomobject]@{ L = [string](Get-Volume -DriveLetter $env:PROBIQ_L).FileSystemLabel }",
            &[("PROBIQ_L", &letter)],
            8,
        )
        .ok()
        .and_then(|v| v.as_array().and_then(|a| a.first()).map(|o| s(o, "L")))
        .unwrap_or_default();
        match run_ps_text(
            "Set-Volume -DriveLetter $env:PROBIQ_L -NewFileSystemLabel $env:PROBIQ_LBL",
            &[("PROBIQ_L", &letter), ("PROBIQ_LBL", &label)],
            10,
        ) {
            Ok((true, out)) => {
                let undo_id = undo::record(
                    id,
                    &format!("Renamed {}: label '{}' -> '{}'", letter, prev, label),
                    "label",
                    json!({ "letter": letter, "previous_label": prev }),
                )
                .ok();
                make_result(id, "pass", format!("Renamed {}: to '{}'", letter, label), "Previous label saved in Undo history.", vec!["Volume".into(), "Old".into(), "New".into()], vec![vec![format!("{}:", letter), prev, label]], out, undo_id, started)
            }
            Ok((false, err)) | Err(err) => fail_result(id, err, started),
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = params;
        na_result(id, "Set-Volume requires Windows.", started)
    }
}

fn optimize_drive(id: &str, params: &HashMap<String, String>, started: Instant) -> ToolkitResult {
    #[cfg(target_os = "windows")]
    {
        let letter = match params.get("letter").map(|v| validate::validate_drive_letter(v)) {
            Some(Ok(l)) => l,
            Some(Err(e)) => return fail_result(id, e, started),
            None => return fail_result(id, "Drive letter is required.", started),
        };
        let script = r#"
$dn = (Get-Partition -DriveLetter $env:PROBIQ_L).DiskNumber
$mt = (Get-PhysicalDisk | Where-Object { $_.DeviceId -eq "$dn" }).MediaType
if ($mt -eq 'HDD') {
  Optimize-Volume -DriveLetter $env:PROBIQ_L -Defrag -Verbose
  "Defragmented HDD $env:PROBIQ_L:"
} else {
  Optimize-Volume -DriveLetter $env:PROBIQ_L -ReTrim -Verbose
  "Re-TRIMmed SSD $env:PROBIQ_L:"
}
"#;
        match run_ps_text(script, &[("PROBIQ_L", &letter)], 300) {
            Ok((true, out)) => make_result(id, "pass", format!("Optimized {}: ({})", letter, out.lines().last().unwrap_or("done")), "Automatically chose ReTrim for SSD or Defrag for HDD.", vec!["Volume".into(), "Output".into()], vec![vec![format!("{}:", letter), out.clone()]], out, None, started),
            Ok((false, err)) | Err(err) => fail_result(id, err, started),
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = params;
        na_result(id, "Optimize-Volume requires Windows.", started)
    }
}

fn enable_trim(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(target_os = "windows")]
    {
        let prev = run_cmd("fsutil", &["behavior", "query", "DisableDeleteNotify"], &[], 8)
            .ok()
            .map(|(_, _, s)| if s.contains("= 1") { "1" } else { "0" })
            .unwrap_or("0");
        match run_cmd("fsutil", &["behavior", "set", "DisableDeleteNotify", "0"], &[], 10) {
            Ok((true, _, out)) => {
                let undo_id = undo::record(id, "Enabled Windows SSD TRIM", "trim", json!({ "previous": prev })).ok();
                make_result(id, "pass", "SSD TRIM enabled", "Previous DisableDeleteNotify value saved in Undo history.", vec!["Output".into()], vec![vec![out.clone()]], out, undo_id, started)
            }
            Ok((false, _, err)) | Err(err) => fail_result(id, err, started),
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        na_result(id, "fsutil TRIM toggle requires Windows.", started)
    }
}

fn clear_readonly_flag(id: &str, params: &HashMap<String, String>, started: Instant) -> ToolkitResult {
    #[cfg(target_os = "windows")]
    {
        let disk = match params.get("disk").map(|v| validate::validate_disk_number(v)) {
            Some(Ok(d)) => d,
            Some(Err(e)) => return fail_result(id, e, started),
            None => return fail_result(id, "Disk number is required.", started),
        };
        if let Some(reason) = safety_outcome(safety::disk_is_protected(disk)) {
            return fail_result(id, reason, started);
        }
        let d_str = disk.to_string();
        match run_ps_text("Set-Disk -Number ([int]$env:PROBIQ_D) -IsReadOnly $false", &[("PROBIQ_D", &d_str)], 10) {
            Ok((true, out)) => {
                let undo_id = undo::record(id, &format!("Cleared ReadOnly flag on Disk {}", disk), "disk_flag", json!({ "disk": d_str, "flag": "IsReadOnly", "previous": true })).ok();
                make_result(id, "pass", format!("Cleared read-only flag on Disk {}", disk), "If the drive still refuses writes, it may have a physical switch or dying flash controller.", vec!["Disk".into(), "Flag".into()], vec![vec![disk.to_string(), "IsReadOnly = false".into()]], out, undo_id, started)
            }
            Ok((false, err)) | Err(err) => fail_result(id, err, started),
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = params;
        na_result(id, "Set-Disk requires Windows.", started)
    }
}

fn set_disk_online(id: &str, params: &HashMap<String, String>, started: Instant) -> ToolkitResult {
    #[cfg(target_os = "windows")]
    {
        let disk = match params.get("disk").map(|v| validate::validate_disk_number(v)) {
            Some(Ok(d)) => d,
            Some(Err(e)) => return fail_result(id, e, started),
            None => return fail_result(id, "Disk number is required.", started),
        };
        if let Some(reason) = safety_outcome(safety::disk_is_protected(disk)) {
            return fail_result(id, reason, started);
        }
        let state = params.get("state").map(|v| v.as_str()).unwrap_or("online");
        let target_offline = if state == "offline" { "true" } else { "false" };
        let prev_offline = state != "offline";
        let d_str = disk.to_string();
        match run_ps_text(
            "Set-Disk -Number ([int]$env:PROBIQ_D) -IsOffline ([System.Convert]::ToBoolean($env:PROBIQ_OFF))",
            &[("PROBIQ_D", &d_str), ("PROBIQ_OFF", target_offline)],
            10,
        ) {
            Ok((true, out)) => {
                let undo_id = undo::record(id, &format!("Set Disk {} {}", disk, state), "disk_flag", json!({ "disk": d_str, "flag": "IsOffline", "previous": prev_offline })).ok();
                make_result(id, "pass", format!("Disk {} set {}", disk, state), "Previous online/offline state saved in Undo history.", vec!["Disk".into(), "State".into()], vec![vec![disk.to_string(), state.into()]], out, undo_id, started)
            }
            Ok((false, err)) | Err(err) => fail_result(id, err, started),
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = params;
        na_result(id, "Set-Disk requires Windows.", started)
    }
}

fn fix_volume(id: &str, params: &HashMap<String, String>, started: Instant) -> ToolkitResult {
    #[cfg(target_os = "windows")]
    {
        let letter = match params.get("letter").map(|v| validate::validate_drive_letter(v)) {
            Some(Ok(l)) => l,
            Some(Err(e)) => return fail_result(id, e, started),
            None => return fail_result(id, "Drive letter is required.", started),
        };
        if let Some(reason) = safety_outcome(safety::volume_is_protected(&letter)) {
            return fail_result(id, reason, started);
        }
        match run_ps_text("Repair-Volume -DriveLetter $env:PROBIQ_L -SpotFix", &[("PROBIQ_L", &letter)], 180) {
            Ok((true, out)) => make_result(id, "pass", format!("SpotFix completed on {}:\\", letter), "Windows repaired queued filesystem inconsistencies.", vec!["Output".into()], vec![vec![out.clone()]], out, None, started),
            Ok((false, err)) | Err(err) => fail_result(id, err, started),
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = params;
        na_result(id, "Repair-Volume requires Windows.", started)
    }
}

fn extend_partition(id: &str, params: &HashMap<String, String>, started: Instant) -> ToolkitResult {
    #[cfg(target_os = "windows")]
    {
        let disk = match params.get("disk").map(|v| validate::validate_disk_number(v)) {
            Some(Ok(d)) => d,
            Some(Err(e)) => return fail_result(id, e, started),
            None => return fail_result(id, "Disk number is required.", started),
        };
        let part = match params.get("partition").map(|v| validate::validate_number(v, 1, 128)) {
            Some(Ok(p)) => p as u32,
            Some(Err(e)) => return fail_result(id, e, started),
            None => return fail_result(id, "Partition number is required.", started),
        };
        if let Some(reason) = safety_outcome(safety::partition_is_protected(disk, part)) {
            return fail_result(id, reason, started);
        }
        let d_s = disk.to_string();
        let p_s = part.to_string();
        let script = r#"
$max = (Get-PartitionSupportedSize -DiskNumber ([int]$env:PROBIQ_D) -PartitionNumber ([int]$env:PROBIQ_P)).SizeMax
Resize-Partition -DiskNumber ([int]$env:PROBIQ_D) -PartitionNumber ([int]$env:PROBIQ_P) -Size $max
"Extended to $max bytes"
"#;
        match run_ps_text(script, &[("PROBIQ_D", &d_s), ("PROBIQ_P", &p_s)], 60) {
            Ok((true, out)) => make_result(id, "pass", format!("Extended Disk {} Partition {}", disk, part), out.clone(), vec!["Result".into()], vec![vec![out.clone()]], out, None, started),
            Ok((false, err)) | Err(err) => fail_result(id, err, started),
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = params;
        na_result(id, "Resize-Partition requires Windows.", started)
    }
}

fn shrink_partition(id: &str, params: &HashMap<String, String>, started: Instant) -> ToolkitResult {
    #[cfg(target_os = "windows")]
    {
        let disk = match params.get("disk").map(|v| validate::validate_disk_number(v)) {
            Some(Ok(d)) => d,
            Some(Err(e)) => return fail_result(id, e, started),
            None => return fail_result(id, "Disk number is required.", started),
        };
        let part = match params.get("partition").map(|v| validate::validate_number(v, 1, 128)) {
            Some(Ok(p)) => p as u32,
            Some(Err(e)) => return fail_result(id, e, started),
            None => return fail_result(id, "Partition number is required.", started),
        };
        let size_gb = match params.get("size_gb").map(|v| validate::validate_number(v, 1, 100_000)) {
            Some(Ok(n)) => n as u64,
            Some(Err(e)) => return fail_result(id, e, started),
            None => return fail_result(id, "Target size (GB) is required.", started),
        };
        if let Some(reason) = safety_outcome(safety::partition_is_protected(disk, part)) {
            return fail_result(id, reason, started);
        }
        let d_s = disk.to_string();
        let p_s = part.to_string();
        let target_b = (size_gb * 1024 * 1024 * 1024).to_string();
        let script = r#"
$sup = Get-PartitionSupportedSize -DiskNumber ([int]$env:PROBIQ_D) -PartitionNumber ([int]$env:PROBIQ_P)
$target = [uint64]$env:PROBIQ_BYTES
if ($target -lt $sup.SizeMin) { throw "Target size is smaller than Windows minimum ($($sup.SizeMin) bytes)." }
Resize-Partition -DiskNumber ([int]$env:PROBIQ_D) -PartitionNumber ([int]$env:PROBIQ_P) -Size $target
"Resized to $target bytes"
"#;
        match run_ps_text(script, &[("PROBIQ_D", &d_s), ("PROBIQ_P", &p_s), ("PROBIQ_BYTES", &target_b)], 90) {
            Ok((true, out)) => make_result(id, "pass", format!("Shrank Disk {} Partition {} to {} GiB", disk, part, size_gb), out.clone(), vec!["Result".into()], vec![vec![out.clone()]], out, None, started),
            Ok((false, err)) | Err(err) => fail_result(id, err, started),
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = params;
        na_result(id, "Resize-Partition requires Windows.", started)
    }
}

fn create_partition(id: &str, params: &HashMap<String, String>, started: Instant) -> ToolkitResult {
    #[cfg(target_os = "windows")]
    {
        let disk = match params.get("disk").map(|v| validate::validate_disk_number(v)) {
            Some(Ok(d)) => d,
            Some(Err(e)) => return fail_result(id, e, started),
            None => return fail_result(id, "Disk number is required.", started),
        };
        if let Some(reason) = safety_outcome(safety::disk_is_protected(disk)) {
            return fail_result(id, reason, started);
        }
        let size_gb = params.get("size_gb").and_then(|v| v.parse::<u64>().ok()).unwrap_or(0);
        let fs = params.get("filesystem").map(|v| v.as_str()).unwrap_or("NTFS");
        let label = params.get("label").map(|v| v.as_str()).unwrap_or("New Volume");
        if size_gb > 0 {
            if let Err(e) = safety::validate_fat32_size(fs, size_gb * 1024 * 1024 * 1024) {
                return fail_result(id, e, started);
            }
        }
        let d_s = disk.to_string();
        let bytes_s = (size_gb * 1024 * 1024 * 1024).to_string();
        let script = r#"
$d = [int]$env:PROBIQ_D
$sz = [uint64]$env:PROBIQ_BYTES
if ($sz -eq 0) {
  $p = New-Partition -DiskNumber $d -UseMaximumSize -AssignDriveLetter
} else {
  $p = New-Partition -DiskNumber $d -Size $sz -AssignDriveLetter
}
if ($env:PROBIQ_FS -eq 'FAT32' -and $p.Size -gt 34359738368) {
  throw "FAT32 rejected above 32 GiB."
}
Format-Volume -Partition $p -FileSystem $env:PROBIQ_FS -NewFileSystemLabel $env:PROBIQ_LBL -Confirm:$false | Out-Null
"Created $($p.DriveLetter): ($($p.Size) bytes) as $env:PROBIQ_FS"
"#;
        match run_ps_text(script, &[("PROBIQ_D", &d_s), ("PROBIQ_BYTES", &bytes_s), ("PROBIQ_FS", fs), ("PROBIQ_LBL", label)], 90) {
            Ok((true, out)) => make_result(id, "pass", format!("Created new {} partition on Disk {}", fs, disk), out.clone(), vec!["Result".into()], vec![vec![out.clone()]], out, None, started),
            Ok((false, err)) | Err(err) => fail_result(id, err, started),
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = params;
        na_result(id, "New-Partition requires Windows.", started)
    }
}

fn format_volume(id: &str, params: &HashMap<String, String>, started: Instant) -> ToolkitResult {
    #[cfg(target_os = "windows")]
    {
        let letter = match params.get("letter").map(|v| validate::validate_drive_letter(v)) {
            Some(Ok(l)) => l,
            Some(Err(e)) => return fail_result(id, e, started),
            None => return fail_result(id, "Drive letter is required.", started),
        };
        if let Some(reason) = safety_outcome(safety::volume_is_protected(&letter)) {
            return fail_result(id, reason, started);
        }
        let fs = params.get("filesystem").map(|v| v.as_str()).unwrap_or("exFAT");
        let label = params.get("label").map(|v| v.as_str()).unwrap_or("PROBIQ");
        let full = params.get("full").map(|v| v == "true").unwrap_or(false);

        let real_size = match query_partition_size_by_letter(&letter) {
            Ok(sz) => sz,
            Err(e) => return fail_result(id, e, started),
        };
        if let Err(e) = safety::validate_fat32_size(fs, real_size) {
            return fail_result(id, e, started);
        }
        let full_flag = if full { "true" } else { "false" };
        let script = r#"
$full = [System.Convert]::ToBoolean($env:PROBIQ_FULL)
Format-Volume -DriveLetter $env:PROBIQ_L -FileSystem $env:PROBIQ_FS -NewFileSystemLabel $env:PROBIQ_LBL -Full:$full -Confirm:$false -Force | Out-Null
"Formatted $env:PROBIQ_L:\ as $env:PROBIQ_FS ($env:PROBIQ_LBL)"
"#;
        match run_ps_text(script, &[("PROBIQ_L", &letter), ("PROBIQ_FS", fs), ("PROBIQ_LBL", label), ("PROBIQ_FULL", full_flag)], if full { 1800 } else { 120 }) {
            Ok((true, out)) => make_result(id, "pass", format!("Formatted {}:\\ as {}", letter, fs), out.clone(), vec!["Volume".into(), "FileSystem".into(), "Label".into()], vec![vec![format!("{}:\\", letter), fs.into(), label.into()]], out, None, started),
            Ok((false, err)) | Err(err) => fail_result(id, err, started),
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = params;
        na_result(id, "Format-Volume requires Windows.", started)
    }
}

fn delete_partition(id: &str, params: &HashMap<String, String>, started: Instant) -> ToolkitResult {
    #[cfg(target_os = "windows")]
    {
        let disk = match params.get("disk").map(|v| validate::validate_disk_number(v)) {
            Some(Ok(d)) => d,
            Some(Err(e)) => return fail_result(id, e, started),
            None => return fail_result(id, "Disk number is required.", started),
        };
        let part = match params.get("partition").map(|v| validate::validate_number(v, 1, 128)) {
            Some(Ok(p)) => p as u32,
            Some(Err(e)) => return fail_result(id, e, started),
            None => return fail_result(id, "Partition number is required.", started),
        };
        if let Some(reason) = safety_outcome(safety::partition_is_protected(disk, part)) {
            return fail_result(id, reason, started);
        }
        let d_s = disk.to_string();
        let p_s = part.to_string();
        match run_ps_text(
            "Remove-Partition -DiskNumber ([int]$env:PROBIQ_D) -PartitionNumber ([int]$env:PROBIQ_P) -Confirm:$false",
            &[("PROBIQ_D", &d_s), ("PROBIQ_P", &p_s)],
            30,
        ) {
            Ok((true, out)) => make_result(id, "pass", format!("Deleted Disk {} Partition {}", disk, part), "Space is now unallocated.", vec!["Disk".into(), "Partition".into()], vec![vec![d_s, p_s]], out, None, started),
            Ok((false, err)) | Err(err) => fail_result(id, err, started),
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = params;
        na_result(id, "Remove-Partition requires Windows.", started)
    }
}

fn wipe_disk(id: &str, params: &HashMap<String, String>, started: Instant) -> ToolkitResult {
    #[cfg(target_os = "windows")]
    {
        let disk = match params.get("disk").map(|v| validate::validate_disk_number(v)) {
            Some(Ok(d)) => d,
            Some(Err(e)) => return fail_result(id, e, started),
            None => return fail_result(id, "Disk number is required.", started),
        };
        if let Some(reason) = safety_outcome(safety::disk_is_protected(disk)) {
            return fail_result(id, reason, started);
        }
        let style = params.get("style").map(|v| v.as_str()).unwrap_or("GPT");
        let d_s = disk.to_string();
        let script = r#"
Clear-Disk -Number ([int]$env:PROBIQ_D) -RemoveData -RemoveOEM -Confirm:$false
Initialize-Disk -Number ([int]$env:PROBIQ_D) -PartitionStyle $env:PROBIQ_STYLE
"Wiped and initialized Disk $env:PROBIQ_D as $env:PROBIQ_STYLE"
"#;
        match run_ps_text(script, &[("PROBIQ_D", &d_s), ("PROBIQ_STYLE", style)], 90) {
            Ok((true, out)) => make_result(id, "pass", format!("Wiped Disk {} and initialized as {}", disk, style), out.clone(), vec!["Disk".into(), "Style".into()], vec![vec![d_s, style.into()]], out, None, started),
            Ok((false, err)) | Err(err) => fail_result(id, err, started),
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = params;
        na_result(id, "Clear-Disk requires Windows.", started)
    }
}

fn initialize_disk(id: &str, params: &HashMap<String, String>, started: Instant) -> ToolkitResult {
    #[cfg(target_os = "windows")]
    {
        let disk = match params.get("disk").map(|v| validate::validate_disk_number(v)) {
            Some(Ok(d)) => d,
            Some(Err(e)) => return fail_result(id, e, started),
            None => return fail_result(id, "Disk number is required.", started),
        };
        if let Some(reason) = safety_outcome(safety::disk_is_protected(disk)) {
            return fail_result(id, reason, started);
        }
        let style_now = match query_disk_style(disk) {
            Ok(s) => s,
            Err(e) => return fail_result(id, e, started),
        };
        if !style_now.eq_ignore_ascii_case("RAW") {
            return fail_result(
                id,
                format!("Blocked: Disk {} is already initialized as '{}' (only RAW disks may be initialized here).", disk, style_now),
                started,
            );
        }
        let style = params.get("style").map(|v| v.as_str()).unwrap_or("GPT");
        let d_s = disk.to_string();
        match run_ps_text(
            "Initialize-Disk -Number ([int]$env:PROBIQ_D) -PartitionStyle $env:PROBIQ_STYLE",
            &[("PROBIQ_D", &d_s), ("PROBIQ_STYLE", style)],
            30,
        ) {
            Ok((true, out)) => make_result(id, "pass", format!("Initialized RAW Disk {} as {}", disk, style), "Disk is ready for a new partition.", vec!["Disk".into(), "Style".into()], vec![vec![d_s, style.into()]], out, None, started),
            Ok((false, err)) | Err(err) => fail_result(id, err, started),
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = params;
        na_result(id, "Initialize-Disk requires Windows.", started)
    }
}

fn wipe_free_space(id: &str, params: &HashMap<String, String>, started: Instant) -> ToolkitResult {
    #[cfg(target_os = "windows")]
    {
        let letter = match params.get("letter").map(|v| validate::validate_drive_letter(v)) {
            Some(Ok(l)) => l,
            Some(Err(e)) => return fail_result(id, e, started),
            None => return fail_result(id, "Drive letter is required.", started),
        };
        let arg = format!("/w:{}:\\", letter);
        match run_cmd("cipher", &[&arg], &[], 3600) {
            Ok((true, _, out)) => make_result(id, "pass", format!("Overwrote free space on {}:\\", letter), "Completed cipher /w pass (existing files untouched).", vec!["Output".into()], vec![vec![out.clone()]], out, None, started),
            Ok((false, _, err)) | Err(err) => fail_result(id, err, started),
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = params;
        na_result(id, "cipher /w requires Windows.", started)
    }
}

#[cfg(test)]
mod tests {
    use super::{decode_gpt_role, safety_outcome};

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

    #[test]
    fn gpt_role_decoder_maps_protected_guids() {
        assert_eq!(decode_gpt_role("{c12a7328-f81f-11d2-ba4b-00a0c93ec93b}"), "EFI System");
        assert_eq!(decode_gpt_role("{de94bba4-06d1-4d40-a16a-bfd50179d6ac}"), "Recovery");
        assert_eq!(decode_gpt_role("e3c9e316-0b5c-4db8-817d-f92df00215ae"), "MSR");
    }
}
