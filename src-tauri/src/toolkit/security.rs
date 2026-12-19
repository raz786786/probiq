use crate::toolkit::ps::{run_ps_json, run_ps_text};
use crate::toolkit::undo::{default_undo_path, record_registry_tweak, RegValue, WindowsRegistry};
use crate::toolkit::{fail_result, make_result, na_result, ToolkitResult};
use serde_json::Value;
use std::collections::HashMap;
use std::fs;
use std::path::Path;
use std::time::Instant;

#[cfg(test)]
pub const KNOWN_IDS: &[&str] = &[
    "defender_status",
    "defender_quick_scan",
    "defender_update",
    "threat_history",
    "uac_level",
    "smartscreen_status",
    "local_admins",
    "user_accounts",
    "rdp_status",
    "rdp_disable",
    "exposed_ports",
    "update_status",
    "pending_reboot",
    "firewall_profiles",
    "proxy_hijack_check",
    "hosts_file_check",
];

fn s(v: &Value, key: &str) -> String {
    match v.get(key) {
        Some(Value::String(x)) => x.trim().to_string(),
        Some(Value::Number(n)) => n.to_string(),
        Some(Value::Bool(b)) => b.to_string(),
        _ => String::new(),
    }
}

pub fn run(id: &str, _params: &HashMap<String, String>, started: Instant) -> ToolkitResult {
    match id {
        "defender_status" => defender_status(id, started),
        "defender_quick_scan" => defender_quick_scan(id, started),
        "defender_update" => defender_update(id, started),
        "threat_history" => threat_history(id, started),
        "uac_level" => uac_level(id, started),
        "smartscreen_status" => smartscreen_status(id, started),
        "local_admins" => local_admins(id, started),
        "user_accounts" => user_accounts(id, started),
        "rdp_status" => rdp_status(id, started),
        "rdp_disable" => rdp_disable(id, started),
        "exposed_ports" => exposed_ports(id, started),
        "update_status" => update_status(id, started),
        "pending_reboot" => pending_reboot(id, started),
        "firewall_profiles" => firewall_profiles(id, started),
        "proxy_hijack_check" => proxy_hijack_check(id, started),
        "hosts_file_check" => hosts_file_check(id, started),
        _ => na_result(id, "Unknown security tool.", started),
    }
}

fn defender_status(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(not(target_os = "windows"))]
    {
        return na_result(id, "Microsoft Defender requires Windows.", started);
    }
    #[cfg(target_os = "windows")]
    {
        let script = r#"Get-MpComputerStatus | Select-Object AntivirusEnabled, RealTimeProtectionEnabled, IsTamperProtected, AntivirusSignatureAge, AntivirusSignatureVersion"#;
        match run_ps_json(script, &[], 12) {
            Ok(val) => {
                let o = val.as_array().and_then(|a| a.first());
                let av = o.and_then(|x| x.get("AntivirusEnabled")).and_then(|v| v.as_bool()).unwrap_or(false);
                let rtp = o.and_then(|x| x.get("RealTimeProtectionEnabled")).and_then(|v| v.as_bool()).unwrap_or(false);
                let age = o.and_then(|x| x.get("AntivirusSignatureAge")).and_then(|v| v.as_u64()).unwrap_or(99);
                let status = if av && rtp && age <= 7 { "pass" } else { "warn" };
                let rows = vec![
                    vec!["Antivirus Enabled".into(), av.to_string()],
                    vec!["Real-Time Protection".into(), rtp.to_string()],
                    vec!["Tamper Protection".into(), o.map(|x| s(x, "IsTamperProtected")).unwrap_or_default()],
                    vec!["Signature Age (days)".into(), age.to_string()],
                    vec!["Signature Version".into(), o.map(|x| s(x, "AntivirusSignatureVersion")).unwrap_or_default()],
                ];
                make_result(id, status, format!("Defender RTP={} · signatures {}d old", rtp, age), "Checks built-in Microsoft Defender health.", vec!["Check".into(), "Value".into()], rows, val.to_string(), None, started)
            }
            Err(e) => fail_result(id, e, started),
        }
    }
}

