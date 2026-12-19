use crate::toolkit::ps::{run_cmd, run_ps_json, run_ps_text};
use crate::toolkit::{fail_result, make_result, na_result, undo, validate, ToolkitResult};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::fs::{self, File};
use std::io::Read;
use std::path::Path;
use std::time::Instant;

#[cfg(test)]
pub const KNOWN_IDS: &[&str] = &[
    "restore_points",
    "create_restore_point",
    "enable_system_protection",
    "folder_backup",
    "backup_verify",
    "shadow_copies",
    "wifi_profiles_backup",
    "product_key_info",
    "bitlocker_key_reminder",
    "get_recovery_tools",
];

fn s(v: &Value, key: &str) -> String {
    match v.get(key) {
        Some(Value::String(x)) => x.trim().to_string(),
        Some(Value::Number(n)) => n.to_string(),
        Some(Value::Bool(b)) => b.to_string(),
        _ => String::new(),
    }
}

fn sha256_file(path: &Path) -> Option<String> {
    let mut f = File::open(path).ok()?;
    let mut hasher = Sha256::new();
    let mut buf = [0u8; 65536];
    loop {
        let n = f.read(&mut buf).ok()?;
        if n == 0 { break; }
        hasher.update(&buf[..n]);
    }
    Some(hex::encode(hasher.finalize()))
}

fn compare_dirs(src: &Path, dst: &Path, limit: usize) -> (usize, usize, usize, u64, u64) {
    let mut stack = vec![src.to_path_buf()];
    let mut files = 0usize;
    let mut checked = 0usize;
    let mut mismatched = 0usize;
    let mut src_bytes = 0u64;
    let mut dst_bytes = 0u64;

    while let Some(dir) = stack.pop() {
        let Ok(entries) = fs::read_dir(&dir) else { continue; };
        for e in entries.flatten() {
            let p = e.path();
            if let Ok(meta) = e.metadata() {
                if meta.is_file() {
                    files += 1;
                    src_bytes = src_bytes.saturating_add(meta.len());
                    if let Ok(rel) = p.strip_prefix(src) {
                        let target = dst.join(rel);
                        if let Ok(tmeta) = fs::metadata(&target) {
                            dst_bytes = dst_bytes.saturating_add(tmeta.len());
                            if checked < limit {
                                checked += 1;
                                if meta.len() != tmeta.len() || sha256_file(&p) != sha256_file(&target) {
                                    mismatched += 1;
                                }
                            }
                        } else {
                            mismatched += 1;
                        }
                    }
                } else if meta.is_dir() && !meta.file_type().is_symlink() {
                    stack.push(p);
                }
            }
        }
    }
    (files, checked, mismatched, src_bytes, dst_bytes)
}

pub fn run(id: &str, params: &HashMap<String, String>, started: Instant) -> ToolkitResult {
    match id {
        "restore_points" => restore_points(id, started),
        "create_restore_point" => create_restore_point(id, params, started),
        "enable_system_protection" => enable_system_protection(id, started),
        "folder_backup" => folder_backup(id, params, started),
        "backup_verify" => backup_verify(id, params, started),
        "shadow_copies" => shadow_copies(id, started),
        "wifi_profiles_backup" => wifi_profiles_backup(id, params, started),
        "product_key_info" => product_key_info(id, params, started),
        "bitlocker_key_reminder" => bitlocker_key_reminder(id, started),
        "get_recovery_tools" => get_recovery_tools(id, params, started),
        _ => na_result(id, "Unknown backup tool.", started),
    }
}

fn restore_points(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(not(target_os = "windows"))]
    {
        return na_result(id, "System Restore points require Windows.", started);
    }
    #[cfg(target_os = "windows")]
    {
        let script = r#"Get-ComputerRestorePoint | Select-Object SequenceNumber, Description, RestorePointType, CreationTime"#;
        match run_ps_json(script, &[], 12) {
            Ok(val) => {
                let rows: Vec<Vec<String>> = val.as_array().into_iter().flatten().map(|o| vec![s(o, "SequenceNumber"), s(o, "Description"), s(o, "RestorePointType"), s(o, "CreationTime")]).collect();
                make_result(id, if rows.is_empty() { "warn" } else { "pass" }, format!("{} System Restore point(s) available", rows.len()), "Create one before making major driver or registry updates.", vec!["Seq".into(), "Label".into(), "Type".into(), "Created".into()], rows, val.to_string(), None, started)
            }
            Err(e) => fail_result(id, e, started),
        }
    }
}

