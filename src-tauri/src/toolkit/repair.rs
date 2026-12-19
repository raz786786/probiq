use crate::toolkit::ps::{run_cmd, run_ps_json, run_ps_text};
use crate::toolkit::{fail_result, make_result, na_result, undo, ToolkitResult};
use chrono::Utc;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::fs;
use std::path::Path;
use std::time::Instant;

#[cfg(test)]
pub const KNOWN_IDS: &[&str] = &[
    "sfc_scannow",
    "dism_checkhealth",
    "dism_scanhealth",
    "dism_restorehealth",
    "chkdsk_online_scan",
    "chkdsk_schedule_fix",
    "windows_update_reset",
    "explorer_restart",
    "icon_cache_rebuild",
    "print_spooler_reset",
    "time_sync_fix",
    "store_reset",
    "event_errors_24h",
    "reliability_history",
    "minidump_list",
    "bugcheck_explainer",
];

fn s(v: &Value, key: &str) -> String {
    match v.get(key) {
        Some(Value::String(x)) => x.trim().to_string(),
        Some(Value::Number(n)) => n.to_string(),
        Some(Value::Bool(b)) => b.to_string(),
        _ => String::new(),
    }
}

pub const BUGCHECK_TABLE: &[(&str, &str, &str)] = &[
    ("0x0000000A", "IRQL_NOT_LESS_OR_EQUAL", "Driver accessed invalid memory at elevated interrupt level — check GPU/Wi-Fi drivers or RAM."),
    ("0x0000001A", "MEMORY_MANAGEMENT", "Severe memory management error — run RAM pattern check or MemTest86+."),
    ("0x0000001E", "KMODE_EXCEPTION_NOT_HANDLED", "Kernel-mode driver threw an unhandled exception."),
    ("0x00000024", "NTFS_FILE_SYSTEM", "NTFS driver fault — scan storage SMART health and run CHKDSK."),
    ("0x0000002E", "DATA_BUS_ERROR", "Hardware parity/bus error — often faulty RAM or L2 cache."),
    ("0x0000003B", "SYSTEM_SERVICE_EXCEPTION", "Exception in privileged service/driver — check recent GPU or security drivers."),
    ("0x0000004E", "PFN_LIST_CORRUPT", "Page Frame Number list corrupted — suspect failing RAM or buggy storage driver."),
    ("0x00000050", "PAGE_FAULT_IN_NONPAGED_AREA", "Invalid memory reference — often RAM fault, antivirus driver, or NTFS corruption."),
    ("0x0000007A", "KERNEL_DATA_INPAGE_ERROR", "Could not read kernel page from disk — suspect failing SSD/HDD, loose cable, or I/O reset."),
    ("0x0000007B", "INACCESSIBLE_BOOT_DEVICE", "Windows lost access to boot drive — check BIOS RAID/AHCI mode or dead SSD."),
    ("0x0000007E", "SYSTEM_THREAD_EXCEPTION_NOT_HANDLED", "System thread crashed — check graphics/network driver updates."),
    ("0x0000007F", "UNEXPECTED_KERNEL_MODE_TRAP", "CPU trap (often double fault / overflow) — check RAM stability & overheating."),
    ("0x0000009F", "DRIVER_POWER_STATE_FAILURE", "Driver stuck during sleep/wake/shutdown — classic laptop GPU, Thunderbolt, or Wi-Fi power bug."),
    ("0x000000A0", "INTERNAL_POWER_ERROR", "Power/hibernation file error — check hiberfil.sys free space and disk health."),
    ("0x000000B8", "ATTEMPTED_SWITCH_FROM_DPC", "Buggy driver attempted illegal thread wait inside DPC routine."),
    ("0x000000BE", "ATTEMPTED_WRITE_TO_READONLY_MEMORY", "Driver tried writing read-only kernel memory."),
    ("0x000000C2", "BAD_POOL_CALLER", "Kernel driver passed corrupt memory pool pointer."),
    ("0x000000C4", "DRIVER_VERIFIER_DETECTED_VIOLATION", "Driver Verifier caught a bad third-party driver."),
    ("0x000000C5", "DRIVER_CORRUPTED_EXPOOL", "Corrupted kernel memory pool — check recently installed drivers."),
    ("0x000000D1", "DRIVER_IRQL_NOT_LESS_OR_EQUAL", "Driver touched pageable memory at high IRQL — commonly Wi-Fi, audio, or mouse driver."),
    ("0x000000EF", "CRITICAL_PROCESS_DIED", "Essential Windows process terminated — run SFC/DISM and check SSD health."),
    ("0x000000F4", "CRITICAL_OBJECT_TERMINATION", "System process/thread died — often failing OS SSD disconnecting briefly."),
    ("0x000000FE", "BUGCODE_USB_DRIVER", "USB host controller or attached hub driver fault."),
    ("0x00000101", "CLOCK_WATCHDOG_TIMEOUT", "A CPU core stopped responding — overheating, unstable undervolt, or faulty CPU."),
    ("0x00000109", "CRITICAL_STRUCTURE_CORRUPTION", "Kernel code/data structure modified — bad RAM or rootkit/driver corruption."),
    ("0x0000010E", "VIDEO_MEMORY_MANAGEMENT_INTERNAL", "GPU video memory manager fault — update/clean-install GPU driver or test VRAM."),
    ("0x00000116", "VIDEO_TDR_FAILURE", "GPU hung and failed to reset in time — GPU overheating, dying chip, or driver crash."),
    ("0x00000117", "VIDEO_TDR_TIMEOUT_DETECTED", "GPU stopped responding to display driver."),
    ("0x00000119", "VIDEO_SCHEDULER_INTERNAL_ERROR", "GPU scheduler violation — clean-install GPU driver."),
    ("0x00000124", "WHEA_UNCORRECTABLE_ERROR", "Hardware-reported fatal error (CPU/RAM/NVMe/PCIe) — serious hardware fault warning."),
    ("0x0000012B", "FAULTY_HARDWARE_CORRUPTED_PAGE", "RAM single-bit flip detected during page decompression — strong bad RAM indicator."),
    ("0x00000133", "DPC_WATCHDOG_VIOLATION", "Driver blocked CPU too long — often NVMe firmware, Wi-Fi, or GPU driver."),
    ("0x00000139", "KERNEL_SECURITY_CHECK_FAILURE", "Kernel data corruption detected — check RAM and third-party drivers."),
    ("0x0000013A", "KERNEL_MODE_HEAP_CORRUPTION", "Corrupted kernel heap memory — buggy driver or failing RAM."),
    ("0x00000141", "VIDEO_ENGINE_TIMEOUT_DETECTED", "GPU engine stopped responding (TDR live dump)."),
    ("0x0000014F", "PDC_WATCHDOG_TIMEOUT", "Power Dependency Coordinator stalled during Modern Standby wake."),
    ("0x00000154", "UNEXPECTED_STORE_EXCEPTION", "Storage compression/store exception — classic NVMe SSD disconnect or fault."),
    ("0x00000162", "WIN32K_CRITICAL_FAILURE", "Windows graphics subsystem critical error."),
    ("0x00000187", "VIDEO_DWMINIT_TIMEOUT_FALLBACK_BDD", "Display manager failed to start on GPU."),
    ("0x0000019C", "WIN32K_POWER_WATCHDOG_TIMEOUT", "Display driver stalled waking monitor from sleep."),
    ("0x000001CA", "SYNTHETIC_WATCHDOG_TIMEOUT", "System-wide hang watchdog expired."),
    ("0xC000021A", "WINLOGON_FATAL_ERROR", "Winlogon/CSRSS crashed — corrupt OS files or update rollback required."),
    ("0xC0000221", "STATUS_IMAGE_CHECKSUM_MISMATCH", "System file/driver failed checksum — check RAM and SSD integrity."),
    ("0x000000EA", "THREAD_STUCK_IN_DEVICE_DRIVER", "GPU driver thread spun indefinitely — GPU driver or hardware fault."),
];