fn defender_quick_scan(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(not(target_os = "windows"))]
    {
        return na_result(id, "Microsoft Defender requires Windows.", started);
    }
    #[cfg(target_os = "windows")]
    {
        match run_ps_text("Start-MpScan -ScanType QuickScan; 'Quick scan finished'", &[], 600) {
            Ok((true, out)) => make_result(id, "pass", "Defender quick scan completed", out.clone(), vec!["Result".into()], vec![vec![out.clone()]], out, None, started),
            Ok((false, err)) | Err(err) => fail_result(id, err, started),
        }
    }
}

fn defender_update(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(not(target_os = "windows"))]
    {
        return na_result(id, "Microsoft Defender requires Windows.", started);
    }
    #[cfg(target_os = "windows")]
    {
        match run_ps_text("Update-MpSignature; 'Definitions updated'", &[], 60) {
            Ok((true, out)) => make_result(id, "pass", "Defender signatures updated", out.clone(), vec!["Result".into()], vec![vec![out.clone()]], out, None, started),
            Ok((false, err)) | Err(err) => fail_result(id, err, started),
        }
    }
}

fn threat_history(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(not(target_os = "windows"))]
    {
        return na_result(id, "Microsoft Defender requires Windows.", started);
    }
    #[cfg(target_os = "windows")]
    {
        let script = r#"Get-MpThreatDetection | Select-Object -First 25 InitialDetectionTime, ThreatID, ActionSuccess"#;
        match run_ps_json(script, &[], 12) {
            Ok(val) => {
                let rows: Vec<Vec<String>> = val.as_array().into_iter().flatten().map(|o| vec![s(o, "InitialDetectionTime"), s(o, "ThreatID"), s(o, "ActionSuccess")]).collect();
                make_result(id, if rows.is_empty() { "pass" } else { "warn" }, if rows.is_empty() { "Zero recent Defender threat detections".into() } else { format!("{} threat detection record(s)", rows.len()) }, "History of quarantined or detected threats.", vec!["Detected".into(), "Threat ID".into(), "Action OK".into()], rows, val.to_string(), None, started)
            }
            Err(e) => fail_result(id, e, started),
        }
    }
}

fn uac_level(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(not(target_os = "windows"))]
    {
        return na_result(id, "UAC check requires Windows.", started);
    }
    #[cfg(target_os = "windows")]
    {
        let script = r#"Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\System' | Select-Object EnableLUA, ConsentPromptBehaviorAdmin, PromptOnSecureDesktop"#;
        match run_ps_json(script, &[], 8) {
            Ok(val) => {
                let o = val.as_array().and_then(|a| a.first());
                let lua = o.and_then(|x| x.get("EnableLUA")).and_then(|v| v.as_u64()).unwrap_or(0);
                let cpa = o.and_then(|x| x.get("ConsentPromptBehaviorAdmin")).and_then(|v| v.as_u64()).unwrap_or(0);
                let psd = o.and_then(|x| x.get("PromptOnSecureDesktop")).and_then(|v| v.as_u64()).unwrap_or(0);
                let status = if lua == 1 && cpa >= 2 { "pass" } else { "warn" };
                make_result(id, status, if status == "pass" { "UAC prompts active" } else { "UAC is weakened or disabled" }, "Default Windows UAC: EnableLUA=1, ConsentPromptBehaviorAdmin=5, PromptOnSecureDesktop=1.", vec!["Setting".into(), "Value".into()], vec![vec!["EnableLUA".into(), lua.to_string()], vec!["ConsentPromptBehaviorAdmin".into(), cpa.to_string()], vec!["PromptOnSecureDesktop".into(), psd.to_string()]], val.to_string(), None, started)
            }
            Err(e) => fail_result(id, e, started),
        }
    }
}

fn smartscreen_status(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(not(target_os = "windows"))]
    {
        return na_result(id, "SmartScreen requires Windows.", started);
    }
    #[cfg(target_os = "windows")]
    {
        let script = r#"[pscustomobject]@{ Value = [string](Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Explorer' -Name SmartScreenEnabled -ErrorAction SilentlyContinue).SmartScreenEnabled }"#;
        match run_ps_json(script, &[], 8) {
            Ok(val) => {
                let v = val.as_array().and_then(|a| a.first()).map(|o| s(o, "Value")).unwrap_or_default();
                let off = v.eq_ignore_ascii_case("off");
                make_result(id, if off { "warn" } else { "pass" }, format!("SmartScreen: {}", if v.is_empty() { "Default (On)" } else { &v }), "Warns before launching unrecognized downloaded apps.", vec!["SmartScreenEnabled".into()], vec![vec![if v.is_empty() { "Default (On)".into() } else { v }]], val.to_string(), None, started)
            }
            Err(e) => fail_result(id, e, started),
        }
    }
}

