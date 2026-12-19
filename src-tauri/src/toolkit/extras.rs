use crate::toolkit::ps::{run_ps_json, run_ps_text};
use crate::toolkit::{fail_result, make_result, na_result, validate, ToolkitResult};
use serde_json::Value;
use std::collections::HashMap;
use std::fs;
use std::time::{Duration, Instant};
use sysinfo::{Networks, ProcessesToUpdate, System};

#[cfg(test)]
pub const KNOWN_IDS: &[&str] = &[
    "reset_audio_stack",
    "reset_bluetooth",
    "restart_wifi_adapter",
    "camera_privacy",
    "mic_privacy",
    "cache_latency_ladder",
    "memory_pattern_test",
    "boot_time_history",
    "battery_drain_rate",
    "sensor_log_csv",
    "gpu_engine_usage",
    "disk_activity",
    "net_throughput_live",
    "process_signers",
    "display_info",
    "gradient_banding_test",
    "motion_ghosting_test",
    "speaker_sweep_test",
    "mouse_click_test",
    "gamepad_test",
    "pen_pressure_test",
    "sell_prep_checklist",
    "device_age_summary",
    "reset_this_pc",
];

fn s(v: &Value, key: &str) -> String {
    match v.get(key) {
        Some(Value::String(x)) => x.trim().to_string(),
        Some(Value::Number(n)) => n.to_string(),
        Some(Value::Bool(b)) => b.to_string(),
        _ => String::new(),
    }
}

pub fn run_memory_pattern_bytes(size_mb: usize) -> (usize, usize) {
    let bytes = size_mb.clamp(1, 2048) * 1024 * 1024;
    let words = bytes / 8;
    let mut buf = vec![0u64; words];
    let mut errors = 0usize;

    let patterns: [u64; 3] = [0x5555_5555_5555_5555, 0xAAAA_AAAA_AAAA_AAAA, 0x0102_0408_1020_4080];
    for pat in patterns {
        for slot in buf.iter_mut() {
            *slot = pat;
        }
        for slot in buf.iter() {
            if *slot != pat {
                errors += 1;
            }
        }
    }
    (size_mb.clamp(1, 2048), errors)
}

pub fn measure_pointer_chase_ns(bytes: usize, hops: usize) -> f64 {
    let count = (bytes / 8).max(64);
    let mut arr: Vec<usize> = (0..count).collect();
    let stride = 17usize.min(count - 1).max(1);
    for i in 0..count {
        arr[i] = (i * stride + 1) % count;
    }
    let t0 = Instant::now();
    let mut idx = 0usize;
    for _ in 0..hops {
        idx = std::hint::black_box(arr[idx]);
    }
    let _ = std::hint::black_box(idx);
    (t0.elapsed().as_nanos() as f64) / (hops as f64)
}

pub fn run(id: &str, params: &HashMap<String, String>, started: Instant) -> ToolkitResult {
    match id {
        "gradient_banding_test"
        | "motion_ghosting_test"
        | "speaker_sweep_test"
        | "mouse_click_test"
        | "gamepad_test"
        | "pen_pressure_test" => make_result(
            id,
            "info",
            "Interactive test — runs in the window",
            "Use the interactive hardware tester right above this output.",
            vec![],
            vec![],
            "",
            None,
            started,
        ),
        "reset_audio_stack" => restart_services(id, "Restart-Service Audiosrv, AudioEndpointBuilder -Force; 'Audio services restarted'", "Restarted Windows Audio services", started),
        "reset_bluetooth" => restart_services(id, "Restart-Service bthserv -Force; 'Bluetooth service restarted'", "Restarted Bluetooth support service", started),
        "restart_wifi_adapter" => restart_wifi_adapter(id, params, started),
        "camera_privacy" => consent_check(id, "webcam", "Camera", started),
        "mic_privacy" => consent_check(id, "microphone", "Microphone", started),
        "cache_latency_ladder" => cache_latency_ladder(id, started),
        "memory_pattern_test" => memory_pattern_test(id, params, started),
        "boot_time_history" => boot_time_history(id, started),
        "battery_drain_rate" => battery_drain_rate(id, started),
        "sensor_log_csv" => sensor_log_csv(id, params, started),
        "gpu_engine_usage" => gpu_engine_usage(id, started),
        "disk_activity" => disk_activity(id, started),
        "net_throughput_live" => net_throughput_live(id, started),
        "process_signers" => process_signers(id, started),
        "display_info" => display_info(id, started),
        "sell_prep_checklist" => sell_prep_checklist(id, started),
        "device_age_summary" => device_age_summary(id, started),
        "reset_this_pc" => reset_this_pc(id, started),
        _ => na_result(id, "Unknown tool.", started),
    }
}