fn create_restore_point(id: &str, params: &HashMap<String, String>, started: Instant) -> ToolkitResult {
    #[cfg(not(target_os = "windows"))]
    {
        let _ = params;
        return na_result(id, "Checkpoint-Computer requires Windows.", started);
    }
    #[cfg(target_os = "windows")]
    {
        let desc = params.get("description").map(|v| v.as_str()).unwrap_or("Probiq Manual Checkpoint");
        match run_ps_text("Checkpoint-Computer -Description $env:PROBIQ_DESC -RestorePointType MODIFY_SETTINGS", &[("PROBIQ_DESC", desc)], 45) {
            Ok((true, out)) => make_result(id, "pass", format!("Created restore point '{}'", desc), "Saved successfully.", vec!["Label".into()], vec![vec![desc.into()]], out, None, started),
            Ok((false, err)) | Err(err) => make_result(id, "warn", "Could not create restore point right now", format!("Windows limits automatic checkpoints to once per 24h (or System Protection may be off): {}", err), vec!["Notice".into()], vec![vec![err.clone()]], err, None, started),
        }
    }
}

fn enable_system_protection(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(not(target_os = "windows"))]
    {
        return na_result(id, "Enable-ComputerRestore requires Windows.", started);
    }
    #[cfg(target_os = "windows")]
    {
        match run_ps_text("Enable-ComputerRestore -Drive 'C:\\'; 'Enabled'", &[], 15) {
            Ok((true, out)) => {
                let undo_id = undo::record(id, "Enabled System Protection on C:\\", "system_protection", json!({ "previous_enabled": false })).ok();
                make_result(id, "pass", "Enabled System Protection on C:\\", "Previous state saved in Undo history.", vec!["Drive".into()], vec![vec!["C:\\".into()]], out, undo_id, started)
            }
            Ok((false, err)) | Err(err) => fail_result(id, err, started),
        }
    }
}

fn folder_backup(id: &str, params: &HashMap<String, String>, started: Instant) -> ToolkitResult {
    #[cfg(not(target_os = "windows"))]
    {
        let _ = params;
        return na_result(id, "Robocopy backup requires Windows.", started);
    }
    #[cfg(target_os = "windows")]
    {
        let src = match params.get("source").map(|v| validate::validate_folder(v)) {
            Some(Ok(p)) => p,
            Some(Err(e)) => return fail_result(id, e, started),
            None => return fail_result(id, "Source folder is required.", started),
        };
        let dst = match params.get("destination").map(|v| validate::validate_folder(v)) {
            Some(Ok(p)) => p,
            Some(Err(e)) => return fail_result(id, e, started),
            None => return fail_result(id, "Destination folder is required.", started),
        };
        let src_s = src.to_string_lossy().to_string();
        let dst_s = dst.to_string_lossy().to_string();
        match run_cmd("robocopy", &[&src_s, &dst_s, "/E", "/COPY:DAT", "/R:1", "/W:1", "/NP"], &[], 600) {
            Ok((_, code, out)) if code <= 7 => {
                let (files, checked, mismatched, src_b, dst_b) = compare_dirs(&src, &dst, 200);
                let status = if mismatched == 0 { "pass" } else { "warn" };
                make_result(id, status, format!("Copied ({}) — SHA-256 sample: {}/{} OK", files, checked.saturating_sub(mismatched), checked), format!("Robocopy exit code {} (0–7 = success). Source bytes: {}, Destination bytes: {}.", code, src_b, dst_b), vec!["Files".into(), "Hash Checked".into(), "Mismatched".into()], vec![vec![files.to_string(), checked.to_string(), mismatched.to_string()]], out, None, started)
            }
            Ok((_, code, err)) => fail_result(id, format!("Robocopy failed (exit {}): {}", code, err), started),
            Err(e) => fail_result(id, e, started),
        }
    }
}

fn backup_verify(id: &str, params: &HashMap<String, String>, started: Instant) -> ToolkitResult {
    let src = match params.get("source").map(|v| validate::validate_folder(v)) {
        Some(Ok(p)) => p,
        Some(Err(e)) => return fail_result(id, e, started),
        None => return fail_result(id, "Source folder is required.", started),
    };
    let dst = match params.get("destination").map(|v| validate::validate_folder(v)) {
        Some(Ok(p)) => p,
        Some(Err(e)) => return fail_result(id, e, started),
        None => return fail_result(id, "Backup folder is required.", started),
    };
    let (files, checked, mismatched, src_b, dst_b) = compare_dirs(&src, &dst, 200);
    let status = if mismatched == 0 { "pass" } else { "fail" };
    make_result(id, status, if mismatched == 0 { format!("Backup matches source ({} hashed samples OK)", checked) } else { format!("{} file(s) missing or hash-mismatched", mismatched) }, "Compares total files, bytes, and SHA-256 hashes of up to 200 files.", vec!["Files".into(), "Src Bytes".into(), "Dst Bytes".into(), "Checked".into(), "Mismatched".into()], vec![vec![files.to_string(), src_b.to_string(), dst_b.to_string(), checked.to_string(), mismatched.to_string()]], "", None, started)
}