fn local_admins(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(target_os = "windows")]
    {
        let script = r#"Get-LocalGroupMember -Group 'Administrators' -ErrorAction Stop | Select-Object Name, ObjectClass, PrincipalSource"#;
        match run_ps_json(script, &[], 10) {
            Ok(val) => {
                let rows: Vec<Vec<String>> = val.as_array().into_iter().flatten().map(|o| vec![s(o, "Name"), s(o, "ObjectClass"), s(o, "PrincipalSource")]).collect();
                make_result(id, "info", format!("{} local Administrator member(s)", rows.len()), "Review for unexpected accounts on used laptops.", vec!["Account".into(), "Class".into(), "Source".into()], rows, val.to_string(), None, started)
            }
            Err(e) => fail_result(id, e, started),
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        na_result(id, "Local Administrators group check is Windows-only.", started)
    }
}

fn user_accounts(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(target_os = "windows")]
    {
        let script = r#"Get-LocalUser | Select-Object Name, Enabled, PasswordRequired, LastLogon"#;
        match run_ps_json(script, &[], 10) {
            Ok(val) => {
                let rows: Vec<Vec<String>> = val.as_array().into_iter().flatten().map(|o| vec![s(o, "Name"), s(o, "Enabled"), s(o, "PasswordRequired"), s(o, "LastLogon")]).collect();
                make_result(id, "info", format!("{} local user account(s)", rows.len()), "Verify Guest and unfamiliar accounts are disabled.", vec!["Name".into(), "Enabled".into(), "Password Req".into(), "Last Logon".into()], rows, val.to_string(), None, started)
            }
            Err(e) => fail_result(id, e, started),
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        na_result(id, "Local user account check is Windows-only.", started)
    }
}

fn rdp_status(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(not(target_os = "windows"))]
    {
        return na_result(id, "RDP status requires Windows.", started);
    }
    #[cfg(target_os = "windows")]
    {
        let script = r#"[pscustomobject]@{ Deny = (Get-ItemProperty 'HKLM:\SYSTEM\CurrentControlSet\Control\Terminal Server' -Name fDenyTSConnections).fDenyTSConnections }"#;
        match run_ps_json(script, &[], 8) {
            Ok(val) => {
                let deny = val.as_array().and_then(|a| a.first()).and_then(|o| o.get("Deny")).and_then(|v| v.as_u64()).unwrap_or(1);
                let open = deny == 0;
                make_result(id, if open { "warn" } else { "pass" }, if open { "Remote Desktop (RDP) is ENABLED" } else { "Remote Desktop (RDP) is disabled" }, "Disable RDP unless you intentionally connect remotely.", vec!["fDenyTSConnections".into(), "Status".into()], vec![vec![deny.to_string(), if open { "Enabled (Open)".into() } else { "Disabled".into() }]], val.to_string(), None, started)
            }
            Err(e) => fail_result(id, e, started),
        }
    }
}

fn rdp_disable(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(not(target_os = "windows"))]
    {
        return na_result(id, "RDP disable requires Windows.", started);
    }
    #[cfg(target_os = "windows")]
    {
        let reg = WindowsRegistry;
        match record_registry_tweak(
            &reg,
            &default_undo_path(),
            id,
            "Disabled incoming Remote Desktop (RDP)",
            &[("HKLM", "SYSTEM\\CurrentControlSet\\Control\\Terminal Server", "fDenyTSConnections", RegValue::Dword(1))],
        ) {
            Ok(undo_id) => make_result(id, "pass", "Incoming Remote Desktop (RDP) disabled", "Previous fDenyTSConnections value recorded in Undo history.", vec!["Setting".into(), "Value".into()], vec![vec!["fDenyTSConnections".into(), "1 (Disabled)".into()]], "", Some(undo_id), started),
            Err(e) => fail_result(id, e, started),
        }
    }
}

