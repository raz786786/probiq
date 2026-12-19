use crate::toolkit::ps::{run_cmd, run_ps_json, run_ps_text};
use crate::toolkit::{fail_result, make_result, na_result, undo, validate, ToolkitResult};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::time::Instant;

#[cfg(test)]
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

pub const CRITICAL_SERVICES: &[&str] = &[
    "rpcss",
    "dcomlaunch",
    "lsm",
    "windefend",
    "mpssvc",
    "wuauserv",
    "eventlog",
    "winmgmt",
    "cryptsvc",
    "bfe",
    "dhcp",
    "dnscache",
    "plugplay",
    "power",
    "profsvc",
    "samss",
    "schedule",
    "audiosrv",
    "audioendpointbuilder",
];

pub fn is_critical_service(service_name: &str) -> bool {
    CRITICAL_SERVICES.contains(&service_name.trim().to_ascii_lowercase().as_str())
}

fn s(v: &Value, key: &str) -> String {
    match v.get(key) {
        Some(Value::String(x)) => x.trim().to_string(),
        Some(Value::Number(n)) => n.to_string(),
        Some(Value::Bool(b)) => b.to_string(),
        _ => String::new(),
    }
}

pub fn run(id: &str, params: &HashMap<String, String>, started: Instant) -> ToolkitResult {
    match id {
        "startup_apps" => startup_apps(id, started),
        "startup_toggle" => startup_toggle(id, params, started),
        "scheduled_tasks_nonms" => scheduled_tasks_nonms(id, started),
        "scheduled_task_toggle" => scheduled_task_toggle(id, params, started),
        "services_nonms" => services_nonms(id, started),
        "service_startup" => service_startup(id, params, started),
        "boot_slowdowns" => boot_slowdowns(id, started),
        "unsigned_autoruns" => unsigned_autoruns(id, started),
        "get_autoruns" => get_autoruns(id, started),
        _ => na_result(id, "Unknown startup tool.", started),
    }
}

fn startup_apps(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(not(target_os = "windows"))]
    {
        return na_result(id, "Windows StartupApproved inspection requires Windows.", started);
    }
    #[cfg(target_os = "windows")]
    {
        let script = r#"
$approvedPath = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run'
$approved = if (Test-Path $approvedPath) { Get-ItemProperty $approvedPath } else { $null }
$out = @()
foreach ($loc in @(
  @{ Hive='HKCU Run'; Path='HKCU:\Software\Microsoft\Windows\CurrentVersion\Run' },
  @{ Hive='HKLM Run'; Path='HKLM:\Software\Microsoft\Windows\CurrentVersion\Run' },
  @{ Hive='HKCU RunOnce'; Path='HKCU:\Software\Microsoft\Windows\CurrentVersion\RunOnce' }
)) {
  if (Test-Path $loc.Path) {
    $props = (Get-ItemProperty $loc.Path).PSObject.Properties | Where-Object { $_.Name -notlike 'PS*' }
    foreach ($p in $props) {
      $cmd = [string]$p.Value
      $exe = if ($cmd -match '^"([^"]+)"') { $Matches[1] } else { ($cmd -split ' ')[0] }
      $sig = if ($exe -and (Test-Path -LiteralPath $exe)) {
        $s = Get-AuthenticodeSignature -FilePath $exe -ErrorAction SilentlyContinue
        if ($s -and $s.SignerCertificate) { "$($s.Status): $($s.SignerCertificate.Subject)" } else { [string]$s.Status }
      } else { 'File not found' }
      $state = 'Enabled'
      if ($loc.Hive -eq 'HKCU Run' -and $approved -and $approved.PSObject.Properties[$p.Name]) {
        $bytes = $approved.($p.Name)
        if ($bytes -is [byte[]] -and $bytes.Length -gt 0 -and ($bytes[0] -eq 3 -or $bytes[0] -eq 1)) { $state = 'Disabled' }
      }
      $out += [pscustomobject]@{ Name=$p.Name; Location=$loc.Hive; State=$state; Signer=$sig; Command=$cmd }
    }
  }
}
$out
"#;
        match run_ps_json(script, &[], 15) {
            Ok(val) => {
                let raw = val.to_string();
                let rows: Vec<Vec<String>> = val.as_array().into_iter().flatten().map(|o| vec![s(o, "Name"), s(o, "Location"), s(o, "State"), s(o, "Signer"), s(o, "Command")]).collect();
                make_result(id, "info", format!("Found {} startup entries", rows.len()), "Reads Registry Run/RunOnce, Task Manager StartupApproved state, and Authenticode signature.", vec!["Name".into(), "Location".into(), "State".into(), "Signer".into(), "Command".into()], rows, raw, None, started)
            }
            Err(e) => fail_result(id, e, started),
        }
    }
}