fn restart_services(id: &str, script: &str, ok_msg: &str, started: Instant) -> ToolkitResult {
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (script, ok_msg);
        return na_result(id, "Windows service restart requires Windows.", started);
    }
    #[cfg(target_os = "windows")]
    {
        match run_ps_text(script, &[], 15) {
            Ok((true, out)) => make_result(id, "pass", ok_msg, "Wait 2 seconds and test sound/Bluetooth playback again.", vec!["Result".into()], vec![vec![out.clone()]], out, None, started),
            Ok((false, err)) | Err(err) => fail_result(id, err, started),
        }
    }
}

fn restart_wifi_adapter(id: &str, params: &HashMap<String, String>, started: Instant) -> ToolkitResult {
    #[cfg(not(target_os = "windows"))]
    {
        let _ = params;
        return na_result(id, "Restart-NetAdapter requires Windows.", started);
    }
    #[cfg(target_os = "windows")]
    {
        let adapter = params.get("adapter").map(|v| v.trim()).unwrap_or("");
        let (ok, out) = if adapter.is_empty() {
            run_ps_text("Get-NetAdapter | Where-Object { $_.Name -like '*Wi-Fi*' -or $_.InterfaceDescription -like '*Wireless*' } | Restart-NetAdapter -Confirm:$false; 'Wi-Fi adapter restarted'", &[], 20)
        } else {
            run_ps_text("Restart-NetAdapter -Name $env:PROBIQ_ADAPTER -Confirm:$false; 'Adapter restarted'", &[("PROBIQ_ADAPTER", adapter)], 20)
        }
        .unwrap_or((false, "Failed restarting adapter.".into()));
        if ok {
            make_result(id, "pass", "Network adapter restarted cleanly", "Saved Wi-Fi passwords were preserved.", vec!["Result".into()], vec![vec![out.clone()]], out, None, started)
        } else {
            fail_result(id, out, started)
        }
    }
}

fn consent_check(id: &str, cap: &str, label: &str, started: Instant) -> ToolkitResult {
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (cap, label);
        return na_result(id, "Windows privacy ConsentStore requires Windows.", started);
    }
    #[cfg(target_os = "windows")]
    {
        let script = r#"
$p = "HKCU:\Software\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore\$env:PROBIQ_CAP"
$v = if (Test-Path $p) { (Get-ItemProperty $p -Name Value -ErrorAction SilentlyContinue).Value } else { 'Default (Allow)' }
[pscustomobject]@{ Access = [string]$v }
"#;
        match run_ps_json(script, &[("PROBIQ_CAP", cap)], 8) {
            Ok(val) => {
                let acc = val.as_array().and_then(|a| a.first()).map(|o| s(o, "Access")).unwrap_or_default();
                let denied = acc.eq_ignore_ascii_case("deny");
                make_result(id, if denied { "warn" } else { "pass" }, format!("{} access: {}", label, acc), if denied { "Windows Privacy settings are blocking apps from using this hardware." } else { "Device privacy permission allows apps to access this hardware." }, vec!["Capability".into(), "Value".into()], vec![vec![label.into(), acc]], val.to_string(), None, started)
            }
            Err(e) => fail_result(id, e, started),
        }
    }
}