fn exposed_ports(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(target_os = "windows")]
    {
        let script = r#"
Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue |
  Where-Object { $_.LocalAddress -in @('0.0.0.0', '::') } |
  Sort-Object LocalPort |
  Select-Object -First 40 LocalAddress, LocalPort, OwningProcess, @{N='Process';E={(Get-Process -Id $_.OwningProcess -ErrorAction SilentlyContinue).ProcessName}}
"#;
        match run_ps_json(script, &[], 12) {
            Ok(val) => {
                let rows: Vec<Vec<String>> = val.as_array().into_iter().flatten().map(|o| vec![s(o, "LocalAddress"), s(o, "LocalPort"), s(o, "OwningProcess"), s(o, "Process")]).collect();
                make_result(id, "info", format!("{} network-exposed listening TCP port(s)", rows.len()), "Listening sockets bound to 0.0.0.0 or :: (reachable from LAN if allowed by Firewall).", vec!["Bind".into(), "Port".into(), "PID".into(), "Process".into()], rows, val.to_string(), None, started)
            }
            Err(e) => fail_result(id, e, started),
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        na_result(id, "Exposed TCP port audit is currently Windows-only.", started)
    }
}

fn update_status(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(not(target_os = "windows"))]
    {
        return na_result(id, "HotFix audit requires Windows.", started);
    }
    #[cfg(target_os = "windows")]
    {
        let script = r#"Get-HotFix | Where-Object { $_.InstalledOn } | Sort-Object InstalledOn -Descending | Select-Object -First 10 HotFixID, Description, @{N='Date';E={$_.InstalledOn.ToString('yyyy-MM-dd')}}, @{N='AgeDays';E={[int]((Get-Date) - $_.InstalledOn).TotalDays}}"#;
        match run_ps_json(script, &[], 12) {
            Ok(val) => {
                let arr = val.as_array().cloned().unwrap_or_default();
                let newest_age = arr.first().and_then(|o| o.get("AgeDays")).and_then(|v| v.as_u64()).unwrap_or(999);
                let status = if newest_age <= 60 { "pass" } else { "warn" };
                let rows: Vec<Vec<String>> = arr.iter().map(|o| vec![s(o, "HotFixID"), s(o, "Description"), s(o, "Date"), format!("{}d", s(o, "AgeDays"))]).collect();
                make_result(id, status, format!("Newest Windows update is {} day(s) old", newest_age), "Warns if no Windows security HotFix was installed in the past 60 days.", vec!["HotFix".into(), "Type".into(), "Installed".into(), "Age".into()], rows, val.to_string(), None, started)
            }
            Err(e) => fail_result(id, e, started),
        }
    }
}

fn pending_reboot(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(not(target_os = "windows"))]
    {
        return na_result(id, "Pending reboot flags check requires Windows.", started);
    }
    #[cfg(target_os = "windows")]
    {
        let script = r#"
[pscustomobject]@{
  CBS = Test-Path 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Component Based Servicing\RebootPending'
  WindowsUpdate = Test-Path 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\WindowsUpdate\Auto Update\RebootRequired'
  FileRename = [bool](Get-ItemProperty 'HKLM:\SYSTEM\CurrentControlSet\Control\Session Manager' -Name PendingFileRenameOperations -ErrorAction SilentlyContinue)
}
"#;
        match run_ps_json(script, &[], 8) {
            Ok(val) => {
                let o = val.as_array().and_then(|a| a.first());
                let cbs = o.and_then(|x| x.get("CBS")).and_then(|v| v.as_bool()).unwrap_or(false);
                let wu = o.and_then(|x| x.get("WindowsUpdate")).and_then(|v| v.as_bool()).unwrap_or(false);
                let fr = o.and_then(|x| x.get("FileRename")).and_then(|v| v.as_bool()).unwrap_or(false);
                let pending = cbs || wu || fr;
                make_result(id, if pending { "warn" } else { "pass" }, if pending { "Windows has a pending reboot" } else { "No pending reboot flags" }, "Pending reboots often block driver or app installers.", vec!["Flag".into(), "Pending".into()], vec![vec!["CBS RebootPending".into(), cbs.to_string()], vec!["WindowsUpdate RebootRequired".into(), wu.to_string()], vec!["PendingFileRenameOperations".into(), fr.to_string()]], val.to_string(), None, started)
            }
            Err(e) => fail_result(id, e, started),
        }
    }
}

