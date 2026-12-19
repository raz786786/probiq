use crate::toolkit::ps::{run_cmd, run_ps_text};
use crate::toolkit::{fail_result, make_result, na_result, undo, validate, ToolkitResult};
use serde_json::json;
use std::collections::HashMap;
use std::fs;
use std::path::PathBuf;
use std::time::Instant;

#[cfg(test)]
pub const KNOWN_IDS: &[&str] = &[
    "battery_report",
    "energy_report",
    "sleep_study",
    "power_plans",
    "set_power_plan",
    "hibernate_toggle",
    "lid_action",
    "wake_devices",
    "wake_device_toggle",
    "usb_selective_suspend",
    "charge_limit_guide",
];

fn probiq_data_dir() -> PathBuf {
    let base = std::env::var_os("APPDATA")
        .or_else(|| std::env::var_os("XDG_CONFIG_HOME"))
        .or_else(|| std::env::var_os("HOME"))
        .map(PathBuf::from)
        .unwrap_or_else(std::env::temp_dir);
    let dir = base.join("Probiq");
    let _ = fs::create_dir_all(&dir);
    dir
}

pub fn run(id: &str, params: &HashMap<String, String>, started: Instant) -> ToolkitResult {
    match id {
        "battery_report" => battery_report(id, started),
        "energy_report" => energy_report(id, started),
        "sleep_study" => sleep_study(id, started),
        "power_plans" => power_plans(id, started),
        "set_power_plan" => set_power_plan(id, params, started),
        "hibernate_toggle" => hibernate_toggle(id, params, started),
        "lid_action" => lid_action(id, params, started),
        "wake_devices" => wake_devices(id, started),
        "wake_device_toggle" => wake_device_toggle(id, params, started),
        "usb_selective_suspend" => usb_selective_suspend(id, params, started),
        "charge_limit_guide" => charge_limit_guide(id, started),
        _ => na_result(id, "Unknown battery tool.", started),
    }
}

fn battery_report(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(target_os = "windows")]
    {
        let out_file = probiq_data_dir().join("battery-report.html");
        let out_s = out_file.to_string_lossy().to_string();
        match run_cmd("powercfg", &["/batteryreport", "/output", &out_s], &[], 30) {
            Ok((true, _, out)) => {
                let bh = crate::platform::collect_battery_health();
                let mut rows = vec![
                    vec!["Report File".into(), out_s.clone()],
                    vec!["Present".into(), bh.present.to_string()],
                    vec!["Design / Full (Wh)".into(), format!("{:.2} / {:.2}", bh.design_capacity_wh.unwrap_or(0.0), bh.full_charge_capacity_wh.unwrap_or(0.0))],
                    vec!["Health %".into(), format!("{:.1}%", bh.health_percent.unwrap_or(0.0))],
                ];
                if let Some(c) = bh.cycle_count {
                    rows.push(vec!["Cycles".into(), c.to_string()]);
                }
                make_result(id, "pass", format!("Saved battery report to {}", out_file.display()), "Open this HTML file in any browser for Microsoft's full battery history.", vec!["Field".into(), "Value".into()], rows, out, None, started)
            }
            Ok((false, _, err)) | Err(err) => fail_result(id, err, started),
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        match crate::toolkit::ps::run_sh("upower -i $(upower -e | grep BAT | head -n1) || pmset -g batt", &[], 10) {
            Ok((true, out)) => make_result(id, "info", "Collected OS battery details", "Read via upower / pmset.", vec!["Output".into()], vec![vec![out.clone()]], out, None, started),
            _ => na_result(id, "Battery report unavailable on this host.", started),
        }
    }
}

fn energy_report(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(not(target_os = "windows"))]
    {
        return na_result(id, "powercfg /energy requires Windows.", started);
    }
    #[cfg(target_os = "windows")]
    {
        let out_file = probiq_data_dir().join("energy-report.html");
        let out_s = out_file.to_string_lossy().to_string();
        match run_cmd("powercfg", &["/energy", "/duration", "60", "/output", &out_s], &[], 90) {
            Ok((_ok, _, out)) => make_result(id, "info", "60s Windows energy audit saved", format!("Saved to {}.", out_file.display()), vec!["Report".into(), "Summary".into()], vec![vec![out_s, out.clone()]], out, None, started),
            Err(e) => fail_result(id, e, started),
        }
    }
}