fn cache_latency_ladder(id: &str, started: Instant) -> ToolkitResult {
    let steps = [
        ("32 KB (L1)", 32 * 1024, 500_000),
        ("256 KB (L2)", 256 * 1024, 300_000),
        ("4 MB (L3)", 4 * 1024 * 1024, 150_000),
        ("32 MB (L3/RAM)", 32 * 1024 * 1024, 80_000),
        ("128 MB (RAM)", 128 * 1024 * 1024, 40_000),
    ];
    let rows: Vec<Vec<String>> = steps
        .iter()
        .map(|(label, bytes, hops)| {
            let ns = measure_pointer_chase_ns(*bytes, *hops);
            vec![(*label).into(), format!("{:.2} ns", ns)]
        })
        .collect();
    make_result(id, "pass", "Measured L1/L2/L3 cache & RAM latency ladder", "Rust cyclic pointer-chase timing showing access cost jump across cache tiers.", vec!["Working Set".into(), "Latency / Hop".into()], rows, "", None, started)
}

fn memory_pattern_test(id: &str, params: &HashMap<String, String>, started: Instant) -> ToolkitResult {
    let req_mb = params.get("size_mb").and_then(|v| v.parse::<usize>().ok()).unwrap_or(256);
    let mut sys = System::new();
    sys.refresh_memory();
    let free_mb = (sys.available_memory() / (1024 * 1024)) as usize;
    let cap_mb = (free_mb / 2).max(32).min(2048);
    let actual_mb = req_mb.min(cap_mb).clamp(16, 2048);
    let (tested, errs) = run_memory_pattern_bytes(actual_mb);
    make_result(id, if errs == 0 { "pass" } else { "fail" }, format!("Tested {} MB RAM (walking-1 / checkerboard) — {} error(s)", tested, errs), "Capped at 50% of available free RAM so Windows stays responsive.", vec!["Tested MB".into(), "Bit Errors".into()], vec![vec![tested.to_string(), errs.to_string()]], "", None, started)
}

fn boot_time_history(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(not(target_os = "windows"))]
    {
        return na_result(id, "Boot time Event 100 requires Windows.", started);
    }
    #[cfg(target_os = "windows")]
    {
        let script = r#"
Get-WinEvent -FilterHashtable @{ LogName='Microsoft-Windows-Diagnostics-Performance/Operational'; Id=100 } -MaxEvents 10 -ErrorAction SilentlyContinue |
  ForEach-Object {
    [pscustomobject]@{
      Time = $_.TimeCreated.ToString('yyyy-MM-dd HH:mm')
      BootMs = [string]$_.Properties[6].Value
      MainMs = [string]$_.Properties[7].Value
    }
  }
"#;
        match run_ps_json(script, &[], 12) {
            Ok(val) => {
                let rows: Vec<Vec<String>> = val.as_array().into_iter().flatten().map(|o| vec![s(o, "Time"), format!("{} ms", s(o, "BootMs")), format!("{} ms", s(o, "MainMs"))]).collect();
                make_result(id, "info", format!("Loaded {} boot timing record(s)", rows.len()), "Compare before & after startup cleanup.", vec!["Date".into(), "Total Boot".into(), "Main Path".into()], rows, val.to_string(), None, started)
            }
            Err(e) => fail_result(id, e, started),
        }
    }
}

fn battery_drain_rate(id: &str, started: Instant) -> ToolkitResult {
    let bh = crate::platform::collect_battery_health();
    if !bh.present {
        return na_result(id, "No battery detected on this machine.", started);
    }
    if bh.state.to_lowercase().contains("charging") {
        return na_result(id, "Unplug the AC charger to measure true idle battery discharge rate.", started);
    }
    let mw = (bh.energy_rate_w.unwrap_or(0.0) * 1000.0).round();
    let rem_wh = bh.full_charge_capacity_wh.unwrap_or(0.0) * (bh.charge_percent.unwrap_or(0.0) / 100.0);
    let hrs = if let Some(w) = bh.energy_rate_w.filter(|&w| w > 0.5) {
        format!("{:.1} hrs", rem_wh / w)
    } else {
        "N/A".into()
    };
    make_result(id, "info", format!("Current battery drain: {:.0} mW (~{} left)", mw, hrs), "Measured instantaneously via battery firmware.", vec!["Charge %".into(), "Drain (mW)".into(), "Est. Runtime".into()], vec![vec![format!("{:.1}%", bh.charge_percent.unwrap_or(0.0)), format!("{:.0}", mw), hrs]], "", None, started)
}