fn startup_toggle(id: &str, params: &HashMap<String, String>, started: Instant) -> ToolkitResult {
    #[cfg(not(target_os = "windows"))]
    {
        let _ = params;
        return na_result(id, "StartupApproved toggle requires Windows.", started);
    }
    #[cfg(target_os = "windows")]
    {
        let name = match params.get("name").map(|v| validate::validate_safe_name(v, 120)) {
            Some(Ok(n)) => n,
            Some(Err(e)) => return fail_result(id, e, started),
            None => return fail_result(id, "Startup entry name is required.", started),
        };
        let state = params.get("state").map(|v| v.as_str()).unwrap_or("disabled");
        let disable = state == "disabled";
        let byte_val = if disable { "3" } else { "2" };
        let script = r#"
$path = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run'
if (!(Test-Path -LiteralPath $path)) { New-Item -Path $path -Force | Out-Null }
$b = [byte]([int]$env:PROBIQ_B)
$arr = [byte[]]($b,0,0,0,0,0,0,0,0,0,0,0)
Set-ItemProperty -LiteralPath $path -Name $env:PROBIQ_N -Value $arr -Force
"Set startup '$env:PROBIQ_N' to byte $b"
"#;
        match run_ps_text(script, &[("PROBIQ_N", &name), ("PROBIQ_B", byte_val)], 10) {
            Ok((true, out)) => {
                let undo_id = undo::record(id, &format!("Set startup '{}' to {}", name, state), "startup", json!({ "name": name, "previous_disabled": !disable })).ok();
                make_result(id, "pass", format!("Startup '{}' set to {}", name, state), "Uses the same StartupApproved mask as Task Manager (undo recorded).", vec!["Entry".into(), "State".into()], vec![vec![name, state.into()]], out, undo_id, started)
            }
            Ok((false, err)) | Err(err) => fail_result(id, err, started),
        }
    }
}

fn scheduled_tasks_nonms(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(not(target_os = "windows"))]
    {
        return na_result(id, "Scheduled Tasks inspection requires Windows.", started);
    }
    #[cfg(target_os = "windows")]
    {
        let script = r#"Get-ScheduledTask | Where-Object { $_.TaskPath -notlike '\Microsoft\*' } | Select-Object TaskName, TaskPath, State, Author | Sort-Object TaskName"#;
        match run_ps_json(script, &[], 12) {
            Ok(val) => {
                let rows: Vec<Vec<String>> = val.as_array().into_iter().flatten().map(|o| vec![s(o, "TaskName"), s(o, "TaskPath"), s(o, "State"), s(o, "Author")]).collect();
                make_result(id, "info", format!("{} non-Microsoft scheduled task(s)", rows.len()), "Third-party background updaters and launchers outside \\Microsoft\\.", vec!["Task".into(), "Path".into(), "State".into(), "Author".into()], rows, val.to_string(), None, started)
            }
            Err(e) => fail_result(id, e, started),
        }
    }
}

