use crate::capacity_verify::is_same_physical_disk;
use crate::toolkit::ps::run_ps_json;

pub const GPT_EFI_SYSTEM: &str = "c12a7328-f81f-11d2-ba4b-00a0c93ec93b";
pub const GPT_MICROSOFT_RESERVED: &str = "e3c9e316-0b5c-4db8-817d-f92df00215ae";
pub const GPT_WINDOWS_RECOVERY: &str = "de94bba4-06d1-4d40-a16a-bfd50179d6ac";
pub const FAT32_MAX_BYTES: u64 = 32 * 1024 * 1024 * 1024;

pub fn normalize_guid(guid: &str) -> String {
    guid.trim()
        .trim_start_matches('{')
        .trim_end_matches('}')
        .to_ascii_lowercase()
}

pub fn is_protected_gpt_type(guid: &str) -> bool {
    let norm = normalize_guid(guid);
    norm == GPT_EFI_SYSTEM || norm == GPT_MICROSOFT_RESERVED || norm == GPT_WINDOWS_RECOVERY
}

pub fn validate_fat32_size(filesystem: &str, size_bytes: u64) -> Result<(), String> {
    if filesystem.eq_ignore_ascii_case("FAT32") && size_bytes > FAT32_MAX_BYTES {
        let gib = size_bytes as f64 / (1024.0 * 1024.0 * 1024.0);
        return Err(format!(
            "FAT32 is rejected above 32 GiB on Windows (volume is {:.1} GiB). Choose exFAT or NTFS.",
            gib
        ));
    }
    Ok(())
}

pub fn check_partition_fields_protected(
    is_system: bool,
    is_boot: bool,
    is_active: bool,
    gpt_type: &str,
    drive_letter: Option<&str>,
    sys_letter: char,
    same_as_sys_disk: bool,
    bitlocker_locked: bool,
) -> Option<String> {
    if same_as_sys_disk {
        return Some("Blocked: disk contains the running OS/System drive.".to_string());
    }
    if is_system || is_boot || is_active {
        return Some("Blocked: system, boot, or active firmware partition cannot be altered.".to_string());
    }
    if is_protected_gpt_type(gpt_type) {
        return Some(format!(
            "Blocked: protected GPT partition type ({}) — EFI, MSR, and Recovery partitions are never erased.",
            gpt_type
        ));
    }
    if let Some(dl) = drive_letter {
        if let Some(ch) = dl.trim().chars().next() {
            if ch.eq_ignore_ascii_case(&sys_letter) {
                return Some(format!("Blocked: {}:\\ is the Windows system drive.", sys_letter));
            }
        }
    }
    if bitlocker_locked {
        return Some("Blocked: volume is BitLocker-locked. Unlock BitLocker before formatting or deleting.".to_string());
    }
    None
}

pub fn system_drive_letter() -> char {
    std::env::var("SystemDrive")
        .ok()
        .and_then(|s| s.chars().next())
        .filter(|c| c.is_ascii_alphabetic())
        .unwrap_or('C')
        .to_ascii_uppercase()
}

pub fn system_disk_number() -> Option<u32> {
    #[cfg(target_os = "windows")]
    {
        crate::capacity_verify::windows_disk_number_for_drive(system_drive_letter())
    }
    #[cfg(not(target_os = "windows"))]
    {
        None
    }
}

pub fn disk_is_protected(disk_number: u32) -> Result<Option<String>, String> {
    let sys_disk = system_disk_number();
    if is_same_physical_disk(Some(disk_number), sys_disk) {
        return Ok(Some(format!(
            "Blocked: Disk {} holds the running OS ({}:\\). Destructive operations on the system physical disk are always blocked.",
            disk_number,
            system_drive_letter()
        )));
    }
    #[cfg(target_os = "windows")]
    {
        let disk_str = disk_number.to_string();
        let script = r#"
$d = Get-Disk -Number ([int]$env:PROBIQ_P_DISK) -ErrorAction SilentlyContinue
if ($null -eq $d) { [pscustomobject]@{ Missing = $true } } else {
  [pscustomobject]@{ Missing = $false; IsBoot = [bool]$d.IsBoot; IsSystem = [bool]$d.IsSystem; FriendlyName = $d.FriendlyName }
}
"#;
        let val = run_ps_json(script, &[("PROBIQ_P_DISK", &disk_str)], 8)?;
        if let Some(obj) = val.as_array().and_then(|a| a.first()) {
            if obj.get("Missing").and_then(|v| v.as_bool()).unwrap_or(false) {
                return Err(format!("Disk {} was not found.", disk_number));
            }
            let is_boot = obj.get("IsBoot").and_then(|v| v.as_bool()).unwrap_or(false);
            let is_sys = obj.get("IsSystem").and_then(|v| v.as_bool()).unwrap_or(false);
            if is_boot || is_sys {
                return Ok(Some(format!(
                    "Blocked: Disk {} is marked IsBoot={} / IsSystem={}.",
                    disk_number, is_boot, is_sys
                )));
            }
        }
    }
    Ok(None)
}

