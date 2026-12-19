use crate::toolkit::ps::{run_cmd, run_ps_json};
use crate::toolkit::{fail_result, make_result, na_result, undo, validate, ToolkitResult};
use serde_json::json;
use std::collections::HashMap;
use std::time::Instant;

#[cfg(test)]
pub const KNOWN_IDS: &[&str] = &[
    "thermal_zones",
    "throttle_live",
    "max_processor_state",
    "boost_mode",
    "cooling_policy",
    "get_fan_tools",
];

pub fn run(id: &str, params: &HashMap<String, String>, started: Instant) -> ToolkitResult {
    match id {
        "thermal_zones" => thermal_zones(id, started),
        "throttle_live" => throttle_live(id, started),
        "max_processor_state" => max_processor_state(id, params, started),
        "boost_mode" => boost_mode(id, params, started),
        "cooling_policy" => cooling_policy(id, params, started),
        "get_fan_tools" => get_fan_tools(id, params, started),
        _ => na_result(id, "Unknown thermals tool.", started),
    }
}

fn thermal_zones(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(target_os = "windows")]
    {
        let script = r#"Get-CimInstance -Namespace root\wmi -ClassName MSAcpi_ThermalZoneTemperature -ErrorAction SilentlyContinue | Select-Object InstanceName, @{N='TempC';E={[math]::Round(($_.CurrentTemperature / 10) - 273.15, 1)}}"#;
        match run_ps_json(script, &[], 10) {
            Ok(val) => {
                let rows: Vec<Vec<String>> = val.as_array().into_iter().flatten().map(|o| {
                    vec![
                        o.get("InstanceName").and_then(|v| v.as_str()).unwrap_or("").to_string(),
                        format!("{} °C", o.get("TempC").and_then(|v| v.as_f64()).unwrap_or(0.0)),
                    ]
                }).collect();
                if rows.is_empty() {
                    return na_result(id, "ACPI thermal zones not exposed by this laptop's firmware.", started);
                }
                make_result(id, "pass", format!("{} ACPI thermal zone(s) read", rows.len()), "Firmware-reported temperatures (±2°C typical).", vec!["Zone".into(), "Temp".into()], rows, val.to_string(), None, started)
            }
            Err(e) => na_result(id, format!("Thermal zones unavailable: {}", e), started),
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        match crate::toolkit::ps::run_sh("cat /sys/class/thermal/thermal_zone*/temp 2>/dev/null | head -n 10", &[], 6) {
            Ok((true, out)) if !out.is_empty() => make_result(id, "info", "Linux thermal zones read", "Values are millidegrees Celsius.", vec!["Zone m°C".into()], out.lines().map(|l| vec![l.to_string()]).collect(), out, None, started),
            _ => na_result(id, "Thermal zones unavailable.", started),
        }
    }
}

fn throttle_live(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(not(target_os = "windows"))]
    {
        return na_result(id, "Performance counter throttling check requires Windows.", started);
    }
    #[cfg(target_os = "windows")]
    {
        let script = r#"
$samples = @()
for ($i = 0; $i -lt 5; $i++) {
  $p = (Get-Counter '\Processor Information(_Total)\% Processor Performance' -ErrorAction SilentlyContinue).CounterSamples.CookedValue
  $lim = (Get-Counter '\Processor Information(_Total)\% Performance Limit' -ErrorAction SilentlyContinue).CounterSamples.CookedValue
  $samples += [pscustomobject]@{ Sample=$i+1; PerfPct=[math]::Round($p,1); LimitPct=[math]::Round($lim,1) }
  Start-Sleep -Seconds 1
}
$samples
"#;
        match run_ps_json(script, &[], 20) {
            Ok(val) => {
                let arr = val.as_array().cloned().unwrap_or_default();
                let min_lim = arr.iter().filter_map(|o| o.get("LimitPct").and_then(|v| v.as_f64())).fold(100.0f64, f64::min);
                let rows: Vec<Vec<String>> = arr.iter().map(|o| {
                    vec![
                        o.get("Sample").and_then(|v| v.as_u64()).unwrap_or(0).to_string(),
                        format!("{}%", o.get("PerfPct").and_then(|v| v.as_f64()).unwrap_or(0.0)),
                        format!("{}%", o.get("LimitPct").and_then(|v| v.as_f64()).unwrap_or(100.0)),
                    ]
                }).collect();
                let status = if min_lim < 90.0 { "warn" } else { "pass" };
                make_result(id, status, format!("Lowest performance limit: {:.1}%", min_lim), if min_lim < 90.0 { "Windows indicates power or thermal throttling below 90%." } else { "No active CPU performance-limit cap detected during sampling." }, vec!["Sample".into(), "CPU Perf".into(), "Perf Limit".into()], rows, val.to_string(), None, started)
            }
            Err(e) => fail_result(id, e, started),
        }
    }
}