fn scheduled_task_toggle(id: &str, params: &HashMap<String, String>, started: Instant) -> ToolkitResult {
    #[cfg(not(target_os = "windows"))]
    {
        let _ = params;
        return na_result(id, "Scheduled Task toggle requires Windows.", started);
    }
    #[cfg(target_os = "windows")]
    {
        let task = match params.get("task_name").map(|v| validate::validate_safe_name(v, 140)) {
            Some(Ok(t)) => t,
            Some(Err(e)) => return fail_result(id, e, started),
            None => return fail_result(id, "Task name is required.", started),
        };
        let state = params.get("state").map(|v| v.as_str()).unwrap_or("disabled");
        let disable = state == "disabled";
        let script = if disable {
            "Disable-ScheduledTask -TaskName $env:PROBIQ_T -ErrorAction Stop | Out-Null; 'Disabled'"
        } else {
            "Enable-ScheduledTask -TaskName $env:PROBIQ_T -ErrorAction Stop | Out-Null; 'Enabled'"
        };
        match run_ps_text(script, &[("PROBIQ_T", &task)], 12) {
            Ok((true, out)) => {
                let undo_id = undo::record(id, &format!("Set scheduled task '{}' to {}", task, state), "scheduled_task", json!({ "task_name": task, "was_enabled": disable })).ok();
                make_result(id, "pass", format!("Task '{}' set to {}", task, state), "Previous state saved in Undo history.", vec!["Task".into(), "State".into()], vec![vec![task, state.into()]], out, undo_id, started)
            }
            Ok((false, err)) | Err(err) => fail_result(id, err, started),
        }
    }
}

fn services_nonms(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(target_os = "windows")]
    {
        let script = r#"Get-CimInstance Win32_Service | Where-Object { $_.PathName -and $_.PathName -notmatch 'C:\\Windows\\' } | Select-Object Name, DisplayName, State, StartMode, PathName | Sort-Object Name"#;
        match run_ps_json(script, &[], 12) {
            Ok(val) => {
                let rows: Vec<Vec<String>> = val.as_array().into_iter().flatten().map(|o| vec![s(o, "Name"), s(o, "DisplayName"), s(o, "State"), s(o, "StartMode"), s(o, "PathName")]).collect();
                make_result(id, "info", format!("{} third-party service(s) found", rows.len()), "Services whose binary sits outside C:\\Windows\\.", vec!["Name".into(), "Display Name".into(), "State".into(), "Start Mode".into(), "Path".into()], rows, val.to_string(), None, started)
            }
            Err(e) => fail_result(id, e, started),
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        match crate::toolkit::ps::run_sh("systemctl list-unit-files --type=service --state=enabled --no-pager", &[], 10) {
            Ok((true, out)) => make_result(id, "info", "Listed enabled systemd services", "Read via systemctl.", vec!["Service".into()], out.lines().take(50).map(|l| vec![l.to_string()]).collect(), out, None, started),
            _ => na_result(id, "systemd not available.", started),
        }
    }
}

fn service_startup(id: &str, params: &HashMap<String, String>, started: Instant) -> ToolkitResult {
    #[cfg(not(target_os = "windows"))]
    {
        let _ = params;
        return na_result(id, "Set-Service requires Windows.", started);
    }
    #[cfg(target_os = "windows")]
    {
        let svc = match params.get("service").map(|v| validate::validate_safe_name(v, 100)) {
            Some(Ok(n)) => n,
            Some(Err(e)) => return fail_result(id, e, started),
            None => return fail_result(id, "Service name is required.", started),
        };
        if is_critical_service(&svc) {
            return fail_result(id, format!("Blocked: '{}' is on Probiq's critical Windows service blocklist and cannot be changed.", svc), started);
        }
        let mode = params.get("mode").map(|v| v.as_str()).unwrap_or("Manual");
        let prev = run_ps_json("[pscustomobject]@{ Mode = [string](Get-Service -Name $env:PROBIQ_S -ErrorAction Stop).StartType }", &[("PROBIQ_S", &svc)], 8)
            .ok()
            .and_then(|v| v.as_array().and_then(|a| a.first()).map(|o| s(o, "Mode")))
            .unwrap_or_else(|| "Manual".to_string());
        match run_ps_text("Set-Service -Name $env:PROBIQ_S -StartupType $env:PROBIQ_M -ErrorAction Stop; 'Updated'", &[("PROBIQ_S", &svc), ("PROBIQ_M", mode)], 10) {
            Ok((true, out)) => {
                let undo_id = undo::record(id, &format!("Changed service '{}' startup {} -> {}", svc, prev, mode), "service", json!({ "service": svc, "previous_mode": prev })).ok();
                make_result(id, "pass", format!("Service '{}' set to {}", svc, mode), "Previous startup type recorded in Undo history.", vec!["Service".into(), "Old".into(), "New".into()], vec![vec![svc, prev, mode.into()]], out, undo_id, started)
            }
            Ok((false, err)) | Err(err) => fail_result(id, err, started),
        }
    }
}