pub fn partition_is_protected(disk_number: u32, partition_number: u32) -> Result<Option<String>, String> {
    if let Some(reason) = disk_is_protected(disk_number)? {
        return Ok(Some(reason));
    }
    #[cfg(target_os = "windows")]
    {
        let d_str = disk_number.to_string();
        let p_str = partition_number.to_string();
        let script = r#"
$p = Get-Partition -DiskNumber ([int]$env:PROBIQ_P_DISK) -PartitionNumber ([int]$env:PROBIQ_P_PART) -ErrorAction SilentlyContinue
if ($null -eq $p) { [pscustomobject]@{ Missing = $true } } else {
  $locked = $false
  if ($p.DriveLetter) {
    $bl = Get-BitLockerVolume -MountPoint ($p.DriveLetter + ':') -ErrorAction SilentlyContinue
    if ($bl -and $bl.LockStatus -eq 'Locked') { $locked = $true }
  }
  [pscustomobject]@{
    Missing = $false
    IsSystem = [bool]$p.IsSystem
    IsBoot = [bool]$p.IsBoot
    IsActive = [bool]$p.IsActive
    GptType = [string]$p.GptType
    DriveLetter = [string]$p.DriveLetter
    BitLockerLocked = $locked
  }
}
"#;
        let val = run_ps_json(
            script,
            &[("PROBIQ_P_DISK", &d_str), ("PROBIQ_P_PART", &p_str)],
            8,
        )?;
        if let Some(obj) = val.as_array().and_then(|a| a.first()) {
            if obj.get("Missing").and_then(|v| v.as_bool()).unwrap_or(false) {
                return Err(format!(
                    "Partition {} on Disk {} was not found.",
                    partition_number, disk_number
                ));
            }
            let is_sys = obj.get("IsSystem").and_then(|v| v.as_bool()).unwrap_or(false);
            let is_boot = obj.get("IsBoot").and_then(|v| v.as_bool()).unwrap_or(false);
            let is_active = obj.get("IsActive").and_then(|v| v.as_bool()).unwrap_or(false);
            let gpt = obj.get("GptType").and_then(|v| v.as_str()).unwrap_or("");
            let dl = obj.get("DriveLetter").and_then(|v| v.as_str()).filter(|s| !s.is_empty());
            let locked = obj
                .get("BitLockerLocked")
                .and_then(|v| v.as_bool())
                .unwrap_or(false);
            return Ok(check_partition_fields_protected(
                is_sys,
                is_boot,
                is_active,
                gpt,
                dl,
                system_drive_letter(),
                false,
                locked,
            ));
        }
    }
    Ok(None)
}

pub fn volume_is_protected(letter: &str) -> Result<Option<String>, String> {
    let ch = letter
        .trim()
        .chars()
        .next()
        .filter(|c| c.is_ascii_alphabetic())
        .ok_or_else(|| "Invalid drive letter.".to_string())?
        .to_ascii_uppercase();

    if ch == system_drive_letter() {
        return Ok(Some(format!("Blocked: {}:\\ is the Windows system volume.", ch)));
    }
    #[cfg(target_os = "windows")]
    {
        if let Some(disk_num) = crate::capacity_verify::windows_disk_number_for_drive(ch) {
            if let Some(reason) = disk_is_protected(disk_num)? {
                return Ok(Some(reason));
            }
        }
        let l_str = ch.to_string();
        let script = r#"
$l = $env:PROBIQ_P_LETTER
$p = Get-Partition -DriveLetter $l -ErrorAction SilentlyContinue
$bl = Get-BitLockerVolume -MountPoint ($l + ':') -ErrorAction SilentlyContinue
$locked = ($bl -and $bl.LockStatus -eq 'Locked')
if ($null -eq $p) {
  [pscustomobject]@{ Missing = $true; BitLockerLocked = $locked }
} else {
  [pscustomobject]@{
    Missing = $false
    IsSystem = [bool]$p.IsSystem
    IsBoot = [bool]$p.IsBoot
    IsActive = [bool]$p.IsActive
    GptType = [string]$p.GptType
    DriveLetter = [string]$p.DriveLetter
    BitLockerLocked = $locked
  }
}
"#;
        let val = run_ps_json(script, &[("PROBIQ_P_LETTER", &l_str)], 8)?;
        if let Some(obj) = val.as_array().and_then(|a| a.first()) {
            let is_sys = obj.get("IsSystem").and_then(|v| v.as_bool()).unwrap_or(false);
            let is_boot = obj.get("IsBoot").and_then(|v| v.as_bool()).unwrap_or(false);
            let is_active = obj.get("IsActive").and_then(|v| v.as_bool()).unwrap_or(false);
            let gpt = obj.get("GptType").and_then(|v| v.as_str()).unwrap_or("");
            let locked = obj
                .get("BitLockerLocked")
                .and_then(|v| v.as_bool())
                .unwrap_or(false);
            let dl = l_str.as_str();
            return Ok(check_partition_fields_protected(
                is_sys,
                is_boot,
                is_active,
                gpt,
                Some(dl),
                system_drive_letter(),
                false,
                locked,
            ));
        }
    }
    Ok(None)
}