fn firewall_profiles(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(target_os = "windows")]
    {
        let script = r#"Get-NetFirewallProfile | Select-Object Name, Enabled, DefaultInboundAction, DefaultOutboundAction"#;
        match run_ps_json(script, &[], 10) {
            Ok(val) => {
                let arr = val.as_array().cloned().unwrap_or_default();
                let any_off = arr.iter().any(|o| !o.get("Enabled").and_then(|v| v.as_bool()).unwrap_or(false));
                let rows: Vec<Vec<String>> = arr.iter().map(|o| vec![s(o, "Name"), s(o, "Enabled"), s(o, "DefaultInboundAction"), s(o, "DefaultOutboundAction")]).collect();
                make_result(id, if any_off { "fail" } else { "pass" }, if any_off { "One or more Windows Firewall profiles are OFF" } else { "All Windows Firewall profiles are ON" }, "Domain, Private, and Public profiles should stay enabled.", vec!["Profile".into(), "Enabled".into(), "Inbound".into(), "Outbound".into()], rows, val.to_string(), None, started)
            }
            Err(e) => fail_result(id, e, started),
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        na_result(id, "Get-NetFirewallProfile requires Windows.", started)
    }
}

fn proxy_hijack_check(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(not(target_os = "windows"))]
    {
        return na_result(id, "WinHTTP proxy audit requires Windows.", started);
    }
    #[cfg(target_os = "windows")]
    {
        let script = r#"
$ie = Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Internet Settings' -ErrorAction SilentlyContinue
$wh = (netsh winhttp show proxy) -join ' '
[pscustomobject]@{
  UserProxyEnabled = [bool]($ie.ProxyEnable -eq 1)
  UserProxyServer = [string]$ie.ProxyServer
  WinHTTP = $wh
}
"#;
        match run_ps_json(script, &[], 10) {
            Ok(val) => {
                let o = val.as_array().and_then(|a| a.first());
                let on = o.and_then(|x| x.get("UserProxyEnabled")).and_then(|v| v.as_bool()).unwrap_or(false);
                let srv = o.map(|x| s(x, "UserProxyServer")).unwrap_or_default();
                let wh = o.map(|x| s(x, "WinHTTP")).unwrap_or_default();
                make_result(id, if on { "warn" } else { "pass" }, if on { format!("System proxy active: {}", srv) } else { "No user proxy hijack detected".to_string() }, "Adware often injects a localhost proxy that breaks browsers.", vec!["Check".into(), "Value".into()], vec![vec!["User Proxy Enabled".into(), on.to_string()], vec!["Proxy Server".into(), srv], vec!["WinHTTP".into(), wh]], val.to_string(), None, started)
            }
            Err(e) => fail_result(id, e, started),
        }
    }
}

fn hosts_file_check(id: &str, started: Instant) -> ToolkitResult {
    let hosts_path = if cfg!(target_os = "windows") {
        Path::new("C:\\Windows\\System32\\drivers\\etc\\hosts")
    } else {
        Path::new("/etc/hosts")
    };
    let Ok(raw) = fs::read_to_string(hosts_path) else {
        return na_result(id, "Could not read hosts file.", started);
    };
    let mut rows = Vec::new();
    for line in raw.lines() {
        let t = line.trim();
        if t.is_empty() || t.starts_with('#') {
            continue;
        }
        let parts: Vec<&str> = t.split_whitespace().collect();
        if parts.len() >= 2 {
            rows.push(vec![parts[0].to_string(), parts[1..].join(" ")]);
        }
    }
    let suspicious = rows.iter().any(|r| {
        let host = r[1].to_lowercase();
        !host.contains("localhost") && (host.contains("microsoft") || host.contains("windowsupdate") || host.contains("google") || host.contains("bank"))
    });
    make_result(id, if suspicious { "warn" } else { "pass" }, format!("{} active hosts file entry(ies)", rows.len()), if suspicious { "Found hosts redirects touching major security/update domains — verify intentionally configured." } else { "No suspicious domain redirects found in hosts file." }, vec!["Target IP".into(), "Hostnames".into()], rows, raw, None, started)
}