pub fn lookup_bugcheck(query: &str) -> Option<(&'static str, &'static str, &'static str)> {
    let q = query.trim().to_ascii_uppercase();
    if q.is_empty() {
        return None;
    }
    let normalized = if let Some(rest) = q.strip_prefix("0X") {
        let padded = format!("{:0>8}", rest);
        format!("0X{}", padded)
    } else {
        q.clone()
    };
    BUGCHECK_TABLE.iter().copied().find(|(code, name, _)| {
        code.to_ascii_uppercase() == normalized
            || code.to_ascii_uppercase().contains(&q)
            || name.to_ascii_uppercase().contains(&q)
    })
}

pub fn parse_sfc_output(out: &str) -> (&'static str, &'static str) {
    let low = out.to_lowercase();
    if low.contains("did not find any integrity violations") {
        ("pass", "No Windows system file corruption found.")
    } else if low.contains("found corrupt files and successfully repaired") {
        ("pass", "Corrupt Windows files were found and successfully repaired.")
    } else if low.contains("unable to fix") {
        ("fail", "Corrupt files were found, but SFC could not repair all of them. Run DISM RestoreHealth next.")
    } else {
        ("info", "SFC finished — inspect raw output for exact Windows status.")
    }
}

pub fn run(id: &str, params: &HashMap<String, String>, started: Instant) -> ToolkitResult {
    match id {
        "sfc_scannow" => sfc_scannow(id, started),
        "dism_checkhealth" => dism_cmd(id, "/CheckHealth", 30, started),
        "dism_scanhealth" => dism_cmd(id, "/ScanHealth", 360, started),
        "dism_restorehealth" => dism_cmd(id, "/RestoreHealth", 1800, started),
        "chkdsk_online_scan" => chkdsk_online_scan(id, started),
        "chkdsk_schedule_fix" => chkdsk_schedule_fix(id, started),
        "windows_update_reset" => windows_update_reset(id, started),
        "explorer_restart" => explorer_restart(id, started),
        "icon_cache_rebuild" => icon_cache_rebuild(id, started),
        "print_spooler_reset" => print_spooler_reset(id, started),
        "time_sync_fix" => time_sync_fix(id, started),
        "store_reset" => store_reset(id, started),
        "event_errors_24h" => event_errors_24h(id, started),
        "reliability_history" => reliability_history(id, started),
        "minidump_list" => minidump_list(id, started),
        "bugcheck_explainer" => bugcheck_explainer(id, params, started),
        _ => na_result(id, "Unknown repair tool.", started),
    }
}

