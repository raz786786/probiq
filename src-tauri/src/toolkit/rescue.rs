use crate::toolkit::ps::{run_cmd, run_ps_json};
use crate::toolkit::{fail_result, make_result, na_result, undo, ToolkitResult};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::time::Instant;

#[cfg(test)]
pub const KNOWN_IDS: &[&str] = &[
    "winre_status",
    "winre_enable",
    "restart_to_bios",
    "restart_advanced_startup",
    "cancel_restart",
    "create_recovery_drive",
    "bcd_summary",
    "removable_drives",
    "get_windows_media",
    "get_ventoy",
    "get_rufus",
    "get_memtest",
];

fn s(v: &Value, key: &str) -> String {
    match v.get(key) {
        Some(Value::String(x)) => x.trim().to_string(),
        Some(Value::Number(n)) => n.to_string(),
        Some(Value::Bool(b)) => b.to_string(),
        _ => String::new(),
    }
}

fn open_url(url: &str) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("cmd")
            .args(["/C", "start", "", url])
            .spawn()
            .map_err(|e| format!("Failed opening browser: {}", e))?;
        Ok(())
    }
    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open").arg(url).spawn().map_err(|e| e.to_string())?;
        Ok(())
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        std::process::Command::new("xdg-open").arg(url).spawn().map_err(|e| e.to_string())?;
        Ok(())
    }
}

pub fn run(id: &str, params: &HashMap<String, String>, started: Instant) -> ToolkitResult {
    match id {
        "winre_status" => winre_status(id, started),
        "winre_enable" => winre_enable(id, params, started),
        "restart_to_bios" => restart_cmd(id, &["/r", "/fw", "/t", "10"], "Scheduled reboot to BIOS/UEFI in 10 seconds", started),
        "restart_advanced_startup" => restart_cmd(id, &["/r", "/o", "/t", "10"], "Scheduled reboot to Advanced Startup / Safe Mode in 10 seconds", started),
        "cancel_restart" => restart_cmd(id, &["/a"], "Cancelled pending Windows restart", started),
        "create_recovery_drive" => create_recovery_drive(id, started),
        "bcd_summary" => bcd_summary(id, started),
        "removable_drives" => removable_drives(id, started),
        "get_windows_media" => open_site(id, "https://www.microsoft.com/software-download/windows11", "Opened Microsoft Windows 11 download page", started),
        "get_ventoy" => winget_install(id, "Ventoy.Ventoy", started),
        "get_rufus" => winget_install(id, "Rufus.Rufus", started),
        "get_memtest" => open_site(id, "https://www.memtest.org", "Opened MemTest86+ official website", started),
        _ => na_result(id, "Unknown rescue tool.", started),
    }
}

fn winre_status(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(not(target_os = "windows"))]
    {
        return na_result(id, "WinRE requires Windows.", started);
    }
    #[cfg(target_os = "windows")]
    {
        match run_cmd("reagentc", &["/info"], &[], 12) {
            Ok((true, _, out)) => {
                let enabled = out.to_lowercase().contains("enabled");
                make_result(id, if enabled { "pass" } else { "warn" }, if enabled { "Windows Recovery (WinRE) is Enabled" } else { "Windows Recovery (WinRE) is Disabled" }, "Read via reagentc /info.", vec!["Status".into()], vec![vec![if enabled { "Enabled".into() } else { "Disabled".into() }]], out, None, started)
            }
            Ok((false, _, err)) | Err(err) => fail_result(id, err, started),
        }
    }
}

fn winre_enable(id: &str, params: &HashMap<String, String>, started: Instant) -> ToolkitResult {
    #[cfg(not(target_os = "windows"))]
    {
        let _ = params;
        return na_result(id, "WinRE requires Windows.", started);
    }
    #[cfg(target_os = "windows")]
    {
        let state = params.get("state").map(|v| v.as_str()).unwrap_or("enable");
        let arg = if state == "disable" { "/disable" } else { "/enable" };
        let prev_enabled = state == "disable";
        match run_cmd("reagentc", &[arg], &[], 20) {
            Ok((true, _, out)) => {
                let undo_id = undo::record(id, &format!("Set WinRE {}", state), "winre", json!({ "previous_enabled": prev_enabled })).ok();
                make_result(id, "pass", format!("WinRE {}d", state), "Previous WinRE state recorded in Undo history.", vec!["State".into()], vec![vec![state.into()]], out, undo_id, started)
            }
            Ok((false, _, err)) | Err(err) => fail_result(id, err, started),
        }
    }
}