fn sleep_study(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(not(target_os = "windows"))]
    {
        return na_result(id, "powercfg /sleepstudy requires Windows.", started);
    }
    #[cfg(target_os = "windows")]
    {
        let out_file = probiq_data_dir().join("sleepstudy-report.html");
        let out_s = out_file.to_string_lossy().to_string();
        match run_cmd("powercfg", &["/sleepstudy", "/output", &out_s], &[], 30) {
            Ok((true, _, out)) => make_result(id, "pass", "Modern Standby Sleep Study saved", format!("Saved to {}.", out_file.display()), vec!["File".into()], vec![vec![out_s]], out, None, started),
            Ok((false, _, err)) => na_result(id, format!("Sleep Study unavailable (normal on S3-only laptops): {}", err), started),
            Err(e) => fail_result(id, e, started),
        }
    }
}

fn power_plans(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(target_os = "windows")]
    {
        match run_cmd("powercfg", &["/list"], &[], 10) {
            Ok((true, _, out)) => {
                let rows: Vec<Vec<String>> = out.lines().filter(|l| l.contains("GUID")).map(|l| vec![l.trim().to_string(), if l.contains('*') { "Active".into() } else { "Available".into() }]).collect();
                make_result(id, "info", format!("{} power plan(s) listed", rows.len()), "Active plan is marked with *.", vec!["Power Scheme".into(), "State".into()], rows, out, None, started)
            }
            Ok((false, _, err)) | Err(err) => fail_result(id, err, started),
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        match crate::toolkit::ps::run_sh("pmset -g custom || powerprofilesctl list", &[], 8) {
            Ok((true, out)) => make_result(id, "info", "Power profiles listed", "Read via OS tool.", vec!["Output".into()], vec![vec![out.clone()]], out, None, started),
            _ => na_result(id, "Power plans listing unavailable.", started),
        }
    }
}

fn set_power_plan(id: &str, params: &HashMap<String, String>, started: Instant) -> ToolkitResult {
    #[cfg(not(target_os = "windows"))]
    {
        let _ = params;
        return na_result(id, "powercfg /setactive requires Windows.", started);
    }
    #[cfg(target_os = "windows")]
    {
        let plan = params.get("plan").map(|v| v.as_str()).unwrap_or("balanced");
        let target_guid = match plan {
            "balanced" => "381b4222-f694-41f0-9685-ff5bb260df2e",
            "high_performance" => "8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c",
            "power_saver" => "a1841308-3541-4fab-bc81-f71556f20b4a",
            _ => return fail_result(id, "Unsupported power plan choice.", started),
        };
        let prev_guid = run_cmd("powercfg", &["/getactivescheme"], &[], 8)
            .ok()
            .and_then(|(_, _, o)| o.split_whitespace().find(|t| t.len() == 36 && t.contains('-')).map(String::from))
            .unwrap_or_else(|| "381b4222-f694-41f0-9685-ff5bb260df2e".into());

        match run_cmd("powercfg", &["/setactive", target_guid], &[], 10) {
            Ok((true, _, out)) => {
                let undo_id = undo::record(id, &format!("Switched power plan to {}", plan), "powercfg", json!({ "active_scheme": prev_guid })).ok();
                make_result(id, "pass", format!("Activated '{}' power plan", plan), "Previous power scheme recorded in Undo history.", vec!["Plan".into(), "GUID".into()], vec![vec![plan.into(), target_guid.into()]], out, undo_id, started)
            }
            Ok((false, _, err)) | Err(err) => fail_result(id, err, started),
        }
    }
}