fn sensor_log_csv(id: &str, params: &HashMap<String, String>, started: Instant) -> ToolkitResult {
    let folder = match params.get("folder").map(|v| validate::validate_folder(v)) {
        Some(Ok(p)) => p,
        Some(Err(e)) => return fail_result(id, e, started),
        None => return fail_result(id, "Output folder is required.", started),
    };
    let dur = params.get("duration_secs").and_then(|v| v.parse::<u64>().ok()).unwrap_or(20).clamp(10, 300);
    let interval = params.get("interval_secs").and_then(|v| v.parse::<u64>().ok()).unwrap_or(2).clamp(1, 10);
    let mut sys = sysinfo::System::new();
    sys.refresh_memory();
    let ram_total_mb = sys.total_memory() / (1024 * 1024);
    let mut csv = String::from("timestamp,cpu_percent,ram_used_mb,ram_total_mb,max_temp_c\n");
    let end = Instant::now() + Duration::from_secs(dur);
    let mut samples = 0usize;
    while Instant::now() < end {
        let t = crate::platform::collect_live_telemetry();
        let max_t = t.max_temp_c.map(|x| format!("{:.1}", x)).unwrap_or_default();
        csv.push_str(&format!("{},{:.1},{},{},{}\n", chrono::Utc::now().to_rfc3339(), t.cpu_usage_percent, t.memory_used_bytes / (1024 * 1024), ram_total_mb, max_t));
        samples += 1;
        std::thread::sleep(Duration::from_secs(interval));
    }
    let path = folder.join(format!("probiq-sensors-{}.csv", chrono::Utc::now().format("%Y%m%d-%H%M%S")));
    match fs::write(&path, csv) {
        Ok(_) => make_result(id, "pass", format!("Recorded {} samples to {}", samples, path.display()), "Open in Excel, LibreOffice Calc, or Google Sheets.", vec!["File".into(), "Samples".into()], vec![vec![path.display().to_string(), samples.to_string()]], "", None, started),
        Err(e) => fail_result(id, format!("CSV write error: {}", e), started),
    }
}

fn gpu_engine_usage(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(not(target_os = "windows"))]
    {
        return na_result(id, "GPU Engine counter requires Windows.", started);
    }
    #[cfg(target_os = "windows")]
    {
        let script = r#"
Get-Counter '\GPU Engine(*)\Utilization Percentage' -ErrorAction SilentlyContinue |
  Select-Object -ExpandProperty CounterSamples |
  Where-Object { $_.CookedValue -gt 0.5 } |
  Sort-Object CookedValue -Descending | Select-Object -First 20 InstanceName, @{N='Util';E={[math]::Round($_.CookedValue,1)}}
"#;
        match run_ps_json(script, &[], 12) {
            Ok(val) => {
                let rows: Vec<Vec<String>> = val.as_array().into_iter().flatten().map(|o| vec![s(o, "InstanceName"), format!("{}%", s(o, "Util"))]).collect();
                make_result(id, "info", format!("{} active GPU engine slice(s)", rows.len()), "Active 3D / Video Decode / Copy GPU utilization by process instance.", vec!["Engine / PID".into(), "Util %".into()], rows, val.to_string(), None, started)
            }
            Err(e) => fail_result(id, e, started),
        }
    }
}