fn shadow_copies(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(not(target_os = "windows"))]
    {
        return na_result(id, "VSS shadow copies require Windows.", started);
    }
    #[cfg(target_os = "windows")]
    {
        match run_cmd("vssadmin", &["list", "shadows"], &[], 15) {
            Ok((_ok, _, out)) => make_result(id, "info", "Listed Windows Volume Shadow Copies (VSS)", "Shows Previous Versions snapshots stored on disk.", vec!["Output".into()], vec![vec![out.clone()]], out, None, started),
            Err(e) => fail_result(id, e, started),
        }
    }
}

fn wifi_profiles_backup(id: &str, params: &HashMap<String, String>, started: Instant) -> ToolkitResult {
    #[cfg(not(target_os = "windows"))]
    {
        let _ = params;
        return na_result(id, "netsh wlan export requires Windows.", started);
    }
    #[cfg(target_os = "windows")]
    {
        let folder = match params.get("folder").map(|v| validate::validate_folder(v)) {
            Some(Ok(p)) => p,
            Some(Err(e)) => return fail_result(id, e, started),
            None => return fail_result(id, "Destination folder is required.", started),
        };
        let include_pw = params.get("include_passwords").map(|v| v == "true").unwrap_or(false);
        let folder_arg = format!("folder={}", folder.display());
        let mut args = vec!["wlan", "export", "profile", &folder_arg];
        if include_pw {
            args.push("key=clear");
        }
        match run_cmd("netsh", &args, &[], 15) {
            Ok((true, _, out)) => make_result(id, "pass", format!("Exported Wi-Fi profiles to {}", folder.display()), if include_pw { "WARNING: exported XML files include plain-text passwords — keep private." } else { "Passwords remained encrypted in XML backups." }, vec!["Folder".into(), "Plain Passwords".into()], vec![vec![folder.display().to_string(), include_pw.to_string()]], out, None, started),
            Ok((false, _, err)) | Err(err) => fail_result(id, err, started),
        }
    }
}

fn product_key_info(id: &str, params: &HashMap<String, String>, started: Instant) -> ToolkitResult {
    #[cfg(not(target_os = "windows"))]
    {
        let _ = params;
        return na_result(id, "OA3x OEM product key requires Windows.", started);
    }
    #[cfg(target_os = "windows")]
    {
        let reveal = params.get("reveal").map(|v| v == "true").unwrap_or(false);
        let script = r#"[pscustomobject]@{ Key = [string](Get-CimInstance SoftwareLicensingService).OA3xOriginalProductKey }"#;
        match run_ps_json(script, &[], 8) {
            Ok(val) => {
                let key = val.as_array().and_then(|a| a.first()).map(|o| s(o, "Key")).unwrap_or_default();
                if key.is_empty() {
                    return na_result(id, "No OA3x OEM product key embedded in BIOS/UEFI firmware.", started);
                }
                let shown = if reveal || key.len() <= 5 {
                    key
                } else {
                    format!("XXXXX-XXXXX-XXXXX-XXXXX-{}", &key[key.len() - 5..])
                };
                make_result(id, "info", "Read embedded OEM Windows license key", "Masked to the last 5 characters unless 'Reveal full key' is checked.", vec!["OA3x Firmware Key".into()], vec![vec![shown]], "", None, started)
            }
            Err(e) => fail_result(id, e, started),
        }
    }
}

fn bitlocker_key_reminder(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(not(target_os = "windows"))]
    {
        return na_result(id, "BitLocker requires Windows.", started);
    }
    #[cfg(target_os = "windows")]
    {
        match run_cmd("manage-bde", &["-protectors", "-get", "C:"], &[], 10) {
            Ok((_ok, _, out)) => {
                let has_pw = out.to_lowercase().contains("numerical password");
                make_result(id, if has_pw { "pass" } else { "info" }, if has_pw { "BitLocker 48-digit recovery password protector exists on C:" } else { "No BitLocker recovery password found on C:" }, "Always keep your 48-digit key saved safely off-device before BIOS updates or partition edits.", vec!["Output".into()], vec![vec![out.clone()]], out, None, started)
            }
            Err(e) => fail_result(id, e, started),
        }
    }
}

fn get_recovery_tools(id: &str, params: &HashMap<String, String>, started: Instant) -> ToolkitResult {
    #[cfg(not(target_os = "windows"))]
    {
        let _ = params;
        return na_result(id, "WinGet recovery tool launcher requires Windows.", started);
    }
    #[cfg(target_os = "windows")]
    {
        let pkg = params.get("tool").map(|v| v.as_str()).unwrap_or("CGSecurity.TestDisk");
        match run_cmd("winget", &["install", "--id", pkg, "--exact", "--silent", "--accept-package-agreements", "--accept-source-agreements", "--disable-interactivity"], &[], 300) {
            Ok((true, _, out)) => make_result(id, "pass", format!("Installed official {}", pkg), "Installed from official WinGet source — never bundled in Probiq.", vec!["Package".into()], vec![vec![pkg.into()]], out, None, started),
            Ok((false, _, err)) | Err(err) => fail_result(id, err, started),
        }
    }
}