fn sfc_scannow(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(target_os = "windows")]
    {
        match run_cmd("sfc", &["/scannow"], &[], 480) {
            Ok((_ok, _, out)) => {
                let (status, summary) = parse_sfc_output(&out);
                make_result(id, status, summary, "Parsed directly from Windows System File Checker output.", vec!["Status".into()], vec![vec![summary.into()]], out, None, started)
            }
            Err(e) => fail_result(id, e, started),
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        na_result(id, "SFC requires Windows.", started)
    }
}

fn dism_cmd(id: &str, arg: &str, timeout: u64, started: Instant) -> ToolkitResult {
    #[cfg(target_os = "windows")]
    {
        match run_cmd("DISM", &["/Online", "/Cleanup-Image", arg], &[], timeout) {
            Ok((ok, _, out)) => make_result(id, if ok { "pass" } else { "warn" }, format!("DISM {} finished", arg), out.lines().take(3).collect::<Vec<_>>().join(" "), vec!["Output".into()], vec![vec![out.clone()]], out, None, started),
            Err(e) => fail_result(id, e, started),
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (arg, timeout);
        na_result(id, "DISM requires Windows.", started)
    }
}

fn chkdsk_online_scan(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(target_os = "windows")]
    {
        match run_cmd("chkdsk", &["C:", "/scan"], &[], 300) {
            Ok((ok, _, out)) => {
                let clean = out.to_lowercase().contains("found no problems");
                let status = if clean { "pass" } else if ok { "warn" } else { "fail" };
                make_result(id, status, if clean { "C: NTFS scan found no problems" } else { "C: scan reported warnings — inspect output" }, "Online NTFS check completed without reboot.", vec!["Result".into()], vec![vec![out.lines().last().unwrap_or("Done").to_string()]], out, None, started)
            }
            Err(e) => fail_result(id, e, started),
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        na_result(id, "CHKDSK requires Windows.", started)
    }
}

fn chkdsk_schedule_fix(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(target_os = "windows")]
    {
        match run_ps_text("'Y' | chkdsk C: /f", &[], 20) {
            Ok((_ok, out)) => make_result(id, "info", "Scheduled C: repair for next restart", "Reboot Windows when ready so CHKDSK can repair locked system structures.", vec!["Output".into()], vec![vec![out.clone()]], out, None, started),
            Err(e) => fail_result(id, e, started),
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        na_result(id, "CHKDSK requires Windows.", started)
    }
}

fn windows_update_reset(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(target_os = "windows")]
    {
        let ts = Utc::now().format("%Y%m%d%H%M%S").to_string();
        let script = r#"
Stop-Service -Name wuauserv, bits, cryptsvc, msiserver -Force -ErrorAction SilentlyContinue
$moves = @()
foreach ($orig in @('C:\Windows\SoftwareDistribution', 'C:\Windows\System32\catroot2')) {
  if (Test-Path -LiteralPath $orig) {
    $bak = "$orig.probiq-bak-$env:PROBIQ_TS"
    Rename-Item -LiteralPath $orig -NewName (Split-Path $bak -Leaf) -ErrorAction Stop
    $moves += [pscustomobject]@{ orig = $orig; bak = $bak }
  }
}
Start-Service -Name cryptsvc, bits, wuauserv -ErrorAction SilentlyContinue
$moves
"#;
        match run_ps_json(script, &[("PROBIQ_TS", &ts)], 45) {
            Ok(val) => {
                let undo_id = undo::record(
                    id,
                    "Renamed Windows Update cache folders (SoftwareDistribution / catroot2)",
                    "rename_folder",
                    json!({ "moves": val }),
                )
                .ok();
                make_result(id, "pass", "Reset Windows Update cache cleanly", "Renamed caches to .probiq-bak-* (recorded in Undo history) and restarted update services.", vec!["Backup suffix".into()], vec![vec![format!(".probiq-bak-{}", ts)]], val.to_string(), undo_id, started)
            }
            Err(e) => fail_result(id, e, started),
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        na_result(id, "Windows Update reset requires Windows.", started)
    }
}

fn explorer_restart(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(target_os = "windows")]
    {
        match run_ps_text("Stop-Process -Name explorer -Force -ErrorAction SilentlyContinue; Start-Sleep -Milliseconds 600; Start-Process explorer.exe; 'Explorer restarted'", &[], 15) {
            Ok((true, out)) => make_result(id, "pass", "File Explorer & taskbar restarted", out.clone(), vec!["Result".into()], vec![vec![out.clone()]], out, None, started),
            Ok((false, err)) | Err(err) => fail_result(id, err, started),
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        na_result(id, "Explorer restart requires Windows.", started)
    }
}

fn icon_cache_rebuild(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(target_os = "windows")]
    {
        let script = r#"
Stop-Process -Name explorer -Force -ErrorAction SilentlyContinue
Start-Sleep -Milliseconds 500
Remove-Item "$env:LOCALAPPDATA\IconCache.db" -Force -ErrorAction SilentlyContinue
Remove-Item "$env:LOCALAPPDATA\Microsoft\Windows\Explorer\iconcache_*.db" -Force -ErrorAction SilentlyContinue
Start-Process explorer.exe
"Icon cache cleared and Explorer restarted"
"#;
        match run_ps_text(script, &[], 20) {
            Ok((true, out)) => make_result(id, "pass", "Rebuilt Windows icon cache", out.clone(), vec!["Result".into()], vec![vec![out.clone()]], out, None, started),
            Ok((false, err)) | Err(err) => fail_result(id, err, started),
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        na_result(id, "Icon cache rebuild requires Windows.", started)
    }
}

fn print_spooler_reset(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(target_os = "windows")]
    {
        let script = r#"
Stop-Service -Name Spooler -Force -ErrorAction Stop
Remove-Item 'C:\Windows\System32\spool\PRINTERS\*' -Force -ErrorAction SilentlyContinue
Start-Service -Name Spooler -ErrorAction Stop
"Print Spooler queue cleared and restarted"
"#;
        match run_ps_text(script, &[], 20) {
            Ok((true, out)) => make_result(id, "pass", "Cleared stuck print jobs & restarted Spooler", out.clone(), vec!["Result".into()], vec![vec![out.clone()]], out, None, started),
            Ok((false, err)) | Err(err) => fail_result(id, err, started),
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        na_result(id, "Print Spooler reset requires Windows.", started)
    }
}

fn time_sync_fix(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(target_os = "windows")]
    {
        let script = r#"
Start-Service -Name w32time -ErrorAction SilentlyContinue
w32tm /resync /force
"#;
        match run_ps_text(script, &[], 20) {
            Ok((true, out)) => make_result(id, "pass", "Synchronized Windows clock", out.clone(), vec!["Output".into()], vec![vec![out.clone()]], out, None, started),
            Ok((false, err)) | Err(err) => fail_result(id, err, started),
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        na_result(id, "w32tm requires Windows.", started)
    }
}

fn store_reset(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(target_os = "windows")]
    {
        match std::process::Command::new("wsreset.exe").spawn() {
            Ok(_) => make_result(id, "pass", "Launched wsreset.exe", "Microsoft Store cache reset is running in the background.", vec!["Process".into()], vec![vec!["wsreset.exe".into()]], "", None, started),
            Err(e) => fail_result(id, format!("Failed launching wsreset.exe: {}", e), started),
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        na_result(id, "Microsoft Store reset requires Windows.", started)
    }
}

fn event_errors_24h(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(target_os = "windows")]
    {
        let script = r#"
$since = (Get-Date).AddHours(-24)
Get-WinEvent -FilterHashtable @{ LogName=@('System','Application'); Level=@(1,2); StartTime=$since } -MaxEvents 200 -ErrorAction SilentlyContinue |
  Group-Object ProviderName | Sort-Object Count -Descending | Select-Object -First 25 Count, Name, @{N='Sample';E={($_.Group[0].Message -replace '\r?\n',' ')}}
"#;
        match run_ps_json(script, &[], 15) {
            Ok(val) => {
                let raw = val.to_string();
                let rows: Vec<Vec<String>> = val
                    .as_array()
                    .into_iter()
                    .flatten()
                    .map(|o| {
                        let sample = s(o, "Sample");
                        let trimmed = if sample.len() > 140 { format!("{}...", &sample[..140]) } else { sample };
                        vec![s(o, "Count"), s(o, "Name"), trimmed]
                    })
                    .collect();
                let status = if rows.is_empty() { "pass" } else { "warn" };
                make_result(
                    id,
                    status,
                    if rows.is_empty() { "Zero Critical/Error events in last 24h".into() } else { format!("{} error provider(s) logged in last 24h", rows.len()) },
                    "Grouped System & Application Critical/Error entries from the past 24 hours.",
                    vec!["Count".into(), "Provider".into(), "Latest Message".into()],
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
        match crate::toolkit::ps::run_sh("journalctl -p err --since '24 hours ago' --no-pager -n 40", &[], 10) {
            Ok((true, out)) => make_result(id, "info", "Collected 24h journalctl errors", "Recent Linux errors.", vec!["Log".into()], out.lines().map(|l| vec![l.to_string()]).collect(), out, None, started),
            _ => na_result(id, "journalctl unavailable.", started),
        }
    }
}

fn reliability_history(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(target_os = "windows")]
    {
        let script = r#"
$m = Get-CimInstance Win32_ReliabilityStabilityMetrics -ErrorAction SilentlyContinue | Sort-Object TimeGenerated -Descending | Select-Object -First 10 TimeGenerated, SystemStabilityIndex
$r = Get-CimInstance Win32_ReliabilityRecords -ErrorAction SilentlyContinue | Sort-Object TimeGenerated -Descending | Select-Object -First 15 SourceName, ProductName, Message
[pscustomobject]@{ Metrics = $m; Records = $r }
"#;
        match run_ps_json(script, &[], 15) {
            Ok(val) => {
                let raw = val.to_string();
                let mut rows = Vec::new();
                if let Some(root) = val.as_array().and_then(|a| a.first()) {
                    if let Some(arr) = root.get("Metrics").and_then(|v| v.as_array()) {
                        for o in arr {
                            rows.push(vec!["Score".into(), s(o, "TimeGenerated"), format!("{}/10", s(o, "SystemStabilityIndex"))]);
                        }
                    }
                    if let Some(arr) = root.get("Records").and_then(|v| v.as_array()) {
                        for o in arr {
                            rows.push(vec!["Event".into(), s(o, "SourceName"), s(o, "ProductName")]);
                        }
                    }
                }
                make_result(id, "info", format!("Loaded {} reliability history entries", rows.len()), "Windows Reliability Monitor 1–10 stability index and recent fault records.", vec!["Kind".into(), "Source / Date".into(), "Score / App".into()], rows, raw, None, started)
            }
            Err(e) => fail_result(id, e, started),
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        na_result(id, "Reliability Monitor requires Windows.", started)
    }
}

fn minidump_list(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(target_os = "windows")]
    {
        let mut rows = Vec::new();
        let md = Path::new("C:\\Windows\\Minidump");
        if let Ok(entries) = fs::read_dir(md) {
            for e in entries.flatten() {
                if let Ok(meta) = e.metadata() {
                    rows.push(vec!["Minidump".into(), e.file_name().to_string_lossy().to_string(), format!("{} KB", meta.len() / 1024)]);
                }
            }
        }
        let script = r#"Get-WinEvent -FilterHashtable @{ LogName='System'; Id=1001; ProviderName='Microsoft-Windows-WER-SystemErrorReporting' } -MaxEvents 15 -ErrorAction SilentlyContinue | Select-Object TimeCreated, Message"#;
        if let Ok(val) = run_ps_json(script, &[], 10) {
            for o in val.as_array().into_iter().flatten() {
                rows.push(vec!["Event 1001".into(), s(o, "TimeCreated"), s(o, "Message")]);
            }
        }
        let status = if rows.is_empty() { "pass" } else { "warn" };
        make_result(id, status, if rows.is_empty() { "No BSOD minidumps or Event 1001 crashes found".into() } else { format!("Found {} crash dump / bugcheck record(s)", rows.len()) }, "Check any stop code using the BugCheck Explainer tool.", vec!["Source".into(), "File / Time".into(), "Details".into()], rows, "", None, started)
    }
    #[cfg(not(target_os = "windows"))]
    {
        na_result(id, "Windows Minidump audit requires Windows.", started)
    }
}

fn bugcheck_explainer(id: &str, params: &HashMap<String, String>, started: Instant) -> ToolkitResult {
    let code = params.get("code").map(|v| v.as_str()).unwrap_or("0x0000009F");
    match lookup_bugcheck(code) {
        Some((hex_code, name, desc)) => make_result(
            id,
            "info",
            format!("{} — {}", hex_code, name),
            desc,
            vec!["Stop Code".into(), "Name".into(), "Plain Explanation".into()],
            vec![vec![hex_code.into(), name.into(), desc.into()]],
            "",
            None,
            started,
        ),
        None => make_result(
            id,
            "info",
            format!("No exact offline entry for '{}'", code),
            format!("Offline lookup covers {} common Windows stop codes (e.g., 0x9F, 0x124, 0x116, 0x1A, WHEA).", BUGCHECK_TABLE.len()),
            vec!["Query".into(), "Table Size".into()],
            vec![vec![code.into(), BUGCHECK_TABLE.len().to_string()]],
            "",
            None,
            started,
        ),
    }
}

#[cfg(test)]
mod tests {
    use super::{lookup_bugcheck, parse_sfc_output, BUGCHECK_TABLE};

    #[test]
    fn bugcheck_table_has_at_least_40_entries_and_decodes_codes() {
        assert!(BUGCHECK_TABLE.len() >= 40, "Expected >= 40 bugcheck entries, got {}", BUGCHECK_TABLE.len());
        let hit = lookup_bugcheck("0x9F").unwrap();
        assert_eq!(hit.1, "DRIVER_POWER_STATE_FAILURE");
        let whea = lookup_bugcheck("whea").unwrap();
        assert_eq!(whea.0, "0x00000124");
    }

    #[test]
    fn sfc_parser_distinguishes_clean_repaired_and_unfixable() {
        assert_eq!(parse_sfc_output("Windows Resource Protection did not find any integrity violations.").0, "pass");
        assert_eq!(parse_sfc_output("Windows Resource Protection found corrupt files and successfully repaired them.").0, "pass");
        assert_eq!(parse_sfc_output("Windows Resource Protection found corrupt files but was unable to fix some of them.").0, "fail");
    }
}