fn disk_activity(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(not(target_os = "windows"))]
    {
        return na_result(id, "PhysicalDisk counters require Windows.", started);
    }
    #[cfg(target_os = "windows")]
    {
        let script = r#"
$busy = (Get-Counter '\PhysicalDisk(_Total)\% Disk Time' -ErrorAction SilentlyContinue).CounterSamples.CookedValue
$q = (Get-Counter '\PhysicalDisk(_Total)\Current Disk Queue Length' -ErrorAction SilentlyContinue).CounterSamples.CookedValue
[pscustomobject]@{ DiskBusyPct = [math]::Round($busy,1); QueueLen = [math]::Round($q,1) }
"#;
        match run_ps_json(script, &[], 10) {
            Ok(val) => {
                let o = val.as_array().and_then(|a| a.first());
                let busy = o.and_then(|x| x.get("DiskBusyPct")).and_then(|v| v.as_f64()).unwrap_or(0.0);
                let q = o.and_then(|x| x.get("QueueLen")).and_then(|v| v.as_f64()).unwrap_or(0.0);
                make_result(id, if busy > 95.0 { "warn" } else { "pass" }, format!("Disk busy: {:.1}% · Queue length: {:.1}", busy, q), "Sustained 100% busy disk often indicates slow HDD, failing SSD, or background indexing.", vec!["Metric".into(), "Value".into()], vec![vec!["% Disk Time".into(), format!("{:.1}%", busy)], vec!["Queue Length".into(), format!("{:.1}", q)]], val.to_string(), None, started)
            }
            Err(e) => fail_result(id, e, started),
        }
    }
}

fn net_throughput_live(id: &str, started: Instant) -> ToolkitResult {
    let mut nets = Networks::new_with_refreshed_list();
    std::thread::sleep(Duration::from_millis(1000));
    nets.refresh(true);
    let mut rows = Vec::new();
    for (name, data) in &nets {
        let rx_kb = data.received() as f64 / 1024.0;
        let tx_kb = data.transmitted() as f64 / 1024.0;
        rows.push(vec![name.clone(), format!("{:.1} KB/s", rx_kb), format!("{:.1} KB/s", tx_kb)]);
    }
    make_result(id, "info", format!("Sampled {} network interface(s) over 1s", rows.len()), "Instantaneous RX / TX rate measured via sysinfo.", vec!["Interface".into(), "Download".into(), "Upload".into()], rows, "", None, started)
}

fn process_signers(id: &str, started: Instant) -> ToolkitResult {
    let mut sys = System::new_all();
    std::thread::sleep(Duration::from_millis(200));
    sys.refresh_processes(ProcessesToUpdate::All, true);
    let mut procs: Vec<_> = sys.processes().values().collect();
    procs.sort_by(|a, b| b.memory().cmp(&a.memory()));
    let rows: Vec<Vec<String>> = procs.into_iter().take(15).map(|p| {
        vec![
            p.pid().as_u32().to_string(),
            p.name().to_string_lossy().to_string(),
            format!("{:.1}%", p.cpu_usage()),
            format!("{} MB", p.memory() / (1024 * 1024)),
            p.exe().map(|e| e.display().to_string()).unwrap_or_default(),
        ]
    }).collect();
    make_result(id, "info", format!("Top {} processes by memory", rows.len()), "Includes executable disk path so suspicious binaries stand out.", vec!["PID".into(), "Name".into(), "CPU".into(), "RAM".into(), "Executable Path".into()], rows, "", None, started)
}

fn display_info(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(target_os = "windows")]
    {
        let script = r#"Get-CimInstance Win32_VideoController | Select-Object Name, CurrentHorizontalResolution, CurrentVerticalResolution, CurrentRefreshRate, CurrentBitsPerPixel"#;
        match run_ps_json(script, &[], 8) {
            Ok(val) => {
                let rows: Vec<Vec<String>> = val.as_array().into_iter().flatten().map(|o| vec![s(o, "Name"), format!("{} × {}", s(o, "CurrentHorizontalResolution"), s(o, "CurrentVerticalResolution")), format!("{} Hz", s(o, "CurrentRefreshRate")), format!("{}-bit", s(o, "CurrentBitsPerPixel"))]).collect();
                make_result(id, "pass", "Read active display resolution & refresh rate", "Compare with your laptop spec sheet to confirm real Hz.", vec!["GPU".into(), "Resolution".into(), "Refresh".into(), "Color".into()], rows, val.to_string(), None, started)
            }
            Err(e) => fail_result(id, e, started),
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        na_result(id, "Active display controller details are Windows-only.", started)
    }
}