fn restart_cmd(id: &str, args: &[&str], msg: &str, started: Instant) -> ToolkitResult {
    #[cfg(not(target_os = "windows"))]
    {
        let _ = args;
        return na_result(id, "Windows shutdown flags require Windows.", started);
    }
    #[cfg(target_os = "windows")]
    {
        match run_cmd("shutdown", args, &[], 8) {
            Ok((true, _, out)) => make_result(id, "pass", msg, "Use 'Cancel scheduled restart' immediately if you change your mind.", vec!["Command".into()], vec![vec![format!("shutdown {}", args.join(" "))]], out, None, started),
            Ok((false, _, err)) | Err(err) => fail_result(id, err, started),
        }
    }
}

fn create_recovery_drive(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(not(target_os = "windows"))]
    {
        return na_result(id, "RecoveryDrive.exe requires Windows.", started);
    }
    #[cfg(target_os = "windows")]
    {
        match std::process::Command::new("RecoveryDrive.exe").spawn() {
            Ok(_) => make_result(id, "pass", "Launched Windows Recovery Drive wizard", "Follow the Microsoft wizard with an empty USB stick.", vec!["Process".into()], vec![vec!["RecoveryDrive.exe".into()]], "", None, started),
            Err(e) => fail_result(id, format!("Could not launch RecoveryDrive.exe: {}", e), started),
        }
    }
}

fn bcd_summary(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(not(target_os = "windows"))]
    {
        return na_result(id, "bcdedit requires Windows.", started);
    }
    #[cfg(target_os = "windows")]
    {
        match run_cmd("bcdedit", &["/enum", "{current}"], &[], 10) {
            Ok((true, _, out)) => make_result(id, "info", "Read current Windows Boot Manager entry", "Read-only BCD configuration view.", vec!["Entry".into()], out.lines().filter(|l| !l.trim().is_empty()).map(|l| vec![l.to_string()]).collect(), out, None, started),
            Ok((false, _, err)) | Err(err) => fail_result(id, err, started),
        }
    }
}

fn removable_drives(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(target_os = "windows")]
    {
        let script = r#"Get-Disk | Where-Object { $_.BusType -eq 'USB' } | Select-Object Number, FriendlyName, @{N='SizeGB';E={[math]::Round($_.Size/1GB,1)}}, PartitionStyle"#;
        match run_ps_json(script, &[], 10) {
            Ok(val) => {
                let rows: Vec<Vec<String>> = val.as_array().into_iter().flatten().map(|o| vec![s(o, "Number"), s(o, "FriendlyName"), format!("{} GB", s(o, "SizeGB")), s(o, "PartitionStyle")]).collect();
                make_result(id, "info", format!("{} USB drive(s) connected", rows.len()), "Double-check drive number and size before formatting any USB stick.", vec!["Disk".into(), "Model".into(), "Size".into(), "Style".into()], rows, val.to_string(), None, started)
            }
            Err(e) => fail_result(id, e, started),
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        match crate::toolkit::ps::run_sh("lsblk -o NAME,MODEL,SIZE,TRAN | grep -i usb || diskutil list external", &[], 8) {
            Ok((true, out)) => make_result(id, "info", "Listed removable USB drives", "Read via OS command.", vec!["Output".into()], vec![vec![out.clone()]], out, None, started),
            _ => na_result(id, "No removable drive query available.", started),
        }
    }
}

fn open_site(id: &str, url: &str, msg: &str, started: Instant) -> ToolkitResult {
    match open_url(url) {
        Ok(_) => make_result(id, "pass", msg, url, vec!["Official URL".into()], vec![vec![url.into()]], "", None, started),
        Err(e) => fail_result(id, e, started),
    }
}

fn winget_install(id: &str, pkg: &str, started: Instant) -> ToolkitResult {
    #[cfg(not(target_os = "windows"))]
    {
        let _ = pkg;
        return na_result(id, "WinGet launcher is Windows-only.", started);
    }
    #[cfg(target_os = "windows")]
    {
        match run_cmd("winget", &["install", "--id", pkg, "--exact", "--silent", "--accept-package-agreements", "--accept-source-agreements", "--disable-interactivity"], &[], 180) {
            Ok((true, _, out)) => make_result(id, "pass", format!("Installed official {} via WinGet", pkg), "GPL tool installed directly from upstream — never bundled in Probiq.", vec!["Package".into()], vec![vec![pkg.into()]], out, None, started),
            Ok((false, _, err)) | Err(err) => fail_result(id, err, started),
        }
    }
}