fn hibernate_toggle(id: &str, params: &HashMap<String, String>, started: Instant) -> ToolkitResult {
    #[cfg(not(target_os = "windows"))]
    {
        let _ = params;
        return na_result(id, "powercfg /hibernate requires Windows.", started);
    }
    #[cfg(target_os = "windows")]
    {
        let state = params.get("state").map(|v| v.as_str()).unwrap_or("on");
        let prev_on = std::path::Path::new("C:\\hiberfil.sys").exists();
        match run_cmd("powercfg", &["/hibernate", state], &[], 12) {
            Ok((true, _, out)) => {
                let undo_id = undo::record(id, &format!("Set Hibernate {}", state), "hibernate", json!({ "previous_on": prev_on })).ok();
                make_result(id, "pass", format!("Windows Hibernate turned {}", state), "Turning Hibernate off removes C:\\hiberfil.sys and reclaims RAM-sized disk space.", vec!["Hibernate".into()], vec![vec![state.into()]], out, undo_id, started)
            }
            Ok((false, _, err)) | Err(err) => fail_result(id, err, started),
        }
    }
}

fn lid_action(id: &str, params: &HashMap<String, String>, started: Instant) -> ToolkitResult {
    #[cfg(not(target_os = "windows"))]
    {
        let _ = params;
        return na_result(id, "Lid close action requires Windows.", started);
    }
    #[cfg(target_os = "windows")]
    {
        let map_action = |s: &str| match s {
            "nothing" => "0",
            "sleep" => "1",
            "hibernate" => "2",
            "shutdown" => "3",
            _ => "1",
        };
        let ac = map_action(params.get("ac_action").map(|s| s.as_str()).unwrap_or("sleep"));
        let dc = map_action(params.get("dc_action").map(|s| s.as_str()).unwrap_or("sleep"));
        let sub = "4f971e89-eebd-4455-a8de-9e59040e7347";
        let setting = "5ca83367-6e45-459f-a27b-476b1d01c936";
        let _ = run_cmd("powercfg", &["/setacvalueindex", "SCHEME_CURRENT", sub, setting, ac], &[], 8);
        let _ = run_cmd("powercfg", &["/setdcvalueindex", "SCHEME_CURRENT", sub, setting, dc], &[], 8);
        match run_cmd("powercfg", &["/setactive", "SCHEME_CURRENT"], &[], 8) {
            Ok((true, _, out)) => {
                let undo_id = undo::record(id, "Updated lid-close action (default reset = Sleep)", "powercfg", json!({ "subgroup": sub, "setting": setting, "ac": "1", "dc": "1" })).ok();
                make_result(id, "pass", "Updated laptop lid-close behavior", "Undo resets both plugged-in and battery lid actions back to Sleep.", vec!["AC Code".into(), "DC Code".into()], vec![vec![ac.into(), dc.into()]], out, undo_id, started)
            }
            Ok((false, _, err)) | Err(err) => fail_result(id, err, started),
        }
    }
}

fn wake_devices(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(not(target_os = "windows"))]
    {
        return na_result(id, "powercfg wake query requires Windows.", started);
    }
    #[cfg(target_os = "windows")]
    {
        match run_cmd("powercfg", &["/devicequery", "wake_armed"], &[], 8) {
            Ok((true, _, out)) => {
                let rows: Vec<Vec<String>> = out.lines().filter(|l| !l.trim().is_empty()).map(|l| vec![l.trim().to_string()]).collect();
                make_result(id, "info", format!("{} device(s) can wake this laptop", rows.len()), "Disabling wake on mice or USB hubs prevents accidental bag wakeups.", vec!["Wake-Armed Device".into()], rows, out, None, started)
            }
            Ok((false, _, err)) | Err(err) => fail_result(id, err, started),
        }
    }
}

fn wake_device_toggle(id: &str, params: &HashMap<String, String>, started: Instant) -> ToolkitResult {
    #[cfg(not(target_os = "windows"))]
    {
        let _ = params;
        return na_result(id, "powercfg device wake toggle requires Windows.", started);
    }
    #[cfg(target_os = "windows")]
    {
        let dev = match params.get("device").map(|v| validate::validate_safe_name(v, 140)) {
            Some(Ok(d)) => d,
            Some(Err(e)) => return fail_result(id, e, started),
            None => return fail_result(id, "Device name is required.", started),
        };
        let state = params.get("state").map(|v| v.as_str()).unwrap_or("disable");
        let flag = if state == "enable" { "/deviceenablewake" } else { "/devicedisablewake" };
        match run_ps_text("powercfg $env:PROBIQ_F $env:PROBIQ_D", &[("PROBIQ_F", flag), ("PROBIQ_D", &dev)], 10) {
            Ok((true, out)) => make_result(id, "pass", format!("Wake {}d for '{}'", state, dev), "Updated wake permission cleanly.", vec!["Device".into(), "State".into()], vec![vec![dev, state.into()]], out, None, started),
            Ok((false, err)) | Err(err) => fail_result(id, err, started),
        }
    }
}