fn boot_slowdowns(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(not(target_os = "windows"))]
    {
        return na_result(id, "Diagnostics-Performance boot log requires Windows.", started);
    }
    #[cfg(target_os = "windows")]
    {
        let script = r#"Get-WinEvent -FilterHashtable @{ LogName='Microsoft-Windows-Diagnostics-Performance/Operational'; Id=@(100,101,102,103,106,109,110) } -MaxEvents 25 -ErrorAction SilentlyContinue | Select-Object TimeCreated, Id, Message"#;
        match run_ps_json(script, &[], 12) {
            Ok(val) => {
                let rows: Vec<Vec<String>> = val.as_array().into_iter().flatten().map(|o| {
                    let msg = s(o, "Message").replace(['\r', '\n'], " ");
                    let short = if msg.len() > 160 { format!("{}...", &msg[..160]) } else { msg };
                    vec![s(o, "TimeCreated"), format!("Event {}", s(o, "Id")), short]
                }).collect();
                make_result(id, "info", format!("Loaded {} boot performance event(s)", rows.len()), "Event 100 = total boot time; Events 101–110 name apps/drivers that slowed startup.", vec!["Time".into(), "Event".into(), "Detail".into()], rows, val.to_string(), None, started)
            }
            Err(e) => fail_result(id, e, started),
        }
    }
}

fn unsigned_autoruns(id: &str, started: Instant) -> ToolkitResult {
    let all = startup_apps(id, started);
    let flagged: Vec<Vec<String>> = all.rows.into_iter().filter(|r| !r.get(3).map(|x| x.to_lowercase().starts_with("valid")).unwrap_or(false)).collect();
    let status = if flagged.is_empty() { "pass" } else { "warn" };
    make_result(id, status, if flagged.is_empty() { "All startup entries have valid digital signatures".into() } else { format!("{} startup entry(ies) are unsigned or missing on disk", flagged.len()) }, "Unsigned or missing-file startup items deserve manual review.", vec!["Name".into(), "Location".into(), "State".into(), "Signature".into(), "Command".into()], flagged, all.raw, None, started)
}

fn get_autoruns(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(not(target_os = "windows"))]
    {
        return na_result(id, "Sysinternals Autoruns is Windows-only.", started);
    }
    #[cfg(target_os = "windows")]
    {
        match run_cmd("winget", &["install", "--id", "Microsoft.Sysinternals.Autoruns", "--exact", "--silent", "--accept-package-agreements", "--accept-source-agreements", "--disable-interactivity"], &[], 120) {
            Ok((true, _, out)) => make_result(id, "pass", "Installed official Microsoft Sysinternals Autoruns via WinGet", "Installed from Microsoft's official WinGet source (never bundled in Probiq).", vec!["Output".into()], vec![vec![out.clone()]], out, None, started),
            Ok((false, _, err)) | Err(err) => fail_result(id, err, started),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::is_critical_service;

    #[test]
    fn critical_services_blocklist_protects_core_windows_services() {
        assert!(is_critical_service("WinDefend"));
        assert!(is_critical_service("rpcss"));
        assert!(is_critical_service("AudioSrv"));
        assert!(!is_critical_service("AdobeARMservice"));
    }
}