fn max_processor_state(id: &str, params: &HashMap<String, String>, started: Instant) -> ToolkitResult {
    #[cfg(not(target_os = "windows"))]
    {
        let _ = params;
        return na_result(id, "PROCTHROTTLEMAX requires Windows.", started);
    }
    #[cfg(target_os = "windows")]
    {
        let pct = match params.get("percent").map(|v| validate::validate_number(v, 50, 100)) {
            Some(Ok(n)) => n.to_string(),
            Some(Err(e)) => return fail_result(id, e, started),
            None => "99".to_string(),
        };
        let sub = "54533251-82be-4824-96c1-47b60b740d00";
        let setting = "bc5038f7-23e0-4960-96da-33abaf5935ec";
        let _ = run_cmd("powercfg", &["/setacvalueindex", "SCHEME_CURRENT", sub, setting, &pct], &[], 8);
        let _ = run_cmd("powercfg", &["/setdcvalueindex", "SCHEME_CURRENT", sub, setting, &pct], &[], 8);
        match run_cmd("powercfg", &["/setactive", "SCHEME_CURRENT"], &[], 8) {
            Ok((true, _, out)) => {
                let undo_id = undo::record(id, &format!("Max CPU state -> {}% (undo resets to 100%)", pct), "powercfg", json!({ "subgroup": sub, "setting": setting, "ac": "100", "dc": "100" })).ok();
                make_result(id, "pass", format!("Set max processor state to {}%", pct), "Setting 99% suppresses turbo spikes for quieter, cooler fans.", vec!["Max CPU %".into()], vec![vec![format!("{}%", pct)]], out, undo_id, started)
            }
            Ok((false, _, err)) | Err(err) => fail_result(id, err, started),
        }
    }
}

fn boost_mode(id: &str, params: &HashMap<String, String>, started: Instant) -> ToolkitResult {
    #[cfg(not(target_os = "windows"))]
    {
        let _ = params;
        return na_result(id, "PERFBOOSTMODE requires Windows.", started);
    }
    #[cfg(target_os = "windows")]
    {
        let mode = params.get("mode").map(|v| v.as_str()).unwrap_or("efficient_aggressive");
        let val = match mode {
            "disabled" => "0",
            "enabled" => "1",
            "aggressive" => "2",
            "efficient_enabled" => "3",
            "efficient_aggressive" => "4",
            _ => return fail_result(id, "Invalid boost mode.", started),
        };
        let sub = "54533251-82be-4824-96c1-47b60b740d00";
        let setting = "be337238-0d82-4146-a960-4f3749d470c7";
        let _ = run_cmd("powercfg", &["-attributes", sub, setting, "-ATTRIB_HIDE"], &[], 8);
        let _ = run_cmd("powercfg", &["/setacvalueindex", "SCHEME_CURRENT", sub, setting, val], &[], 8);
        let _ = run_cmd("powercfg", &["/setdcvalueindex", "SCHEME_CURRENT", sub, setting, val], &[], 8);
        match run_cmd("powercfg", &["/setactive", "SCHEME_CURRENT"], &[], 8) {
            Ok((true, _, out)) => {
                let undo_id = undo::record(id, &format!("CPU Turbo Boost mode -> {} (undo -> aggressive)", mode), "powercfg", json!({ "subgroup": sub, "setting": setting, "ac": "2", "dc": "2" })).ok();
                make_result(id, "pass", format!("Turbo Boost mode set to '{}'", mode), "Unhid PERFBOOSTMODE and applied across AC/DC.", vec!["Mode".into(), "Value".into()], vec![vec![mode.into(), val.into()]], out, undo_id, started)
            }
            Ok((false, _, err)) | Err(err) => fail_result(id, err, started),
        }
    }
}

fn cooling_policy(id: &str, params: &HashMap<String, String>, started: Instant) -> ToolkitResult {
    #[cfg(not(target_os = "windows"))]
    {
        let _ = params;
        return na_result(id, "SYSCOOLPOL requires Windows.", started);
    }
    #[cfg(target_os = "windows")]
    {
        let policy = params.get("policy").map(|v| v.as_str()).unwrap_or("active");
        let val = if policy == "passive" { "0" } else { "1" };
        let prev = if policy == "passive" { "1" } else { "0" };
        let sub = "54533251-82be-4824-96c1-47b60b740d00";
        let setting = "94d3a615-a899-4ac5-ae2b-e4d8f634367f";
        let _ = run_cmd("powercfg", &["/setacvalueindex", "SCHEME_CURRENT", sub, setting, val], &[], 8);
        let _ = run_cmd("powercfg", &["/setdcvalueindex", "SCHEME_CURRENT", sub, setting, val], &[], 8);
        match run_cmd("powercfg", &["/setactive", "SCHEME_CURRENT"], &[], 8) {
            Ok((true, _, out)) => {
                let undo_id = undo::record(id, &format!("Cooling policy -> {}", policy), "powercfg", json!({ "subgroup": sub, "setting": setting, "ac": prev, "dc": prev })).ok();
                make_result(id, "pass", format!("Cooling policy set to {}", policy), "Active spins fans first; Passive lowers clocks first for silence.", vec!["Policy".into()], vec![vec![policy.into()]], out, undo_id, started)
            }
            Ok((false, _, err)) | Err(err) => fail_result(id, err, started),
        }
    }
}

fn get_fan_tools(id: &str, params: &HashMap<String, String>, started: Instant) -> ToolkitResult {
    #[cfg(not(target_os = "windows"))]
    {
        let _ = params;
        return na_result(id, "LibreHardwareMonitor / HWiNFO are Windows-only.", started);
    }
    #[cfg(target_os = "windows")]
    {
        let tool = params.get("tool").map(|v| v.as_str()).unwrap_or("LibreHardwareMonitor.LibreHardwareMonitor");
        match run_cmd("winget", &["install", "--id", tool, "--exact", "--silent", "--accept-package-agreements", "--accept-source-agreements", "--disable-interactivity"], &[], 180) {
            Ok((true, _, out)) => make_result(id, "pass", format!("Installed official {}", tool), "Installed from official WinGet source — never bundled in Probiq.", vec!["Package".into()], vec![vec![tool.into()]], out, None, started),
            Ok((false, _, err)) | Err(err) => fail_result(id, err, started),
        }
    }
}