fn usb_selective_suspend(id: &str, params: &HashMap<String, String>, started: Instant) -> ToolkitResult {
    #[cfg(not(target_os = "windows"))]
    {
        let _ = params;
        return na_result(id, "USB selective suspend requires Windows.", started);
    }
    #[cfg(target_os = "windows")]
    {
        let state = params.get("state").map(|v| v.as_str()).unwrap_or("disabled");
        let val = if state == "enabled" { "1" } else { "0" };
        let prev = if state == "enabled" { "0" } else { "1" };
        let sub = "2a737441-1930-4402-8d77-b2bebba308a3";
        let setting = "48e6b7a6-50f5-4782-a5d4-53bb8f07e226";
        let _ = run_cmd("powercfg", &["/setacvalueindex", "SCHEME_CURRENT", sub, setting, val], &[], 8);
        let _ = run_cmd("powercfg", &["/setdcvalueindex", "SCHEME_CURRENT", sub, setting, val], &[], 8);
        match run_cmd("powercfg", &["/setactive", "SCHEME_CURRENT"], &[], 8) {
            Ok((true, _, out)) => {
                let undo_id = undo::record(id, &format!("USB selective suspend -> {}", state), "powercfg", json!({ "subgroup": sub, "setting": setting, "ac": prev, "dc": prev })).ok();
                make_result(id, "pass", format!("USB selective suspend {}", state), "Disabling often fixes randomly disconnecting USB hubs or audio DACs.", vec!["State".into()], vec![vec![state.into()]], out, undo_id, started)
            }
            Ok((false, _, err)) | Err(err) => fail_result(id, err, started),
        }
    }
}

fn charge_limit_guide(id: &str, started: Instant) -> ToolkitResult {
    let ident = crate::platform::collect_system_identity();
    let mfg = ident.manufacturer.to_lowercase();
    let (brand, guide, app) = if mfg.contains("lenovo") {
        ("Lenovo", "Open Lenovo Vantage -> Power -> Conservation Mode (stops around 75–80%).", "Lenovo Vantage")
    } else if mfg.contains("asus") {
        ("ASUS", "Open MyASUS -> Device Settings -> Battery Care Mode (80% cap).", "MyASUS")
    } else if mfg.contains("dell") {
        ("Dell", "Open Dell Optimizer / Power Manager or BIOS -> Battery Configuration -> Custom (50–80%).", "Dell Optimizer / BIOS")
    } else if mfg.contains("hp") {
        ("HP", "Enter BIOS (F10) -> Configuration -> Adaptive Battery Optimizer / Battery Health Manager.", "HP BIOS (F10)")
    } else if mfg.contains("samsung") {
        ("Samsung", "Open Samsung Settings -> Battery -> Protect Battery (80% / 85% cap).", "Samsung Settings")
    } else if mfg.contains("msi") {
        ("MSI", "Open MSI Center -> System Diagnosis -> Battery Master -> Best for Battery (50–60% or 70–80%).", "MSI Center")
    } else {
        ("Generic OEM", "Check BIOS power settings or your laptop maker's official control utility for 'Battery Health' or 'Conservation Mode'. Probiq never writes undocumented OEM WMI registers.", "OEM Utility / BIOS")
    };
    let rows = vec![
        vec!["Detected Manufacturer".into(), ident.manufacturer],
        vec!["Guide".into(), brand.into()],
        vec!["Official App".into(), app.into()],
        vec!["How to enable 80% cap".into(), guide.into()],
    ];
    make_result(id, "info", format!("80% charge limit guide for {}", brand), guide, vec!["Field".into(), "Value".into()], rows, "", None, started)
}