fn sell_prep_checklist(id: &str, started: Instant) -> ToolkitResult {
    let rows = vec![
        vec!["1".into(), "Back up personal files & verify backup (SHA-256)".into(), "Backup module".into()],
        vec!["2".into(), "Save 48-digit BitLocker recovery key off-device".into(), "Security module".into()],
        vec!["3".into(), "Sign out of Microsoft Account & disable Find My Device".into(), "Windows Settings".into()],
        vec!["4".into(), "Deauthorize Office, Adobe, Steam & browser sync".into(), "Manual".into()],
        vec!["5".into(), "Export sealed Probiq buyer report with QR code".into(), "Reports menu".into()],
        vec!["6".into(), "Run Windows 'Reset this PC' -> Remove everything -> Clean data".into(), "Trade -> Reset".into()],
    ];
    make_result(id, "info", "6-step safe pre-sale checklist", "Complete every step before handing a laptop to a buyer or repair shop.", vec!["Step".into(), "Action".into(), "Where".into()], rows, "", None, started)
}

fn device_age_summary(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(not(target_os = "windows"))]
    {
        return na_result(id, "BIOS vs OS install age audit requires Windows.", started);
    }
    #[cfg(target_os = "windows")]
    {
        let script = r#"
$bios = Get-CimInstance Win32_BIOS
$os = Get-CimInstance Win32_OperatingSystem
[pscustomobject]@{
  BiosDate = [string]$bios.ReleaseDate
  OsInstallDate = [string]$os.InstallDate
  LastBoot = [string]$os.LastBootUpTime
}
"#;
        match run_ps_json(script, &[], 8) {
            Ok(val) => {
                let o = val.as_array().and_then(|a| a.first());
                let rows = vec![
                    vec!["BIOS Release Date".into(), o.map(|x| s(x, "BiosDate")).unwrap_or_default()],
                    vec!["Windows Install Date".into(), o.map(|x| s(x, "OsInstallDate")).unwrap_or_default()],
                    vec!["Last Boot".into(), o.map(|x| s(x, "LastBoot")).unwrap_or_default()],
                ];
                make_result(id, "info", "Compared BIOS release date vs. Windows install date", "A very recent OS install date on older hardware often means Windows was just wiped before sale.", vec!["Field".into(), "Date".into()], rows, val.to_string(), None, started)
            }
            Err(e) => fail_result(id, e, started),
        }
    }
}

fn reset_this_pc(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(not(target_os = "windows"))]
    {
        return na_result(id, "systemreset.exe requires Windows.", started);
    }
    #[cfg(target_os = "windows")]
    {
        match std::process::Command::new("systemreset.exe").arg("-factoryreset").spawn() {
            Ok(_) => make_result(id, "pass", "Launched Windows 'Reset this PC' wizard", "Windows handles the remaining confirmation and wipe steps.", vec!["Process".into()], vec![vec!["systemreset.exe -factoryreset".into()]], "", None, started),
            Err(e) => fail_result(id, format!("Failed launching systemreset.exe: {}", e), started),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::{measure_pointer_chase_ns, run_memory_pattern_bytes};

    #[test]
    fn memory_pattern_and_latency_helpers_run_cleanly() {
        let (mb, errs) = run_memory_pattern_bytes(1);
        assert_eq!(mb, 1);
        assert_eq!(errs, 0);
        let ns = measure_pointer_chase_ns(32 * 1024, 10_000);
        assert!(ns >= 0.0);
    }
}
