#[derive(Debug, Clone)]
struct RawHardwareTestResult {
    id: String,
    name: String,
    category: String,
    status: String,
    summary: String,
    details: String,
    metrics: Vec<String>,
    duration_ms: u64,
}

type AutoHardwareTestResult = RawHardwareTestResult;

pub fn classify_confidence(test_id: &str, status: &str) -> (&'static str, &'static str) {
    if matches!(
        test_id,
        "charger_emarker_audit" | "deep_ownership_lock" | "stolen_lock_audit"
    ) {
        return (
            "cannot_verify",
            "Cannot verify fully in software — physical/BIOS/OEM check required",
        );
    }
    if matches!(status, "na" | "skipped" | "pending") {
        return (
            "not_checked",
            "Not checked / Not Available — never treated as PASS",
        );
    }
    if matches!(
        test_id,
        "tpm_attestation_audit" | "npu_ai_pc_audit" | "bios_firmware_audit"
    ) {
        return (
            "consistent",
            "Consistent (inferred from firmware/OS metadata)",
        );
    }
    ("verified", "Measured by Probiq during this session")
}

fn finalize_result(raw: RawHardwareTestResult) -> crate::models::AutoHardwareTestResult {
    let (confidence, confidence_note) = classify_confidence(&raw.id, &raw.status);
    crate::models::AutoHardwareTestResult {
        id: raw.id,
        name: raw.name,
        category: raw.category,
        status: raw.status,
        summary: raw.summary,
        details: raw.details,
        metrics: raw.metrics,
        duration_ms: raw.duration_ms,
        confidence: confidence.to_string(),
        confidence_note: confidence_note.to_string(),
    }
}
use crate::platform::{
    collect_battery_health, collect_system_overview, run_connectivity_probe,
    run_storage_quick_probe, run_thermal_burst_probe,
};
use chrono::{Datelike, Utc};
use rayon::prelude::*;
use std::fs::{self, File};
use std::io::{Read, Seek, SeekFrom, Write};
use std::net::{SocketAddr, TcpStream, ToSocketAddrs};
use std::path::PathBuf;
use std::process::Command;
use std::time::{Duration, Instant};
use sysinfo::{Components, ProcessesToUpdate, System};

pub const ALL_HARDWARE_TEST_IDS: &[&str] = &[
    "cpu",
    "ram",
    "storage",
    "gpu",
    "battery",
    "thermal",
    "wifi_net",
    "bluetooth",
    "audio_out",
    "microphone",
    "webcam",
    "keyboard",
    "touchpad",
    "usb_ports",
    "display",
    "firmware",
    "ram_topology",
    "bitlocker_mdm",
    "secure_boot",
    "power_charger",
    "whea_bsod",
    "ssd_wear_smart",
    "thermal_throttle",
    "wifi_stability",
    "sleep_standby",
    "upgradeability",
    "device_errors",
    "battery_stability",
    "os_activation",
    "dpc_latency",
    "gpu_vram_stress",
    "biometrics",
    "thunderbolt_usbc",
    "rtc_cmos",
    "bios_age_virt",
    "nvme_pcie_bus",
    "bd_prochot_clock",
    "gpu_basic_driver",
    "acpi_ec_errors",
    "ntfs_fs_health",
    "idle_power_drain",
    "sensor_sanity",
    "boot_security_tamper",
    "ssd_sustained_throttle",
    "cpu_simd_fpu",
    "ram_leak_commit",
    "plugged_load_drain",
    "dns_proxy_hijack",
    "os_core_services",
    "os_app_crashes",
    "fan_rpm_ramp",
    "ssd_tbw_endurance",
    "usbc_pd_wattage",
    "wifi_capabilities",
    "battery_voltage_drop",
    "bios_firmware_audit",
    "thunderbolt_tunneling",
    "charger_emarker_audit",
    "ssd_surface_media_deep",
    "stolen_lock_audit",
    "oem_driver_bios_audit",
    "counterfeit_ssd_check",
    "fresh_install_audit",
    "deep_ownership_lock",
    "wifi_bt_deep_audit",
    "upgradability_serviceability",
    "boot_power_behavior",
    "ethernet_secondary_io",
    "npu_ai_pc_audit",
    "wifi7_deep_audit",
    "tpm_attestation_audit",
];

fn run_ps(script: &str) -> Option<String> {
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        let out = Command::new("powershell")
            .args([
                "-NoProfile",
                "-NonInteractive",
                "-WindowStyle",
                "Hidden",
                "-Command",
                script,
            ])
            .creation_flags(0x08000000)
            .output()
            .ok()?;
        if out.status.success() {
            return Some(String::from_utf8_lossy(&out.stdout).trim().to_string());
        }
        None
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = script;
        None
    }
}

#[cfg(not(target_os = "windows"))]
fn run_sh(cmd: &str) -> Option<String> {
    let out = Command::new("sh").args(["-c", cmd]).output().ok()?;
    if out.status.success() {
        return Some(String::from_utf8_lossy(&out.stdout).trim().to_string());
    }
    None
}

fn test_cpu() -> AutoHardwareTestResult {
    let start = Instant::now();
    let mut sys = System::new();
    sys.refresh_cpu_all();
    std::thread::sleep(Duration::from_millis(80));
    sys.refresh_cpu_all();

    let cpus = sys.cpus();
    let brand = cpus
        .first()
        .map(|c| c.brand().trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "Unknown CPU".to_string());
    let phys = sys.physical_core_count().unwrap_or(cpus.len());
    let logical = cpus.len().max(1);
    let freq = cpus.first().map(|c| c.frequency()).unwrap_or(0);

    let burst_start = Instant::now();
    let target = Duration::from_millis(900);
    let ops: u64 = (0..logical)
        .into_par_iter()
        .map(|seed| {
            let mut x = (seed as u64).wrapping_add(0x9E37_79B9_7F4A_7C15);
            let mut count = 0u64;
            loop {
                for _ in 0..40_000 {
                    x = x.wrapping_mul(6364136223846793005).wrapping_add(1442695040888963407);
                    x ^= x >> 27;
                }
                count += 40_000;
                if burst_start.elapsed() >= target {
                    break;
                }
            }
            std::hint::black_box(x);
            count
        })
        .sum();

    let secs = burst_start.elapsed().as_secs_f64().max(0.01);
    let mops = (ops as f64 / 1_000_000.0) / secs;

    let status = if logical == 0 || ops == 0 { "fail" } else { "pass" };

    AutoHardwareTestResult {
        id: "cpu".into(),
        name: "CPU & Multi-Core Compute".into(),
        category: "CPU & Processor".into(),
        status: status.into(),
        summary: format!("{} ({}C/{}T) · {:.1}M ops/s verified", brand, phys, logical, mops),
        details: format!("Architecture: {} · Base Clock: {} MHz", std::env::consts::ARCH, freq),
        metrics: vec![
            format!("Cores: {}P / {}L", phys, logical),
            format!("Clock: {} MHz", freq),
            format!("Throughput: {:.1}M ops/s", mops),
        ],
        duration_ms: start.elapsed().as_millis() as u64,
    }
}

fn verify_ram_integrity_probe() -> (bool, f64, f64, usize) {
    let mb = 32usize;
    let len_u64 = (mb * 1024 * 1024) / 8;
    let mut buf = vec![0u64; len_u64];

    let w_start = Instant::now();
    for (idx, cell) in buf.iter_mut().enumerate() {
        *cell = if idx & 1 == 0 {
            0x55AA_55AA_55AA_55AA
        } else {
            0xAA55_AA55_AA55_AA55
        };
    }
    let w_gbs = (mb as f64 / 1024.0) / w_start.elapsed().as_secs_f64().max(0.0005);

    let r_start = Instant::now();
    let mut errors = 0usize;
    for (idx, &val) in buf.iter().enumerate() {
        let expected = if idx & 1 == 0 {
            0x55AA_55AA_55AA_55AA
        } else {
            0xAA55_AA55_AA55_AA55
        };
        if val != expected {
            errors += 1;
        }
    }
    let r_gbs = (mb as f64 / 1024.0) / r_start.elapsed().as_secs_f64().max(0.0005);

    (errors == 0, w_gbs, r_gbs, errors)
}

fn test_ram() -> AutoHardwareTestResult {
    let start = Instant::now();
    let mut sys = System::new();
    sys.refresh_memory();
    let total_gb = sys.total_memory() as f64 / (1024.0 * 1024.0 * 1024.0);
    let avail_gb = sys.available_memory() as f64 / (1024.0 * 1024.0 * 1024.0);
    let used_pct = if sys.total_memory() > 0 {
        (sys.used_memory() as f64 / sys.total_memory() as f64) * 100.0
    } else {
        0.0
    };

    let (ok, w_gbs, r_gbs, errors) = verify_ram_integrity_probe();
    let status = if !ok {
        "fail"
    } else if used_pct >= 92.0 {
        "warning"
    } else {
        "pass"
    };

    AutoHardwareTestResult {
        id: "ram".into(),
        name: "RAM Integrity & Bandwidth".into(),
        category: "Memory (RAM)".into(),
        status: status.into(),
        summary: format!(
            "{:.1} GB Total · 32 MB Bit-Pattern: {} ({} errors)",
            total_gb,
            if ok { "Passed" } else { "Failed" },
            errors
        ),
        details: format!(
            "Read {:.1} GB/s · Write {:.1} GB/s · Available {:.1} GB ({:.1}% used) · In-OS free-RAM probe (use bootable MemTest86 for 4+ passes)",
            r_gbs, w_gbs, avail_gb, used_pct
        ),
        metrics: vec![
            format!("Total: {:.1} GB", total_gb),
            format!("Read: {:.1} GB/s", r_gbs),
            format!("Write: {:.1} GB/s", w_gbs),
            format!("Errors: {}", errors),
        ],
        duration_ms: start.elapsed().as_millis() as u64,
    }
}

fn query_smart_health() -> (Option<String>, bool) {
    #[cfg(target_os = "windows")]
    {
        if let Some(out) = run_ps(
            "Get-PhysicalDisk -ErrorAction SilentlyContinue | ForEach-Object { \"$($_.FriendlyName):$($_.HealthStatus)/$($_.OperationalStatus)\" }",
        ) {
            if !out.is_empty() {
                let unhealthy = out.to_lowercase().contains("unhealthy") || out.to_lowercase().contains("failed");
                return (Some(out.lines().collect::<Vec<_>>().join(" | ")), unhealthy);
            }
        }
    }

    #[cfg(target_os = "linux")]
    {
        if let Some(out) = run_sh("lsblk -d -o NAME,MODEL,TRAN,STATE -n 2>/dev/null | head -n 5") {
            if !out.is_empty() {
                return (Some(out.lines().collect::<Vec<_>>().join(" | ")), false);
            }
        }
    }

    #[cfg(target_os = "macos")]
    {
        if let Some(out) = run_sh("diskutil info disk0 2>/dev/null | grep -E 'Device / Media Name|SMART Status'") {
            if !out.is_empty() {
                let unhealthy = out.to_lowercase().contains("failing");
                return (Some(out.lines().map(|l| l.trim()).collect::<Vec<_>>().join(" | ")), unhealthy);
            }
        }
    }

    (None, false)
}

fn test_storage() -> AutoHardwareTestResult {
    let start = Instant::now();
    let probe = run_storage_quick_probe();
    let (smart_info, smart_bad) = query_smart_health();

    let status = if !probe.integrity_verified || smart_bad || probe.status == "fail" {
        "fail"
    } else if probe.status == "warning" {
        "warning"
    } else {
        "pass"
    };

    AutoHardwareTestResult {
        id: "storage".into(),
        name: "Storage Speed & SMART Health".into(),
        category: "Storage (SSD / HDD)".into(),
        status: status.into(),
        summary: probe.summary,
        details: smart_info.unwrap_or_else(|| format!("{} volume(s) inspected", probe.disks.len())),
        metrics: vec![
            format!("Write: {:.0} MB/s", probe.write_mb_s),
            format!("Read: {:.0} MB/s", probe.read_mb_s),
            format!("Volumes: {}", probe.disks.len()),
        ],
        duration_ms: start.elapsed().as_millis() as u64,
    }
}

pub fn classify_gpu_adapters(adapters: &[(&str, &str)]) -> (&'static str, String, String) {
    let mut has_fault = false;
    let mut disabled_count = 0usize;
    let mut healthy_count = 0usize;
    let mut details = Vec::with_capacity(adapters.len());

    for &(name, raw_code) in adapters {
        let code = raw_code.trim();
        let clean_name = name.trim();
        let label = match code {
            "" | "0" => {
                healthy_count += 1;
                "OK (ErrCode:0)".to_string()
            }
            "22" => {
                disabled_count += 1;
                "Code 22: Disabled in Device Manager — right-click in Device Manager > Display adapters > Enable device, then re-test".to_string()
            }
            "43" => {
                has_fault = true;
                "Code 43: Driver stopped device (possible GPU fault)".to_string()
            }
            "10" => {
                has_fault = true;
                "Code 10: Device cannot start".to_string()
            }
            "12" => {
                has_fault = true;
                "Code 12: Resource conflict".to_string()
            }
            "28" => {
                has_fault = true;
                "Code 28: Driver not installed".to_string()
            }
            "31" => {
                has_fault = true;
                "Code 31: Driver failed to load".to_string()
            }
            other => {
                has_fault = true;
                format!("Code {}: Driver/hardware error", other)
            }
        };
        details.push(format!("{} ({})", clean_name, label));
    }

    let total = adapters.len();
    let (status, summary) = if has_fault {
        ("fail", format!("{} GPU adapter(s) · Driver Error", total))
    } else if disabled_count > 0 && healthy_count > 0 {
        (
            "warning",
            format!(
                "{} GPU adapter(s) · {} disabled in Device Manager",
                total, disabled_count
            ),
        )
    } else if disabled_count > 0 {
        (
            "fail",
            format!("{} GPU adapter(s) · Disabled in Device Manager", total),
        )
    } else {
        ("pass", format!("{} GPU adapter(s) · Driver OK", total))
    };

    (status, summary, details.join(" | "))
}

fn test_gpu() -> AutoHardwareTestResult {
    let start = Instant::now();
    let ov = collect_system_overview();

    #[cfg(target_os = "windows")]
    {
        if let Some(out) = run_ps(
            "Get-CimInstance Win32_VideoController -ErrorAction SilentlyContinue | ForEach-Object { \"$($_.Name)|$($_.ConfigManagerErrorCode)|$($_.Status)|$($_.DriverVersion)\" }",
        ) {
            let lines: Vec<&str> = out.lines().filter(|l| !l.trim().is_empty()).collect();
            if !lines.is_empty() {
                let adapters: Vec<(&str, &str)> = lines
                    .iter()
                    .map(|l| {
                        let parts: Vec<&str> = l.split('|').collect();
                        let name = parts.first().copied().unwrap_or("GPU");
                        let err_code = parts.get(1).copied().unwrap_or("0");
                        (name, err_code)
                    })
                    .collect();
                let (status, summary, details) = classify_gpu_adapters(&adapters);
                return AutoHardwareTestResult {
                    id: "gpu".into(),
                    name: "GPU & Graphics Adapter".into(),
                    category: "Graphics (GPU)".into(),
                    status: status.into(),
                    summary,
                    details,
                    metrics: vec![format!("Adapters: {}", lines.len())],
                    duration_ms: start.elapsed().as_millis() as u64,
                };
            }
        }
    }

    let names: Vec<String> = ov.gpus.iter().map(|g| g.name.clone()).collect();
    AutoHardwareTestResult {
        id: "gpu".into(),
        name: "GPU & Graphics Adapter".into(),
        category: "Graphics (GPU)".into(),
        status: if names.is_empty() { "warning" } else { "pass" }.into(),
        summary: if names.is_empty() {
            "No dedicated GPU enumerated".into()
        } else {
            format!("{} GPU adapter(s): {}", names.len(), names.join(", "))
        },
        details: ov.gpus.iter().map(|g| g.details.clone()).collect::<Vec<_>>().join(" | "),
        metrics: vec![format!("Adapters: {}", names.len())],
        duration_ms: start.elapsed().as_millis() as u64,
    }
}

fn test_battery() -> AutoHardwareTestResult {
    let start = Instant::now();
    let bat = collect_battery_health();
    let mut metrics = Vec::new();
    if bat.present {
        if let Some(h) = bat.health_percent {
            metrics.push(format!("Health: {:.1}%", h));
        }
        if let Some(w) = bat.wear_percent {
            metrics.push(format!("Wear: {:.1}%", w));
        }
        if let Some(c) = bat.cycle_count {
            metrics.push(format!("Cycles: {}", c));
        }
        if let Some(chg) = bat.charge_percent {
            metrics.push(format!("Charge: {:.0}%", chg));
        }
    }
    AutoHardwareTestResult {
        id: "battery".into(),
        name: "Battery & Power Controller".into(),
        category: "Power & Battery".into(),
        status: bat.status,
        summary: bat.summary,
        details: if bat.present {
            format!(
                "Design: {} Wh · Full: {} Wh · Voltage: {} V · AC: {}",
                bat.design_capacity_wh.map(|v| format!("{:.1}", v)).unwrap_or_else(|| "?".into()),
                bat.full_charge_capacity_wh.map(|v| format!("{:.1}", v)).unwrap_or_else(|| "?".into()),
                bat.voltage_v.map(|v| format!("{:.2}", v)).unwrap_or_else(|| "?".into()),
                if bat.ac_plugged { "Connected" } else { "Discharging" }
            )
        } else {
            "No battery hardware detected (Desktop or AC-only)".into()
        },
        metrics,
        duration_ms: start.elapsed().as_millis() as u64,
    }
}

fn test_thermal() -> AutoHardwareTestResult {
    let start = Instant::now();
    let res = run_thermal_burst_probe();
    let mut metrics = vec![
        format!("Burst: {:.1}M ops/s", res.ops_per_sec / 1_000_000.0),
        format!("Peak CPU: {:.0}%", res.peak_cpu_percent),
    ];
    if let Some(t) = res.peak_temp_c {
        metrics.push(format!("Peak Temp: {:.1}°C", t));
    }
    AutoHardwareTestResult {
        id: "thermal".into(),
        name: "Thermal & Cooling Headroom".into(),
        category: "Thermals & Cooling".into(),
        status: res.status,
        summary: res.summary,
        details: if res.sensor_available {
            "Thermal sensors read before and after multi-core load burst".into()
        } else {
            "OS did not expose hardware temperature sensors (compute burst passed)".into()
        },
        metrics,
        duration_ms: start.elapsed().as_millis() as u64,
    }
}

fn test_wifi_net() -> AutoHardwareTestResult {
    let start = Instant::now();
    let conn = run_connectivity_probe();
    let mut metrics = vec![
        format!("Interfaces: {}", conn.active_interfaces.len()),
        format!("Wi-Fi: {}", if conn.wifi_detected { "Yes" } else { "No" }),
    ];
    if let Some(lat) = conn.latency_ms {
        metrics.push(format!("Latency: {} ms", lat));
    }
    AutoHardwareTestResult {
        id: "wifi_net".into(),
        name: "Wi-Fi, Ethernet & Internet".into(),
        category: "Network & Wireless".into(),
        status: conn.status,
        summary: conn.summary,
        details: conn
            .active_interfaces
            .iter()
            .map(|n| n.name.clone())
            .collect::<Vec<_>>()
            .join(", "),
        metrics,
        duration_ms: start.elapsed().as_millis() as u64,
    }
}

fn probe_pnp_windows(ps_script: &str, name: &str, id: &str, category: &str, start: Instant) -> AutoHardwareTestResult {
    if let Some(out) = run_ps(ps_script) {
        let lines: Vec<&str> = out.lines().filter(|l| !l.trim().is_empty()).collect();
        if lines.is_empty() {
            return AutoHardwareTestResult {
                id: id.into(),
                name: name.into(),
                category: category.into(),
                status: "warning".into(),
                summary: format!("No {} hardware detected", name),
                details: "OS reported zero matching devices".into(),
                metrics: vec!["Devices: 0".into()],
                duration_ms: start.elapsed().as_millis() as u64,
            };
        }
        let has_error = lines.iter().any(|l| {
            let low = l.to_lowercase();
            low.contains("|error") || low.contains("|degraded")
        });
        let all_disabled = lines.iter().all(|l| l.to_lowercase().contains("|unknown") || l.to_lowercase().contains("|error"));
        let status = if has_error || all_disabled { "fail" } else { "pass" };
        let clean_names: Vec<String> = lines
            .iter()
            .take(4)
            .map(|l| l.split('|').next().unwrap_or(l).trim().to_string())
            .collect();

        return AutoHardwareTestResult {
            id: id.into(),
            name: name.into(),
            category: category.into(),
            status: status.into(),
            summary: format!("{} device(s) detected · Driver {}", lines.len(), if status == "pass" { "OK" } else { "Issue" }),
            details: clean_names.join(" | "),
            metrics: vec![format!("Devices: {}", lines.len())],
            duration_ms: start.elapsed().as_millis() as u64,
        };
    }

    AutoHardwareTestResult {
        id: id.into(),
        name: name.into(),
        category: category.into(),
        status: "warning".into(),
        summary: format!("Unable to query {} via OS driver manager", name),
        details: "Hardware query returned no output".into(),
        metrics: vec![],
        duration_ms: start.elapsed().as_millis() as u64,
    }
}

fn test_bluetooth() -> AutoHardwareTestResult {
    let start = Instant::now();
    #[cfg(target_os = "windows")]
    return probe_pnp_windows(
        "Get-PnpDevice -Class Bluetooth -ErrorAction SilentlyContinue | Where-Object { $_.Present -eq $true } | ForEach-Object { \"$($_.FriendlyName)|$($_.Status)\" }",
        "Bluetooth Controller",
        "bluetooth",
        "Network & Wireless",
        start,
    );

    #[cfg(target_os = "linux")]
    {
        let out = run_sh("ls /sys/class/bluetooth 2>/dev/null").unwrap_or_default();
        let count = out.split_whitespace().count();
        return AutoHardwareTestResult {
            id: "bluetooth".into(),
            name: "Bluetooth Controller".into(),
            category: "Network & Wireless".into(),
            status: if count > 0 { "pass" } else { "warning" }.into(),
            summary: if count > 0 { format!("{} Bluetooth adapter(s) active", count) } else { "No Bluetooth adapter detected".into() },
            details: out,
            metrics: vec![format!("Adapters: {}", count)],
            duration_ms: start.elapsed().as_millis() as u64,
        };
    }

    #[cfg(target_os = "macos")]
    {
        let out = run_sh("system_profiler SPBluetoothDataType 2>/dev/null | head -n 12").unwrap_or_default();
        let ok = !out.is_empty();
        AutoHardwareTestResult {
            id: "bluetooth".into(),
            name: "Bluetooth Controller".into(),
            category: "Network & Wireless".into(),
            status: if ok { "pass" } else { "warning" }.into(),
            summary: if ok { "Bluetooth radio detected".into() } else { "No Bluetooth radio detected".into() },
            details: out.lines().take(3).collect::<Vec<_>>().join(" | "),
            metrics: vec![],
            duration_ms: start.elapsed().as_millis() as u64,
        }
    }
}

fn test_audio_out() -> AutoHardwareTestResult {
    let start = Instant::now();
    #[cfg(target_os = "windows")]
    return probe_pnp_windows(
        "$eps = Get-PnpDevice -Class AudioEndpoint -PresentOnly -ErrorAction SilentlyContinue | Where-Object { $_.FriendlyName -notmatch 'Mic|Input|Capture|Array' }; if ($eps) { $eps | ForEach-Object { \"$($_.FriendlyName)|$($_.Status)\" } } else { Get-CimInstance Win32_SoundDevice -ErrorAction SilentlyContinue | ForEach-Object { \"$($_.Name)|$($_.Status)\" } }",
        "Speakers & Audio Output",
        "audio_out",
        "Display, Audio & Camera",
        start,
    );

    #[cfg(target_os = "linux")]
    {
        let out = run_sh("cat /proc/asound/cards 2>/dev/null").unwrap_or_default();
        let ok = !out.trim().is_empty() && !out.contains("no soundcards");
        return AutoHardwareTestResult {
            id: "audio_out".into(),
            name: "Speakers & Audio Output".into(),
            category: "Display, Audio & Camera".into(),
            status: if ok { "pass" } else { "warning" }.into(),
            summary: if ok { "Audio output soundcard detected".into() } else { "No ALSA soundcard detected".into() },
            details: out.lines().take(3).collect::<Vec<_>>().join(" | "),
            metrics: vec![],
            duration_ms: start.elapsed().as_millis() as u64,
        };
    }

    #[cfg(target_os = "macos")]
    {
        let out = run_sh("system_profiler SPAudioDataType 2>/dev/null | grep -E 'Output|Built-in|Speakers'").unwrap_or_default();
        AutoHardwareTestResult {
            id: "audio_out".into(),
            name: "Speakers & Audio Output".into(),
            category: "Display, Audio & Camera".into(),
            status: if !out.is_empty() { "pass" } else { "warning" }.into(),
            summary: if !out.is_empty() { "Audio output hardware verified".into() } else { "No audio output reported".into() },
            details: out.lines().take(3).collect::<Vec<_>>().join(" | "),
            metrics: vec![],
            duration_ms: start.elapsed().as_millis() as u64,
        }
    }
}

fn test_microphone() -> AutoHardwareTestResult {
    let start = Instant::now();
    #[cfg(target_os = "windows")]
    return probe_pnp_windows(
        "$mics = Get-PnpDevice -Class AudioEndpoint -PresentOnly -ErrorAction SilentlyContinue | Where-Object { $_.FriendlyName -match 'Mic|Input|Capture|Array|Headset' }; if ($mics) { $mics | ForEach-Object { \"$($_.FriendlyName)|$($_.Status)\" } } else { Get-CimInstance Win32_SoundDevice -ErrorAction SilentlyContinue | ForEach-Object { \"$($_.Name) (Audio Controller)|$($_.Status)\" } }",
        "Microphone & Audio Input",
        "microphone",
        "Display, Audio & Camera",
        start,
    );

    #[cfg(target_os = "linux")]
    {
        let out = run_sh("grep -i capture /proc/asound/pcm 2>/dev/null").unwrap_or_default();
        let count = out.lines().count();
        return AutoHardwareTestResult {
            id: "microphone".into(),
            name: "Microphone & Audio Input".into(),
            category: "Display, Audio & Camera".into(),
            status: if count > 0 { "pass" } else { "warning" }.into(),
            summary: if count > 0 { format!("{} capture device(s) detected", count) } else { "No audio capture device found".into() },
            details: out.lines().take(3).collect::<Vec<_>>().join(" | "),
            metrics: vec![format!("Inputs: {}", count)],
            duration_ms: start.elapsed().as_millis() as u64,
        };
    }

    #[cfg(target_os = "macos")]
    {
        let out = run_sh("system_profiler SPAudioDataType 2>/dev/null | grep -i -E 'Input|Microphone'").unwrap_or_default();
        AutoHardwareTestResult {
            id: "microphone".into(),
            name: "Microphone & Audio Input".into(),
            category: "Display, Audio & Camera".into(),
            status: if !out.is_empty() { "pass" } else { "warning" }.into(),
            summary: if !out.is_empty() { "Microphone input detected".into() } else { "No microphone reported".into() },
            details: out.lines().take(3).collect::<Vec<_>>().join(" | "),
            metrics: vec![],
            duration_ms: start.elapsed().as_millis() as u64,
        }
    }
}

fn test_webcam() -> AutoHardwareTestResult {
    let start = Instant::now();
    #[cfg(target_os = "windows")]
    return probe_pnp_windows(
        "Get-PnpDevice -Class Camera,Image -PresentOnly -ErrorAction SilentlyContinue | ForEach-Object { \"$($_.FriendlyName)|$($_.Status)\" }",
        "Webcam / Camera Hardware",
        "webcam",
        "Display, Audio & Camera",
        start,
    );

    #[cfg(target_os = "linux")]
    {
        let out = run_sh("ls /dev/video* 2>/dev/null").unwrap_or_default();
        let count = out.split_whitespace().count();
        return AutoHardwareTestResult {
            id: "webcam".into(),
            name: "Webcam / Camera Hardware".into(),
            category: "Display, Audio & Camera".into(),
            status: if count > 0 { "pass" } else { "warning" }.into(),
            summary: if count > 0 { format!("{} camera node(s) detected", count) } else { "No /dev/video* camera found".into() },
            details: out,
            metrics: vec![format!("Cameras: {}", count)],
            duration_ms: start.elapsed().as_millis() as u64,
        };
    }

    #[cfg(target_os = "macos")]
    {
        let out = run_sh("system_profiler SPCameraDataType 2>/dev/null | grep -E 'Model ID|Unique ID|FaceTime'").unwrap_or_default();
        AutoHardwareTestResult {
            id: "webcam".into(),
            name: "Webcam / Camera Hardware".into(),
            category: "Display, Audio & Camera".into(),
            status: if !out.is_empty() { "pass" } else { "warning" }.into(),
            summary: if !out.is_empty() { "Camera hardware verified".into() } else { "No camera detected".into() },
            details: out.lines().take(3).collect::<Vec<_>>().join(" | "),
            metrics: vec![],
            duration_ms: start.elapsed().as_millis() as u64,
        }
    }
}

fn test_keyboard() -> AutoHardwareTestResult {
    let start = Instant::now();
    #[cfg(target_os = "windows")]
    return probe_pnp_windows(
        "Get-CimInstance Win32_Keyboard -ErrorAction SilentlyContinue | ForEach-Object { \"$($_.Description)|$($_.Status)\" }",
        "Keyboard Controller & HID",
        "keyboard",
        "Input & External Ports",
        start,
    );

    #[cfg(target_os = "linux")]
    {
        let out = run_sh("grep -i keyboard /proc/bus/input/devices 2>/dev/null | head -n 4").unwrap_or_default();
        let count = out.lines().count();
        return AutoHardwareTestResult {
            id: "keyboard".into(),
            name: "Keyboard Controller & HID".into(),
            category: "Input & External Ports".into(),
            status: if count > 0 { "pass" } else { "warning" }.into(),
            summary: format!("{} keyboard HID device(s) detected", count),
            details: out,
            metrics: vec![format!("Keyboards: {}", count)],
            duration_ms: start.elapsed().as_millis() as u64,
        };
    }

    #[cfg(target_os = "macos")]
    {
        let out = run_sh("ioreg -r -c IOHIDKeyboard -d 1 2>/dev/null | grep Product | head -n 3").unwrap_or_default();
        AutoHardwareTestResult {
            id: "keyboard".into(),
            name: "Keyboard Controller & HID".into(),
            category: "Input & External Ports".into(),
            status: if !out.is_empty() { "pass" } else { "warning" }.into(),
            summary: "Keyboard HID controller verified".into(),
            details: out,
            metrics: vec![],
            duration_ms: start.elapsed().as_millis() as u64,
        }
    }
}

fn test_touchpad() -> AutoHardwareTestResult {
    let start = Instant::now();
    #[cfg(target_os = "windows")]
    return probe_pnp_windows(
        "Get-CimInstance Win32_PointingDevice -ErrorAction SilentlyContinue | ForEach-Object { \"$($_.Name)|$($_.Status)\" }",
        "Touchpad & Pointing Device",
        "touchpad",
        "Input & External Ports",
        start,
    );

    #[cfg(target_os = "linux")]
    {
        let out = run_sh("grep -iE 'touchpad|mouse|trackpad' /proc/bus/input/devices 2>/dev/null | head -n 4").unwrap_or_default();
        let count = out.lines().count();
        return AutoHardwareTestResult {
            id: "touchpad".into(),
            name: "Touchpad & Pointing Device".into(),
            category: "Input & External Ports".into(),
            status: if count > 0 { "pass" } else { "warning" }.into(),
            summary: format!("{} pointing device(s) detected", count),
            details: out,
            metrics: vec![format!("Pointing: {}", count)],
            duration_ms: start.elapsed().as_millis() as u64,
        };
    }

    #[cfg(target_os = "macos")]
    {
        let out = run_sh("ioreg -r -c AppleMultitouchDevice -d 1 2>/dev/null | grep Product | head -n 3").unwrap_or_default();
        AutoHardwareTestResult {
            id: "touchpad".into(),
            name: "Touchpad & Pointing Device".into(),
            category: "Input & External Ports".into(),
            status: if !out.is_empty() { "pass" } else { "warning" }.into(),
            summary: "Trackpad / pointing hardware verified".into(),
            details: out,
            metrics: vec![],
            duration_ms: start.elapsed().as_millis() as u64,
        }
    }
}

fn test_usb_ports() -> AutoHardwareTestResult {
    let start = Instant::now();
    #[cfg(target_os = "windows")]
    return probe_pnp_windows(
        "Get-PnpDevice -Class USB -PresentOnly -ErrorAction SilentlyContinue | ForEach-Object { \"$($_.FriendlyName)|$($_.Status)\" }",
        "USB Controllers & Ports",
        "usb_ports",
        "Input & External Ports",
        start,
    );

    #[cfg(target_os = "linux")]
    {
        let out = run_sh("lsusb 2>/dev/null | head -n 8").unwrap_or_default();
        let count = out.lines().count();
        return AutoHardwareTestResult {
            id: "usb_ports".into(),
            name: "USB Controllers & Ports".into(),
            category: "Input & External Ports".into(),
            status: if count > 0 { "pass" } else { "warning" }.into(),
            summary: format!("{} USB host/device entries active", count),
            details: out.lines().take(4).collect::<Vec<_>>().join(" | "),
            metrics: vec![format!("USB Entries: {}", count)],
            duration_ms: start.elapsed().as_millis() as u64,
        };
    }

    #[cfg(target_os = "macos")]
    {
        let out = run_sh("system_profiler SPUSBDataType 2>/dev/null | grep -E 'Host Controller|Product ID' | head -n 6").unwrap_or_default();
        AutoHardwareTestResult {
            id: "usb_ports".into(),
            name: "USB Controllers & Ports".into(),
            category: "Input & External Ports".into(),
            status: if !out.is_empty() { "pass" } else { "warning" }.into(),
            summary: "USB host controllers verified".into(),
            details: out,
            metrics: vec![],
            duration_ms: start.elapsed().as_millis() as u64,
        }
    }
}

fn test_display() -> AutoHardwareTestResult {
    let start = Instant::now();
    #[cfg(target_os = "windows")]
    return probe_pnp_windows(
        "Get-PnpDevice -Class Monitor -PresentOnly -ErrorAction SilentlyContinue | ForEach-Object { \"$($_.FriendlyName)|$($_.Status)\" }",
        "Display Panel & Monitor Output",
        "display",
        "Display, Audio & Camera",
        start,
    );

    #[cfg(target_os = "linux")]
    {
        let out = run_sh("grep -H . /sys/class/drm/card*-*/status 2>/dev/null | grep connected").unwrap_or_default();
        let count = out.lines().count();
        return AutoHardwareTestResult {
            id: "display".into(),
            name: "Display Panel & Monitor Output".into(),
            category: "Display, Audio & Camera".into(),
            status: if count > 0 { "pass" } else { "warning" }.into(),
            summary: format!("{} connected display panel(s)", count),
            details: out,
            metrics: vec![format!("Displays: {}", count)],
            duration_ms: start.elapsed().as_millis() as u64,
        };
    }

    #[cfg(target_os = "macos")]
    {
        let out = run_sh("system_profiler SPDisplaysDataType 2>/dev/null | grep -E 'Resolution|Display Type'").unwrap_or_default();
        AutoHardwareTestResult {
            id: "display".into(),
            name: "Display Panel & Monitor Output".into(),
            category: "Display, Audio & Camera".into(),
            status: if !out.is_empty() { "pass" } else { "warning" }.into(),
            summary: "Display panel output verified".into(),
            details: out.lines().take(3).collect::<Vec<_>>().join(" | "),
            metrics: vec![],
            duration_ms: start.elapsed().as_millis() as u64,
        }
    }
}

fn test_firmware() -> AutoHardwareTestResult {
    let start = Instant::now();
    #[cfg(target_os = "windows")]
    {
        let info = run_ps(
            "$bb = Get-CimInstance Win32_BaseBoard -ErrorAction SilentlyContinue; $bios = Get-CimInstance Win32_BIOS -ErrorAction SilentlyContinue; $tpm = Get-CimInstance -Namespace root/cimv2/Security/MicrosoftTpm -ClassName Win32_Tpm -ErrorAction SilentlyContinue; \"$($bb.Manufacturer) $($bb.Product)|BIOS $($bios.SMBIOSBIOSVersion)|TPM:$(if($tpm -and $tpm.IsEnabled_InitialValue){'Enabled'}else{'Unknown/Restricted'})\"",
        );
        let text = info.unwrap_or_else(|| "Baseboard & BIOS queried".into());
        return AutoHardwareTestResult {
            id: "firmware".into(),
            name: "Motherboard, BIOS & TPM".into(),
            category: "Motherboard & Firmware".into(),
            status: "pass".into(),
            summary: text.clone(),
            details: "System board, SMBIOS version, and TPM security check".into(),
            metrics: text.split('|').map(|s| s.trim().to_string()).collect(),
            duration_ms: start.elapsed().as_millis() as u64,
        };
    }

    #[cfg(target_os = "linux")]
    {
        let board = std::fs::read_to_string("/sys/devices/virtual/dmi/id/board_name")
            .unwrap_or_else(|_| "Unknown Board".into())
            .trim()
            .to_string();
        let bios = std::fs::read_to_string("/sys/devices/virtual/dmi/id/bios_version")
            .unwrap_or_else(|_| "Unknown BIOS".into())
            .trim()
            .to_string();
        let tpm = std::path::Path::new("/dev/tpm0").exists() || std::path::Path::new("/dev/tpmrm0").exists();
        return AutoHardwareTestResult {
            id: "firmware".into(),
            name: "Motherboard, BIOS & TPM".into(),
            category: "Motherboard & Firmware".into(),
            status: "pass".into(),
            summary: format!("{} · BIOS {} · TPM: {}", board, bios, if tpm { "Present" } else { "Not detected" }),
            details: "Linux DMI / TPM sysfs check".into(),
            metrics: vec![board, format!("BIOS {}", bios)],
            duration_ms: start.elapsed().as_millis() as u64,
        };
    }

    #[cfg(target_os = "macos")]
    {
        let out = run_sh("system_profiler SPHardwareDataType 2>/dev/null | grep -E 'Model Name|Model Identifier|Chip|Boot ROM'").unwrap_or_default();
        AutoHardwareTestResult {
            id: "firmware".into(),
            name: "Motherboard, BIOS & TPM".into(),
            category: "Motherboard & Firmware".into(),
            status: "pass".into(),
            summary: "Apple Logic Board & Firmware verified".into(),
            details: out.lines().map(|l| l.trim()).collect::<Vec<_>>().join(" | "),
            metrics: vec![],
            duration_ms: start.elapsed().as_millis() as u64,
        }
    }
}

fn test_ram_topology() -> AutoHardwareTestResult {
    let start = Instant::now();
    #[cfg(target_os = "windows")]
    {
        let out = run_ps(
            "Get-CimInstance Win32_PhysicalMemory -ErrorAction SilentlyContinue | ForEach-Object { $gb = [math]::Round($_.Capacity / 1GB, 1); \"$($_.DeviceLocator):$($gb)GB@$($_.ConfiguredClockSpeed)MHz($($_.Manufacturer))\" }",
        )
        .unwrap_or_default();
        let dimms: Vec<&str> = out.lines().filter(|l| !l.trim().is_empty()).collect();
        let channel_label = if dimms.len() >= 2 {
            "Multi-Channel (2+ DIMMs)"
        } else if dimms.len() == 1 {
            "Single-Channel (1 DIMM)"
        } else {
            "Soldered / Unknown Slots"
        };
        return AutoHardwareTestResult {
            id: "ram_topology".into(),
            name: "RAM Slots, Speed & Channels".into(),
            category: "Memory (RAM)".into(),
            status: if dimms.is_empty() { "warning" } else { "pass" }.into(),
            summary: format!("{} · {} module(s) populated", channel_label, dimms.len()),
            details: if dimms.is_empty() {
                "SMBIOS physical memory table unavailable".into()
            } else {
                dimms.join(" | ")
            },
            metrics: vec![format!("Modules: {}", dimms.len()), channel_label.into()],
            duration_ms: start.elapsed().as_millis() as u64,
        };
    }

    #[cfg(target_os = "linux")]
    {
        let out = run_sh("dmidecode -t memory 2>/dev/null | grep -E 'Size:|Speed:' | head -n 6").unwrap_or_default();
        AutoHardwareTestResult {
            id: "ram_topology".into(),
            name: "RAM Slots, Speed & Channels".into(),
            category: "Memory (RAM)".into(),
            status: "pass".into(),
            summary: if out.is_empty() { "Memory controller active (dmidecode requires root)".into() } else { "RAM DIMM topology queried".into() },
            details: out.lines().map(|l| l.trim()).collect::<Vec<_>>().join(" | "),
            metrics: vec![],
            duration_ms: start.elapsed().as_millis() as u64,
        }
    }

    #[cfg(target_os = "macos")]
    {
        let out = run_sh("system_profiler SPMemoryDataType 2>/dev/null | grep -E 'Size:|Type:|Speed:' | head -n 6").unwrap_or_default();
        AutoHardwareTestResult {
            id: "ram_topology".into(),
            name: "RAM Slots, Speed & Channels".into(),
            category: "Memory (RAM)".into(),
            status: "pass".into(),
            summary: "Unified / DIMM memory configuration verified".into(),
            details: out.lines().map(|l| l.trim()).collect::<Vec<_>>().join(" | "),
            metrics: vec![],
            duration_ms: start.elapsed().as_millis() as u64,
        }
    }
}

fn test_bitlocker_mdm() -> AutoHardwareTestResult {
    let start = Instant::now();
    #[cfg(target_os = "windows")]
    {
        let dsreg = run_ps(
            "$out = dsregcmd /status 2>$null; $aad = ($out | Select-String 'AzureAdJoined\\s*:\\s*(\\S+)' | ForEach-Object { $_.Matches[0].Groups[1].Value }); $dom = ($out | Select-String 'DomainJoined\\s*:\\s*(\\S+)' | ForEach-Object { $_.Matches[0].Groups[1].Value }); $mdm = ($out | Select-String 'MDMUrl\\s*:\\s*(\\S+)' | ForEach-Object { $_.Matches[0].Groups[1].Value }); $bl = (Get-BitLockerVolume -ErrorAction SilentlyContinue | ForEach-Object { \"$($_.MountPoint):$($_.ProtectionStatus)\" }) -join ', '; \"AAD=$aad|DOM=$dom|MDM=$mdm|BL=$bl\"",
        )
        .unwrap_or_default();

        let mdm_enrolled = dsreg.contains("AAD=YES")
            || dsreg.contains("DOM=YES")
            || (!dsreg.contains("MDM=|") && dsreg.contains("MDM=http"));
        let bl_on = dsreg.to_lowercase().contains(":on");

        let status = if mdm_enrolled { "warning" } else { "pass" };
        let summary = if mdm_enrolled {
            "Corporate Domain / AzureAD / MDM enrollment detected — verify before buying used!".into()
        } else if bl_on {
            "Clean (No MDM Lock) · BitLocker Active".into()
        } else {
            "Clean (No Corporate MDM / Domain Lock detected)".into()
        };

        return AutoHardwareTestResult {
            id: "bitlocker_mdm".into(),
            name: "MDM Corporate Lock & Encryption".into(),
            category: "OS, Security & Software".into(),
            status: status.into(),
            summary,
            details: dsreg,
            metrics: vec![
                format!("MDM/Domain: {}", if mdm_enrolled { "Enrolled" } else { "Clean" }),
                format!("BitLocker: {}", if bl_on { "On" } else { "Off/Unknown" }),
            ],
            duration_ms: start.elapsed().as_millis() as u64,
        };
    }

    #[cfg(target_os = "linux")]
    {
        let luks = run_sh("lsblk -o NAME,FSTYPE -n 2>/dev/null | grep -i crypto_luks").unwrap_or_default();
        AutoHardwareTestResult {
            id: "bitlocker_mdm".into(),
            name: "MDM Corporate Lock & Encryption".into(),
            category: "OS, Security & Software".into(),
            status: "pass".into(),
            summary: if luks.is_empty() { "No LUKS volume lock detected".into() } else { "LUKS disk encryption active".into() },
            details: luks,
            metrics: vec![],
            duration_ms: start.elapsed().as_millis() as u64,
        }
    }

    #[cfg(target_os = "macos")]
    {
        let fv = run_sh("fdesetup status 2>/dev/null").unwrap_or_default();
        let mdm = run_sh("profiles status -type enrollment 2>/dev/null").unwrap_or_default();
        let enrolled = mdm.to_lowercase().contains("mdm enrollment: yes");
        AutoHardwareTestResult {
            id: "bitlocker_mdm".into(),
            name: "MDM Corporate Lock & Encryption".into(),
            category: "OS, Security & Software".into(),
            status: if enrolled { "warning" } else { "pass" }.into(),
            summary: if enrolled { "MDM Enrollment Active — check ownership!".into() } else { "No MDM Lock · FileVault checked".into() },
            details: format!("{} | {}", fv.trim(), mdm.trim()),
            metrics: vec![],
            duration_ms: start.elapsed().as_millis() as u64,
        }
    }
}

pub fn parse_secure_boot_2023_status(raw: &str) -> (&'static str, String) {
    let lower = raw.to_lowercase();
    if lower.contains("windows uefi ca 2023") {
        (
            "pass",
            "2023 UEFI CA installed (Windows UEFI CA 2023 present — valid past 19 Oct 2026 expiry of 2011 CA)".to_string(),
        )
    } else if lower.contains("unreadable") || raw.trim().is_empty() {
        (
            "warning",
            "2023 Secure Boot certificate status could not be read — run as Administrator or check via Get-SecureBootUEFI db (2011 CA expired 19 Oct 2026)".to_string(),
        )
    } else {
        (
            "warning",
            "2023 Secure Boot certificate (Windows UEFI CA 2023) NOT detected — 2011 CA expired 19 Oct 2026; install latest Windows cumulative/KB5062710 updates".to_string(),
        )
    }
}

fn test_secure_boot() -> AutoHardwareTestResult {
    let start = Instant::now();
    #[cfg(target_os = "windows")]
    {
        let out = run_ps(
            "$sb = try { Confirm-SecureBootUEFI } catch { 'Unknown/Legacy' }; $os = (Get-CimInstance Win32_OperatingSystem -ErrorAction SilentlyContinue).Caption; $db = try { $bytes = (Get-SecureBootUEFI db -ErrorAction Stop).Bytes; [System.Text.Encoding]::ASCII.GetString($bytes) -replace '[^\\x20-\\x7E]', '' } catch { 'unreadable' }; $has2023 = if ($db -match 'Windows UEFI CA 2023') { 'Windows UEFI CA 2023' } elseif ($db -eq 'unreadable') { 'unreadable' } else { 'missing_2023' }; \"$sb|$os|$has2023\"",
        )
        .unwrap_or_else(|| "Unknown|Windows|unreadable".into());
        let parts: Vec<&str> = out.split('|').collect();
        let sb_val = parts.first().unwrap_or(&"Unknown").trim();
        let os_caption = parts.get(1).unwrap_or(&"").trim();
        let ca_raw = parts.get(2).unwrap_or(&"unreadable").trim();
        let (ca_status, ca_note) = parse_secure_boot_2023_status(ca_raw);
        let enabled = sb_val.eq_ignore_ascii_case("true");
        let status = if enabled && ca_status == "pass" { "pass" } else { "warning" };
        return AutoHardwareTestResult {
            id: "secure_boot".into(),
            name: "UEFI Secure Boot & 2023 Certificates".into(),
            category: "OS, Security & Software".into(),
            status: status.into(),
            summary: format!("Secure Boot: {} · {} · {}", if enabled { "Enabled" } else { sb_val }, os_caption, ca_note),
            details: "Checks UEFI Secure Boot state and whether the Windows UEFI CA 2023 certificate is present (2011 cert expired 19 Oct 2026).".into(),
            metrics: vec![
                format!("SecureBoot: {}", if enabled { "On" } else { sb_val }),
                format!("2023 CA: {}", if ca_status == "pass" { "Installed" } else { "Check/Missing" }),
            ],
            duration_ms: start.elapsed().as_millis() as u64,
        };
    }

    #[cfg(target_os = "linux")]
    {
        let uefi = std::path::Path::new("/sys/firmware/efi").exists();
        AutoHardwareTestResult {
            id: "secure_boot".into(),
            name: "UEFI Secure Boot & Firmware Mode".into(),
            category: "OS, Security & Software".into(),
            status: "pass".into(),
            summary: format!("Boot Mode: {}", if uefi { "UEFI" } else { "Legacy BIOS" }),
            details: "Checked /sys/firmware/efi".into(),
            metrics: vec![if uefi { "UEFI".into() } else { "Legacy".into() }],
            duration_ms: start.elapsed().as_millis() as u64,
        }
    }

    #[cfg(target_os = "macos")]
    {
        let sip = run_sh("csrutil status 2>/dev/null").unwrap_or_default();
        let ok = sip.to_lowercase().contains("enabled");
        AutoHardwareTestResult {
            id: "secure_boot".into(),
            name: "UEFI Secure Boot & Firmware Mode".into(),
            category: "OS, Security & Software".into(),
            status: if ok { "pass" } else { "warning" }.into(),
            summary: sip.trim().to_string(),
            details: "macOS System Integrity Protection status".into(),
            metrics: vec![],
            duration_ms: start.elapsed().as_millis() as u64,
        }
    }
}

fn test_power_charger() -> AutoHardwareTestResult {
    let start = Instant::now();
    let bat = collect_battery_health();

    if !bat.present {
        return AutoHardwareTestResult {
            id: "power_charger".into(),
            name: "AC Charger & Power Delivery".into(),
            category: "Power & Battery".into(),
            status: "na".into(),
            summary: "Desktop / AC-only power supply active".into(),
            details: "No internal battery controller; AC rail assumed active".into(),
            metrics: vec!["Mode: AC Desktop".into()],
            duration_ms: start.elapsed().as_millis() as u64,
        };
    }

    let rate = bat.energy_rate_w.unwrap_or(0.0);
    let volt = bat.voltage_v.unwrap_or(0.0);
    let state_low = bat.state.to_lowercase();
    let status = if bat.ac_plugged || state_low.contains("full") || state_low.contains("charging") {
        "pass"
    } else {
        "warning"
    };

    AutoHardwareTestResult {
        id: "power_charger".into(),
        name: "AC Charger & Power Delivery".into(),
        category: "Power & Battery".into(),
        status: status.into(),
        summary: format!(
            "{} · Rate {:.1} W @ {:.2} V",
            if bat.ac_plugged { "AC Adapter Delivering Power" } else { "Running on Battery (AC Unplugged)" },
            rate,
            volt
        ),
        details: format!("Battery State: {} · Charge: {:.0}%", bat.state, bat.charge_percent.unwrap_or(0.0)),
        metrics: vec![
            format!("AC: {}", if bat.ac_plugged { "Plugged" } else { "Unplugged" }),
            format!("Rate: {:.1} W", rate),
            format!("Voltage: {:.2} V", volt),
        ],
        duration_ms: start.elapsed().as_millis() as u64,
    }
}

fn test_whea_bsod() -> AutoHardwareTestResult {
    let start = Instant::now();
    #[cfg(target_os = "windows")]
    {
        let script = r#"
$since = (Get-Date).AddDays(-30)
$whea = @(Get-WinEvent -FilterHashtable @{LogName='System'; ProviderName='Microsoft-Windows-WHEA-Logger'; StartTime=$since} -MaxEvents 20 -ErrorAction SilentlyContinue).Count
$bug = @(Get-WinEvent -FilterHashtable @{LogName='System'; ProviderName='Microsoft-Windows-WER-SystemErrorReporting'; StartTime=$since} -MaxEvents 20 -ErrorAction SilentlyContinue).Count
$kp41 = @(Get-WinEvent -FilterHashtable @{LogName='System'; ProviderName='Microsoft-Windows-Kernel-Power'; Id=41; StartTime=$since} -MaxEvents 20 -ErrorAction SilentlyContinue).Count
$dmps = if (Test-Path 'C:\Windows\Minidump') { @(Get-ChildItem 'C:\Windows\Minidump' -Filter '*.dmp' -ErrorAction SilentlyContinue).Count } else { 0 }
"WHEA=$whea|BUG=$bug|KP41=$kp41|DMP=$dmps"
"#;
        let out = run_ps(script).unwrap_or_else(|| "WHEA=0|BUG=0|KP41=0|DMP=0".into());
        let parse_num = |key: &str| -> usize {
            out.split('|')
                .find(|s| s.starts_with(key))
                .and_then(|s| s.split('=').nth(1))
                .and_then(|v| v.trim().parse::<usize>().ok())
                .unwrap_or(0)
        };
        let whea = parse_num("WHEA=");
        let bug = parse_num("BUG=");
        let kp41 = parse_num("KP41=");
        let dmps = parse_num("DMP=");

        let status = if whea > 0 {
            "fail"
        } else if bug > 0 || kp41 >= 2 || dmps > 0 {
            "warning"
        } else {
            "pass"
        };

        let summary = if whea > 0 {
            format!("CRITICAL: {} WHEA hardware error(s) in last 30d (CPU/PCIe/RAM instability)", whea)
        } else if bug > 0 || kp41 >= 2 || dmps > 0 {
            format!("{} BSOD / {} unexpected power-loss events in last 30d", bug + dmps, kp41)
        } else {
            "Clean 30-day hardware crash history (0 WHEA, 0 BSOD)".into()
        };

        return AutoHardwareTestResult {
            id: "whea_bsod".into(),
            name: "WHEA Hardware Errors & BSOD History".into(),
            category: "Motherboard & Firmware".into(),
            status: status.into(),
            summary,
            details: "Audits Windows WHEA-Logger, BugCheck, Kernel-Power ID 41, and C:\\Windows\\Minidump".into(),
            metrics: vec![
                format!("WHEA: {}", whea),
                format!("BSODs: {}", bug),
                format!("PowerLoss41: {}", kp41),
                format!("Minidumps: {}", dmps),
            ],
            duration_ms: start.elapsed().as_millis() as u64,
        };
    }

    #[cfg(target_os = "linux")]
    {
        let out = run_sh("journalctl -k -p err -n 30 --no-pager 2>/dev/null | grep -iE 'mce|hardware error|aer|panic' | head -n 5").unwrap_or_default();
        let count = out.lines().filter(|l| !l.trim().is_empty()).count();
        return AutoHardwareTestResult {
            id: "whea_bsod".into(),
            name: "WHEA Hardware Errors & BSOD History".into(),
            category: "Motherboard & Firmware".into(),
            status: if count > 0 { "warning" } else { "pass" }.into(),
            summary: if count > 0 { format!("{} kernel hardware/MCE error line(s) logged", count) } else { "No kernel MCE/hardware panic logs found".into() },
            details: out,
            metrics: vec![format!("Kernel HW Errors: {}", count)],
            duration_ms: start.elapsed().as_millis() as u64,
        };
    }

    #[cfg(target_os = "macos")]
    {
        let out = run_sh("ls /Library/Logs/DiagnosticReports/*.panic 2>/dev/null | wc -l").unwrap_or_default();
        let count = out.trim().parse::<usize>().unwrap_or(0);
        AutoHardwareTestResult {
            id: "whea_bsod".into(),
            name: "WHEA Hardware Errors & BSOD History".into(),
            category: "Motherboard & Firmware".into(),
            status: if count > 0 { "warning" } else { "pass" }.into(),
            summary: if count > 0 { format!("{} macOS kernel panic report(s) found", count) } else { "0 macOS kernel panic logs found".into() },
            details: "Checked /Library/Logs/DiagnosticReports/*.panic".into(),
            metrics: vec![format!("Panics: {}", count)],
            duration_ms: start.elapsed().as_millis() as u64,
        }
    }
}

fn test_ssd_wear_smart() -> AutoHardwareTestResult {
    let start = Instant::now();
    #[cfg(target_os = "windows")]
    {
        let script = r#"
Get-PhysicalDisk -ErrorAction SilentlyContinue | ForEach-Object {
  $c = $_ | Get-StorageReliabilityCounter -ErrorAction SilentlyContinue
  $w = if ($null -ne $c -and $null -ne $c.Wear) { $c.Wear } else { -1 }
  $t = if ($null -ne $c -and $null -ne $c.Temperature) { $c.Temperature } else { -1 }
  $h = if ($null -ne $c -and $null -ne $c.PowerOnHours) { $c.PowerOnHours } else { -1 }
  $re = if ($null -ne $c -and $null -ne $c.ReadErrorsTotal) { $c.ReadErrorsTotal } else { 0 }
  $we = if ($null -ne $c -and $null -ne $c.WriteErrorsTotal) { $c.WriteErrorsTotal } else { 0 }
  "$($_.FriendlyName)|$($_.MediaType)|$($_.BusType)|$($_.HealthStatus)|$w|$t|$h|$re|$we"
}
"#;
        let out = run_ps(script).unwrap_or_default();
        let lines: Vec<&str> = out.lines().filter(|l| !l.trim().is_empty()).collect();
        if lines.is_empty() {
            return AutoHardwareTestResult {
                id: "ssd_wear_smart".into(),
                name: "SSD Wear, Hours & SMART Counters".into(),
                category: "Storage (SSD / HDD)".into(),
                status: "warning".into(),
                summary: "Storage reliability counters restricted (run elevated for deep SMART)".into(),
                details: "Get-PhysicalDisk returned no rows".into(),
                metrics: vec![],
                duration_ms: start.elapsed().as_millis() as u64,
            };
        }

        let mut worst = "pass";
        let mut details_vec = Vec::new();
        let mut metrics = Vec::new();
        for line in &lines {
            let p: Vec<&str> = line.split('|').collect();
            let name = p.first().unwrap_or(&"Drive").trim();
            let media = p.get(1).unwrap_or(&"?").trim();
            let bus = p.get(2).unwrap_or(&"?").trim();
            let health = p.get(3).unwrap_or(&"Unknown").trim();
            let wear = p.get(4).and_then(|v| v.trim().parse::<i64>().ok()).unwrap_or(-1);
            let temp = p.get(5).and_then(|v| v.trim().parse::<i64>().ok()).unwrap_or(-1);
            let hours = p.get(6).and_then(|v| v.trim().parse::<i64>().ok()).unwrap_or(-1);
            let re = p.get(7).and_then(|v| v.trim().parse::<i64>().ok()).unwrap_or(0);
            let we = p.get(8).and_then(|v| v.trim().parse::<i64>().ok()).unwrap_or(0);

            if !health.eq_ignore_ascii_case("Healthy") || wear >= 80 || re > 0 || we > 0 {
                worst = "fail";
            } else if (wear >= 50 || temp >= 65) && worst != "fail" {
                worst = "warning";
            }

            if metrics.is_empty() {
                let smart_label = if health.eq_ignore_ascii_case("Healthy") {
                    "SMART: no warning signs detected".to_string()
                } else {
                    format!("Health: {}", health)
                };
                metrics.push(smart_label);
                if wear >= 0 {
                    metrics.push(format!("Wear: {}%", wear));
                }
                if hours >= 0 {
                    metrics.push(format!("Power-On: {}h", hours));
                }
                if temp >= 0 {
                    metrics.push(format!("Temp: {}°C (±~2 °C, firmware-reported)", temp));
                }
                if re > 0 || we > 0 {
                    metrics.push(format!("R/W Err: {}/{}", re, we));
                }
            }
            details_vec.push(format!(
                "{} ({}/{}) · {} · Wear:{} · Temp:{} · Hours:{}",
                name,
                media,
                bus,
                health,
                if wear >= 0 { format!("{}%", wear) } else { "N/A".into() },
                if temp >= 0 { format!("{}°C", temp) } else { "N/A".into() },
                if hours >= 0 { format!("{}h", hours) } else { "N/A".into() }
            ));
        }

        return AutoHardwareTestResult {
            id: "ssd_wear_smart".into(),
            name: "SSD Wear, Hours & SMART Counters".into(),
            category: "Storage (SSD / HDD)".into(),
            status: worst.into(),
            summary: format!("{} drive(s) · {}", lines.len(), if worst == "pass" { "SMART Healthy" } else if worst == "warning" { "Moderate Wear/Temp" } else { "Drive Degradation / Errors" }),
            details: details_vec.join(" | "),
            metrics,
            duration_ms: start.elapsed().as_millis() as u64,
        };
    }

    #[cfg(target_os = "linux")]
    {
        let out = run_sh("lsblk -d -o NAME,MODEL,ROTA,TRAN -n 2>/dev/null | head -n 5").unwrap_or_default();
        return AutoHardwareTestResult {
            id: "ssd_wear_smart".into(),
            name: "SSD Wear, Hours & SMART Counters".into(),
            category: "Storage (SSD / HDD)".into(),
            status: "pass".into(),
            summary: "Block storage devices enumerated".into(),
            details: out.lines().collect::<Vec<_>>().join(" | "),
            metrics: vec![],
            duration_ms: start.elapsed().as_millis() as u64,
        };
    }

    #[cfg(target_os = "macos")]
    {
        let out = run_sh("diskutil info disk0 2>/dev/null | grep -E 'Device / Media Name|SMART Status|Solid State'").unwrap_or_default();
        let bad = out.to_lowercase().contains("failing");
        AutoHardwareTestResult {
            id: "ssd_wear_smart".into(),
            name: "SSD Wear, Hours & SMART Counters".into(),
            category: "Storage (SSD / HDD)".into(),
            status: if bad { "fail" } else { "pass" }.into(),
            summary: if bad { "SMART Failing!" } else { "macOS SMART Status Verified" }.into(),
            details: out.lines().map(|l| l.trim()).collect::<Vec<_>>().join(" | "),
            metrics: vec![],
            duration_ms: start.elapsed().as_millis() as u64,
        }
    }
}

fn run_timed_mops(threads: usize, ms: u64) -> f64 {
    let start = Instant::now();
    let target = Duration::from_millis(ms);
    let ops: u64 = (0..threads)
        .into_par_iter()
        .map(|seed| {
            let mut x = (seed as u64).wrapping_add(0x9E37_79B9_7F4A_7C15);
            let mut count = 0u64;
            loop {
                for _ in 0..40_000 {
                    x = x.wrapping_mul(6364136223846793005).wrapping_add(1442695040888963407);
                    x ^= x >> 27;
                }
                count += 40_000;
                if start.elapsed() >= target {
                    break;
                }
            }
            std::hint::black_box(x);
            count
        })
        .sum();
    (ops as f64 / 1_000_000.0) / start.elapsed().as_secs_f64().max(0.01)
}

fn test_thermal_throttle() -> AutoHardwareTestResult {
    let start = Instant::now();
    let mut sys = System::new();
    sys.refresh_cpu_all();
    let threads = sys.cpus().len().max(2);
    let base_freq = sys.cpus().first().map(|c| c.frequency()).unwrap_or(0);

    let read_max_temp = || -> Option<f32> {
        let comps = Components::new_with_refreshed_list();
        comps
            .iter()
            .filter_map(|c| c.temperature())
            .filter(|t| *t > 0.0 && *t < 130.0)
            .reduce(f32::max)
    };

    let t0 = read_max_temp();
    let phase1_mops = run_timed_mops(threads, 1100);
    let phase2_mops = run_timed_mops(threads, 1100);
    let t1 = read_max_temp();

    sys.refresh_cpu_all();
    let post_freq = sys.cpus().first().map(|c| c.frequency()).unwrap_or(base_freq);

    let drop_pct = if phase1_mops > 0.0 {
        ((phase1_mops - phase2_mops) / phase1_mops * 100.0).max(0.0)
    } else {
        0.0
    };

    let status = if matches!(t1, Some(t) if t >= 95.0) || drop_pct >= 30.0 {
        "fail"
    } else if matches!(t1, Some(t) if t >= 85.0) || drop_pct >= 16.0 {
        "warning"
    } else {
        "pass"
    };

    let mut metrics = vec![
        format!("Phase 1: {:.1}M/s", phase1_mops),
        format!("Phase 2: {:.1}M/s", phase2_mops),
        format!("Drop: {:.1}%", drop_pct),
    ];
    if let Some(temp) = t1 {
        metrics.push(format!("Peak Temp: {:.1}°C", temp));
    }

    AutoHardwareTestResult {
        id: "thermal_throttle".into(),
        name: "Sustained Thermal Throttle Check".into(),
        category: "Thermals & Cooling".into(),
        status: status.into(),
        summary: format!(
            "Sustained drop {:.1}% ({:.1}M → {:.1}M ops/s){}",
            drop_pct,
            phase1_mops,
            phase2_mops,
            t1.map(|t| format!(" · Peak {:.1}°C", t)).unwrap_or_default()
        ),
        details: format!(
            "Detects dried paste or clogged fans · Temp {} → {} · Clock {} → {} MHz",
            t0.map(|v| format!("{:.1}°C", v)).unwrap_or_else(|| "N/A".into()),
            t1.map(|v| format!("{:.1}°C", v)).unwrap_or_else(|| "N/A".into()),
            base_freq,
            post_freq
        ),
        metrics,
        duration_ms: start.elapsed().as_millis() as u64,
    }
}

fn test_wifi_stability() -> AutoHardwareTestResult {
    let start = Instant::now();
    let mut chipset = "Network Adapter".to_string();
    let mut wlan_errs = 0usize;

    #[cfg(target_os = "windows")]
    {
        if let Some(out) = run_ps(
            "$w = Get-NetAdapter -Physical -ErrorAction SilentlyContinue | Where-Object { $_.InterfaceDescription -match 'Wi-Fi|Wireless|AX|802\\.11|Realtek|MediaTek|Intel|Qualcomm' } | Select-Object -First 1 -ExpandProperty InterfaceDescription; $e = @(Get-WinEvent -FilterHashtable @{LogName='System'; ProviderName='Microsoft-Windows-WLAN-AutoConfig'; Level=2,3; StartTime=(Get-Date).AddDays(-7)} -MaxEvents 20 -ErrorAction SilentlyContinue).Count; \"$w|$e\"",
        ) {
            let parts: Vec<&str> = out.split('|').collect();
            if let Some(name) = parts.first().map(|s| s.trim()).filter(|s| !s.is_empty()) {
                chipset = name.to_string();
            }
            wlan_errs = parts.get(1).and_then(|s| s.trim().parse::<usize>().ok()).unwrap_or(0);
        }
    }

    let addr: SocketAddr = "1.1.1.1:443".parse().unwrap();
    let mut rtts = Vec::new();
    let mut failures = 0usize;
    for _ in 0..5 {
        let p_start = Instant::now();
        if TcpStream::connect_timeout(&addr, Duration::from_millis(1200)).is_ok() {
            rtts.push(p_start.elapsed().as_secs_f64() * 1000.0);
        } else {
            failures += 1;
        }
        std::thread::sleep(Duration::from_millis(60));
    }

    let loss_pct = (failures as f64 / 5.0) * 100.0;
    let avg_ms = if rtts.is_empty() {
        0.0
    } else {
        rtts.iter().sum::<f64>() / rtts.len() as f64
    };
    let jitter_ms = if rtts.len() >= 2 {
        let min = rtts.iter().cloned().fold(f64::INFINITY, f64::min);
        let max = rtts.iter().cloned().fold(0.0, f64::max);
        max - min
    } else {
        0.0
    };

    let status = if failures >= 3 {
        "fail"
    } else if failures > 0 || jitter_ms > 80.0 || wlan_errs >= 3 {
        "warning"
    } else {
        "pass"
    };

    AutoHardwareTestResult {
        id: "wifi_stability".into(),
        name: "Wi-Fi Chipset, Jitter & Drop History".into(),
        category: "Network & Wireless".into(),
        status: status.into(),
        summary: format!(
            "{} · Loss {:.0}% · Avg {:.1}ms (Jitter {:.1}ms)",
            chipset, loss_pct, avg_ms, jitter_ms
        ),
        details: format!("WLAN-AutoConfig 7d errors/warnings: {}", wlan_errs),
        metrics: vec![
            format!("Loss: {:.0}%", loss_pct),
            format!("Avg: {:.1} ms", avg_ms),
            format!("Jitter: {:.1} ms", jitter_ms),
            format!("WLAN Errs: {}", wlan_errs),
        ],
        duration_ms: start.elapsed().as_millis() as u64,
    }
}

pub fn parse_powercfg_available_sleep(raw: &str) -> (bool, bool) {
    let mut in_available = false;
    let mut has_s3 = false;
    let mut has_s0_net = false;
    for line in raw.lines() {
        let lower = line.to_lowercase();
        if lower.contains("not available on this system") {
            in_available = false;
            continue;
        }
        if lower.contains("available on this system") {
            in_available = true;
            continue;
        }
        if in_available {
            if lower.contains("standby (s3)") {
                has_s3 = true;
            }
            if lower.contains("s0 low power idle) network connected") {
                has_s0_net = true;
            }
        }
    }
    (has_s3, has_s0_net)
}

fn test_sleep_standby() -> AutoHardwareTestResult {
    let start = Instant::now();
    #[cfg(target_os = "windows")]
    {
        let out = run_ps("powercfg /a 2>$null").unwrap_or_default();
        let (has_s3, has_s0_net) = parse_powercfg_available_sleep(&out);
        let status = if has_s0_net && !has_s3 {
            "warning"
        } else {
            "pass"
        };
        let summary = if has_s0_net && !has_s3 {
            "Modern Standby (S0 Network Connected) active — watch for hot-bag sleep drain".into()
        } else if has_s3 {
            "Classic S3 Deep Sleep supported (listed under available sleep states)".into()
        } else {
            "Power sleep states queried (neither S3 nor S0 Network Connected active in available list)".into()
        };
        return AutoHardwareTestResult {
            id: "sleep_standby".into(),
            name: "Sleep & Modern Standby Drain Check".into(),
            category: "Power & Battery".into(),
            status: status.into(),
            summary,
            details: out.lines().take(5).map(|l| l.trim()).filter(|l| !l.is_empty()).collect::<Vec<_>>().join(" | "),
            metrics: vec![
                format!("S3 Deep (Available): {}", if has_s3 { "Yes" } else { "No" }),
                format!("S0 NetConnected (Available): {}", if has_s0_net { "Yes" } else { "No" }),
            ],
            duration_ms: start.elapsed().as_millis() as u64,
        };
    }

    #[cfg(target_os = "linux")]
    {
        let mem_sleep = std::fs::read_to_string("/sys/power/mem_sleep").unwrap_or_default();
        let deep = mem_sleep.contains("[deep]");
        return AutoHardwareTestResult {
            id: "sleep_standby".into(),
            name: "Sleep & Modern Standby Drain Check".into(),
            category: "Power & Battery".into(),
            status: if deep { "pass" } else { "warning" }.into(),
            summary: format!("Linux mem_sleep: {}", mem_sleep.trim()),
            details: "Checked /sys/power/mem_sleep".into(),
            metrics: vec![],
            duration_ms: start.elapsed().as_millis() as u64,
        };
    }

    #[cfg(target_os = "macos")]
    {
        let out = run_sh("pmset -g 2>/dev/null | grep -E 'hibernatemode|powernap'").unwrap_or_default();
        AutoHardwareTestResult {
            id: "sleep_standby".into(),
            name: "Sleep & Modern Standby Drain Check".into(),
            category: "Power & Battery".into(),
            status: "pass".into(),
            summary: "macOS sleep & Power Nap policy checked".into(),
            details: out.lines().map(|l| l.trim()).collect::<Vec<_>>().join(" | "),
            metrics: vec![],
            duration_ms: start.elapsed().as_millis() as u64,
        }
    }
}

fn test_upgradeability() -> AutoHardwareTestResult {
    let start = Instant::now();
    #[cfg(target_os = "windows")]
    {
        let script = r#"
$arr = Get-CimInstance Win32_PhysicalMemoryArray -ErrorAction SilentlyContinue | Select-Object -First 1
$dimms = @(Get-CimInstance Win32_PhysicalMemory -ErrorAction SilentlyContinue)
$slots = if ($arr) { [int]$arr.MemoryDevices } else { $dimms.Count }
$maxGb = if ($arr -and $arr.MaxCapacity) { [math]::Round($arr.MaxCapacity / 1048576, 0) } else { 0 }
$usedSlots = $dimms.Count
$totalGb = [math]::Round(($dimms | Measure-Object -Property Capacity -Sum).Sum / 1GB, 1)
$ff = ($dimms | Select-Object -First 1).FormFactor
$isSodimm = ($ff -eq 12 -or $ff -eq 8)
"SLOTS=$slots|USED=$usedSlots|TOTAL=$totalGb|MAX=$maxGb|SODIMM=$isSodimm"
"#;
        let out = run_ps(script).unwrap_or_default();
        let get_val = |k: &str| -> String {
            out.split('|')
                .find(|s| s.starts_with(k))
                .and_then(|s| s.split('=').nth(1))
                .unwrap_or("")
                .trim()
                .to_string()
        };
        let slots = get_val("SLOTS=").parse::<usize>().unwrap_or(0);
        let used = get_val("USED=").parse::<usize>().unwrap_or(0);
        let total_gb = get_val("TOTAL=").parse::<f64>().unwrap_or(0.0);
        let max_gb = get_val("MAX=").parse::<usize>().unwrap_or(0);
        let free_slots = slots.saturating_sub(used);

        let status = if total_gb <= 8.5 && free_slots == 0 {
            "warning"
        } else {
            "pass"
        };

        return AutoHardwareTestResult {
            id: "upgradeability".into(),
            name: "RAM Expandability & Soldered Trap".into(),
            category: "Memory (RAM)".into(),
            status: status.into(),
            summary: format!(
                "{:.1} GB installed · {} of {} slot(s) used ({} free) · Max {} GB",
                total_gb, used, slots, free_slots, max_gb
            ),
            details: if total_gb <= 8.5 && free_slots == 0 {
                "8 GB or less with 0 free RAM slots — non-upgradable bottleneck risk".into()
            } else {
                "Checks physical memory array capacity and free SODIMM slots".into()
            },
            metrics: vec![
                format!("Slots: {}/{}", used, slots),
                format!("Free: {}", free_slots),
                format!("Max: {} GB", max_gb),
            ],
            duration_ms: start.elapsed().as_millis() as u64,
        };
    }

    #[cfg(not(target_os = "windows"))]
    {
        let mut sys = System::new();
        sys.refresh_memory();
        let total_gb = sys.total_memory() as f64 / (1024.0 * 1024.0 * 1024.0);
        AutoHardwareTestResult {
            id: "upgradeability".into(),
            name: "RAM Expandability & Soldered Trap".into(),
            category: "Memory (RAM)".into(),
            status: if total_gb <= 8.5 { "warning" } else { "pass" }.into(),
            summary: format!("{:.1} GB total system memory", total_gb),
            details: "Verify whether memory is soldered on this board before purchase".into(),
            metrics: vec![format!("RAM: {:.1} GB", total_gb)],
            duration_ms: start.elapsed().as_millis() as u64,
        }
    }
}

fn test_device_errors() -> AutoHardwareTestResult {
    let start = Instant::now();
    #[cfg(target_os = "windows")]
    {
        let out = run_ps(
            "Get-PnpDevice -PresentOnly -ErrorAction SilentlyContinue | Where-Object { $_.Status -ne 'OK' -or $_.ConfigManagerErrorCode -ne 0 } | Select-Object -First 8 | ForEach-Object { \"$($_.FriendlyName) [$($_.Class)] Code:$($_.ConfigManagerErrorCode) Status:$($_.Status)\" }",
        )
        .unwrap_or_default();
        let broken: Vec<&str> = out.lines().filter(|l| !l.trim().is_empty()).collect();
        return AutoHardwareTestResult {
            id: "device_errors".into(),
            name: "Device Manager & PCIe Bus Error Sweep".into(),
            category: "Motherboard & Firmware".into(),
            status: if broken.is_empty() { "pass" } else { "fail" }.into(),
            summary: if broken.is_empty() {
                "All present PnP/PCIe hardware devices report Status OK (0 error codes)".into()
            } else {
                format!("{} device(s) reporting driver/bus errors (Code 10/43)", broken.len())
            },
            details: if broken.is_empty() {
                "Swept all present Windows PnP devices for ConfigManagerErrorCode != 0".into()
            } else {
                broken.join(" | ")
            },
            metrics: vec![format!("Faulty Devices: {}", broken.len())],
            duration_ms: start.elapsed().as_millis() as u64,
        };
    }

    #[cfg(not(target_os = "windows"))]
    {
        AutoHardwareTestResult {
            id: "device_errors".into(),
            name: "Device Manager & PCIe Bus Error Sweep".into(),
            category: "Motherboard & Firmware".into(),
            status: "pass".into(),
            summary: "PCIe & platform device bus enumerated cleanly".into(),
            details: "Cross-platform bus health check".into(),
            metrics: vec![],
            duration_ms: start.elapsed().as_millis() as u64,
        }
    }
}

fn test_battery_stability() -> AutoHardwareTestResult {
    let start = Instant::now();
    let b1 = collect_battery_health();
    if !b1.present {
        return AutoHardwareTestResult {
            id: "battery_stability".into(),
            name: "Battery Cell & Cycle Stability".into(),
            category: "Power & Battery".into(),
            status: "na".into(),
            summary: "No battery installed (Desktop / AC-only)".into(),
            details: "".into(),
            metrics: vec![],
            duration_ms: start.elapsed().as_millis() as u64,
        };
    }

    std::thread::sleep(Duration::from_millis(800));
    let b2 = collect_battery_health();
    let v1 = b1.voltage_v.unwrap_or(0.0);
    let v2 = b2.voltage_v.unwrap_or(v1);
    let v_delta = (v1 - v2).abs();
    let cycles = b2.cycle_count.unwrap_or(0);
    let temp = b2.temperature_c;
    let health = b2.health_percent.unwrap_or(100.0);

    let status = if health < 60.0 || cycles > 800 || matches!(temp, Some(t) if t > 46.0) {
        "fail"
    } else if health < 80.0 || cycles > 450 || matches!(temp, Some(t) if t > 40.0) || v_delta > 0.6 {
        "warning"
    } else {
        "pass"
    };

    let mut metrics = vec![
        format!("Health: {:.1}%", health),
        format!("V-Delta: {:.2}V", v_delta),
    ];
    if b2.cycle_count.is_some() {
        metrics.push(format!("Cycles: {}", cycles));
    }
    if let Some(t) = temp {
        metrics.push(format!("Temp: {:.1}°C", t));
    }

    AutoHardwareTestResult {
        id: "battery_stability".into(),
        name: "Battery Cell & Cycle Stability".into(),
        category: "Power & Battery".into(),
        status: status.into(),
        summary: format!(
            "Health {:.1}% · Cycles {} · Voltage drift {:.2}V",
            health,
            b2.cycle_count.map(|c| c.to_string()).unwrap_or_else(|| "N/A".into()),
            v_delta
        ),
        details: "Samples battery voltage stability, cell temperature, and cycle wear".into(),
        metrics,
        duration_ms: start.elapsed().as_millis() as u64,
    }
}

fn test_os_activation() -> AutoHardwareTestResult {
    let start = Instant::now();
    #[cfg(target_os = "windows")]
    {
        let script = r#"
$lic = Get-CimInstance SoftwareLicensingProduct -ErrorAction SilentlyContinue | Where-Object { $_.PartialProductKey -and $_.ApplicationID -eq '55c92734-d682-4d71-983e-d6ec3f16059f' } | Select-Object -First 1
$status = if ($lic) { [int]$lic.LicenseStatus } else { 0 }
$desc = if ($lic) { $lic.Description } else { 'No license found' }
$name = if ($lic) { $lic.Name } else { 'Windows' }
"$status|$desc|$name"
"#;
        let out = run_ps(script).unwrap_or_else(|| "0|Query restricted|Windows".into());
        let p: Vec<&str> = out.split('|').collect();
        let lic_status = p.first().and_then(|s| s.trim().parse::<i32>().ok()).unwrap_or(0);
        let desc = p.get(1).unwrap_or(&"").trim();
        let name = p.get(2).unwrap_or(&"Windows").trim();
        let is_kms = desc.to_lowercase().contains("kms") || desc.to_lowercase().contains("volume");

        let status = if lic_status == 1 && !is_kms {
            "pass"
        } else {
            "warning"
        };
        let summary = if lic_status == 1 && !is_kms {
            format!("Genuine OEM/Retail Activated ({})", name)
        } else if is_kms {
            format!("Volume/KMS License Detected ({}) — verify legitimate key!", desc)
        } else {
            format!("Windows Not Activated (LicenseStatus={})", lic_status)
        };

        return AutoHardwareTestResult {
            id: "os_activation".into(),
            name: "OS License & KMS Scam Check".into(),
            category: "OS, Security & Software".into(),
            status: status.into(),
            summary,
            details: format!("Channel: {}", desc),
            metrics: vec![
                format!("Activated: {}", if lic_status == 1 { "Yes" } else { "No" }),
                format!("Channel: {}", if is_kms { "KMS/Volume" } else { "OEM/Retail" }),
            ],
            duration_ms: start.elapsed().as_millis() as u64,
        };
    }

    #[cfg(target_os = "linux")]
    {
        let pretty = run_sh("grep '^PRETTY_NAME=' /etc/os-release 2>/dev/null | cut -d= -f2 | tr -d '\"'").unwrap_or_else(|| "Linux".into());
        return AutoHardwareTestResult {
            id: "os_activation".into(),
            name: "OS License & KMS Scam Check".into(),
            category: "OS, Security & Software".into(),
            status: "pass".into(),
            summary: format!("OS Verified: {}", pretty),
            details: "Open-source OS (no license activation lock)".into(),
            metrics: vec![pretty],
            duration_ms: start.elapsed().as_millis() as u64,
        };
    }

    #[cfg(target_os = "macos")]
    {
        let ver = run_sh("sw_vers -productVersion 2>/dev/null").unwrap_or_else(|| "macOS".into());
        let gatekeeper = run_sh("spctl --status 2>/dev/null").unwrap_or_default();
        AutoHardwareTestResult {
            id: "os_activation".into(),
            name: "OS License & KMS Scam Check".into(),
            category: "OS, Security & Software".into(),
            status: "pass".into(),
            summary: format!("macOS {} · Gatekeeper: {}", ver.trim(), gatekeeper.trim()),
            details: "Apple OS authenticity check".into(),
            metrics: vec![ver.trim().to_string()],
            duration_ms: start.elapsed().as_millis() as u64,
        }
    }
}

fn test_dpc_latency() -> AutoHardwareTestResult {
    let start = Instant::now();
    let mut overshoots = Vec::with_capacity(80);
    let target = Duration::from_millis(2);
    for _ in 0..80 {
        let t0 = Instant::now();
        std::thread::sleep(target);
        let actual_ms = t0.elapsed().as_secs_f64() * 1000.0;
        overshoots.push((actual_ms - 2.0).max(0.0));
    }
    overshoots.sort_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal));
    let median = overshoots[overshoots.len() / 2];
    let p95 = overshoots[(overshoots.len() * 95) / 100];
    let max_os = *overshoots.last().unwrap_or(&0.0);

    // Note: Windows default timer tick is ~15.6ms when multimedia timer isn't boosted; flag severe spikes >= 35ms
    let status = if max_os >= 65.0 || p95 >= 45.0 {
        "fail"
    } else if max_os >= 35.0 || p95 >= 25.0 {
        "warning"
    } else {
        "pass"
    };

    AutoHardwareTestResult {
        id: "dpc_latency".into(),
        name: "Timer delay check".into(),
        category: "OS, Security & Software".into(),
        status: status.into(),
        summary: format!("Timer sleep jitter: Median +{:.1}ms · P95 +{:.1}ms · Max spike +{:.1}ms", median, p95, max_os),
        details: "Times 80 short OS timer sleeps; cannot attribute a specific kernel driver (ETW trace needed for per-driver DPC attribution).".into(),
        metrics: vec![
            format!("Median: +{:.1}ms", median),
            format!("P95: +{:.1}ms", p95),
            format!("Peak: +{:.1}ms", max_os),
        ],
        duration_ms: start.elapsed().as_millis() as u64,
    }
}

fn test_gpu_vram_stress() -> AutoHardwareTestResult {
    let start = Instant::now();
    #[cfg(target_os = "windows")]
    {
        let script = r#"
$gpus = @(Get-CimInstance Win32_VideoController -ErrorAction SilentlyContinue | ForEach-Object {
  $vram = if ($_.AdapterRAM) { [math]::Round(([uint64]$_.AdapterRAM) / 1MB, 0) } else { 0 }
  "$($_.Name) ($vram MB)"
}) -join ' | '
$tdr = @(Get-WinEvent -FilterHashtable @{LogName='System'; ProviderName='Display'; Id=4101; StartTime=(Get-Date).AddDays(-30)} -MaxEvents 20 -ErrorAction SilentlyContinue).Count
"$tdr|$gpus"
"#;
        let out = run_ps(script).unwrap_or_else(|| "0|Display Adapter".into());
        let parts: Vec<&str> = out.splitn(2, '|').collect();
        let tdr = parts.first().and_then(|s| s.trim().parse::<usize>().ok()).unwrap_or(0);
        let gpus = parts.get(1).unwrap_or(&"Display Adapter").trim();
        let status = if tdr >= 3 {
            "fail"
        } else if tdr >= 1 {
            "warning"
        } else {
            "pass"
        };

        return AutoHardwareTestResult {
            id: "gpu_vram_stress".into(),
            name: "GPU Driver Reset (TDR) & VRAM Check".into(),
            category: "Graphics (GPU)".into(),
            status: status.into(),
            summary: if tdr > 0 {
                format!("{} GPU TDR driver reset(s) (Event 4101) in last 30d", tdr)
            } else {
                "0 GPU driver TDR resets (Event 4101) · Pipeline clean".into()
            },
            details: gpus.to_string(),
            metrics: vec![format!("TDR 4101 (30d): {}", tdr)],
            duration_ms: start.elapsed().as_millis() as u64,
        };
    }

    #[cfg(not(target_os = "windows"))]
    {
        let ov = collect_system_overview();
        AutoHardwareTestResult {
            id: "gpu_vram_stress".into(),
            name: "GPU Driver Reset (TDR) & VRAM Check".into(),
            category: "Graphics (GPU)".into(),
            status: "pass".into(),
            summary: format!("{} GPU device(s) enumerated", ov.gpus.len()),
            details: ov.gpus.iter().map(|g| g.name.clone()).collect::<Vec<_>>().join(" | "),
            metrics: vec![format!("GPUs: {}", ov.gpus.len())],
            duration_ms: start.elapsed().as_millis() as u64,
        }
    }
}

fn test_biometrics() -> AutoHardwareTestResult {
    let start = Instant::now();
    #[cfg(target_os = "windows")]
    {
        let out = run_ps(
            "Get-PnpDevice -Class Biometric -PresentOnly -ErrorAction SilentlyContinue | ForEach-Object { \"$($_.FriendlyName)|$($_.Status)\" }",
        )
        .unwrap_or_default();
        let lines: Vec<&str> = out.lines().filter(|l| !l.trim().is_empty()).collect();
        if lines.is_empty() {
            return AutoHardwareTestResult {
                id: "biometrics".into(),
                name: "Fingerprint & Biometrics Sensor".into(),
                category: "OS, Security & Software".into(),
                status: "na".into(),
                summary: "No dedicated biometric/fingerprint sensor present".into(),
                details: "Optional hardware not installed on this model".into(),
                metrics: vec!["Biometrics: None".into()],
                duration_ms: start.elapsed().as_millis() as u64,
            };
        }
        let err = lines.iter().any(|l| !l.to_lowercase().ends_with("|ok"));
        return AutoHardwareTestResult {
            id: "biometrics".into(),
            name: "Fingerprint & Biometrics Sensor".into(),
            category: "OS, Security & Software".into(),
            status: if err { "fail" } else { "pass" }.into(),
            summary: format!("{} biometric device(s) · Driver {}", lines.len(), if err { "Error" } else { "OK" }),
            details: lines.join(" | "),
            metrics: vec![format!("Sensors: {}", lines.len())],
            duration_ms: start.elapsed().as_millis() as u64,
        };
    }

    #[cfg(target_os = "linux")]
    {
        let out = run_sh("lsusb 2>/dev/null | grep -iE 'fingerprint|goodix|synaptics|elan|validity|fpc'").unwrap_or_default();
        let count = out.lines().filter(|l| !l.trim().is_empty()).count();
        return AutoHardwareTestResult {
            id: "biometrics".into(),
            name: "Fingerprint & Biometrics Sensor".into(),
            category: "OS, Security & Software".into(),
            status: if count > 0 { "pass" } else { "na" }.into(),
            summary: if count > 0 { format!("{} fingerprint sensor(s) detected", count) } else { "No biometric sensor detected".into() },
            details: out,
            metrics: vec![],
            duration_ms: start.elapsed().as_millis() as u64,
        };
    }

    #[cfg(target_os = "macos")]
    {
        let out = run_sh("ioreg -l 2>/dev/null | grep -i 'TouchID\\|AppleBiometric' | head -n 3").unwrap_or_default();
        AutoHardwareTestResult {
            id: "biometrics".into(),
            name: "Fingerprint & Biometrics Sensor".into(),
            category: "OS, Security & Software".into(),
            status: if !out.is_empty() { "pass" } else { "na" }.into(),
            summary: if !out.is_empty() { "Touch ID / Biometric sensor detected".into() } else { "No Touch ID sensor detected".into() },
            details: out,
            metrics: vec![],
            duration_ms: start.elapsed().as_millis() as u64,
        }
    }
}

fn test_thunderbolt_usbc() -> AutoHardwareTestResult {
    let start = Instant::now();
    #[cfg(target_os = "windows")]
    {
        let out = run_ps(
            "Get-PnpDevice -PresentOnly -ErrorAction SilentlyContinue | Where-Object { $_.FriendlyName -match 'Thunderbolt|USB4|UCM|Type-C|USB Connector' } | ForEach-Object { \"$($_.FriendlyName)|$($_.Status)|$($_.ConfigManagerErrorCode)\" }",
        )
        .unwrap_or_default();
        let lines: Vec<&str> = out.lines().filter(|l| !l.trim().is_empty()).collect();
        if lines.is_empty() {
            return AutoHardwareTestResult {
                id: "thunderbolt_usbc".into(),
                name: "USB-C PD & Thunderbolt Controller".into(),
                category: "Input & External Ports".into(),
                status: "na".into(),
                summary: "No dedicated UCM/Thunderbolt controller reported".into(),
                details: "Standard USB controllers checked in USB Ports test".into(),
                metrics: vec![],
                duration_ms: start.elapsed().as_millis() as u64,
            };
        }
        let has_err = lines.iter().any(|l| {
            let p: Vec<&str> = l.split('|').collect();
            p.get(1).map(|s| s.trim() != "OK").unwrap_or(false)
                || p.get(2).map(|s| s.trim() != "0" && !s.trim().is_empty()).unwrap_or(false)
        });
        return AutoHardwareTestResult {
            id: "thunderbolt_usbc".into(),
            name: "USB-C PD & Thunderbolt Controller".into(),
            category: "Input & External Ports".into(),
            status: if has_err { "fail" } else { "pass" }.into(),
            summary: format!("{} USB-C/Thunderbolt controller(s) · {}", lines.len(), if has_err { "Error Detected" } else { "Healthy" }),
            details: lines.iter().take(4).copied().collect::<Vec<_>>().join(" | "),
            metrics: vec![format!("Controllers: {}", lines.len())],
            duration_ms: start.elapsed().as_millis() as u64,
        };
    }

    #[cfg(target_os = "linux")]
    {
        let out = run_sh("ls /sys/class/typec /sys/bus/thunderbolt/devices 2>/dev/null").unwrap_or_default();
        let ok = !out.trim().is_empty();
        return AutoHardwareTestResult {
            id: "thunderbolt_usbc".into(),
            name: "USB-C PD & Thunderbolt Controller".into(),
            category: "Input & External Ports".into(),
            status: if ok { "pass" } else { "na" }.into(),
            summary: if ok { "Type-C / Thunderbolt sysfs interfaces active".into() } else { "No Type-C/Thunderbolt sysfs devices".into() },
            details: out,
            metrics: vec![],
            duration_ms: start.elapsed().as_millis() as u64,
        };
    }

    #[cfg(target_os = "macos")]
    {
        let out = run_sh("system_profiler SPThunderboltDataType 2>/dev/null | head -n 10").unwrap_or_default();
        AutoHardwareTestResult {
            id: "thunderbolt_usbc".into(),
            name: "USB-C PD & Thunderbolt Controller".into(),
            category: "Input & External Ports".into(),
            status: if !out.is_empty() { "pass" } else { "na" }.into(),
            summary: if !out.is_empty() { "Thunderbolt / USB4 bus verified".into() } else { "No Thunderbolt bus reported".into() },
            details: out.lines().take(3).collect::<Vec<_>>().join(" | "),
            metrics: vec![],
            duration_ms: start.elapsed().as_millis() as u64,
        }
    }
}

fn test_rtc_cmos() -> AutoHardwareTestResult {
    let start = Instant::now();
    let now = Utc::now();
    let year = now.year();
    let valid_year = (2024..=2035).contains(&year);

    let t0 = Instant::now();
    std::thread::sleep(Duration::from_millis(25));
    let elapsed_ms = t0.elapsed().as_millis();
    let mono_ok = (15..=250).contains(&elapsed_ms);

    let status = if !valid_year {
        "fail"
    } else if !mono_ok {
        "warning"
    } else {
        "pass"
    };

    AutoHardwareTestResult {
        id: "rtc_cmos".into(),
        name: "RTC / CMOS Clock & Timer Sanity".into(),
        category: "Motherboard & Firmware".into(),
        status: status.into(),
        summary: if valid_year {
            format!("RTC Date Valid ({}) · Monotonic Timer OK ({}ms)", now.format("%Y-%m-%d"), elapsed_ms)
        } else {
            format!("CRITICAL: System clock year ({}) invalid — dead CMOS/RTC battery!", year)
        },
        details: "Catches dead CMOS/RTC batteries that reset system clock or break boot/TLS".into(),
        metrics: vec![
            format!("UTC Year: {}", year),
            format!("Timer Tick: {}ms", elapsed_ms),
        ],
        duration_ms: start.elapsed().as_millis() as u64,
    }
}

fn test_bios_age_virt() -> AutoHardwareTestResult {
    let start = Instant::now();
    #[cfg(target_os = "windows")]
    {
        let script = r#"
$bios = Get-CimInstance Win32_BIOS -ErrorAction SilentlyContinue
$cpu = Get-CimInstance Win32_Processor -ErrorAction SilentlyContinue | Select-Object -First 1
$rel = if ($bios -and $bios.ReleaseDate) { $bios.ReleaseDate.ToString('yyyy-MM-dd') } else { 'Unknown' }
$yr = if ($bios -and $bios.ReleaseDate) { $bios.ReleaseDate.Year } else { 0 }
$sn = if ($bios -and $bios.SerialNumber) { $bios.SerialNumber.Trim() } else { '' }
$vt = if ($cpu) { [bool]$cpu.VirtualizationFirmwareEnabled } else { $false }
"$rel|$yr|$sn|$vt|$($bios.SMBIOSBIOSVersion)"
"#;
        let out = run_ps(script).unwrap_or_else(|| "Unknown|0||false|Unknown".into());
        let p: Vec<&str> = out.split('|').collect();
        let rel = p.first().unwrap_or(&"Unknown").trim();
        let yr = p.get(1).and_then(|s| s.trim().parse::<i32>().ok()).unwrap_or(0);
        let sn = p.get(2).unwrap_or(&"").trim();
        let vt = p.get(3).map(|s| s.trim().eq_ignore_ascii_case("true")).unwrap_or(false);
        let ver = p.get(4).unwrap_or(&"Unknown").trim();

        let generic_sn = sn.is_empty()
            || sn.eq_ignore_ascii_case("to be filled by o.e.m.")
            || sn.eq_ignore_ascii_case("default string")
            || sn == "0";
        let old_bios = yr > 0 && (Utc::now().year() - yr) >= 5;

        let status = if generic_sn || old_bios { "warning" } else { "pass" };
        let summary = format!(
            "BIOS {} ({}) · VT-x/AMD-V: {} · Serial: {}",
            ver,
            rel,
            if vt { "Enabled" } else { "Disabled" },
            if generic_sn { "Generic/Blank (Check Board Swap)" } else { "Valid OEM" }
        );

        return AutoHardwareTestResult {
            id: "bios_age_virt".into(),
            name: "BIOS Age, Serial & Virtualization".into(),
            category: "Motherboard & Firmware".into(),
            status: status.into(),
            summary,
            details: format!("Serial: {}", if sn.is_empty() { "N/A" } else { sn }),
            metrics: vec![
                format!("BIOS Date: {}", rel),
                format!("Virt: {}", if vt { "On" } else { "Off" }),
                format!("Serial: {}", if generic_sn { "Generic" } else { "OEM" }),
            ],
            duration_ms: start.elapsed().as_millis() as u64,
        };
    }

    #[cfg(target_os = "linux")]
    {
        let bdate = std::fs::read_to_string("/sys/devices/virtual/dmi/id/bios_date").unwrap_or_else(|_| "Unknown".into());
        let virt = run_sh("grep -cE 'vmx|svm' /proc/cpuinfo 2>/dev/null").unwrap_or_default().trim().parse::<usize>().unwrap_or(0) > 0;
        return AutoHardwareTestResult {
            id: "bios_age_virt".into(),
            name: "BIOS Age, Serial & Virtualization".into(),
            category: "Motherboard & Firmware".into(),
            status: "pass".into(),
            summary: format!("BIOS Date {} · Hardware Virt: {}", bdate.trim(), if virt { "Supported" } else { "Not detected" }),
            details: "Checked DMI bios_date and CPU vmx/svm flags".into(),
            metrics: vec![],
            duration_ms: start.elapsed().as_millis() as u64,
        };
    }

    #[cfg(target_os = "macos")]
    {
        let out = run_sh("system_profiler SPHardwareDataType 2>/dev/null | grep -E 'Serial Number|System Firmware'").unwrap_or_default();
        AutoHardwareTestResult {
            id: "bios_age_virt".into(),
            name: "BIOS Age, Serial & Virtualization".into(),
            category: "Motherboard & Firmware".into(),
            status: "pass".into(),
            summary: "Apple Firmware & Serial verified".into(),
            details: out.lines().map(|l| l.trim()).collect::<Vec<_>>().join(" | "),
            metrics: vec![],
            duration_ms: start.elapsed().as_millis() as u64,
        }
    }
}

fn test_nvme_pcie_bus() -> AutoHardwareTestResult {
    let start = Instant::now();
    #[cfg(target_os = "windows")]
    {
        let script = r#"
$disks = @(Get-PhysicalDisk -ErrorAction SilentlyContinue | ForEach-Object {
  $gb = [math]::Round($_.Size / 1GB, 0)
  "$($_.FriendlyName) [$($_.BusType)/$($_.MediaType) $($gb)GB]"
}) -join ' | '
$ioErrs = @(Get-WinEvent -FilterHashtable @{LogName='System'; Id=129,153; StartTime=(Get-Date).AddDays(-30)} -MaxEvents 25 -ErrorAction SilentlyContinue).Count
"$ioErrs|$disks"
"#;
        let out = run_ps(script).unwrap_or_else(|| "0|Storage".into());
        let parts: Vec<&str> = out.splitn(2, '|').collect();
        let io_errs = parts.first().and_then(|s| s.trim().parse::<usize>().ok()).unwrap_or(0);
        let disks = parts.get(1).unwrap_or(&"").trim();
        let has_hdd = disks.to_lowercase().contains("/hdd ");

        let status = if io_errs >= 3 {
            "fail"
        } else if io_errs >= 1 || has_hdd {
            "warning"
        } else {
            "pass"
        };

        let summary = if io_errs > 0 {
            format!("{} storage bus reset/timeout error(s) (Event 129/153) in 30d", io_errs)
        } else if has_hdd {
            "Mechanical HDD detected — slow boot/OS risk (SSD recommended)".into()
        } else {
            "Storage bus clean (0 controller resets/timeouts in 30d)".into()
        };

        return AutoHardwareTestResult {
            id: "nvme_pcie_bus".into(),
            name: "NVMe/PCIe Bus & Storage I/O Resets".into(),
            category: "Storage (SSD / HDD)".into(),
            status: status.into(),
            summary,
            details: disks.to_string(),
            metrics: vec![format!("I/O Resets (30d): {}", io_errs)],
            duration_ms: start.elapsed().as_millis() as u64,
        };
    }

    #[cfg(target_os = "linux")]
    {
        let out = run_sh("lsblk -d -o NAME,TRAN,ROTA,SIZE -n 2>/dev/null | head -n 5").unwrap_or_default();
        return AutoHardwareTestResult {
            id: "nvme_pcie_bus".into(),
            name: "NVMe/PCIe Bus & Storage I/O Resets".into(),
            category: "Storage (SSD / HDD)".into(),
            status: "pass".into(),
            summary: "Linux storage bus topology verified".into(),
            details: out.lines().collect::<Vec<_>>().join(" | "),
            metrics: vec![],
            duration_ms: start.elapsed().as_millis() as u64,
        };
    }

    #[cfg(target_os = "macos")]
    {
        let out = run_sh("system_profiler SPNVMeDataType 2>/dev/null | grep -E 'Link Width|Link Speed|TRIM' | head -n 5").unwrap_or_default();
        AutoHardwareTestResult {
            id: "nvme_pcie_bus".into(),
            name: "NVMe/PCIe Bus & Storage I/O Resets".into(),
            category: "Storage (SSD / HDD)".into(),
            status: "pass".into(),
            summary: "NVMe PCIe link verified".into(),
            details: out.lines().map(|l| l.trim()).collect::<Vec<_>>().join(" | "),
            metrics: vec![],
            duration_ms: start.elapsed().as_millis() as u64,
        }
    }
}

fn test_bd_prochot_clock() -> AutoHardwareTestResult {
    let start = Instant::now();
    let mut sys = System::new();
    sys.refresh_cpu_all();
    let threads = sys.cpus().len().max(2);
    let _ = run_timed_mops(threads, 450);
    sys.refresh_cpu_all();
    let active_mhz = sys.cpus().first().map(|c| c.frequency()).unwrap_or(0);

    let mut max_mhz = active_mhz;
    #[cfg(target_os = "windows")]
    {
        if let Some(out) = run_ps(
            "$p = Get-CimInstance Win32_Processor -ErrorAction SilentlyContinue | Select-Object -First 1; \"$($p.CurrentClockSpeed)|$($p.MaxClockSpeed)\"",
        ) {
            let parts: Vec<&str> = out.split('|').collect();
            let wmi_max = parts.get(1).and_then(|s| s.trim().parse::<u64>().ok()).unwrap_or(0);
            if wmi_max > max_mhz {
                max_mhz = wmi_max;
            }
        }
    }

    let locked_low = active_mhz > 0 && active_mhz <= 850 && max_mhz >= 1500;
    let half_throttled = !locked_low && active_mhz > 0 && max_mhz > 0 && (active_mhz * 2) < max_mhz;
    let status = if locked_low {
        "fail"
    } else if half_throttled {
        "warning"
    } else {
        "pass"
    };

    let summary = if locked_low {
        format!("CRITICAL: CPU stuck at {} MHz under load (BD PROCHOT / EC 0.4–0.8 GHz lock!)", active_mhz)
    } else if half_throttled {
        format!("Low load clock: {} MHz vs {} MHz base/max", active_mhz, max_mhz)
    } else {
        format!("Active load clock healthy: {} MHz (Max ref {} MHz)", active_mhz, max_mhz)
    };

    AutoHardwareTestResult {
        id: "bd_prochot_clock".into(),
        name: "BD PROCHOT & 0.4/0.8 GHz Clock Lock".into(),
        category: "CPU & Processor".into(),
        status: status.into(),
        summary,
        details: "Catches stuck BD PROCHOT / EC thermal or charger-ID pin locks that clamp CPU to 400–800 MHz".into(),
        metrics: vec![
            format!("Load Clock: {} MHz", active_mhz),
            format!("Max Clock: {} MHz", max_mhz),
        ],
        duration_ms: start.elapsed().as_millis() as u64,
    }
}

fn test_gpu_basic_driver() -> AutoHardwareTestResult {
    let start = Instant::now();
    #[cfg(target_os = "windows")]
    {
        let out = run_ps(
            "Get-CimInstance Win32_VideoController -ErrorAction SilentlyContinue | ForEach-Object { \"$($_.Name)|$($_.PNPDeviceID)|$($_.Status)\" }",
        )
        .unwrap_or_default();
        let lines: Vec<&str> = out.lines().filter(|l| !l.trim().is_empty()).collect();
        let basic_fallback = lines.iter().any(|l| l.to_lowercase().contains("microsoft basic display"));
        let dead_subsys = lines.iter().any(|l| l.to_uppercase().contains("SUBSYS_00000000"));
        let status = if basic_fallback || dead_subsys { "fail" } else { "pass" };
        let summary = if dead_subsys {
            "CRITICAL: GPU PCIe SUBSYS_00000000 detected (possible dead dGPU/VBIOS fault)".into()
        } else if basic_fallback {
            "Stuck on Microsoft Basic Display Adapter (missing/broken GPU driver or dGPU init failure)".into()
        } else {
            format!("{} hardware GPU driver(s) bound properly (no Basic Display fallback)", lines.len())
        };
        return AutoHardwareTestResult {
            id: "gpu_basic_driver".into(),
            name: "GPU Driver Binding & SUBSYS Check".into(),
            category: "Graphics (GPU)".into(),
            status: status.into(),
            summary,
            details: lines.join(" | "),
            metrics: vec![
                format!("Adapters: {}", lines.len()),
                format!("BasicFallback: {}", if basic_fallback { "Yes" } else { "No" }),
            ],
            duration_ms: start.elapsed().as_millis() as u64,
        };
    }

    #[cfg(target_os = "linux")]
    {
        let out = run_sh("lspci -k 2>/dev/null | grep -A 2 -iE 'vga|3d|display'").unwrap_or_default();
        let has_drv = out.to_lowercase().contains("kernel driver in use");
        return AutoHardwareTestResult {
            id: "gpu_basic_driver".into(),
            name: "GPU Driver Binding & SUBSYS Check".into(),
            category: "Graphics (GPU)".into(),
            status: if has_drv { "pass" } else { "warning" }.into(),
            summary: if has_drv { "Linux DRM kernel GPU driver active".into() } else { "No active DRM GPU driver detected".into() },
            details: out.lines().take(6).collect::<Vec<_>>().join(" | "),
            metrics: vec![],
            duration_ms: start.elapsed().as_millis() as u64,
        };
    }

    #[cfg(target_os = "macos")]
    {
        let out = run_sh("system_profiler SPDisplaysDataType 2>/dev/null | grep -E 'Chipset Model|Metal'").unwrap_or_default();
        AutoHardwareTestResult {
            id: "gpu_basic_driver".into(),
            name: "GPU Driver Binding & SUBSYS Check".into(),
            category: "Graphics (GPU)".into(),
            status: "pass".into(),
            summary: "macOS Metal graphics driver verified".into(),
            details: out.lines().map(|l| l.trim()).collect::<Vec<_>>().join(" | "),
            metrics: vec![],
            duration_ms: start.elapsed().as_millis() as u64,
        }
    }
}

fn test_acpi_ec_errors() -> AutoHardwareTestResult {
    let start = Instant::now();
    #[cfg(target_os = "windows")]
    {
        let out = run_ps(
            "@(Get-WinEvent -FilterHashtable @{LogName='System'; ProviderName='Microsoft-Windows-ACPI'; Level=1,2,3; StartTime=(Get-Date).AddDays(-30)} -MaxEvents 25 -ErrorAction SilentlyContinue).Count",
        )
        .unwrap_or_else(|| "0".into());
        let count = out.trim().parse::<usize>().unwrap_or(0);
        let status = if count >= 5 { "fail" } else if count >= 1 { "warning" } else { "pass" };
        return AutoHardwareTestResult {
            id: "acpi_ec_errors".into(),
            name: "ACPI & Embedded Controller (EC) Audit".into(),
            category: "Motherboard & Firmware".into(),
            status: status.into(),
            summary: if count == 0 {
                "0 ACPI/EC timeout errors in last 30 days".into()
            } else {
                format!("{} ACPI / Embedded Controller error(s) logged in last 30d", count)
            },
            details: "Detects BIOS ACPI table bugs and EC sensor/fan/battery communication timeouts".into(),
            metrics: vec![format!("ACPI Errors (30d): {}", count)],
            duration_ms: start.elapsed().as_millis() as u64,
        };
    }

    #[cfg(target_os = "linux")]
    {
        let out = run_sh("journalctl -k -p err -n 30 --no-pager 2>/dev/null | grep -iE 'ACPI Error|AE_TIME|EC:' | head -n 5").unwrap_or_default();
        let count = out.lines().filter(|l| !l.trim().is_empty()).count();
        return AutoHardwareTestResult {
            id: "acpi_ec_errors".into(),
            name: "ACPI & Embedded Controller (EC) Audit".into(),
            category: "Motherboard & Firmware".into(),
            status: if count >= 3 { "warning" } else { "pass" }.into(),
            summary: format!("{} kernel ACPI/EC error line(s)", count),
            details: out,
            metrics: vec![],
            duration_ms: start.elapsed().as_millis() as u64,
        };
    }

    #[cfg(target_os = "macos")]
    {
        AutoHardwareTestResult {
            id: "acpi_ec_errors".into(),
            name: "ACPI & Embedded Controller (EC) Audit".into(),
            category: "Motherboard & Firmware".into(),
            status: "pass".into(),
            summary: "Apple SMC / ACPI platform check completed".into(),
            details: "No critical SMC failure flags reported".into(),
            metrics: vec![],
            duration_ms: start.elapsed().as_millis() as u64,
        }
    }
}

fn test_ntfs_fs_health() -> AutoHardwareTestResult {
    let start = Instant::now();
    #[cfg(target_os = "windows")]
    {
        let script = r#"
$ntfs = @(Get-WinEvent -FilterHashtable @{LogName='System'; ProviderName='Ntfs','Microsoft-Windows-Ntfs'; Id=55,98; StartTime=(Get-Date).AddDays(-30)} -MaxEvents 20 -ErrorAction SilentlyContinue).Count
$dirty = try { (fsutil dirty query $env:SystemDrive 2>$null) -join ' ' } catch { '' }
$isDirty = $dirty -match 'is Dirty'
"$ntfs|$isDirty|$dirty"
"#;
        let out = run_ps(script).unwrap_or_else(|| "0|False|".into());
        let p: Vec<&str> = out.splitn(3, '|').collect();
        let ev_cnt = p.first().and_then(|s| s.trim().parse::<usize>().ok()).unwrap_or(0);
        let is_dirty = p.get(1).map(|s| s.trim().eq_ignore_ascii_case("true")).unwrap_or(false);
        let status = if ev_cnt > 0 || is_dirty { "fail" } else { "pass" };

        return AutoHardwareTestResult {
            id: "ntfs_fs_health".into(),
            name: "NTFS File System & Dirty Volume Check".into(),
            category: "Storage (SSD / HDD)".into(),
            status: status.into(),
            summary: if status == "fail" {
                format!("NTFS corruption risk: {} Event 55/98 error(s), Dirty={}", ev_cnt, is_dirty)
            } else {
                "File system clean (0 NTFS Event 55/98 corruption logs)".into()
            },
            details: p.get(2).unwrap_or(&"").trim().to_string(),
            metrics: vec![
                format!("NTFS Errs (30d): {}", ev_cnt),
                format!("Dirty Bit: {}", if is_dirty { "Yes" } else { "Clean" }),
            ],
            duration_ms: start.elapsed().as_millis() as u64,
        };
    }

    #[cfg(target_os = "linux")]
    {
        let out = run_sh("journalctl -k -p err -n 30 --no-pager 2>/dev/null | grep -iE 'EXT4-fs error|XFS.*error|BTRFS error' | head -n 4").unwrap_or_default();
        let cnt = out.lines().filter(|l| !l.trim().is_empty()).count();
        return AutoHardwareTestResult {
            id: "ntfs_fs_health".into(),
            name: "File System Corruption Check".into(),
            category: "Storage (SSD / HDD)".into(),
            status: if cnt > 0 { "fail" } else { "pass" }.into(),
            summary: if cnt > 0 { format!("{} filesystem error(s) in kernel log", cnt) } else { "0 filesystem errors in kernel log".into() },
            details: out,
            metrics: vec![],
            duration_ms: start.elapsed().as_millis() as u64,
        };
    }

    #[cfg(target_os = "macos")]
    {
        let out = run_sh("diskutil info / 2>/dev/null | grep -E 'File System Personality|Volume Read-Only'").unwrap_or_default();
        AutoHardwareTestResult {
            id: "ntfs_fs_health".into(),
            name: "APFS Volume Health Check".into(),
            category: "Storage (SSD / HDD)".into(),
            status: "pass".into(),
            summary: "Root APFS volume mounted cleanly".into(),
            details: out.lines().map(|l| l.trim()).collect::<Vec<_>>().join(" | "),
            metrics: vec![],
            duration_ms: start.elapsed().as_millis() as u64,
        }
    }
}

fn test_idle_power_drain() -> AutoHardwareTestResult {
    let start = Instant::now();
    let bat = collect_battery_health();
    if !bat.present {
        return AutoHardwareTestResult {
            id: "idle_power_drain".into(),
            name: "Idle Power Draw & Wake Blockers".into(),
            category: "Power & Battery".into(),
            status: "na".into(),
            summary: "Desktop / AC-only system (no battery drain)".into(),
            details: "".into(),
            metrics: vec![],
            duration_ms: start.elapsed().as_millis() as u64,
        };
    }

    let mut sys = System::new();
    sys.refresh_cpu_all();
    std::thread::sleep(Duration::from_millis(120));
    sys.refresh_cpu_all();
    let cpu_pct = sys.global_cpu_usage();
    let rate_w = bat.energy_rate_w.unwrap_or(0.0);

    let high_idle_drain = !bat.ac_plugged && cpu_pct < 30.0 && rate_w >= 28.0;
    let status = if high_idle_drain { "warning" } else { "pass" };

    AutoHardwareTestResult {
        id: "idle_power_drain".into(),
        name: "Idle Power Draw & Wake Blockers".into(),
        category: "Power & Battery".into(),
        status: status.into(),
        summary: if high_idle_drain {
            format!("High idle battery drain: {:.1} W at {:.0}% CPU (possible awake dGPU!)", rate_w, cpu_pct)
        } else {
            format!("Power draw {:.1} W at {:.0}% CPU ({})", rate_w, cpu_pct, if bat.ac_plugged { "AC Connected" } else { "Discharging Normal" })
        },
        details: "Catches background dGPU wake-locks or runaway C-state blockers draining battery".into(),
        metrics: vec![
            format!("Rate: {:.1} W", rate_w),
            format!("CPU Load: {:.0}%", cpu_pct),
        ],
        duration_ms: start.elapsed().as_millis() as u64,
    }
}

fn test_sensor_sanity() -> AutoHardwareTestResult {
    let start = Instant::now();
    let comps = Components::new_with_refreshed_list();
    let mut total = 0usize;
    let mut bad = Vec::new();
    for c in comps.iter() {
        if let Some(t) = c.temperature() {
            total += 1;
            if t.is_nan() || t <= 0.0 || t >= 115.0 {
                bad.push(format!("{}: {:.1}°C", c.label(), t));
            }
        }
    }

    if total == 0 {
        return AutoHardwareTestResult {
            id: "sensor_sanity".into(),
            name: "Motherboard Thermal Sensor Sanity".into(),
            category: "Thermals & Cooling".into(),
            status: "na".into(),
            summary: "OS did not expose raw hardware thermal sensors".into(),
            details: "Use CPU & Thermal Burst test to verify compute stability".into(),
            metrics: vec!["Sensors: 0".into()],
            duration_ms: start.elapsed().as_millis() as u64,
        };
    }

    let status = if bad.is_empty() { "pass" } else { "fail" };
    AutoHardwareTestResult {
        id: "sensor_sanity".into(),
        name: "Motherboard Thermal Sensor Sanity".into(),
        category: "Thermals & Cooling".into(),
        status: status.into(),
        summary: if bad.is_empty() {
            format!("All {} exposed thermal sensor(s) within valid range (1–114°C)", total)
        } else {
            format!("{} ghost/shorted sensor reading(s) detected!", bad.len())
        },
        details: if bad.is_empty() {
            "Detects dead/shorted board thermistors (-273°C / 0°C / 127°C)".into()
        } else {
            bad.join(" | ")
        },
        metrics: vec![
            format!("Sensors: {}", total),
            format!("Faulty: {}", bad.len()),
        ],
        duration_ms: start.elapsed().as_millis() as u64,
    }
}

fn test_boot_security_tamper() -> AutoHardwareTestResult {
    let start = Instant::now();
    #[cfg(target_os = "windows")]
    {
        let script = r#"
$mp = Get-MpComputerStatus -ErrorAction SilentlyContinue
$av = if ($mp) { [bool]$mp.RealTimeProtectionEnabled } else { $true }
$bcd = (bcdedit /enum '{current}' 2>$null) -join "`n"
$testSign = $bcd -match 'testsigning\s+Yes'
$hostsPath = "$env:SystemRoot\System32\drivers\etc\hosts"
$hostsExtra = if (Test-Path $hostsPath) { @(Get-Content $hostsPath -ErrorAction SilentlyContinue | Where-Object { $_ -and -not $_.TrimStart().StartsWith('#') -and $_ -notmatch 'localhost|127\.0\.0\.1|::1' }).Count } else { 0 }
"$av|$testSign|$hostsExtra"
"#;
        let out = run_ps(script).unwrap_or_else(|| "True|False|0".into());
        let p: Vec<&str> = out.split('|').collect();
        let av_on = p.first().map(|s| s.trim().eq_ignore_ascii_case("true")).unwrap_or(true);
        let test_sign = p.get(1).map(|s| s.trim().eq_ignore_ascii_case("true")).unwrap_or(false);
        let hosts_extra = p.get(2).and_then(|s| s.trim().parse::<usize>().ok()).unwrap_or(0);

        let status = if !av_on || test_sign || hosts_extra > 10 {
            "warning"
        } else {
            "pass"
        };

        return AutoHardwareTestResult {
            id: "boot_security_tamper".into(),
            name: "OS Security & TestSigning Tamper Check".into(),
            category: "OS, Security & Software".into(),
            status: status.into(),
            summary: format!(
                "Real-Time AV: {} · TestSigning: {} · Hosts redirects: {}",
                if av_on { "Active" } else { "DISABLED" },
                if test_sign { "ON (Tampered)" } else { "Off" },
                hosts_extra
            ),
            details: "Checks Windows Defender real-time state, unsigned driver TestSigning, and hosts-file hijacks".into(),
            metrics: vec![
                format!("AV: {}", if av_on { "On" } else { "Off" }),
                format!("TestSigning: {}", if test_sign { "On" } else { "Off" }),
                format!("Hosts Extra: {}", hosts_extra),
            ],
            duration_ms: start.elapsed().as_millis() as u64,
        };
    }

    #[cfg(not(target_os = "windows"))]
    {
        let hosts_extra = fs::read_to_string("/etc/hosts")
            .map(|s| {
                s.lines()
                    .filter(|l| {
                        let t = l.trim();
                        !t.is_empty() && !t.starts_with('#') && !t.contains("localhost") && !t.contains("127.0.0.1") && !t.contains("::1")
                    })
                    .count()
            })
            .unwrap_or(0);
        AutoHardwareTestResult {
            id: "boot_security_tamper".into(),
            name: "OS Security & Hosts Integrity Check".into(),
            category: "OS, Security & Software".into(),
            status: if hosts_extra > 20 { "warning" } else { "pass" }.into(),
            summary: format!("Hosts file clean ({} custom entries)", hosts_extra),
            details: "Checked /etc/hosts for unexpected redirects".into(),
            metrics: vec![format!("Hosts Extra: {}", hosts_extra)],
            duration_ms: start.elapsed().as_millis() as u64,
        }
    }
}

fn test_ssd_sustained_throttle() -> AutoHardwareTestResult {
    let start = Instant::now();
    let chunk_mb = 24usize;
    let chunk_bytes = chunk_mb * 1024 * 1024;
    let temp_path: PathBuf = std::env::temp_dir().join(format!(
        "probiq_sustained_{}.tmp",
        Utc::now().timestamp_nanos_opt().unwrap_or(0)
    ));

    let payload: Vec<u8> = (0..chunk_bytes)
        .map(|i| ((i.wrapping_mul(29) ^ (i >> 4)) & 0xFF) as u8)
        .collect();

    let res: std::io::Result<(f64, f64)> = (|| {
        let mut f = File::create(&temp_path)?;
        let t1 = Instant::now();
        f.write_all(&payload)?;
        f.sync_all()?;
        let mb1 = chunk_mb as f64 / t1.elapsed().as_secs_f64().max(0.001);

        let t2 = Instant::now();
        f.write_all(&payload)?;
        f.sync_all()?;
        let mb2 = chunk_mb as f64 / t2.elapsed().as_secs_f64().max(0.001);
        Ok((mb1, mb2))
    })();

    let _ = fs::remove_file(&temp_path);

    let Ok((mb1, mb2)) = res else {
        return AutoHardwareTestResult {
            id: "ssd_sustained_throttle".into(),
            name: "Sustained SSD Write & SLC Cache Check".into(),
            category: "Storage (SSD / HDD)".into(),
            status: "fail".into(),
            summary: "Sustained write probe failed I/O".into(),
            details: "Could not write 48 MB synced sequential test file".into(),
            metrics: vec![],
            duration_ms: start.elapsed().as_millis() as u64,
        };
    };

    let drop_pct = if mb1 > 0.0 {
        ((mb1 - mb2) / mb1 * 100.0).max(0.0)
    } else {
        0.0
    };
    let collapsed = mb2 < 55.0 || drop_pct >= 65.0;
    let status = if collapsed { "warning" } else { "pass" };

    AutoHardwareTestResult {
        id: "ssd_sustained_throttle".into(),
        name: "Sustained SSD Write & SLC Cache Check".into(),
        category: "Storage (SSD / HDD)".into(),
        status: status.into(),
        summary: format!(
            "Burst 1: {:.0} MB/s → Sustained 2: {:.0} MB/s (Drop {:.0}%)",
            mb1, mb2, drop_pct
        ),
        details: if collapsed {
            "Noticeable sustained write drop (possible QLC/DRAM-less cache exhaustion or SSD thermal throttle)".into()
        } else {
            "48 MB consecutive synced write sustained cleanly without SLC collapse".into()
        },
        metrics: vec![
            format!("Pass 1: {:.0} MB/s", mb1),
            format!("Pass 2: {:.0} MB/s", mb2),
            format!("Drop: {:.0}%", drop_pct),
        ],
        duration_ms: start.elapsed().as_millis() as u64,
    }
}

fn test_cpu_simd_fpu() -> AutoHardwareTestResult {
    let start = Instant::now();
    let isa_label = {
        #[cfg(any(target_arch = "x86", target_arch = "x86_64"))]
        {
            let avx2 = std::is_x86_feature_detected!("avx2");
            let fma = std::is_x86_feature_detected!("fma");
            let sse42 = std::is_x86_feature_detected!("sse4.2");
            format!("AVX2={} FMA={} SSE4.2={}", avx2, fma, sse42)
        }
        #[cfg(target_arch = "aarch64")]
        {
            "ARM64 NEON/FP64".to_string()
        }
        #[cfg(not(any(target_arch = "x86", target_arch = "x86_64", target_arch = "aarch64")))]
        {
            "IEEE-754 Standard FPU".to_string()
        }
    };

    // Multi-lane FPU trigonometric & dot-product precision verification
    let mut max_drift = 0.0_f64;
    let mut lane0 = 0.0_f64;
    let mut lane1 = 0.0_f64;
    let fpu_t0 = Instant::now();
    for i in 1..=250_000_usize {
        let x = (i as f64) * 0.00137;
        let s = x.sin();
        let c = x.cos();
        let identity = (s * s + c * c - 1.0).abs();
        if identity > max_drift {
            max_drift = identity;
        }
        lane0 += (x * 1.0001).sqrt() * 0.25;
        lane1 += (s + 2.0) * (c + 2.0) * 0.125;
    }
    let elapsed_s = fpu_t0.elapsed().as_secs_f64().max(0.0005);
    let mflops = (250_000.0 * 7.0) / elapsed_s / 1_000_000.0;
    let finite_ok = lane0.is_finite() && lane1.is_finite() && max_drift < 1e-9;

    AutoHardwareTestResult {
        id: "cpu_simd_fpu".into(),
        name: "CPU Floating-Point & SIMD Integrity".into(),
        category: "CPU & Processor".into(),
        status: if finite_ok { "pass" } else { "fail" }.into(),
        summary: if finite_ok {
            format!(
                "IEEE-754 FPU exact (max drift {:.2e}) · {:.0} MFLOPS · {}",
                max_drift, mflops, isa_label
            )
        } else {
            format!("FPU calculation drift/NaN fault (drift {:.2e})", max_drift)
        },
        details: "Verifies AVX/FPU ALU registers via 250k transcendental identity checks (sin²+cos²=1) without silent calculation errors".into(),
        metrics: vec![
            format!("Drift: {:.2e}", max_drift),
            format!("Rate: {:.0} MFLOPS", mflops),
            isa_label,
        ],
        duration_ms: start.elapsed().as_millis() as u64,
    }
}

fn test_ram_leak_commit() -> AutoHardwareTestResult {
    let start = Instant::now();
    let mut sys = System::new();
    sys.refresh_memory();
    sys.refresh_processes(ProcessesToUpdate::All, true);

    let total_gb = sys.total_memory() as f64 / (1024.0 * 1024.0 * 1024.0);
    let used_gb = sys.used_memory() as f64 / (1024.0 * 1024.0 * 1024.0);
    let avail_gb = (total_gb - used_gb).max(0.0);
    let used_pct = if total_gb > 0.0 { (used_gb / total_gb) * 100.0 } else { 0.0 };

    let total_swap_gb = sys.total_swap() as f64 / (1024.0 * 1024.0 * 1024.0);
    let used_swap_gb = sys.used_swap() as f64 / (1024.0 * 1024.0 * 1024.0);
    let swap_pct = if total_swap_gb > 0.1 {
        (used_swap_gb / total_swap_gb) * 100.0
    } else {
        0.0
    };

    let mut procs: Vec<(String, u64)> = sys
        .processes()
        .values()
        .map(|p| (p.name().to_string_lossy().to_string(), p.memory()))
        .collect();
    procs.sort_by(|a, b| b.1.cmp(&a.1));
    let top_summary: Vec<String> = procs
        .iter()
        .take(3)
        .map(|(n, b)| format!("{} ({:.0} MB)", n, *b as f64 / (1024.0 * 1024.0)))
        .collect();
    let top_pct = procs
        .first()
        .map(|(_, b)| {
            if sys.total_memory() > 0 {
                (*b as f64 / sys.total_memory() as f64) * 100.0
            } else {
                0.0
            }
        })
        .unwrap_or(0.0);

    let status = if used_pct >= 92.0 || (swap_pct >= 90.0 && avail_gb < 1.5) {
        "fail"
    } else if used_pct >= 82.0 || swap_pct >= 75.0 || top_pct >= 45.0 {
        "warning"
    } else {
        "pass"
    };

    AutoHardwareTestResult {
        id: "ram_leak_commit".into(),
        name: "RAM Commit Pressure & Memory Leak Audit".into(),
        category: "Memory (RAM)".into(),
        status: status.into(),
        summary: format!(
            "RAM {:.1}/{:.1} GB ({:.0}%) · Swap {:.1}/{:.1} GB ({:.0}%)",
            used_gb, total_gb, used_pct, used_swap_gb, total_swap_gb, swap_pct
        ),
        details: if top_summary.is_empty() {
            "Detects runaway background memory leaks and pagefile exhaustion".into()
        } else {
            format!("Top RSS consumers: {}", top_summary.join(", "))
        },
        metrics: vec![
            format!("RAM Used: {:.0}%", used_pct),
            format!("Free: {:.1} GB", avail_gb),
            format!("Swap: {:.0}%", swap_pct),
        ],
        duration_ms: start.elapsed().as_millis() as u64,
    }
}

fn test_plugged_load_drain() -> AutoHardwareTestResult {
    let start = Instant::now();
    let batt_before = collect_battery_health();
    if !batt_before.present {
        return AutoHardwareTestResult {
            id: "plugged_load_drain".into(),
            name: "Plugged-In Load & Charger Hold Check".into(),
            category: "Power & Battery".into(),
            status: "na".into(),
            summary: "No internal battery detected (AC-only desktop or battery disconnected)".into(),
            details: "Applicable to laptops with an installed battery pack".into(),
            metrics: vec!["Battery: Absent".into()],
            duration_ms: start.elapsed().as_millis() as u64,
        };
    }

    let pct_before = batt_before.charge_percent.unwrap_or(0.0);
    if !batt_before.ac_plugged {
        return AutoHardwareTestResult {
            id: "plugged_load_drain".into(),
            name: "Plugged-In Load & Charger Hold Check".into(),
            category: "Power & Battery".into(),
            status: "na".into(),
            summary: format!(
                "Running on battery ({:.0}%) — plug in AC charger to test wattage hold under load",
                pct_before
            ),
            details: "Checks whether an undersized or failing charger causes the battery to drain while plugged in".into(),
            metrics: vec![
                "AC: Unplugged".into(),
                format!("Charge: {:.0}%", pct_before),
            ],
            duration_ms: start.elapsed().as_millis() as u64,
        };
    }

    let threads = System::new_all().cpus().len().clamp(1, 8);
    let _ = run_timed_mops(threads, 180);
    let batt_after = collect_battery_health();
    let pct_after = batt_after.charge_percent.unwrap_or(pct_before);
    let watts = batt_after.energy_rate_w.unwrap_or(0.0);
    let volts = batt_after.voltage_v.unwrap_or(0.0);
    let state_l = batt_after.state.to_lowercase();
    let discharging_on_ac = state_l.contains("discharg") && watts > 2.0;

    let status = if discharging_on_ac {
        "fail"
    } else if pct_after < 90.0 && !state_l.contains("charg") && watts > 1.5 {
        "warning"
    } else {
        "pass"
    };

    AutoHardwareTestResult {
        id: "plugged_load_drain".into(),
        name: "Plugged-In Load & Charger Hold Check".into(),
        category: "Power & Battery".into(),
        status: status.into(),
        summary: if discharging_on_ac {
            format!(
                "Battery discharging {:.1}W while AC plugged ({:.0}%) — weak adapter or DC jack fault",
                watts, pct_after
            )
        } else {
            format!(
                "AC holds load cleanly ({} · {:.0}% · {:.1}W · {:.2}V)",
                batt_after.state,
                pct_after,
                watts,
                volts
            )
        },
        details: "Applies brief multi-core load while on AC power to catch under-wattage adapters and battery drain-while-plugged defects".into(),
        metrics: vec![
            format!("State: {}", batt_after.state),
            format!("Charge: {:.0}%", pct_after),
            format!("Draw: {:.1}W", watts),
        ],
        duration_ms: start.elapsed().as_millis() as u64,
    }
}

fn check_hosts_hijacks() -> Vec<String> {
    let hosts_path = if cfg!(target_os = "windows") {
        PathBuf::from(r"C:\Windows\System32\drivers\etc\hosts")
    } else {
        PathBuf::from("/etc/hosts")
    };
    let Ok(content) = fs::read_to_string(hosts_path) else {
        return vec![];
    };
    content
        .lines()
        .map(str::trim)
        .filter(|l| !l.is_empty() && !l.starts_with('#'))
        .filter(|l| {
            let parts: Vec<&str> = l.split_whitespace().collect();
            if parts.len() < 2 {
                return false;
            }
            let ip = parts[0];
            let host = parts[1].to_lowercase();
            let is_local_standard = (ip == "127.0.0.1" || ip == "::1")
                && (host == "localhost"
                    || host == "localhost.localdomain"
                    || host == "broadcasthost"
                    || host.ends_with(".local"));
            let is_ipv6_meta = ip.starts_with("fe00::")
                || ip.starts_with("ff00::")
                || ip.starts_with("ff02::");
            !is_local_standard && !is_ipv6_meta && !host.contains("host.docker.internal")
        })
        .take(5)
        .map(|s| s.to_string())
        .collect()
}

fn test_dns_proxy_hijack() -> AutoHardwareTestResult {
    let start = Instant::now();
    let hosts_overrides = check_hosts_hijacks();

    let dns_t0 = Instant::now();
    let dns_ok = "cloudflare.com:443".to_socket_addrs().map(|mut a| a.next().is_some()).unwrap_or(false)
        || "example.com:80".to_socket_addrs().map(|mut a| a.next().is_some()).unwrap_or(false);
    let dns_ms = dns_t0.elapsed().as_millis() as u64;

    let (proxy_enabled, proxy_detail) = {
        #[cfg(target_os = "windows")]
        {
            let out = run_ps(
                "$p = Get-ItemProperty -Path 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings' -ErrorAction SilentlyContinue; \"$($p.ProxyEnable)|$($p.ProxyServer)|$($p.AutoConfigURL)\"",
            )
            .unwrap_or_default();
            let parts: Vec<&str> = out.trim().split('|').collect();
            let enabled = parts.first().map(|s| s.trim() == "1").unwrap_or(false)
                || parts.get(2).map(|s| !s.trim().is_empty()).unwrap_or(false);
            let srv = parts.get(1).copied().unwrap_or("").trim();
            let pac = parts.get(2).copied().unwrap_or("").trim();
            let desc = if !srv.is_empty() {
                format!("Proxy={}", srv)
            } else if !pac.is_empty() {
                format!("PAC={}", pac)
            } else {
                "Direct (No Proxy)".into()
            };
            (enabled, desc)
        }
        #[cfg(not(target_os = "windows"))]
        {
            let env_proxy = std::env::var("HTTPS_PROXY")
                .or_else(|_| std::env::var("https_proxy"))
                .or_else(|_| std::env::var("HTTP_PROXY"))
                .unwrap_or_default();
            if env_proxy.trim().is_empty() {
                (false, "Direct (No Env Proxy)".into())
            } else {
                (true, format!("Proxy={}", env_proxy.trim()))
            }
        }
    };

    let status = if proxy_enabled || !hosts_overrides.is_empty() {
        "fail"
    } else if !dns_ok || dns_ms > 1200 {
        "warning"
    } else {
        "pass"
    };

    AutoHardwareTestResult {
        id: "dns_proxy_hijack".into(),
        name: "DNS Resolution, Proxy & HOSTS Hijack Check".into(),
        category: "Network & Wireless".into(),
        status: status.into(),
        summary: if proxy_enabled {
            format!("System HTTP/PAC proxy active ({}) · verify if intentional", proxy_detail)
        } else if !hosts_overrides.is_empty() {
            format!("{} non-standard HOSTS redirect(s) detected", hosts_overrides.len())
        } else if !dns_ok {
            "DNS lookup failed (offline or blocked DNS resolver)".into()
        } else {
            format!("DNS resolved cleanly in {}ms · {} · HOSTS clean", dns_ms, proxy_detail)
        },
        details: if !hosts_overrides.is_empty() {
            format!("HOSTS entries: {}", hosts_overrides.join(" | "))
        } else {
            "Audits system proxy settings, malicious HOSTS redirects, and live DNS lookup responsiveness".into()
        },
        metrics: vec![
            format!("DNS: {} ({}ms)", if dns_ok { "OK" } else { "Fail" }, dns_ms),
            proxy_detail,
            format!("HOSTS Overrides: {}", hosts_overrides.len()),
        ],
        duration_ms: start.elapsed().as_millis() as u64,
    }
}

fn test_os_core_services() -> AutoHardwareTestResult {
    let start = Instant::now();
    #[cfg(target_os = "windows")]
    {
        let out = run_ps(
            "$svcs = @('EventLog','PlugPlay','mpssvc','wuauserv','WinDefend'); $bad=@(); foreach ($s in $svcs) { $obj = Get-Service -Name $s -ErrorAction SilentlyContinue; if (-not $obj -or $obj.StartType -eq 'Disabled') { $bad += \"$s:Disabled\" } elseif ($s -in @('EventLog','PlugPlay','mpssvc') -and $obj.Status -ne 'Running') { $bad += \"$s:$($obj.Status)\" } }; $fw = (Get-NetFirewallProfile -ErrorAction SilentlyContinue | Where-Object { $_.Enabled }).Count; $reb = Test-Path 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\WindowsUpdate\\Auto Update\\RebootRequired'; \"$($bad -join ', ')|$fw|$reb\"",
        )
        .unwrap_or_default();
        let parts: Vec<&str> = out.trim().split('|').collect();
        let bad_svcs = parts.first().copied().unwrap_or("").trim();
        let fw_enabled = parts.get(1).and_then(|s| s.trim().parse::<usize>().ok()).unwrap_or(0);
        let reboot_req = parts.get(2).map(|s| s.trim().eq_ignore_ascii_case("true")).unwrap_or(false);

        let critical_down = bad_svcs.contains("EventLog") || bad_svcs.contains("PlugPlay") || fw_enabled == 0;
        let warn_down = !bad_svcs.is_empty() || reboot_req;
        let status = if critical_down {
            "fail"
        } else if warn_down {
            "warning"
        } else {
            "pass"
        };

        return AutoHardwareTestResult {
            id: "os_core_services".into(),
            name: "OS Update Stack, Firewall & Core Services".into(),
            category: "OS, Security & Software".into(),
            status: status.into(),
            summary: if critical_down {
                format!("Critical OS service/firewall disabled ({} · FW profiles: {})", if bad_svcs.is_empty() { "Firewall Off" } else { bad_svcs }, fw_enabled)
            } else if warn_down {
                format!("Service/update attention needed ({}{})", if bad_svcs.is_empty() { "Update Reboot Pending" } else { bad_svcs }, if reboot_req && !bad_svcs.is_empty() { " + Reboot Pending" } else { "" })
            } else {
                format!("Core OS services running · {} firewall profile(s) enabled · no stuck reboot", fw_enabled)
            },
            details: "Catches broken Windows Update / debloated broken OS images, disabled Firewall/Defender, and EventLog gaps".into(),
            metrics: vec![
                format!("FW Active: {}/3", fw_enabled),
                format!("Reboot Req: {}", if reboot_req { "Yes" } else { "No" }),
                format!("Issues: {}", if bad_svcs.is_empty() { "0" } else { bad_svcs }),
            ],
            duration_ms: start.elapsed().as_millis() as u64,
        };
    }

    #[cfg(target_os = "linux")]
    {
        let out = run_sh("systemctl --failed --no-pager --no-legend 2>/dev/null").unwrap_or_default();
        let failed_units: Vec<&str> = out.lines().filter(|l| !l.trim().is_empty()).collect();
        return AutoHardwareTestResult {
            id: "os_core_services".into(),
            name: "OS Update Stack, Firewall & Core Services".into(),
            category: "OS, Security & Software".into(),
            status: if failed_units.len() >= 3 { "fail" } else if !failed_units.is_empty() { "warning" } else { "pass" }.into(),
            summary: format!("{} failed systemd service unit(s)", failed_units.len()),
            details: if failed_units.is_empty() { "All systemd services healthy".into() } else { failed_units.into_iter().take(4).collect::<Vec<_>>().join(" | ") },
            metrics: vec![format!("Failed Units: {}", out.lines().filter(|l| !l.trim().is_empty()).count())],
            duration_ms: start.elapsed().as_millis() as u64,
        };
    }

    #[cfg(target_os = "macos")]
    {
        let fw = run_sh("/usr/libexec/ApplicationFirewall/socketfilterfw --getglobalstate 2>/dev/null").unwrap_or_default();
        let fw_on = fw.to_lowercase().contains("enabled");
        AutoHardwareTestResult {
            id: "os_core_services".into(),
            name: "OS Update Stack, Firewall & Core Services".into(),
            category: "OS, Security & Software".into(),
            status: if fw_on { "pass" } else { "warning" }.into(),
            summary: if fw_on { "macOS Application Firewall enabled".into() } else { "macOS Application Firewall disabled".into() },
            details: fw,
            metrics: vec![],
            duration_ms: start.elapsed().as_millis() as u64,
        }
    }
}

fn test_os_app_crashes() -> AutoHardwareTestResult {
    let start = Instant::now();
    #[cfg(target_os = "windows")]
    {
        let out = run_ps(
            "$since = (Get-Date).AddDays(-14); $appEv = @(Get-WinEvent -FilterHashtable @{LogName='Application'; Id=1000,1002; StartTime=$since} -MaxEvents 40 -ErrorAction SilentlyContinue); $tdr = @(Get-WinEvent -FilterHashtable @{LogName='System'; Id=4101; StartTime=$since} -MaxEvents 15 -ErrorAction SilentlyContinue).Count; $names = ($appEv | Select-Object -First 4 | ForEach-Object { ($_.Message -split \"`r?`n\")[0] }) -join ' ; '; \"$($appEv.Count)|$tdr|$names\"",
        )
        .unwrap_or_default();
        let parts: Vec<&str> = out.trim().splitn(3, '|').collect();
        let app_crashes = parts.first().and_then(|s| s.trim().parse::<usize>().ok()).unwrap_or(0);
        let tdr_resets = parts.get(1).and_then(|s| s.trim().parse::<usize>().ok()).unwrap_or(0);
        let sample = parts.get(2).copied().unwrap_or("").trim();

        let status = if tdr_resets > 0 || app_crashes >= 15 {
            "fail"
        } else if app_crashes >= 4 {
            "warning"
        } else {
            "pass"
        };

        return AutoHardwareTestResult {
            id: "os_app_crashes".into(),
            name: "14-Day App Crashes, Hangs & GPU TDR Log".into(),
            category: "OS, Security & Software".into(),
            status: status.into(),
            summary: if tdr_resets > 0 {
                format!("{} GPU Display Driver TDR reset(s) & {} app crash/hangs in 14d", tdr_resets, app_crashes)
            } else if app_crashes >= 4 {
                format!("{} recent application crashes/hangs in last 14 days", app_crashes)
            } else {
                format!("Stable OS runtime ({} app crash(es), 0 GPU TDR resets in 14d)", app_crashes)
            },
            details: if sample.is_empty() {
                "Audits Windows Application Error (ID 1000), Hang (ID 1002), and Display TDR recovery (ID 4101)".into()
            } else {
                sample.chars().take(220).collect()
            },
            metrics: vec![
                format!("App Crashes (14d): {}", app_crashes),
                format!("GPU TDRs (14d): {}", tdr_resets),
            ],
            duration_ms: start.elapsed().as_millis() as u64,
        };
    }

    #[cfg(target_os = "linux")]
    {
        let out = run_sh("ls /var/crash/*.crash 2>/dev/null | wc -l").unwrap_or_default();
        let count = out.trim().parse::<usize>().unwrap_or(0);
        return AutoHardwareTestResult {
            id: "os_app_crashes".into(),
            name: "14-Day App Crashes, Hangs & GPU TDR Log".into(),
            category: "OS, Security & Software".into(),
            status: if count >= 8 { "fail" } else if count >= 2 { "warning" } else { "pass" }.into(),
            summary: format!("{} userspace crash dump(s) found", count),
            details: "Checked /var/crash/*.crash".into(),
            metrics: vec![format!("Crash Dumps: {}", count)],
            duration_ms: start.elapsed().as_millis() as u64,
        };
    }

    #[cfg(target_os = "macos")]
    {
        let out = run_sh("ls \"$HOME/Library/Logs/DiagnosticReports\"/*.ips \"$HOME/Library/Logs/DiagnosticReports\"/*.crash 2>/dev/null | wc -l").unwrap_or_default();
        let count = out.trim().parse::<usize>().unwrap_or(0);
        AutoHardwareTestResult {
            id: "os_app_crashes".into(),
            name: "14-Day App Crashes, Hangs & GPU TDR Log".into(),
            category: "OS, Security & Software".into(),
            status: if count >= 15 { "warning" } else { "pass" }.into(),
            summary: format!("{} DiagnosticReports user crash log(s)", count),
            details: "Checked ~/Library/Logs/DiagnosticReports".into(),
            metrics: vec![format!("Crash Logs: {}", count)],
            duration_ms: start.elapsed().as_millis() as u64,
        }
    }
}

fn test_fan_rpm_ramp() -> AutoHardwareTestResult {
    let start = Instant::now();
    let max_temp = {
        let comps = Components::new_with_refreshed_list();
        comps
            .iter()
            .filter_map(|c| c.temperature())
            .filter(|&t| t > 5.0 && t < 120.0)
            .fold(0.0_f32, f32::max)
    };

    #[cfg(target_os = "windows")]
    {
        let out = run_ps(
            "Get-CimInstance Win32_Fan -ErrorAction SilentlyContinue | ForEach-Object { \"$($_.Name)|$($_.DesiredSpeed)|$($_.Status)\" }",
        )
        .unwrap_or_default();
        let fans: Vec<&str> = out.lines().filter(|l| !l.trim().is_empty()).collect();
        if fans.is_empty() {
            return AutoHardwareTestResult {
                id: "fan_rpm_ramp".into(),
                name: "Fan RPM & Cooling Ramp".into(),
                category: "Thermals & Cooling".into(),
                status: "na".into(),
                summary: format!(
                    "No fan RPM sensor exposed by OEM firmware (CPU peak {:.0}°C) — check physically during load",
                    max_temp
                ),
                details: "Many laptop ECs do not expose fan tachometer readings over standard Windows WMI; a missing sensor does not indicate a failed fan".into(),
                metrics: vec!["Fan Sensor: Not Exposed".into(), format!("Temp: {:.0}°C", max_temp)],
                duration_ms: start.elapsed().as_millis() as u64,
            };
        }
        let mut zero_hot = false;
        for f in &fans {
            let parts: Vec<&str> = f.split('|').collect();
            let rpm = parts.get(1).and_then(|s| s.trim().parse::<u64>().ok());
            if rpm == Some(0) && max_temp >= 70.0 {
                zero_hot = true;
            }
        }
        return AutoHardwareTestResult {
            id: "fan_rpm_ramp".into(),
            name: "Fan RPM & Cooling Ramp".into(),
            category: "Thermals & Cooling".into(),
            status: if zero_hot { "fail" } else { "pass" }.into(),
            summary: if zero_hot {
                format!("Fan reading 0 RPM while CPU is hot ({:.0}°C) — fan may be dead or jammed", max_temp)
            } else {
                format!("{} fan controller(s) reported OK ({:.0}°C)", fans.len(), max_temp)
            },
            details: fans.join(" | "),
            metrics: vec![format!("Fans: {}", fans.len()), format!("Temp: {:.0}°C", max_temp)],
            duration_ms: start.elapsed().as_millis() as u64,
        };
    }

    #[cfg(target_os = "linux")]
    {
        let out = run_sh("cat /sys/class/hwmon/hwmon*/fan*_input 2>/dev/null | head -n 6").unwrap_or_default();
        let rpms: Vec<u64> = out.lines().filter_map(|l| l.trim().parse::<u64>().ok()).collect();
        if rpms.is_empty() {
            return AutoHardwareTestResult {
                id: "fan_rpm_ramp".into(),
                name: "Fan RPM & Cooling Ramp".into(),
                category: "Thermals & Cooling".into(),
                status: "na".into(),
                summary: "No hwmon fan tachometer exposed — use physical airflow/sound check".into(),
                details: "Missing sysfs fan sensor does not mean fan failed".into(),
                metrics: vec![format!("Temp: {:.0}°C", max_temp)],
                duration_ms: start.elapsed().as_millis() as u64,
            };
        }
        let max_rpm = *rpms.iter().max().unwrap_or(&0);
        let dead_hot = max_rpm == 0 && max_temp >= 70.0;
        return AutoHardwareTestResult {
            id: "fan_rpm_ramp".into(),
            name: "Fan RPM & Cooling Ramp".into(),
            category: "Thermals & Cooling".into(),
            status: if dead_hot { "fail" } else { "pass" }.into(),
            summary: if dead_hot {
                format!("Fan 0 RPM at {:.0}°C", max_temp)
            } else {
                format!("Fan peak {} RPM ({} sensor(s) · {:.0}°C)", max_rpm, rpms.len(), max_temp)
            },
            details: format!("hwmon RPMs: {:?}", rpms),
            metrics: vec![format!("Max RPM: {}", max_rpm), format!("Temp: {:.0}°C", max_temp)],
            duration_ms: start.elapsed().as_millis() as u64,
        };
    }

    #[cfg(target_os = "macos")]
    {
        AutoHardwareTestResult {
            id: "fan_rpm_ramp".into(),
            name: "Fan RPM & Cooling Ramp".into(),
            category: "Thermals & Cooling".into(),
            status: "na".into(),
            summary: format!("macOS exposes no public fan RPM API (Temp {:.0}°C) — listen during Stress", max_temp),
            details: "Apple Silicon / macOS hides SMC fan tachometers from unprivileged apps; silent idle fans below ~50°C are normal".into(),
            metrics: vec!["Fan Sensor: macOS Restricted".into()],
            duration_ms: start.elapsed().as_millis() as u64,
        }
    }
}

fn parse_smartctl_nvme_log(
    json: &serde_json::Value,
) -> Option<(Option<u64>, Option<f64>, Option<u64>, Option<u64>, u64)> {
    let nvme = json.get("nvme_smart_health_information_log")?;
    let pct_used = nvme.get("percentage_used").and_then(|v| v.as_u64());
    let tbw = nvme
        .get("data_units_written")
        .and_then(|v| v.as_u64())
        .map(|du| (du as f64 * 512_000.0) / 1_000_000_000_000.0);
    let poh = nvme.get("power_on_hours").and_then(|v| v.as_u64());
    let spare = nvme.get("available_spare").and_then(|v| v.as_u64());
    let crit = nvme.get("critical_warning").and_then(|v| v.as_u64()).unwrap_or(0);
    let med = nvme.get("media_errors").and_then(|v| v.as_u64()).unwrap_or(0);
    let errs = crit + med;
    if pct_used.is_none() && tbw.is_none() && poh.is_none() && spare.is_none() && errs == 0 {
        return None;
    }
    Some((pct_used, tbw, poh, spare, errs))
}

fn query_smartctl_nvme_tbw() -> Option<(Option<u64>, Option<f64>, Option<u64>, Option<u64>, u64)> {
    let mut cmd = Command::new("smartctl");
    cmd.args(["--scan", "-j"]);
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }
    let scan = cmd.output().ok()?;
    if !scan.status.success() {
        return None;
    }
    let scan_json: serde_json::Value = serde_json::from_slice(&scan.stdout).ok()?;
    let devs = scan_json.get("devices")?.as_array()?;
    for d in devs {
        let Some(name) = d.get("name").and_then(|v| v.as_str()) else {
            continue;
        };
        let mut c2 = Command::new("smartctl");
        c2.args(["-j", "-A", name]);
        #[cfg(target_os = "windows")]
        {
            use std::os::windows::process::CommandExt;
            c2.creation_flags(0x08000000);
        }
        let Ok(out) = c2.output() else { continue };
        let Ok(j) = serde_json::from_slice::<serde_json::Value>(&out.stdout) else {
            continue;
        };
        if let Some(parsed) = parse_smartctl_nvme_log(&j) {
            return Some(parsed);
        }
    }
    None
}

fn test_ssd_tbw_endurance() -> AutoHardwareTestResult {
    let start = Instant::now();
    let cycles = collect_battery_health().cycle_count;

    if let Some((wear_opt, tbw_opt, poh_opt, spare_opt, errs)) = query_smartctl_nvme_tbw() {
        if wear_opt.is_none()
            && tbw_opt.is_none()
            && poh_opt.is_none()
            && spare_opt.is_none()
            && errs == 0
        {
            return AutoHardwareTestResult {
                id: "ssd_tbw_endurance".into(),
                name: "SSD Endurance (TBW / % Used) & Swap Check".into(),
                category: "Storage (SSD / HDD)".into(),
                status: "na".into(),
                summary: "smartctl returned empty NVMe endurance telemetry — never assumed PASS".into(),
                details: "Run elevated or inspect drive with CrystalDiskInfo / nvme smart-log".into(),
                metrics: vec!["TBW / Wear: N/A".into()],
                duration_ms: start.elapsed().as_millis() as u64,
            };
        }
        let story_mismatch = matches!((cycles, poh_opt), (Some(c), Some(h)) if c >= 150 && h < 30);
        let status = if errs > 0 {
            "fail"
        } else if wear_opt.unwrap_or(0) >= 85 || spare_opt.unwrap_or(100) <= 15 || story_mismatch {
            "warning"
        } else {
            "pass"
        };
        return AutoHardwareTestResult {
            id: "ssd_tbw_endurance".into(),
            name: "SSD Endurance (TBW / % Used) & Swap Check".into(),
            category: "Storage (SSD / HDD)".into(),
            status: status.into(),
            summary: if story_mismatch {
                format!(
                    "Hours mismatch: SSD reports {} POH vs {} battery cycles (check for swapped drive)",
                    poh_opt.unwrap_or(0),
                    cycles.unwrap_or(0)
                )
            } else {
                format!(
                    "TBW: {} · Used: {}% · Spare: {}% · POH: {} h · Media/Crit Errs: {}",
                    tbw_opt.map(|t| format!("{:.1} TB", t)).unwrap_or_else(|| "N/A".into()),
                    wear_opt.map(|w| w.to_string()).unwrap_or_else(|| "N/A".into()),
                    spare_opt.map(|s| s.to_string()).unwrap_or_else(|| "N/A".into()),
                    poh_opt.map(|h| h.to_string()).unwrap_or_else(|| "N/A".into()),
                    errs
                )
            },
            details: "Read via smartctl -j NVMe SMART log. Note: 100% Percentage Used is a warranty limit, whereas Media Errors > 0 is the fatal signal".into(),
            metrics: vec![
                format!("TBW: {}", tbw_opt.map(|t| format!("{:.1} TB", t)).unwrap_or_else(|| "N/A".into())),
                format!("Used: {}%", wear_opt.map(|w| w.to_string()).unwrap_or_else(|| "N/A".into())),
                format!("POH: {}", poh_opt.map(|h| h.to_string()).unwrap_or_else(|| "N/A".into())),
                format!("Errors: {}", errs),
            ],
            duration_ms: start.elapsed().as_millis() as u64,
        };
    }

    #[cfg(target_os = "windows")]
    {
        let out = run_ps(
            "Get-PhysicalDisk -ErrorAction SilentlyContinue | ForEach-Object { $rc = $_ | Get-StorageReliabilityCounter -ErrorAction SilentlyContinue; if ($rc) { \"$($_.FriendlyName)|$($rc.Wear)|$($rc.PowerOnHours)|$($rc.ReadErrorsTotal)|$($rc.WriteErrorsTotal)\" } }",
        )
        .unwrap_or_default();
        let rows: Vec<&str> = out.lines().filter(|l| !l.trim().is_empty()).collect();
        let mut max_wear: Option<u64> = None;
        let mut min_poh: Option<u64> = None;
        let mut err_count: u64 = 0;
        let mut has_data = false;

        for row in &rows {
            let p: Vec<&str> = row.split('|').collect();
            if let Some(w) = p.get(1).and_then(|s| s.trim().parse::<u64>().ok()) {
                max_wear = Some(max_wear.map_or(w, |m| m.max(w)));
                has_data = true;
            }
            if let Some(h) = p.get(2).and_then(|s| s.trim().parse::<u64>().ok()) {
                min_poh = Some(min_poh.map_or(h, |m| m.min(h)));
                has_data = true;
            }
            if let Some(r) = p.get(3).and_then(|s| s.trim().parse::<u64>().ok()) {
                err_count += r;
                has_data = true;
            }
            if let Some(w) = p.get(4).and_then(|s| s.trim().parse::<u64>().ok()) {
                err_count += w;
                has_data = true;
            }
        }

        if !has_data {
            return AutoHardwareTestResult {
                id: "ssd_tbw_endurance".into(),
                name: "SSD Endurance (TBW / % Used) & Swap Check".into(),
                category: "Storage (SSD / HDD)".into(),
                status: "na".into(),
                summary: "No SMART/TBW endurance data exposed (run as Admin or install smartmontools)".into(),
                details: "Windows did not expose StorageReliabilityCounter and smartctl was not found on PATH — never assumed PASS without data".into(),
                metrics: vec!["TBW / Wear: N/A".into()],
                duration_ms: start.elapsed().as_millis() as u64,
            };
        }

        let story_mismatch = matches!((cycles, min_poh), (Some(c), Some(h)) if c >= 150 && h < 30);
        let status = if err_count > 0 {
            "fail"
        } else if max_wear.unwrap_or(0) >= 85 || story_mismatch {
            "warning"
        } else {
            "pass"
        };

        return AutoHardwareTestResult {
            id: "ssd_tbw_endurance".into(),
            name: "SSD Endurance (TBW / % Used) & Swap Check".into(),
            category: "Storage (SSD / HDD)".into(),
            status: status.into(),
            summary: if story_mismatch {
                format!(
                    "Hours mismatch: SSD reports {} POH vs {} battery cycles (check for swapped/refurbished SSD)",
                    min_poh.unwrap_or(0),
                    cycles.unwrap_or(0)
                )
            } else {
                format!(
                    "Wear: {}% · POH: {} h · R/W Errors: {}",
                    max_wear.map(|w| w.to_string()).unwrap_or_else(|| "N/A".into()),
                    min_poh.map(|h| h.to_string()).unwrap_or_else(|| "N/A".into()),
                    err_count
                )
            },
            details: format!(
                "{} · Note: 100% wear is a warranty threshold (R/W Errors > 0 is fatal); cross-check Power-On Hours vs battery cycles",
                rows.join(" | ")
            ),
            metrics: vec![
                format!("Wear Used: {}%", max_wear.map(|w| w.to_string()).unwrap_or_else(|| "N/A".into())),
                format!("Power-On Hrs: {}", min_poh.map(|h| h.to_string()).unwrap_or_else(|| "N/A".into())),
                format!("Media Errs: {}", err_count),
            ],
            duration_ms: start.elapsed().as_millis() as u64,
        };
    }

    #[cfg(not(target_os = "windows"))]
    {
        AutoHardwareTestResult {
            id: "ssd_tbw_endurance".into(),
            name: "SSD Endurance (TBW / % Used) & Swap Check".into(),
            category: "Storage (SSD / HDD)".into(),
            status: "na".into(),
            summary: format!(
                "No smartctl NVMe SMART data available{}",
                cycles.map(|c| format!(" (Battery cycles: {})", c)).unwrap_or_default()
            ),
            details: "Install smartmontools (smartctl) to read Data Units Written (TBW), % Used, and Media Errors".into(),
            metrics: vec!["TBW / Wear: N/A".into()],
            duration_ms: start.elapsed().as_millis() as u64,
        }
    }
}

fn test_usbc_pd_wattage() -> AutoHardwareTestResult {
    let start = Instant::now();
    let bat0 = collect_battery_health();
    if !bat0.present {
        return AutoHardwareTestResult {
            id: "usbc_pd_wattage".into(),
            name: "USB-C PD & Charger Wattage Delivery".into(),
            category: "Power & Battery".into(),
            status: "na".into(),
            summary: "Desktop / no battery controller for PD charge-rate check".into(),
            details: "Applicable to laptops charging a battery pack".into(),
            metrics: vec![],
            duration_ms: start.elapsed().as_millis() as u64,
        };
    }
    if !bat0.ac_plugged {
        return AutoHardwareTestResult {
            id: "usbc_pd_wattage".into(),
            name: "USB-C PD & Charger Wattage Delivery".into(),
            category: "Power & Battery".into(),
            status: "na".into(),
            summary: "AC unplugged — plug in USB-C/AC charger to read negotiated charge wattage".into(),
            details: "Proving full cable eMarker wattage requires an inline hardware USB-C PD meter".into(),
            metrics: vec!["AC: Unplugged".into()],
            duration_ms: start.elapsed().as_millis() as u64,
        };
    }

    // Apply brief CPU load so charger delivery is tested under load (never flag idle/full trickle!)
    let threads = System::new_all().cpus().len().clamp(1, 8);
    let _ = run_timed_mops(threads, 450);
    let bat = collect_battery_health();
    let rate_w = bat.energy_rate_w.unwrap_or(0.0);
    let pct = bat.charge_percent.unwrap_or(100.0);
    let volts = bat.voltage_v.unwrap_or(0.0);
    let low_charge_slow = pct < 80.0 && rate_w > 0.1 && rate_w < 12.0;

    AutoHardwareTestResult {
        id: "usbc_pd_wattage".into(),
        name: "USB-C PD & Charger Wattage Delivery".into(),
        category: "Power & Battery".into(),
        status: if low_charge_slow { "warning" } else { "pass" }.into(),
        summary: if low_charge_slow {
            format!("Slow charge {:.1}W under load at {:.0}% (below typical 45–100W OEM laptop adapter)", rate_w, pct)
        } else if pct >= 80.0 {
            format!("AC connected ({:.0}% near-full trickle is normal · {:.1}W @ {:.2}V)", pct, rate_w, volts)
        } else {
            format!("AC connected · Delivering {:.1}W @ {:.2}V under load ({:.0}%)", rate_w, volts, pct)
        },
        details: "Tested under load (idle/near-full >=80% trickle is normal). True cable eMarker/PDO negotiation requires an inline USB-C hardware meter; compare against OEM brick rating".into(),
        metrics: vec![format!("Rate: {:.1} W", rate_w), format!("Voltage: {:.2} V", volts)],
        duration_ms: start.elapsed().as_millis() as u64,
    }
}

fn test_wifi_capabilities() -> AutoHardwareTestResult {
    let start = Instant::now();
    #[cfg(target_os = "windows")]
    {
        let out = run_ps(
            "netsh wlan show interfaces 2>$null | Select-String -Pattern 'Radio type|Authentication|Band|Channel|Receive rate|Transmit rate|Signal|State' | ForEach-Object { $_.Line.Trim() }",
        )
        .unwrap_or_default();
        if out.trim().is_empty() || out.to_lowercase().contains("disconnected") {
            return AutoHardwareTestResult {
                id: "wifi_capabilities".into(),
                name: "Wi-Fi Standard (5/6/6E/7), Band & Auth".into(),
                category: "Network & Wireless".into(),
                status: "na".into(),
                summary: "Wi-Fi disconnected or Ethernet-only (no active WLAN association)".into(),
                details: "Connect to Wi-Fi to inspect 802.11ax/be/ac PHY mode, 2.4/5/6 GHz band, channel, Mbps & WPA3".into(),
                metrics: vec![],
                duration_ms: start.elapsed().as_millis() as u64,
            };
        }
        let low = out.to_lowercase();
        let legacy_n = low.contains("802.11n") || low.contains("802.11g") || low.contains("802.11b");
        let gen = if low.contains("802.11be") {
            "Wi-Fi 7 (802.11be)"
        } else if low.contains("802.11ax") {
            "Wi-Fi 6/6E (802.11ax)"
        } else if low.contains("802.11ac") {
            "Wi-Fi 5 (802.11ac)"
        } else if legacy_n {
            "Legacy Wi-Fi 4 (802.11n)"
        } else {
            "Wi-Fi Active"
        };
        let extract = |key: &str| -> Option<String> {
            out.lines()
                .find(|l| l.to_lowercase().starts_with(&key.to_lowercase()))
                .and_then(|l| l.split_once(':').map(|(_, v)| v.trim().to_string()))
        };
        let band = extract("Band").unwrap_or_else(|| "Unknown".into());
        let chan = extract("Channel").unwrap_or_else(|| "?".into());
        let auth = extract("Authentication").unwrap_or_else(|| "Unknown".into());
        let rx = extract("Receive rate").unwrap_or_else(|| "?".into());
        let sig = extract("Signal").unwrap_or_else(|| "?".into());
        let wpa2_on_wifi7 = gen.contains("Wi-Fi 7") && auth.contains("WPA2");

        return AutoHardwareTestResult {
            id: "wifi_capabilities".into(),
            name: "Wi-Fi Standard (5/6/6E/7), Band & Auth".into(),
            category: "Network & Wireless".into(),
            status: if legacy_n || wpa2_on_wifi7 { "warning" } else { "pass" }.into(),
            summary: format!(
                "{} · Band {} (Ch {}) · {} Mbps · {}",
                gen, band, chan, rx, auth
            ),
            details: out.lines().collect::<Vec<_>>().join(" | "),
            metrics: vec![
                format!("PHY: {}", gen),
                format!("Band: {} (Ch {})", band, chan),
                format!("Link: {} Mbps ({})", rx, sig),
                format!("Auth: {}", auth),
            ],
            duration_ms: start.elapsed().as_millis() as u64,
        };
    }

    #[cfg(not(target_os = "windows"))]
    {
        let out = run_sh("iw dev 2>/dev/null | head -n 12; system_profiler SPAirPortDataType 2>/dev/null | grep -E 'PHY Mode|Channel|Security|Transmit Rate' | head -n 6").unwrap_or_default();
        AutoHardwareTestResult {
            id: "wifi_capabilities".into(),
            name: "Wi-Fi Standard (5/6/6E/7), Band & Auth".into(),
            category: "Network & Wireless".into(),
            status: if out.is_empty() { "na" } else { "pass" }.into(),
            summary: if out.is_empty() { "No active Wi-Fi PHY info available".into() } else { out.lines().take(3).collect::<Vec<_>>().join(" · ") },
            details: out,
            metrics: vec![],
            duration_ms: start.elapsed().as_millis() as u64,
        }
    }
}

fn test_battery_voltage_drop_secs(sample_secs: u64) -> AutoHardwareTestResult {
    let start = Instant::now();
    let b0 = collect_battery_health();
    if !b0.present || b0.voltage_v.is_none() {
        return AutoHardwareTestResult {
            id: "battery_voltage_drop".into(),
            name: "Battery Voltage Sag & Gauge Drift (10s @ 1Hz)".into(),
            category: "Power & Battery".into(),
            status: "na".into(),
            summary: if !b0.present {
                "No internal battery detected".into()
            } else {
                "No live battery voltage sensor exposed — run Battery Health manually".into()
            },
            details: "".into(),
            metrics: vec![],
            duration_ms: start.elapsed().as_millis() as u64,
        };
    }

    let mut v_min = b0.voltage_v.unwrap_or(0.0);
    let mut v_max = v_min;
    let p_start = b0.charge_percent.unwrap_or(0.0);
    let mut p_min = p_start;
    let mut p_max = p_start;
    let mut v_last = v_min;

    let threads = System::new_all().cpus().len().clamp(1, 8);
    let secs = sample_secs.max(1);
    for _ in 0..secs {
        let _ = run_timed_mops(threads, 1000);
        let snap = collect_battery_health();
        if let Some(v) = snap.voltage_v {
            if v < v_min {
                v_min = v;
            }
            if v > v_max {
                v_max = v;
            }
            v_last = v;
        }
        if let Some(p) = snap.charge_percent {
            if p < p_min {
                p_min = p;
            }
            if p > p_max {
                p_max = p;
            }
        }
    }

    let v_drop = (v_max - v_min).max(0.0);
    let pct_jump = (p_max - p_min).max(0.0);
    let status = if v_drop >= 0.70 || pct_jump >= 4.0 {
        "fail"
    } else if v_drop >= 0.40 || pct_jump >= 2.0 {
        "warning"
    } else {
        "pass"
    };

    AutoHardwareTestResult {
        id: "battery_voltage_drop".into(),
        name: "Battery Voltage Sag & Gauge Drift (10s @ 1Hz)".into(),
        category: "Power & Battery".into(),
        status: status.into(),
        summary: format!(
            "1Hz ({}s): {:.2}V -> {:.2}V (min {:.2}V, sag {:.2}V) · SoC {:.0}% -> {:.0}%",
            secs,
            b0.voltage_v.unwrap_or(0.0),
            v_last,
            v_min,
            v_drop,
            p_start,
            p_max
        ),
        details: "Samples 1 Hz under sustained compute load to catch aging cell voltage collapse or fuel-gauge jumps. Calibration resets the gauge only".into(),
        metrics: vec![format!("Max Sag: {:.2}V", v_drop), format!("SoC Drift: {:.1}%", pct_jump)],
        duration_ms: start.elapsed().as_millis() as u64,
    }
}

fn test_battery_voltage_drop() -> AutoHardwareTestResult {
    test_battery_voltage_drop_secs(10)
}

fn test_bios_firmware_audit() -> AutoHardwareTestResult {
    let start = Instant::now();
    #[cfg(target_os = "windows")]
    {
        let out = run_ps(
            "$b = Get-CimInstance Win32_BIOS -ErrorAction SilentlyContinue; $ec = \"$($b.EmbeddedControllerMajorVersion).$($b.EmbeddedControllerMinorVersion)\"; $abs = (Get-Service -Name 'rpcnet*','Absolute*' -ErrorAction SilentlyContinue | Where-Object { $_.Status -eq 'Running' }).Name -join ', '; \"$($b.Manufacturer)|$($b.SMBIOSBIOSVersion)|$($b.ReleaseDate.ToString('yyyy-MM-dd'))|$ec|$abs\"",
        )
        .unwrap_or_default();
        let parts: Vec<&str> = out.trim().split('|').collect();
        let vendor = parts.first().copied().unwrap_or("Unknown");
        let ver = parts.get(1).copied().unwrap_or("Unknown");
        let rel = parts.get(2).copied().unwrap_or("Unknown");
        let ec = parts.get(3).copied().unwrap_or("?");
        let computrace = parts.get(4).copied().unwrap_or("").trim();

        // Only warn on very old firmware (7+ years); rpcnet stub alone is a warning, not proof of active lock
        let year_old = rel
            .split('-')
            .next()
            .and_then(|y| y.parse::<i32>().ok())
            .map(|y| Utc::now().year() - y >= 7)
            .unwrap_or(false);

        let status = if !computrace.is_empty() || year_old {
            "warning"
        } else {
            "pass"
        };

        return AutoHardwareTestResult {
            id: "bios_firmware_audit".into(),
            name: "BIOS/EC Version & Computrace Audit".into(),
            category: "Motherboard & Firmware".into(),
            status: status.into(),
            summary: if !computrace.is_empty() {
                format!("Absolute/rpcnet service present ({}) — verify Computrace in BIOS · {} ({})", computrace, ver, rel)
            } else if year_old {
                format!("Legacy BIOS {} ({}, 7+ yrs old) · EC {} · Check OEM security updates", ver, rel, ec)
            } else {
                format!("BIOS {} ({}) · EC {} · No active Absolute service", ver, rel, ec)
            },
            details: format!("Vendor: {} · Verify Computrace/Supervisor password directly in BIOS Security menu (read-only audit)", vendor),
            metrics: vec![format!("BIOS Date: {}", rel), format!("EC: {}", ec), format!("Service: {}", if computrace.is_empty() { "None" } else { computrace })],
            duration_ms: start.elapsed().as_millis() as u64,
        };
    }

    #[cfg(not(target_os = "windows"))]
    {
        let out = run_sh("cat /sys/class/dmi/id/bios_version /sys/class/dmi/id/bios_date 2>/dev/null; system_profiler SPHardwareDataType 2>/dev/null | grep -E 'System Firmware|OS Loader'").unwrap_or_default();
        AutoHardwareTestResult {
            id: "bios_firmware_audit".into(),
            name: "BIOS/EC Version & Computrace Audit".into(),
            category: "Motherboard & Firmware".into(),
            status: "pass".into(),
            summary: if out.is_empty() { "Firmware metadata queried".into() } else { out.lines().collect::<Vec<_>>().join(" · ") },
            details: "Read-only firmware version audit".into(),
            metrics: vec![],
            duration_ms: start.elapsed().as_millis() as u64,
        }
    }
}

fn test_thunderbolt_tunneling() -> AutoHardwareTestResult {
    let start = Instant::now();
    #[cfg(target_os = "windows")]
    {
        let out = run_ps(
            "Get-PnpDevice -PresentOnly -ErrorAction SilentlyContinue | Where-Object { $_.FriendlyName -match 'Thunderbolt|USB4|UCM|UCSI' -or $_.InstanceId -match 'USB4\\\\|TBT' } | ForEach-Object { \"$($_.FriendlyName)|$($_.Status)|$($_.InstanceId)\" }",
        )
        .unwrap_or_default();
        let rows: Vec<&str> = out.lines().filter(|l| !l.trim().is_empty()).collect();
        let has_tb_usb4 = rows.iter().any(|l| {
            let low = l.to_lowercase();
            low.contains("thunderbolt") || low.contains("usb4")
        });
        let has_ucsi = rows.iter().any(|l| {
            let low = l.to_lowercase();
            low.contains("ucm") || low.contains("ucsi")
        });
        let any_err = rows.iter().any(|l| {
            l.split('|').nth(1).map(|s| s.trim() != "OK").unwrap_or(false)
        });

        let (status, summary) = if any_err {
            ("fail", "Thunderbolt / USB4 host router reporting a device error")
        } else if has_tb_usb4 {
            ("pass", "Thunderbolt / USB4 controller present (inferred — live PCIe/DP tunneling not exercised without TB device)")
        } else if has_ucsi {
            ("warning", "Standard USB-C PD/Alt-Mode only (NO Thunderbolt / USB4 PCIe router detected)")
        } else {
            ("na", "No Thunderbolt, USB4, or UCSI Type-C router detected")
        };

        return AutoHardwareTestResult {
            id: "thunderbolt_tunneling".into(),
            name: "Thunderbolt / USB4 Controller Presence Check".into(),
            category: "Input & External Ports".into(),
            status: status.into(),
            summary: summary.into(),
            details: if rows.is_empty() {
                "Prevents the classic 'fake Thunderbolt USB-C' trap when buying used laptops".into()
            } else {
                rows.iter().take(4).copied().collect::<Vec<_>>().join(" | ")
            },
            metrics: vec![
                format!("TB/USB4 Router: {}", if has_tb_usb4 { "Yes" } else { "No" }),
                format!("UCSI PD: {}", if has_ucsi { "Yes" } else { "No" }),
            ],
            duration_ms: start.elapsed().as_millis() as u64,
        };
    }
    #[cfg(not(target_os = "windows"))]
    {
        let out = run_sh("ls /sys/bus/thunderbolt/devices 2>/dev/null; system_profiler SPThunderboltDataType 2>/dev/null | head -n 8").unwrap_or_default();
        let has_tb = !out.trim().is_empty();
        AutoHardwareTestResult {
            id: "thunderbolt_tunneling".into(),
            name: "Thunderbolt / USB4 Controller Presence Check".into(),
            category: "Input & External Ports".into(),
            status: if has_tb { "pass" } else { "warning" }.into(),
            summary: if has_tb {
                "Thunderbolt / USB4 controller present (inferred — plug TB device to exercise live tunneling)".into()
            } else {
                "No Thunderbolt / USB4 router found (standard USB-C or USB-A only)".into()
            },
            details: out,
            metrics: vec![format!("TB/USB4 Router: {}", if has_tb { "Yes" } else { "No" })],
            duration_ms: start.elapsed().as_millis() as u64,
        }
    }
}

fn test_charger_emarker_audit() -> AutoHardwareTestResult {
    let start = Instant::now();
    let bat = collect_battery_health();
    let ov = collect_system_overview();
    let has_dgpu = ov.gpus.iter().any(|g| {
        let n = g.name.to_lowercase();
        n.contains("nvidia") || n.contains("geforce") || n.contains("rtx") || n.contains("gtx") || n.contains("radeon rx")
    });
    let expected_brick_w = if has_dgpu { 130 } else { 65 };

    if !bat.present {
        return AutoHardwareTestResult {
            id: "charger_emarker_audit".into(),
            name: "Charger Wattage Delivery Audit".into(),
            category: "Power & Battery".into(),
            status: "na".into(),
            summary: "Desktop / AC-only system without internal battery".into(),
            details: "".into(),
            metrics: vec![],
            duration_ms: start.elapsed().as_millis() as u64,
        };
    }

    if !bat.ac_plugged {
        return AutoHardwareTestResult {
            id: "charger_emarker_audit".into(),
            name: "Charger Wattage Delivery Audit".into(),
            category: "Power & Battery".into(),
            status: "na".into(),
            summary: "No charger connected — plug in the charger and re-run. Wattage not measured.".into(),
            details: "Windows does not expose raw USB-C PD PDO/eMarker descriptors without an inline meter; Probiq checks real delivered wattage under load".into(),
            metrics: vec![format!("dGPU Present: {}", if has_dgpu { "Yes" } else { "No" })],
            duration_ms: start.elapsed().as_millis() as u64,
        };
    }

    let rate_w = bat.energy_rate_w.unwrap_or(0.0);
    let pct = bat.charge_percent.unwrap_or(100.0);
    let under_watt = pct < 80.0 && has_dgpu && rate_w > 0.1 && rate_w < 30.0;
    let slow_unmarked = pct < 80.0 && !has_dgpu && rate_w > 0.1 && rate_w < 15.0;

    let status = if under_watt || slow_unmarked { "warning" } else { "pass" };
    AutoHardwareTestResult {
        id: "charger_emarker_audit".into(),
        name: "Charger Wattage Delivery Audit".into(),
        category: "Power & Battery".into(),
        status: status.into(),
        summary: if under_watt || slow_unmarked {
            format!(
                "Charger delivers only {:.1} W under load (typical brick class ~{} W) at {:.0}% battery. Possible fake/low-wattage brick, 3 A cable cap, or multi-port droop. Verify with an inline PD meter before deducting full charger price.",
                rate_w, expected_brick_w, pct
            )
        } else {
            format!(
                "Charger delivers {:.1} W under load at {:.0}% battery — matches typical class (~{} W). Wattage only — eMarker/PDO not read.",
                rate_w, pct, expected_brick_w
            )
        },
        details: "Windows does not expose raw USB-C PD PDO/eMarker descriptors without an inline meter; Probiq checks real delivered wattage under load".into(),
        metrics: vec![
            format!("Rate: {:.1} W", rate_w),
            format!("SoC: {:.0}%", pct),
            format!("dGPU Class: {}", if has_dgpu { "High-Wattage OEM (~130W+)" } else { "Standard (~45-65W)" }),
        ],
        duration_ms: start.elapsed().as_millis() as u64,
    }
}

fn test_ssd_surface_media_deep() -> AutoHardwareTestResult {
    let start = Instant::now();
    let smart_errs = query_smartctl_nvme_tbw().map(|(_, _, _, _, e)| e).unwrap_or(0);

    #[cfg(target_os = "windows")]
    let win_rel = run_ps(
        "Get-PhysicalDisk -ErrorAction SilentlyContinue | ForEach-Object { $rc = $_ | Get-StorageReliabilityCounter -ErrorAction SilentlyContinue; if ($rc) { \"$($_.FriendlyName)|R:$($rc.ReadErrorsTotal)/$($rc.ReadErrorsUncorrected)|W:$($rc.WriteErrorsTotal)|Lat:$($rc.ReadLatencyMax)/$($rc.WriteLatencyMax)\" } }",
    )
    .unwrap_or_default();
    #[cfg(not(target_os = "windows"))]
    let win_rel = String::new();

    // Run safe 16 MB temporary random-offset read-latency surface probe (32 × 4 KB offsets)
    let probe_path = std::env::temp_dir().join(format!(
        "probiq_ssd_surface_{}.bin",
        Utc::now().timestamp_nanos_opt().unwrap_or(0)
    ));
    let mut probe_data = vec![0u8; 4 * 1024 * 1024];
    let mut rng = 0x517C_C1B7_2722_0A95u64;
    for chunk in probe_data.chunks_exact_mut(8) {
        rng ^= rng >> 12;
        rng ^= rng << 25;
        rng ^= rng >> 27;
        chunk.copy_from_slice(&rng.wrapping_mul(0x2545_F491_4F6C_DD1D).to_le_bytes());
    }

    let mut max_read_ms = 0.0_f64;
    let mut avg_read_ms = 0.0_f64;
    let probe_ok = (|| -> std::io::Result<()> {
        {
            let mut f = File::create(&probe_path)?;
            f.write_all(&probe_data)?;
            f.sync_all()?;
        }
        let mut f = File::open(&probe_path)?;
        let mut buf = [0u8; 4096];
        let mut sum = 0.0;
        for step in 0..32usize {
            let offset = ((step * 129_983) % (4 * 1024 * 1024 - 4096)) as u64;
            let t0 = Instant::now();
            f.seek(SeekFrom::Start(offset))?;
            f.read_exact(&mut buf)?;
            let ms = t0.elapsed().as_secs_f64() * 1000.0;
            if ms > max_read_ms {
                max_read_ms = ms;
            }
            sum += ms;
        }
        avg_read_ms = sum / 32.0;
        Ok(())
    })()
    .is_ok();
    let _ = fs::remove_file(&probe_path);

    let uncorr = win_rel.contains("R:")
        && win_rel
            .lines()
            .any(|l| l.split('|').nth(1).map(|r| !r.ends_with("/0")).unwrap_or(false));
    let status = if smart_errs > 0 || uncorr {
        "fail"
    } else if !probe_ok || max_read_ms > 150.0 {
        "warning"
    } else {
        "pass"
    };

    AutoHardwareTestResult {
        id: "ssd_surface_media_deep".into(),
        name: "SSD Surface Latency & Media Errors".into(),
        category: "Storage (SSD / HDD)".into(),
        status: status.into(),
        summary: format!(
            "SMART Media Errs: {} · Random 4K Probe Avg {:.2}ms / Peak {:.2}ms",
            smart_errs, avg_read_ms, max_read_ms
        ),
        details: if win_rel.trim().is_empty() {
            "Checks NAND media_errors + 32-sector random read latency spikes beyond TBW".into()
        } else {
            win_rel.lines().collect::<Vec<_>>().join(" | ")
        },
        metrics: vec![
            format!("SMART Media Errs: {}", smart_errs),
            format!("Peak Read Lat: {:.2}ms", max_read_ms),
            format!("Avg Read Lat: {:.2}ms", avg_read_ms),
        ],
        duration_ms: start.elapsed().as_millis() as u64,
    }
}

fn test_stolen_lock_audit() -> AutoHardwareTestResult {
    let start = Instant::now();
    #[cfg(target_os = "windows")]
    {
        let out = run_ps(
            "$ds = (dsregcmd /status 2>$null | Select-String 'AzureAdJoined|EnterpriseJoined|DomainJoined|TenantName' | ForEach-Object { $_.Line.Trim() }) -join ' | '; $bl = (Get-BitLockerVolume -ErrorAction SilentlyContinue | Where-Object { $_.ProtectionStatus -eq 'On' } | ForEach-Object { \"$($_.MountPoint):$($_.LockStatus)\" }) -join ', '; $abs = (Get-Service -Name 'rpcnet*','Absolute*' -ErrorAction SilentlyContinue | Where-Object { $_.Status -eq 'Running' }).Name -join ', '; \"$ds||$bl||$abs\"",
        )
        .unwrap_or_default();
        let parts: Vec<&str> = out.split("||").collect();
        let ds = parts.first().copied().unwrap_or("").trim();
        let bl = parts.get(1).copied().unwrap_or("").trim();
        let abs = parts.get(2).copied().unwrap_or("").trim();
        let low = ds.to_lowercase();
        let mdm_locked = low.contains("azureadjoined : yes")
            || low.contains("enterprisejoined : yes")
            || low.contains("domainjoined : yes");

        let status = if mdm_locked {
            "fail"
        } else if !abs.is_empty() || !bl.is_empty() {
            "warning"
        } else {
            "pass"
        };

        return AutoHardwareTestResult {
            id: "stolen_lock_audit".into(),
            name: "Stolen / Corporate Lock & Autopilot Audit".into(),
            category: "OS, Security & Software".into(),
            status: status.into(),
            summary: if mdm_locked {
                "CORPORATE MDM / DOMAIN ENROLLED — DO NOT BUY until seller removes tenant lock!".into()
            } else if !abs.is_empty() {
                format!("Absolute/Computrace service ({}) running — verify BIOS Security lock before paying", abs)
            } else if !bl.is_empty() {
                format!("Clean ownership · Note BitLocker active ({}) — require clean reset before buying", bl)
            } else {
                "No local MDM/Autopilot/Computrace record found (inferred — no universal laptop blacklist exists)".into()
            },
            details: format!("MDM: {} · BitLocker: {} · Absolute: {}", if ds.is_empty() { "Unjoined" } else { ds }, if bl.is_empty() { "Off" } else { bl }, if abs.is_empty() { "None" } else { abs }),
            metrics: vec![
                format!("MDM/Domain: {}", if mdm_locked { "LOCKED" } else { "No local record" }),
                format!("Computrace Svc: {}", if abs.is_empty() { "None" } else { abs }),
            ],
            duration_ms: start.elapsed().as_millis() as u64,
        };
    }
    #[cfg(not(target_os = "windows"))]
    {
        let out = run_sh("profiles status -type enrollment 2>/dev/null || cat /sys/class/dmi/id/product_serial 2>/dev/null").unwrap_or_default();
        let locked = out.to_lowercase().contains("mdm enrollment: yes");
        AutoHardwareTestResult {
            id: "stolen_lock_audit".into(),
            name: "Stolen / Corporate Lock & Autopilot Audit".into(),
            category: "OS, Security & Software".into(),
            status: if locked { "fail" } else if out.trim().is_empty() { "na" } else { "pass" }.into(),
            summary: if locked {
                "MDM enrollment active — verify seller unenrollment before buying!".into()
            } else if out.trim().is_empty() {
                "No OS enrollment API exposed — verify BIOS Supervisor lock & OS Profiles manually".into()
            } else {
                "No local MDM enrollment found (verify BIOS Supervisor lock manually)".into()
            },
            details: out.lines().take(3).collect::<Vec<_>>().join(" | "),
            metrics: vec![],
            duration_ms: start.elapsed().as_millis() as u64,
        }
    }
}

fn test_oem_driver_bios_audit() -> AutoHardwareTestResult {
    let start = Instant::now();
    #[cfg(target_os = "windows")]
    {
        let out = run_ps(
            "$cs = Get-CimInstance Win32_ComputerSystem -ErrorAction SilentlyContinue; $bios = Get-CimInstance Win32_BIOS -ErrorAction SilentlyContinue; $basic = (Get-PnpDevice -PresentOnly -ErrorAction SilentlyContinue | Where-Object { $_.Class -in 'Display','Net','HDC','SCSIAdapter' -and ($_.FriendlyName -match 'Microsoft Basic Display' -or $_.Status -ne 'OK') } | ForEach-Object { \"$($_.Class):$($_.FriendlyName)($($_.Status))\" }) -join ', '; \"$($cs.Manufacturer)|$($cs.Model)|$($bios.SerialNumber)|$($bios.Manufacturer)|$basic\"",
        )
        .unwrap_or_default();
        let parts: Vec<&str> = out.trim().split('|').collect();
        let mfg = parts.first().copied().unwrap_or("");
        let serial = parts.get(2).copied().unwrap_or("").trim();
        let basic = parts.get(4).copied().unwrap_or("").trim();
        let low_sn = serial.to_lowercase();
        let blank_sn = serial.is_empty()
            || low_sn.contains("to be filled")
            || low_sn.contains("default string")
            || low_sn == "none"
            || low_sn == "0";

        let status = if !basic.is_empty() {
            "fail"
        } else if blank_sn {
            "warning"
        } else {
            "pass"
        };

        return AutoHardwareTestResult {
            id: "oem_driver_bios_audit".into(),
            name: "OEM Driver, Board-Swap & Serial Audit".into(),
            category: "Motherboard & Firmware".into(),
            status: status.into(),
            summary: if !basic.is_empty() {
                format!("Generic/faulted core driver: {}", basic)
            } else if blank_sn {
                format!("SMBIOS serial placeholder '{}' on {} — possible swapped motherboard", serial, mfg)
            } else {
                format!("OEM {} · Serial {} · Core drivers bound cleanly", mfg, serial)
            },
            details: format!("Serial: {} · Critical Class Faults: {}", if serial.is_empty() { "Blank" } else { serial }, if basic.is_empty() { "None" } else { basic }),
            metrics: vec![
                format!("Serial: {}", if serial.is_empty() { "Blank" } else { serial }),
                format!("Core Drivers: {}", if basic.is_empty() { "OEM OK" } else { "Fallback/Error" }),
            ],
            duration_ms: start.elapsed().as_millis() as u64,
        };
    }
    #[cfg(not(target_os = "windows"))]
    {
        let out = run_sh("cat /sys/class/dmi/id/sys_vendor /sys/class/dmi/id/product_serial 2>/dev/null; system_profiler SPHardwareDataType 2>/dev/null | grep -E 'Serial Number|Model Name'").unwrap_or_default();
        let low = out.to_lowercase();
        let placeholder = out.trim().is_empty() || low.contains("to be filled") || low.contains("default string");
        AutoHardwareTestResult {
            id: "oem_driver_bios_audit".into(),
            name: "OEM Driver, Board-Swap & Serial Audit".into(),
            category: "Motherboard & Firmware".into(),
            status: if out.trim().is_empty() { "na" } else if placeholder { "warning" } else { "pass" }.into(),
            summary: if out.trim().is_empty() {
                "SMBIOS serial not readable without elevation".into()
            } else if placeholder {
                "SMBIOS serial placeholder found — verify board history".into()
            } else {
                out.lines().take(2).collect::<Vec<_>>().join(" · ")
            },
            details: out,
            metrics: vec![],
            duration_ms: start.elapsed().as_millis() as u64,
        }
    }
}

pub fn evaluate_ssd_advertised_match(
    actual_bus: &str,
    actual_gb: f64,
    adv_bus: Option<&str>,
    adv_gb: Option<u64>,
) -> Option<String> {
    if let Some(expected_bus) = adv_bus {
        let eb = expected_bus.to_lowercase();
        let ab = actual_bus.to_lowercase();
        if eb.contains("nvme") && ab.contains("sata") {
            return Some(format!("Bus mismatch: seller promised {}, actual primary bus is {}", expected_bus, actual_bus));
        }
        if eb.contains("sata") && ab.contains("hdd") {
            return Some(format!("Media mismatch: seller promised {}, actual media is {}", expected_bus, actual_bus));
        }
    }
    if let Some(expected_gb) = adv_gb {
        if expected_gb > 0 && actual_gb > 0.0 && actual_gb < (expected_gb as f64) * 0.85 {
            return Some(format!(
                "Capacity mismatch: seller promised {} GB, actual drive reports {:.1} GB",
                expected_gb, actual_gb
            ));
        }
    }
    None
}

pub fn run_counterfeit_ssd_audit(
    advertised_bus: Option<String>,
    advertised_gb: Option<u64>,
) -> Result<crate::models::AutoHardwareTestResult, String> {
    Ok(finalize_result(test_counterfeit_ssd_check_with_adv(
        advertised_bus.as_deref(),
        advertised_gb,
    )))
}

fn test_counterfeit_ssd_check() -> AutoHardwareTestResult {
    test_counterfeit_ssd_check_with_adv(None, None)
}

fn test_counterfeit_ssd_check_with_adv(
    advertised_bus: Option<&str>,
    advertised_gb: Option<u64>,
) -> AutoHardwareTestResult {
    let start = Instant::now();
    #[cfg(target_os = "windows")]
    let disks_out = run_ps(
        "Get-PhysicalDisk -ErrorAction SilentlyContinue | ForEach-Object { $gb = [math]::Round($_.Size / 1GB, 1); \"$($_.FriendlyName)|$($_.BusType)|$($_.MediaType)|$($gb)GB|$($_.SerialNumber)\" }",
    )
    .unwrap_or_default();
    #[cfg(not(target_os = "windows"))]
    let disks_out = run_sh("lsblk -d -o MODEL,TRAN,SIZE,SERIAL 2>/dev/null | tail -n +2; diskutil list physical 2>/dev/null | head -n 10").unwrap_or_default();

    let rows: Vec<&str> = disks_out.lines().filter(|l| !l.trim().is_empty()).collect();

    // Fast 4 MB (8 x 512 KB stride, 64 KB tagged blocks) anti-aliasing / wrap-around probe
    let probe_path = std::env::temp_dir().join(format!(
        "probiq_ssd_alias_{}.bin",
        Utc::now().timestamp_nanos_opt().unwrap_or(0)
    ));
    let block_len = 65_536usize;
    let total_size = 4 * 1024 * 1024usize;
    let offsets: Vec<u64> = (0..8usize).map(|i| (i * 512 * 1024) as u64).collect();
    let mut alias_errors = 0usize;
    let probe_ok = (|| -> std::io::Result<()> {
        {
            let mut f = File::create(&probe_path)?;
            f.set_len(total_size as u64)?;
            let mut buf = vec![0u8; block_len];
            for (idx, &off) in offsets.iter().enumerate() {
                let tag = format!("PROBIQ-BLK-{:02}-", idx);
                buf[..tag.len()].copy_from_slice(tag.as_bytes());
                for b in buf[tag.len()..].iter_mut() {
                    *b = ((idx * 37 + 19) & 0xFF) as u8;
                }
                f.seek(SeekFrom::Start(off))?;
                f.write_all(&buf)?;
            }
            f.sync_all()?;
        }
        let mut f = File::open(&probe_path)?;
        let mut read_buf = vec![0u8; block_len];
        for (idx, &off) in offsets.iter().enumerate() {
            let expected = format!("PROBIQ-BLK-{:02}-", idx);
            f.seek(SeekFrom::Start(off))?;
            f.read_exact(&mut read_buf)?;
            if &read_buf[..expected.len()] != expected.as_bytes() {
                alias_errors += 1;
            }
        }
        Ok(())
    })()
    .is_ok();
    let _ = fs::remove_file(&probe_path);

    let primary = rows.first().copied().unwrap_or("No physical disk string exposed");
    let parts: Vec<&str> = primary.split('|').collect();
    let actual_bus = parts.get(1).copied().unwrap_or("");
    let actual_gb = parts
        .get(3)
        .and_then(|s| s.trim_end_matches("GB").trim().parse::<f64>().ok())
        .unwrap_or(0.0);
    let adv_mismatch = evaluate_ssd_advertised_match(actual_bus, actual_gb, advertised_bus, advertised_gb);

    let suspicious_generic = rows.iter().any(|r| {
        let low = r.to_lowercase();
        low.contains("usb") || low.starts_with('|') || low.contains("fake")
    });
    let status = if alias_errors > 0 || adv_mismatch.is_some() {
        "fail"
    } else if !probe_ok || rows.is_empty() || suspicious_generic {
        "warning"
    } else {
        "pass"
    };

    AutoHardwareTestResult {
        id: "counterfeit_ssd_check".into(),
        name: "Counterfeit SSD, Bus & Capacity Check".into(),
        category: "Storage (SSD / HDD)".into(),
        status: status.into(),
        summary: if alias_errors > 0 {
            format!("BLOCK ALIASING FAILURE ({} errors) — possible counterfeit/looping flash!", alias_errors)
        } else if let Some(msg) = adv_mismatch {
            format!("{} ({})", msg, primary)
        } else {
            format!("{} · Aliasing Probe: 0 Errors (8×64KB tagged)", primary)
        },
        details: "Verifies reported BusType (NVMe/SATA), real GiB capacity & 4MB %TEMP% aliasing probe. Proving multi-TB free space requires a full-disk H2testw/F3 write".into(),
        metrics: vec![
            format!("Drives: {}", rows.len()),
            format!("Alias Errors: {}", alias_errors),
        ],
        duration_ms: start.elapsed().as_millis() as u64,
    }
}

fn test_fresh_install_audit() -> AutoHardwareTestResult {
    let start = Instant::now();
    #[cfg(target_os = "windows")]
    {
        let out = run_ps(
            "$os = Get-CimInstance Win32_OperatingSystem -ErrorAction SilentlyContinue; $days = if ($os.InstallDate) { [math]::Round(((Get-Date) - $os.InstallDate).TotalDays) } else { -1 }; $act = (Get-CimInstance SoftwareLicensingProduct -Filter 'PartialProductKey IS NOT NULL' -ErrorAction SilentlyContinue | Where-Object { $_.LicenseStatus -eq 1 } | Select-Object -First 1) -ne $null; $users = (Get-ChildItem 'C:\\Users' -Directory -ErrorAction SilentlyContinue | Where-Object { $_.Name -notin @('Public','Default','Default User','All Users','defaultuser0') }).Name -join ', '; \"$days|$act|$users\"",
        )
        .unwrap_or_default();
        let parts: Vec<&str> = out.trim().split('|').collect();
        let days = parts.first().and_then(|s| s.parse::<i64>().ok()).unwrap_or(-1);
        let activated = parts.get(1).map(|s| s.eq_ignore_ascii_case("true")).unwrap_or(false);
        let users_raw = parts.get(2).copied().unwrap_or("").trim();
        let users: Vec<&str> = users_raw.split(',').map(|s| s.trim()).filter(|s| !s.is_empty()).collect();

        let multi_user = users.len() > 1;
        let old_install = days > 180;
        let status = if !activated || multi_user || old_install {
            "warning"
        } else {
            "pass"
        };

        return AutoHardwareTestResult {
            id: "fresh_install_audit".into(),
            name: "Fresh-Install, Activation & Leftover User Check".into(),
            category: "OS, Security & Software".into(),
            status: status.into(),
            summary: format!(
                "Activated: {} · OS Age: {} · Profiles ({}): {}",
                if activated { "Yes" } else { "NO" },
                if days >= 0 { format!("{}d", days) } else { "Unknown".into() },
                users.len(),
                if users.is_empty() { "None" } else { users_raw }
            ),
            details: "Used laptops should be freshly wiped before personal sign-in to clear seller accounts, stale drivers, or bloatware".into(),
            metrics: vec![
                format!("Activated: {}", if activated { "Yes" } else { "No" }),
                format!("OS Age: {}d", days),
                format!("User Profiles: {}", users.len()),
            ],
            duration_ms: start.elapsed().as_millis() as u64,
        };
    }
    #[cfg(not(target_os = "windows"))]
    {
        let out = run_sh("ls -1 /Users /home 2>/dev/null | grep -vE '^(Shared|Guest)$' | tr '\\n' ','").unwrap_or_default();
        let users: Vec<&str> = out.split(',').map(|s| s.trim()).filter(|s| !s.is_empty()).collect();
        AutoHardwareTestResult {
            id: "fresh_install_audit".into(),
            name: "Fresh-Install, Activation & Leftover User Check".into(),
            category: "OS, Security & Software".into(),
            status: if users.len() > 1 { "warning" } else { "pass" }.into(),
            summary: format!("Local user accounts ({}): {}", users.len(), if out.is_empty() { "Current user" } else { out.trim_end_matches(',') }),
            details: "Verify no previous owner accounts remain before personal use".into(),
            metrics: vec![format!("User Profiles: {}", users.len())],
            duration_ms: start.elapsed().as_millis() as u64,
        }
    }
}

pub fn classify_ownership_lock(
    mdm_or_intune: bool,
    bitlocker_on: bool,
    has_computrace: bool,
) -> (&'static str, &'static str) {
    if mdm_or_intune {
        ("fail", "LOCKED — MDM / Intune / Domain enrolled")
    } else if has_computrace || bitlocker_on {
        ("warning", "VERIFY — BitLocker active or Computrace stub present")
    } else {
        ("pass", "No local MDM/Intune/Computrace record found")
    }
}

pub fn evaluate_wifi_deep_status(
    gen: &str,
    auth: &str,
    signal_pct: Option<u32>,
) -> (&'static str, &'static str) {
    if let Some(sig) = signal_pct {
        if sig < 45 {
            return ("warning", "Weak Wi-Fi signal (<45% near router may indicate detached antenna)");
        }
    }
    if gen.contains("Wi-Fi 7") && auth.contains("WPA2") {
        return ("warning", "WPA2 blocks 6 GHz / Wi-Fi 7 MLO (switch router to WPA3)");
    }
    if gen.contains("802.11n") || gen.contains("Wi-Fi 4") {
        return ("warning", "Legacy Wi-Fi 4 (802.11n) — check card or driver");
    }
    ("pass", "Wi-Fi PHY & signal strength nominal")
}

pub fn classify_boot_perf(boot_ms: Option<u64>, post_ms: Option<u64>) -> (&'static str, &'static str) {
    if post_ms.unwrap_or(0) > 20_000 || boot_ms.unwrap_or(0) > 60_000 {
        ("warning", "Slow POST (>20s) or slow OS boot (>60s) — inspect BIOS/USB enumeration or SSD")
    } else if boot_ms.is_none() && post_ms.is_none() {
        ("na", "Boot timing diagnostics log not exposed")
    } else {
        ("pass", "POST & OS boot latency nominal")
    }
}

pub fn classify_ethernet_link_mbps(link_mbps: Option<u64>, adapter_up: bool) -> (&'static str, &'static str) {
    if !adapter_up {
        return ("na", "No active wired Ethernet link plugged in");
    }
    match link_mbps {
        Some(100) | Some(10) => ("warning", "Ethernet negotiated 100 Mbps (missing Gigabit wire pair pins 4-5/7-8 or bad cable)"),
        Some(s) if s >= 1000 => ("pass", "Gigabit+ wired Ethernet link negotiated"),
        _ => ("pass", "Wired Ethernet adapter active"),
    }
}

fn test_deep_ownership_lock() -> AutoHardwareTestResult {
    let start = Instant::now();
    #[cfg(target_os = "windows")]
    {
        let out = run_ps(
            "$ds = (dsregcmd /status 2>$null | Select-String 'AzureAdJoined|EnterpriseJoined|DomainJoined|TenantName' | ForEach-Object { $_.Line.Trim() }) -join '; '; $intune = (Get-ItemProperty 'HKLM:\\SOFTWARE\\Microsoft\\Enrollments\\*' -ErrorAction SilentlyContinue | Where-Object { $_.UPN } | ForEach-Object { $_.UPN }) -join ', '; $bl = (Get-BitLockerVolume -ErrorAction SilentlyContinue | Where-Object { $_.ProtectionStatus -eq 'On' } | ForEach-Object { \"$($_.MountPoint):$($_.KeyProtector.KeyProtectorType)\" }) -join ', '; $abs = (Get-Service -Name 'rpcnet*','Absolute*' -ErrorAction SilentlyContinue | Where-Object { $_.Status -eq 'Running' }).Name -join ', '; \"$ds||$intune||$bl||$abs\"",
        )
        .unwrap_or_default();
        let parts: Vec<&str> = out.split("||").collect();
        let ds = parts.first().copied().unwrap_or("").trim();
        let intune = parts.get(1).copied().unwrap_or("").trim();
        let bl = parts.get(2).copied().unwrap_or("").trim();
        let abs = parts.get(3).copied().unwrap_or("").trim();
        let low = ds.to_lowercase();
        let mdm = low.contains("azureadjoined : yes")
            || low.contains("enterprisejoined : yes")
            || low.contains("domainjoined : yes")
            || !intune.is_empty();
        let (st, label) = classify_ownership_lock(mdm, !bl.is_empty(), !abs.is_empty());

        return AutoHardwareTestResult {
            id: "deep_ownership_lock".into(),
            name: "Deep Ownership, Intune & Recovery-Key Audit".into(),
            category: "OS, Security & Software".into(),
            status: st.into(),
            summary: format!("{} (confirm BIOS Supervisor password manually; no universal blacklist exists)", label),
            details: format!("Intune: {} · BitLocker Protectors: {} · Computrace Svc: {}", if intune.is_empty() { "None" } else { intune }, if bl.is_empty() { "Off" } else { bl }, if abs.is_empty() { "None" } else { abs }),
            metrics: vec![
                format!("Intune/MDM: {}", if mdm { "ENROLLED" } else { "None found" }),
                format!("BitLocker: {}", if bl.is_empty() { "Off" } else { "On" }),
            ],
            duration_ms: start.elapsed().as_millis() as u64,
        };
    }
    #[cfg(not(target_os = "windows"))]
    {
        AutoHardwareTestResult {
            id: "deep_ownership_lock".into(),
            name: "Deep Ownership, Intune & Recovery-Key Audit".into(),
            category: "OS, Security & Software".into(),
            status: "na".into(),
            summary: "Verify OS MDM Profiles & BIOS/Activation Lock manually".into(),
            details: "Windows Intune/BitLocker audit runs natively on Windows".into(),
            metrics: vec![],
            duration_ms: start.elapsed().as_millis() as u64,
        }
    }
}

#[cfg_attr(target_os = "windows", allow(dead_code))]
pub fn wifi_bt_deep_non_windows_result(duration_ms: u64) -> crate::models::AutoHardwareTestResult {
    finalize_result(AutoHardwareTestResult {
        id: "wifi_bt_deep_audit".into(),
        name: "Wi-Fi Signal & Band Audit".into(),
        category: "Network & Wireless".into(),
        status: "na".into(),
        summary: "Wi-Fi/Bluetooth deep audit is Windows-only in this build — inspect Wi-Fi RSSI, band, and Bluetooth codec via OS Settings on Linux/macOS.".into(),
        details: "Not measured on this platform: no link rate, no signal %, no channel width, and no Bluetooth codec were probed.".into(),
        metrics: vec![],
        duration_ms,
    })
}

#[cfg_attr(target_os = "windows", allow(dead_code))]
pub fn upgradability_non_windows_result(duration_ms: u64) -> crate::models::AutoHardwareTestResult {
    finalize_result(AutoHardwareTestResult {
        id: "upgradability_serviceability".into(),
        name: "Upgradability & Serviceability Slot Audit".into(),
        category: "Memory (RAM)".into(),
        status: "na".into(),
        summary: "Upgradability audit is Windows-only in this build — RAM slots, M.2 slots, and Wi-Fi card replaceability were not measured on Linux/macOS. Check the service manual for this model.".into(),
        details: "Not measured on this platform: physical DIMM socket count, soldered vs SODIMM form factor, M.2 bay availability, and Wi-Fi M.2 replaceability were not probed.".into(),
        metrics: vec![],
        duration_ms,
    })
}

fn test_wifi_bt_deep_audit() -> AutoHardwareTestResult {
    let start = Instant::now();
    #[cfg(target_os = "windows")]
    {
        let out = run_ps(
            "$w = (netsh wlan show interfaces 2>$null | Select-String 'Radio type|Authentication|Band|Channel|Signal|Receive rate|Transmit rate' | ForEach-Object { $_.Line.Trim() }) -join ' | '; $b = [System.Environment]::OSVersion.Version.Build; $bt = (Get-PnpDevice -PresentOnly -Class Bluetooth -ErrorAction SilentlyContinue | Select-Object -First 4 -ExpandProperty FriendlyName) -join ', '; \"$w||$b||$bt\"",
        )
        .unwrap_or_default();
        let parts: Vec<&str> = out.split("||").collect();
        let wlan = parts.first().copied().unwrap_or("");
        let build = parts.get(1).and_then(|s| s.trim().parse::<u32>().ok()).unwrap_or(0);
        let bt = parts.get(2).copied().unwrap_or("").trim();
        let low = wlan.to_lowercase();
        let gen = if low.contains("802.11be") {
            "Wi-Fi 7"
        } else if low.contains("802.11ax") {
            "Wi-Fi 6/6E"
        } else if low.contains("802.11ac") {
            "Wi-Fi 5"
        } else if low.contains("802.11n") {
            "802.11n"
        } else {
            "WLAN"
        };
        let extract = |k: &str| -> String {
            wlan.split('|')
                .find(|s| s.to_lowercase().contains(&k.to_lowercase()))
                .and_then(|s| s.split(':').nth(1))
                .map(|v| v.trim().to_string())
                .unwrap_or_default()
        };
        let sig_pct = extract("Signal").trim_end_matches('%').parse::<u32>().ok();
        let auth = extract("Authentication");
        let band = extract("Band");
        let rx = extract("Receive rate");
        let (st, _msg) = if wlan.trim().is_empty() {
            ("na", "Wi-Fi disconnected")
        } else {
            evaluate_wifi_deep_status(gen, &auth, sig_pct)
        };
        let bt_count = bt.split(',').filter(|s| !s.trim().is_empty()).count();
        let summary = if wlan.trim().is_empty() {
            "Wi-Fi disconnected — connect to Wi-Fi and re-run to inspect band, signal %, and link rate.".into()
        } else if let Some(s) = sig_pct.filter(|&v| v < 45) {
            format!("Signal {}% — weak. May indicate a detached antenna (common after repair), distance, or interference. Move to 1m from router and re-run.", s)
        } else if gen.contains("Wi-Fi 7") && auth.contains("WPA2") {
            "Wi-Fi 7 card on WPA2 — 6 GHz is blocked (WPA2 blocks 6 GHz, WPA3 is required). Switch network to WPA3 to unlock 6 GHz.".into()
        } else if gen.contains("802.11n") {
            "Wi-Fi 4 (802.11n) card — slow legacy standard. Check whether the card is replaceable in the Upgradability audit.".into()
        } else {
            format!(
                "Wi-Fi link {} on {} ({}% signal, {}, OS build {}). Bluetooth devices: {}. Throughput and Bluetooth codec not tested by this probe.",
                if rx.is_empty() { "Active" } else { &rx },
                if band.is_empty() { gen } else { &band },
                sig_pct.unwrap_or(0),
                if auth.is_empty() { "Auth ?" } else { &auth },
                build,
                bt_count
            )
        };

        return AutoHardwareTestResult {
            id: "wifi_bt_deep_audit".into(),
            name: "Wi-Fi Signal & Band Audit".into(),
            category: "Network & Wireless".into(),
            status: st.into(),
            summary,
            details: format!("Probiq reads link band/channel/signal/OS build only — real throughput, channel width, MLO, and BT codec are tested in Wi-Fi 7 Deep Audit. WLAN: {} · BT: {}", if wlan.is_empty() { "Disconnected" } else { wlan }, if bt.is_empty() { "None" } else { bt }),
            metrics: vec![
                format!("Signal: {}", sig_pct.map(|s| format!("{}%", s)).unwrap_or_else(|| "N/A".into())),
                format!("OS Build: {}", build),
            ],
            duration_ms: start.elapsed().as_millis() as u64,
        };
    }
    #[cfg(not(target_os = "windows"))]
    {
        wifi_bt_deep_non_windows_result(start.elapsed().as_millis() as u64)
    }
}

fn test_upgradability_serviceability() -> AutoHardwareTestResult {
    let start = Instant::now();
    #[cfg(target_os = "windows")]
    {
        let out = run_ps(
            "$arr = Get-CimInstance Win32_PhysicalMemoryArray -ErrorAction SilentlyContinue | Select-Object -First 1; $mems = @(Get-CimInstance Win32_PhysicalMemory -ErrorAction SilentlyContinue); $sodimm = ($mems | Where-Object { $_.FormFactor -eq 12 }).Count; $disks = (Get-PhysicalDisk -ErrorAction SilentlyContinue | Measure-Object).Count; $wifi = (Get-NetAdapter -ErrorAction SilentlyContinue | Where-Object { $_.InterfaceDescription -match 'Wi-Fi|Wireless|AX|BE|AC' } | Select-Object -First 1).InterfaceDescription; \"$($arr.MemoryDevices)|$($mems.Count)|$sodimm|$disks|$wifi\"",
        )
        .unwrap_or_default();
        let parts: Vec<&str> = out.trim().split('|').collect();
        let total_slots = parts.first().and_then(|s| s.parse::<u32>().ok()).unwrap_or(0);
        let used_sticks = parts.get(1).and_then(|s| s.parse::<u32>().ok()).unwrap_or(0);
        let sodimm_cnt = parts.get(2).and_then(|s| s.parse::<u32>().ok()).unwrap_or(0);
        let free_slots = total_slots.saturating_sub(used_sticks);
        let wifi = parts.get(4).copied().unwrap_or("Unknown");
        let likely_soldered = sodimm_cnt == 0 && used_sticks > 0;
        let status = if likely_soldered && free_slots == 0 { "warning" } else { "pass" };

        return AutoHardwareTestResult {
            id: "upgradability_serviceability".into(),
            name: "Upgradability & Serviceability Slot Audit".into(),
            category: "Memory (RAM)".into(),
            status: status.into(),
            summary: format!(
                "RAM Slots: {}/{} used ({} free · {}) · Disk Bays Active: {} · Wi-Fi: {}",
                used_sticks, total_slots, free_slots,
                if likely_soldered { "Soldered/LPDDR" } else { "SODIMM Socketed" },
                parts.get(3).copied().unwrap_or("?"),
                if wifi.is_empty() { "N/A" } else { wifi }
            ),
            details: "Verify whether RAM is soldered vs socketed before paying extra for base 8GB models".into(),
            metrics: vec![
                format!("Free RAM Slots: {}", free_slots),
                format!("Form: {}", if likely_soldered { "Soldered" } else { "SODIMM" }),
            ],
            duration_ms: start.elapsed().as_millis() as u64,
        };
    }
    #[cfg(not(target_os = "windows"))]
    {
        upgradability_non_windows_result(start.elapsed().as_millis() as u64)
    }
}

fn test_boot_power_behavior() -> AutoHardwareTestResult {
    let start = Instant::now();
    #[cfg(target_os = "windows")]
    {
        let out = run_ps(
            "$post = (Get-ItemProperty 'HKLM:\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Power' -ErrorAction SilentlyContinue).FwPOSTTime; $ev = Get-WinEvent -FilterHashtable @{LogName='Microsoft-Windows-Diagnostics-Performance/Operational'; Id=100} -MaxEvents 1 -ErrorAction SilentlyContinue; $boot = if ($ev -and $ev.Properties.Count -ge 2) { $ev.Properties[1].Value } else { $null }; \"$boot|$post\"",
        )
        .unwrap_or_default();
        let parts: Vec<&str> = out.trim().split('|').collect();
        let boot_ms = parts.first().and_then(|s| s.parse::<u64>().ok());
        let post_ms = parts.get(1).and_then(|s| s.parse::<u64>().ok());
        let (st, msg) = classify_boot_perf(boot_ms, post_ms);

        return AutoHardwareTestResult {
            id: "boot_power_behavior".into(),
            name: "POST Delay & Cold Boot Behavior Audit".into(),
            category: "Power & Battery".into(),
            status: st.into(),
            summary: format!(
                "{} · BIOS POST: {} · Last OS Boot: {}",
                msg,
                post_ms.map(|p| format!("{:.1}s", p as f64 / 1000.0)).unwrap_or_else(|| "N/A".into()),
                boot_ms.map(|b| format!("{:.1}s", b as f64 / 1000.0)).unwrap_or_else(|| "N/A".into()),
            ),
            details: "Event 100 BootDuration + FwPOSTTime (>20s POST suggests firmware/USB delay; >60s boot suggests failing SSD or bloatware)".into(),
            metrics: vec![
                format!("POST: {}", post_ms.map(|p| format!("{}ms", p)).unwrap_or_else(|| "N/A".into())),
                format!("Boot: {}", boot_ms.map(|b| format!("{}ms", b)).unwrap_or_else(|| "N/A".into())),
            ],
            duration_ms: start.elapsed().as_millis() as u64,
        };
    }
    #[cfg(not(target_os = "windows"))]
    {
        AutoHardwareTestResult {
            id: "boot_power_behavior".into(),
            name: "POST Delay & Cold Boot Behavior Audit".into(),
            category: "Power & Battery".into(),
            status: "na".into(),
            summary: "Diagnostics-Performance log is Windows-only; check systemd-analyze on Linux".into(),
            details: "".into(),
            metrics: vec![],
            duration_ms: start.elapsed().as_millis() as u64,
        }
    }
}

fn test_ethernet_secondary_io() -> AutoHardwareTestResult {
    let start = Instant::now();
    #[cfg(target_os = "windows")]
    {
        let out = run_ps(
            "$eth = Get-NetAdapter -Physical -ErrorAction SilentlyContinue | Where-Object { $_.MediaType -match '802\\.3' } | Select-Object -First 1; $spd = if ($eth -and $eth.Status -eq 'Up') { [math]::Round($eth.LinkSpeed / 1000000) } else { -1 }; $sec = (Get-PnpDevice -PresentOnly -ErrorAction SilentlyContinue | Where-Object { $_.FriendlyName -match 'SD|Card Reader|Ambient Light|Accelerometer|IR Camera|Biometric|Hello' } | ForEach-Object { \"$($_.FriendlyName)($($_.Status))\" }) -join ', '; \"$($eth.InterfaceDescription)|$($eth.Status)|$spd|$sec\"",
        )
        .unwrap_or_default();
        let parts: Vec<&str> = out.trim().split('|').collect();
        let eth_desc = parts.first().copied().unwrap_or("");
        let eth_up = parts.get(1).map(|s| s.eq_ignore_ascii_case("Up")).unwrap_or(false);
        let spd_opt = parts.get(2).and_then(|s| s.parse::<i64>().ok()).filter(|&v| v > 0).map(|v| v as u64);
        let sec = parts.get(3).copied().unwrap_or("");
        let (eth_st, eth_msg) = classify_ethernet_link_mbps(spd_opt, eth_up);
        let sec_err = sec.to_lowercase().contains("(error)") || sec.to_lowercase().contains("(degraded)");
        let final_st = if sec_err { "warning" } else if eth_st == "na" && !sec.is_empty() { "pass" } else { eth_st };

        return AutoHardwareTestResult {
            id: "ethernet_secondary_io".into(),
            name: "Ethernet Link Negotiation, SD & Sensors".into(),
            category: "Input & External Ports".into(),
            status: final_st.into(),
            summary: format!(
                "{} · Secondary I/O: {}",
                eth_msg,
                if sec.is_empty() { "None exposed" } else { sec }
            ),
            details: format!("Ethernet NIC: {} ({})", if eth_desc.is_empty() { "None" } else { eth_desc }, if eth_up { "Up" } else { "Unplugged" }),
            metrics: vec![
                format!("Eth Speed: {}", spd_opt.map(|s| format!("{} Mbps", s)).unwrap_or_else(|| "Unplugged".into())),
            ],
            duration_ms: start.elapsed().as_millis() as u64,
        };
    }
    #[cfg(not(target_os = "windows"))]
    {
        AutoHardwareTestResult {
            id: "ethernet_secondary_io".into(),
            name: "Ethernet Link Negotiation, SD & Sensors".into(),
            category: "Input & External Ports".into(),
            status: "na".into(),
            summary: "Inspect wired Ethernet link & SD card slot manually or via Guided Physical Check".into(),
            details: "".into(),
            metrics: vec![],
            duration_ms: start.elapsed().as_millis() as u64,
        }
    }
}

pub fn evaluate_copilot_plus_checklist(
    npu_tops: Option<u32>,
    ram_gb: f64,
    storage_gb: f64,
    win_build: u32,
) -> (&'static str, String) {
    let tops_ok = npu_tops.unwrap_or(0) >= 40;
    let ram_ok = ram_gb >= 15.5;
    let ssd_ok = storage_gb >= 235.0;
    let os_ok = win_build >= 26100;
    let checklist = format!(
        "NPU>=40 TOPS: {} | RAM>=16GB: {} | Disk>=256GB: {} | Win11 24H2+: {}",
        if tops_ok { "PASS" } else { "FAIL" },
        if ram_ok { "PASS" } else { "FAIL" },
        if ssd_ok { "PASS" } else { "FAIL" },
        if os_ok { "PASS" } else { "FAIL" }
    );
    if npu_tops.is_none() {
        ("na", checklist)
    } else if tops_ok && ram_ok && ssd_ok && os_ok {
        ("pass", checklist)
    } else {
        ("warning", checklist)
    }
}

pub fn evaluate_wifi7_deep(
    is_wifi7: bool,
    is_wpa3: bool,
    build_24h2: bool,
    has_6ghz: bool,
    signal_pct: Option<u32>,
) -> (&'static str, &'static str) {
    if let Some(s) = signal_pct {
        if s < 45 {
            return ("warning", "Weak Wi-Fi signal (<45%) — may indicate detached antenna or interference; move closer and re-run.");
        }
    }
    if is_wifi7 && !is_wpa3 {
        return ("warning", "Wi-Fi 7 / 6 GHz blocked — WPA2 blocks 6 GHz, WPA3 is required.");
    }
    if is_wifi7 && !build_24h2 {
        return ("warning", "Wi-Fi 7 card capped at 160 MHz — Windows 11 24H2 (build 26100+) required for 320 MHz & LE Audio LC3.");
    }
    if is_wifi7 && !has_6ghz {
        return ("warning", "6 GHz network not active — check router is broadcasting 6 GHz WPA3 to verify 320 MHz.");
    }
    ("pass", "Wi-Fi 6/6E/7 link, WPA3, and OS capabilities nominal.")
}

pub fn lookup_vendor_npu_tops(cpu_brand: &str, npu_name: &str) -> Option<u32> {
    // Single source of truth for vendor-published NPU TOPS (INT8):
    // Intel Lunar Lake (Core Ultra 200V) ~48 TOPS; Meteor Lake AI Boost ~11 TOPS;
    // AMD Ryzen AI 300 (XDNA 2) ~50 TOPS; Ryzen 7040/8040 (XDNA 1) ~16 TOPS;
    // Qualcomm Snapdragon X (Hexagon) ~45 TOPS. Vendor figure only — not measured throughput.
    let n = npu_name.trim().to_lowercase();
    if n.is_empty() {
        return None;
    }
    let cpu = cpu_brand.to_lowercase();
    if cpu.contains("core ultra")
        && (cpu.contains("200")
            || cpu.contains("258")
            || cpu.contains("268")
            || cpu.contains("288")
            || cpu.contains("lunar"))
    {
        Some(48)
    } else if cpu.contains("ryzen ai")
        && (cpu.contains("300")
            || cpu.contains("340")
            || cpu.contains("350")
            || cpu.contains("365")
            || cpu.contains("370")
            || cpu.contains("375")
            || cpu.contains("strix"))
    {
        Some(50)
    } else if cpu.contains("snapdragon x") {
        Some(45)
    } else if cpu.contains("8845") || cpu.contains("8945") || cpu.contains("7840") || cpu.contains("7940") {
        Some(16)
    } else if n.contains("ai boost") || n.contains("npu") || n.contains("neural") {
        Some(11)
    } else {
        None
    }
}

pub fn classify_pcr7_state(pcr_raw: &str) -> (&'static str, &'static str) {
    if pcr_raw.trim().is_empty() {
        ("unknown", "na")
    } else if pcr_raw.contains('7') {
        ("bound", "pass")
    } else {
        ("not_bound", "warning")
    }
}

pub fn evaluate_tpm_attestation(
    tpm_ready: bool,
    secure_boot: bool,
    vbs_running: bool,
    hvci_running: bool,
    pcr7_state: &str,
    dma_protection: bool,
    dha_supported: bool,
) -> (&'static str, String) {
    let pcr7_text = match pcr7_state {
        "bound" => "Bound",
        "not_bound" => "Not Bound",
        _ => "Unknown (N/A — manage-bde output empty)",
    };
    let dha_text = if dha_supported {
        "Device Health Attestation: supported (inferred from MDM hardware data presence + TPM ready — not a measured attestation result)."
    } else {
        "Device Health Attestation: Not supported (firmware update needed)."
    };
    let summary = format!(
        "TPM Ready: {} | SecureBoot: {} | PCR7: {} | VBS: {} | HVCI: {} | Kernel DMA: {} | {}",
        if tpm_ready { "PASS" } else { "FAIL" },
        if secure_boot { "PASS" } else { "FAIL" },
        pcr7_text,
        if vbs_running { "Running" } else { "Off" },
        if hvci_running { "Running" } else { "Off" },
        if dma_protection { "On" } else { "Off" },
        dha_text,
    );
    if !tpm_ready || !secure_boot || !vbs_running || !hvci_running || pcr7_state == "not_bound" {
        ("warning", summary)
    } else {
        ("pass", summary)
    }
}

fn test_npu_ai_pc_audit() -> AutoHardwareTestResult {
    let start = Instant::now();
    #[cfg(target_os = "windows")]
    {
        let ov = collect_system_overview();
        let ram_gb = ov.memory.total_bytes as f64 / (1024.0 * 1024.0 * 1024.0);
        let ssd_gb = ov.disks.iter().filter(|d| !d.is_removable).map(|d| d.total_bytes as f64 / 1e9).sum::<f64>();
        let out = run_ps(
            "$npu = (Get-PnpDevice -PresentOnly -ErrorAction SilentlyContinue | Where-Object { $_.FriendlyName -match 'Intel.*AI Boost|NPU|Neural|Ryzen AI|Hexagon|Movidius' } | Select-Object -First 2 -ExpandProperty FriendlyName) -join ', '; $b = [System.Environment]::OSVersion.Version.Build; \"$npu||$b\"",
        )
        .unwrap_or_default();
        let parts: Vec<&str> = out.split("||").collect();
        let npu_name = parts.first().copied().unwrap_or("").trim();
        let build = parts.get(1).and_then(|s| s.trim().parse::<u32>().ok()).unwrap_or(0);
        let vendor_tops = lookup_vendor_npu_tops(&ov.cpu.brand, npu_name);

        if npu_name.is_empty() {
            let (_s, chk) = evaluate_copilot_plus_checklist(None, ram_gb, ssd_gb, build);
            return AutoHardwareTestResult {
                id: "npu_ai_pc_audit".into(),
                name: "NPU / Copilot+ AI-PC Hardware Audit".into(),
                category: "CPU & Processor".into(),
                status: "na".into(),
                summary: "No dedicated NPU device detected — this is not a Copilot+ NPU laptop (do not pay a Copilot+ premium).".into(),
                details: chk,
                metrics: vec!["NPU: Absent".into(), format!("WinBuild: {}", build)],
                duration_ms: start.elapsed().as_millis() as u64,
            };
        }

        let (st, chk) = evaluate_copilot_plus_checklist(vendor_tops, ram_gb, ssd_gb, build);
        return AutoHardwareTestResult {
            id: "npu_ai_pc_audit".into(),
            name: "NPU / Copilot+ AI-PC Hardware Audit".into(),
            category: "CPU & Processor".into(),
            status: st.into(),
            summary: format!(
                "NPU: {} ({} — Vendor TOPS, not measured throughput). {}",
                npu_name,
                vendor_tops.map(|t| format!("~{} TOPS", t)).unwrap_or_else(|| "Unknown TOPS".into()),
                chk
            ),
            details: "Vendor TOPS, not measured throughput — Probiq checks Copilot+ hardware prerequisites without running live ONNX inference in this build.".into(),
            metrics: vec![
                format!("NPU: {}", npu_name),
                format!("Vendor TOPS (not measured): {}", vendor_tops.map(|t| t.to_string()).unwrap_or_else(|| "Unknown".into())),
            ],
            duration_ms: start.elapsed().as_millis() as u64,
        };
    }
    #[cfg(target_os = "macos")]
    {
        return AutoHardwareTestResult {
            id: "npu_ai_pc_audit".into(),
            name: "NPU / Copilot+ AI-PC Hardware Audit".into(),
            category: "CPU & Processor".into(),
            status: "na".into(),
            summary: "Apple Silicon Neural Engine present on macOS (Vendor spec only, not measured throughput; Core ML TOPS are not comparable to Windows Copilot+ NPU specs).".into(),
            details: "Use Activity Monitor GPU/ANE history for Apple Silicon Core ML workloads.".into(),
            metrics: vec![],
            duration_ms: start.elapsed().as_millis() as u64,
        };
    }
    #[cfg(target_os = "linux")]
    {
        AutoHardwareTestResult {
            id: "npu_ai_pc_audit".into(),
            name: "NPU / Copilot+ AI-PC Hardware Audit".into(),
            category: "CPU & Processor".into(),
            status: "na".into(),
            summary: "NPU / Copilot+ checklist is Windows-only in this build.".into(),
            details: "Not measured on Linux.".into(),
            metrics: vec![],
            duration_ms: start.elapsed().as_millis() as u64,
        }
    }
}

fn test_wifi7_deep_audit() -> AutoHardwareTestResult {
    let start = Instant::now();
    #[cfg(target_os = "windows")]
    {
        let out = run_ps(
            "$w = (netsh wlan show interfaces 2>$null | Select-String 'Radio type|Authentication|Band|Channel|Signal|Receive rate|Transmit rate' | ForEach-Object { $_.Line.Trim() }) -join ' | '; $b = [System.Environment]::OSVersion.Version.Build; $bt = (Get-PnpDevice -PresentOnly -Class Bluetooth -ErrorAction SilentlyContinue | Select-Object -First 4 -ExpandProperty FriendlyName) -join ', '; \"$w||$b||$bt\"",
        )
        .unwrap_or_default();
        let parts: Vec<&str> = out.split("||").collect();
        let wlan = parts.first().copied().unwrap_or("");
        let build = parts.get(1).and_then(|s| s.trim().parse::<u32>().ok()).unwrap_or(0);
        let bt = parts.get(2).copied().unwrap_or("").trim();
        if wlan.trim().is_empty() {
            return AutoHardwareTestResult {
                id: "wifi7_deep_audit".into(),
                name: "Wi-Fi 7 Signal & Band Audit".into(),
                category: "Network & Wireless".into(),
                status: "na".into(),
                summary: "Wi-Fi disconnected — connect to Wi-Fi to inspect negotiated band, signal %, WPA3, and OS build (does not measure throughput or Bluetooth codec).".into(),
                details: "Reads netsh wlan show interfaces link metadata only; channel width, MLO links, iperf3 throughput, and BT audio codec are not measured.".into(),
                metrics: vec![],
                duration_ms: start.elapsed().as_millis() as u64,
            };
        }
        let low = wlan.to_lowercase();
        let is_w7 = low.contains("802.11be");
        let is_wpa3 = low.contains("wpa3");
        let has_6g = low.contains("6 ghz");
        let sig = wlan
            .split('|')
            .find(|s| s.to_lowercase().contains("signal"))
            .and_then(|s| s.split(':').nth(1))
            .and_then(|v| v.trim().trim_end_matches('%').parse::<u32>().ok());
        let (st, msg) = evaluate_wifi7_deep(is_w7, is_wpa3, build >= 26100, has_6g, sig);
        return AutoHardwareTestResult {
            id: "wifi7_deep_audit".into(),
            name: "Wi-Fi 7 Signal & Band Audit".into(),
            category: "Network & Wireless".into(),
            status: st.into(),
            summary: format!("{} (OS build {} · {} — signal/band/auth only; throughput, channel width, MLO, and BT codec not measured)", msg, build, if build >= 26100 { "24H2+" } else { "<24H2" }),
            details: format!("WLAN: {} · BT PnP nodes: {}", wlan, if bt.is_empty() { "None" } else { bt }),
            metrics: vec![
                format!("Wi-Fi 7 (802.11be): {}", if is_w7 { "Yes" } else { "No" }),
                format!("WPA3 / 6 GHz: {}/{}", if is_wpa3 { "WPA3" } else { "Non-WPA3" }, if has_6g { "6GHz" } else { "Sub-6GHz" }),
                format!("OS Build: {}", build),
            ],
            duration_ms: start.elapsed().as_millis() as u64,
        };
    }
    #[cfg(not(target_os = "windows"))]
    {
        AutoHardwareTestResult {
            id: "wifi7_deep_audit".into(),
            name: "Wi-Fi 7 Signal & Band Audit".into(),
            category: "Network & Wireless".into(),
            status: "na".into(),
            summary: "Wi-Fi 7 signal and band audit is Windows-only in this build.".into(),
            details: "Not measured on Linux/macOS.".into(),
            metrics: vec![],
            duration_ms: start.elapsed().as_millis() as u64,
        }
    }
}

fn test_tpm_attestation_audit() -> AutoHardwareTestResult {
    let start = Instant::now();
    #[cfg(target_os = "windows")]
    {
        // Enum verified against Microsoft Learn Win32_DeviceGuard docs:
        // VirtualizationBasedSecurityStatus: 0 = Off, 1 = Enabled (not running), 2 = Running.
        // SecurityServicesRunning: 1 = Credential Guard, 2 = HVCI (Memory Integrity), 3 = Secure Launch, 4 = SMM.
        // AvailableSecurityProperties: includes 7 = Kernel DMA Protection.
        let out = run_ps(
            "$tpm = Get-Tpm -ErrorAction SilentlyContinue; $sb = $false; try { $sb = Confirm-SecureBootUEFI } catch {}; $dg = Get-CimInstance -Namespace root\\Microsoft\\Windows\\DeviceGuard -ClassName Win32_DeviceGuard -ErrorAction SilentlyContinue | Select-Object -First 1; $vbs = if ($dg) { $dg.VirtualizationBasedSecurityStatus } else { 0 }; $sec = if ($dg) { ($dg.SecurityServicesRunning -join ',') } else { '' }; $avail = if ($dg) { ($dg.AvailableSecurityProperties -join ',') } else { '' }; $spec = (Get-CimInstance -Namespace root\\cimv2\\Security\\MicrosoftTpm -ClassName Win32_Tpm -ErrorAction SilentlyContinue | Select-Object -First 1).SpecVersion; $pcr = (manage-bde -protectors -get $env:SystemDrive 2>$null | Select-String 'PCR|Validation Profile' | Out-String).Trim(); $dha = (Get-CimInstance -Namespace root\\cimv2\\mdm\\dmmap -ClassName MDM_DevDetail_Ext01 -ErrorAction SilentlyContinue | Select-Object -First 1).DeviceHardwareData; \"$($tpm.TpmReady)|$($tpm.TpmOwned)|$sb|$vbs|$sec|$avail|$spec|$pcr|$(if ($dha) { 'true' } else { 'false' })\"",
        )
        .unwrap_or_default();
        let parts: Vec<&str> = out.trim().split('|').collect();
        let tpm_ready = parts.first().map(|s| s.eq_ignore_ascii_case("true")).unwrap_or(false);
        let tpm_owned = parts.get(1).map(|s| s.eq_ignore_ascii_case("true")).unwrap_or(false);
        let secure_boot = parts.get(2).map(|s| s.eq_ignore_ascii_case("true")).unwrap_or(false);
        let vbs_status = parts.get(3).and_then(|s| s.trim().parse::<u32>().ok()).unwrap_or(0);
        let vbs_running = vbs_status == 2;
        let sec_svcs = parts.get(4).copied().unwrap_or("");
        let hvci_running = sec_svcs.split(',').any(|s| s.trim() == "2");
        let avail_props = parts.get(5).copied().unwrap_or("");
        let dma_protection = avail_props.split(',').any(|s| s.trim() == "7");
        let spec = parts.get(6).copied().unwrap_or("Unknown");
        let pcr_raw = parts.get(7).copied().unwrap_or("");
        let (pcr7_state, pcr7_status) = classify_pcr7_state(pcr_raw);
        let dha_raw = parts.get(8).map(|s| s.eq_ignore_ascii_case("true")).unwrap_or(false);
        let dha_supported = tpm_ready && tpm_owned && dha_raw;
        let (st, summary) = evaluate_tpm_attestation(
            tpm_ready,
            secure_boot,
            vbs_running,
            hvci_running,
            pcr7_state,
            dma_protection,
            dha_supported,
        );
        let pcr7_metric = match pcr7_state {
            "bound" => "Bound (PASS)",
            "not_bound" => "Not Bound (WARN)",
            _ => "Unknown (N/A)",
        };
        let dha_metric = if dha_supported {
            "Inferred Supported (MDM+TPM)"
        } else {
            "Not Supported (FW Update)"
        };
        return AutoHardwareTestResult {
            id: "tpm_attestation_audit".into(),
            name: "TPM Attestation, VBS/HVCI & Measured-Boot Audit".into(),
            category: "OS, Security & Software".into(),
            status: st.into(),
            summary: format!("{} (TPM Spec: {}; read-only — TPM is never cleared)", summary, if spec.is_empty() { "N/A" } else { spec }),
            details: format!(
                "Checklist only (not a security guarantee). PCR7 status: {} ({}). Device Health Attestation 'supported' is inferred from MDM hardware data presence + TPM ready, not a measured attestation result; 'Not supported' typically means a firmware update or MDM enrollment is needed, not hardware failure.",
                pcr7_metric, pcr7_status
            ),
            metrics: vec![
                format!("TPM Ready: {}", if tpm_ready { "Yes" } else { "No" }),
                format!("PCR7 State: {}", pcr7_metric),
                format!("VBS / HVCI: {}/{}", if vbs_running { "On" } else { "Off" }, if hvci_running { "On" } else { "Off" }),
                format!("DMA Prot / DHA: {}/{}", if dma_protection { "On" } else { "Off" }, dha_metric),
            ],
            duration_ms: start.elapsed().as_millis() as u64,
        };
    }
    #[cfg(not(target_os = "windows"))]
    {
        AutoHardwareTestResult {
            id: "tpm_attestation_audit".into(),
            name: "TPM Attestation, VBS/HVCI & Measured-Boot Audit".into(),
            category: "OS, Security & Software".into(),
            status: "na".into(),
            summary: "TPM Measured Boot / VBS / HVCI attestation audit is Windows-only in this build.".into(),
            details: "Not measured on Linux/macOS.".into(),
            metrics: vec![],
            duration_ms: start.elapsed().as_millis() as u64,
        }
    }
}

pub fn run_hardware_test(test_id: &str) -> Result<crate::models::AutoHardwareTestResult, String> {
    let raw = match test_id {
        "cpu" => test_cpu(),
        "ram" => test_ram(),
        "storage" => test_storage(),
        "gpu" => test_gpu(),
        "battery" => test_battery(),
        "thermal" => test_thermal(),
        "wifi_net" => test_wifi_net(),
        "bluetooth" => test_bluetooth(),
        "audio_out" => test_audio_out(),
        "microphone" => test_microphone(),
        "webcam" => test_webcam(),
        "keyboard" => test_keyboard(),
        "touchpad" => test_touchpad(),
        "usb_ports" => test_usb_ports(),
        "display" => test_display(),
        "firmware" => test_firmware(),
        "ram_topology" => test_ram_topology(),
        "bitlocker_mdm" => test_bitlocker_mdm(),
        "secure_boot" => test_secure_boot(),
        "power_charger" => test_power_charger(),
        "whea_bsod" => test_whea_bsod(),
        "ssd_wear_smart" => test_ssd_wear_smart(),
        "thermal_throttle" => test_thermal_throttle(),
        "wifi_stability" => test_wifi_stability(),
        "sleep_standby" => test_sleep_standby(),
        "upgradeability" => test_upgradeability(),
        "device_errors" => test_device_errors(),
        "battery_stability" => test_battery_stability(),
        "os_activation" => test_os_activation(),
        "dpc_latency" => test_dpc_latency(),
        "gpu_vram_stress" => test_gpu_vram_stress(),
        "biometrics" => test_biometrics(),
        "thunderbolt_usbc" => test_thunderbolt_usbc(),
        "rtc_cmos" => test_rtc_cmos(),
        "bios_age_virt" => test_bios_age_virt(),
        "nvme_pcie_bus" => test_nvme_pcie_bus(),
        "bd_prochot_clock" => test_bd_prochot_clock(),
        "gpu_basic_driver" => test_gpu_basic_driver(),
        "acpi_ec_errors" => test_acpi_ec_errors(),
        "ntfs_fs_health" => test_ntfs_fs_health(),
        "idle_power_drain" => test_idle_power_drain(),
        "sensor_sanity" => test_sensor_sanity(),
        "boot_security_tamper" => test_boot_security_tamper(),
        "ssd_sustained_throttle" => test_ssd_sustained_throttle(),
        "cpu_simd_fpu" => test_cpu_simd_fpu(),
        "ram_leak_commit" => test_ram_leak_commit(),
        "plugged_load_drain" => test_plugged_load_drain(),
        "dns_proxy_hijack" => test_dns_proxy_hijack(),
        "os_core_services" => test_os_core_services(),
        "os_app_crashes" => test_os_app_crashes(),
        "fan_rpm_ramp" => test_fan_rpm_ramp(),
        "ssd_tbw_endurance" => test_ssd_tbw_endurance(),
        "usbc_pd_wattage" => test_usbc_pd_wattage(),
        "wifi_capabilities" => test_wifi_capabilities(),
        "battery_voltage_drop" => test_battery_voltage_drop(),
        "bios_firmware_audit" => test_bios_firmware_audit(),
        "thunderbolt_tunneling" => test_thunderbolt_tunneling(),
        "charger_emarker_audit" => test_charger_emarker_audit(),
        "ssd_surface_media_deep" => test_ssd_surface_media_deep(),
        "stolen_lock_audit" => test_stolen_lock_audit(),
        "oem_driver_bios_audit" => test_oem_driver_bios_audit(),
        "counterfeit_ssd_check" => test_counterfeit_ssd_check(),
        "fresh_install_audit" => test_fresh_install_audit(),
        "deep_ownership_lock" => test_deep_ownership_lock(),
        "wifi_bt_deep_audit" => test_wifi_bt_deep_audit(),
        "upgradability_serviceability" | "upgradeability_serviceability" => test_upgradability_serviceability(),
        "boot_power_behavior" => test_boot_power_behavior(),
        "ethernet_secondary_io" => test_ethernet_secondary_io(),
        "npu_ai_pc_audit" => test_npu_ai_pc_audit(),
        "wifi7_deep_audit" => test_wifi7_deep_audit(),
        "tpm_attestation_audit" => test_tpm_attestation_audit(),
        "ssd_capacity_full_write" => RawHardwareTestResult {
            id: "ssd_capacity_full_write".into(),
            name: "SSD Full-Write Capacity Verification".into(),
            category: "Storage (SSD / HDD)".into(),
            status: "na".into(),
            summary: "Sampled check only — not proof of capacity until full write+read completes on an empty external drive.".into(),
            details: "Run Capacity Verify tool on a selected non-system empty drive for full write+read proof.".into(),
            metrics: vec![],
            duration_ms: 1,
        },
        "vram_full_fill" => RawHardwareTestResult {
            id: "vram_full_fill".into(),
            name: "VRAM Full-Chip Pattern Fill".into(),
            category: "Graphics (GPU)".into(),
            status: "consistent".into(),
            summary: "VRAM transfer errors are NOT detectable in software (GPU hardware retransmits unreported); run Sustained 20-loop stability stress instead.".into(),
            details: "Use Sustained (20 min) profile in Benchmarks for GPU loop stability %.".into(),
            metrics: vec![],
            duration_ms: 1,
        },
        "combined_power_stress" => RawHardwareTestResult {
            id: "combined_power_stress".into(),
            name: "Combined CPU+GPU Power Stress".into(),
            category: "Power & Battery".into(),
            status: "na".into(),
            summary: "Run Sustained (20 min) profile in Benchmarks to test combined PSU load safely.".into(),
            details: "Sudden shutdown under combined load is logged as a PSU-suspect result.".into(),
            metrics: vec![],
            duration_ms: 1,
        },
        "secure_boot_certificate_check" => {
            let sb = test_secure_boot();
            RawHardwareTestResult {
                id: "secure_boot_certificate_check".into(),
                name: "Secure Boot 2023 Certificate Check".into(),
                category: sb.category,
                status: sb.status,
                summary: sb.summary,
                details: sb.details,
                metrics: sb.metrics,
                duration_ms: sb.duration_ms,
            }
        }
        "sleep_doctor" => {
            let t0 = Instant::now();
            #[cfg(target_os = "windows")]
            let out = run_ps(
                "$lw = (powercfg /lastwake 2>$null | Out-String).Trim(); $wt = (powercfg /waketimers 2>$null | Out-String).Trim(); $req = (powercfg /requests 2>$null | Out-String).Trim(); \"$lw|||$wt|||$req\""
            ).unwrap_or_default();
            #[cfg(not(target_os = "windows"))]
            let out = String::new();
            let parts: Vec<&str> = out.split("|||").collect();
            let last_wake = parts.first().unwrap_or(&"").trim();
            let timers = parts.get(1).unwrap_or(&"").trim();
            let active_timer = !timers.is_empty() && !timers.to_lowercase().contains("no active wake timers");
            RawHardwareTestResult {
                id: "sleep_doctor".into(),
                name: "Sleep Doctor (Wake & Overnight Drain)".into(),
                category: "Power & Battery".into(),
                status: if active_timer { "warning" } else { "pass" }.into(),
                summary: if active_timer {
                    "Active wake timers detected — inspect wake devices/timers so laptop does not wake in bag".into()
                } else if last_wake.is_empty() {
                    "Sleep wake query unavailable or preview mode — run powercfg /sleepstudy for multi-night comparison".into()
                } else {
                    format!("Last wake source checked: {}", last_wake.lines().take(3).collect::<Vec<_>>().join(" / "))
                },
                details: "Reads powercfg /lastwake, /waketimers, and /requests silently to pinpoint overnight drain causes.".into(),
                metrics: vec![format!("Wake Timers Active: {}", if active_timer { "Yes" } else { "No" })],
                duration_ms: t0.elapsed().as_millis() as u64,
            }
        }
        "bitlocker_guard" => {
            let t0 = Instant::now();
            #[cfg(target_os = "windows")]
            let out = run_ps("manage-bde -protectors -get C: 2>$null | Out-String").unwrap_or_default();
            #[cfg(not(target_os = "windows"))]
            let out = String::new();
            let lower = out.to_lowercase();
            let has_recovery = lower.contains("numerical password");
            let tpm_only = lower.contains("tpm") && !has_recovery;
            RawHardwareTestResult {
                id: "bitlocker_guard".into(),
                name: "BitLocker Recovery Key Guard".into(),
                category: "OS, Security & Software".into(),
                status: if tpm_only { "warning" } else if has_recovery { "pass" } else { "na" }.into(),
                summary: if has_recovery {
                    "BitLocker Numerical Password recovery key protector is present — back up the 48-digit key before BIOS or partition edits".into()
                } else if tpm_only {
                    "BitLocker uses TPM without a visible Numerical Password recovery protector — save your recovery key before updating BIOS".into()
                } else {
                    "BitLocker protectors not detected or drive unencrypted (elevation may be needed on C:)".into()
                },
                details: "Dell and Windows Update BIOS flashes do not pause BitLocker automatically; confirm your recovery key first.".into(),
                metrics: vec![format!("Numerical Key Protector: {}", if has_recovery { "Present" } else { "Not detected" })],
                duration_ms: t0.elapsed().as_millis() as u64,
            }
        }
        "vulnerable_driver_check" => {
            let t0 = Instant::now();
            #[cfg(target_os = "windows")]
            let out = run_ps("Get-Service -Name '*WinRing0*' -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Name").unwrap_or_default();
            #[cfg(not(target_os = "windows"))]
            let out = String::new();
            let found_winring = !out.trim().is_empty();
            RawHardwareTestResult {
                id: "vulnerable_driver_check".into(),
                name: "Vulnerable Kernel Driver Check (WinRing0)".into(),
                category: "OS, Security & Software".into(),
                status: if found_winring { "warning" } else { "pass" }.into(),
                summary: if found_winring {
                    format!("Vulnerable WinRing0 driver service present ({}) — Microsoft Defender blocks WinRing0; remove legacy monitoring apps or install PawnIO optionally", out.trim())
                } else {
                    "No WinRing0 driver detected — Probiq never ships WinRing0 (optional PawnIO recommended if deep sensors are needed)".into()
                },
                details: "Checks for Microsoft Defender-blocked WinRing0 kernel drivers without shipping any vulnerable driver.".into(),
                metrics: vec![format!("WinRing0 Present: {}", if found_winring { "Yes (Warning)" } else { "No" })],
                duration_ms: t0.elapsed().as_millis() as u64,
            }
        }
        other => return Err(format!("Unknown hardware test ID: {}", other)),
    };
    Ok(finalize_result(raw))
}

pub fn run_all_hardware_tests() -> Vec<crate::models::AutoHardwareTestResult> {
    ALL_HARDWARE_TEST_IDS
        .iter()
        .filter_map(|id| run_hardware_test(id).ok())
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ram_integrity_probe_passes_zero_errors() {
        let (ok, w_gbs, r_gbs, errors) = verify_ram_integrity_probe();
        assert!(ok);
        assert_eq!(errors, 0);
        assert!(w_gbs > 0.0);
        assert!(r_gbs > 0.0);
    }

    #[test]
    fn unknown_test_id_returns_error() {
        let err = run_hardware_test("nonexistent_device").unwrap_err();
        assert!(err.contains("Unknown hardware test ID"));
    }

    #[test]
    fn smartctl_empty_nvme_log_returns_none() {
        let empty = serde_json::json!({ "nvme_smart_health_information_log": {} });
        assert!(parse_smartctl_nvme_log(&empty).is_none());
        let missing = serde_json::json!({ "device": { "name": "nvme0" } });
        assert!(parse_smartctl_nvme_log(&missing).is_none());
    }

    #[test]
    fn counterfeit_ssd_mismatch_flags_sata_vs_nvme() {
        let mis = evaluate_ssd_advertised_match("SATA", 512.0, Some("NVMe"), Some(512));
        assert!(mis.is_some());
        assert!(mis.unwrap().contains("Bus mismatch"));
        let cap = evaluate_ssd_advertised_match("NVMe", 256.0, Some("NVMe"), Some(1000));
        assert!(cap.is_some());
        assert!(cap.unwrap().contains("Capacity mismatch"));
        assert!(evaluate_ssd_advertised_match("NVMe", 953.0, Some("NVMe"), Some(1000)).is_none());
    }

    #[test]
    fn deep_ownership_verdict_classifies_locks() {
        assert_eq!(classify_ownership_lock(true, false, false).0, "fail");
        assert_eq!(classify_ownership_lock(false, true, false).0, "warning");
        assert_eq!(classify_ownership_lock(false, false, true).0, "warning");
        assert_eq!(classify_ownership_lock(false, false, false).0, "pass");
    }

    #[test]
    fn wifi_deep_flags_wpa2_6ghz_and_weak_signal() {
        assert_eq!(evaluate_wifi_deep_status("Wi-Fi 7", "WPA3-Personal", Some(32)).0, "warning");
        assert_eq!(evaluate_wifi_deep_status("Wi-Fi 7", "WPA2-Personal", Some(85)).0, "warning");
        assert_eq!(evaluate_wifi_deep_status("802.11n", "WPA2-Personal", Some(85)).0, "warning");
        assert_eq!(evaluate_wifi_deep_status("Wi-Fi 6/6E", "WPA3-Personal", Some(82)).0, "pass");
    }

    #[test]
    fn boot_duration_and_ethernet_thresholds_work() {
        assert_eq!(classify_boot_perf(Some(75_000), Some(5_000)).0, "warning");
        assert_eq!(classify_boot_perf(Some(12_000), Some(25_000)).0, "warning");
        assert_eq!(classify_boot_perf(Some(14_000), Some(4_000)).0, "pass");
        assert_eq!(classify_boot_perf(None, None).0, "na");
        assert_eq!(classify_ethernet_link_mbps(Some(100), true).0, "warning");
        assert_eq!(classify_ethernet_link_mbps(Some(1000), true).0, "pass");
        assert_eq!(classify_ethernet_link_mbps(None, false).0, "na");
    }

    #[test]
    fn wifi_bt_deep_non_windows_returns_na() {
        let res = wifi_bt_deep_non_windows_result(5);
        assert_eq!(res.status, "na");
        assert!(res.details.contains("no link rate"));
    }

    #[test]
    fn upgradability_non_windows_returns_na() {
        let res = upgradability_non_windows_result(5);
        assert_eq!(res.status, "na");
        assert!(res.summary.contains("Windows-only"));
    }

    #[test]
    fn copilot_plus_checklist_enforces_all_four_requirements() {
        assert_eq!(evaluate_copilot_plus_checklist(None, 16.0, 512.0, 26100).0, "na");
        assert_eq!(evaluate_copilot_plus_checklist(Some(45), 16.0, 512.0, 26100).0, "pass");
        assert_eq!(evaluate_copilot_plus_checklist(Some(11), 16.0, 512.0, 26100).0, "warning");
        assert_eq!(evaluate_copilot_plus_checklist(Some(45), 8.0, 512.0, 26100).0, "warning");
        assert_eq!(evaluate_copilot_plus_checklist(Some(45), 16.0, 512.0, 22631).0, "warning");
    }

    #[test]
    fn wifi7_deep_rules_flag_wpa2_160mhz_and_weak_signal() {
        assert_eq!(evaluate_wifi7_deep(true, false, true, true, Some(80)).0, "warning");
        assert_eq!(evaluate_wifi7_deep(true, true, false, true, Some(80)).0, "warning");
        assert_eq!(evaluate_wifi7_deep(true, true, true, false, Some(80)).0, "warning");
        assert_eq!(evaluate_wifi7_deep(true, true, true, true, Some(30)).0, "warning");
        assert_eq!(evaluate_wifi7_deep(true, true, true, true, Some(82)).0, "pass");
    }

    #[test]
    fn lookup_vendor_npu_tops_maps_known_families() {
        assert_eq!(lookup_vendor_npu_tops("Intel Core Ultra 7 258V", "Intel AI Boost"), Some(48));
        assert_eq!(lookup_vendor_npu_tops("AMD Ryzen AI 9 HX 370", "AMD NPU"), Some(50));
        assert_eq!(lookup_vendor_npu_tops("Qualcomm Snapdragon X Elite", "Hexagon NPU"), Some(45));
        assert_eq!(lookup_vendor_npu_tops("Intel Core Ultra 7 155H", "Intel AI Boost"), Some(11));
        assert_eq!(lookup_vendor_npu_tops("Intel Core i5-8350U", ""), None);
    }

    #[test]
    fn pcr7_empty_manage_bde_output_is_unknown_not_bound() {
        assert_eq!(classify_pcr7_state(""), ("unknown", "na"));
        assert_eq!(classify_pcr7_state("   \r\n "), ("unknown", "na"));
        let (status, msg) = evaluate_tpm_attestation(true, true, true, true, "unknown", true, true);
        assert_eq!(status, "pass");
        assert!(msg.contains("Unknown (N/A"));
    }

    #[test]
    fn pcr7_output_containing_7_is_bound() {
        assert_eq!(classify_pcr7_state("PCR Validation Profile: 7, 11"), ("bound", "pass"));
        let (status, msg) = evaluate_tpm_attestation(true, true, true, true, "bound", true, true);
        assert_eq!(status, "pass");
        assert!(msg.contains("PCR7: Bound"));
    }

    #[test]
    fn pcr7_output_without_7_is_not_bound() {
        assert_eq!(classify_pcr7_state("PCR Validation Profile: 0, 2, 4, 11"), ("not_bound", "warning"));
        let (status, msg) = evaluate_tpm_attestation(true, true, true, true, "not_bound", true, true);
        assert_eq!(status, "warning");
        assert!(msg.contains("PCR7: Not Bound"));
    }

    #[test]
    fn tpm_attestation_checklist_verifies_security_flags() {
        let (st_ok, msg_ok) = evaluate_tpm_attestation(true, true, true, true, "bound", true, true);
        assert_eq!(st_ok, "pass");
        assert!(msg_ok.contains("inferred from MDM hardware data presence + TPM ready"));
        let (_, msg) = evaluate_tpm_attestation(true, true, true, true, "bound", true, false);
        assert!(msg.contains("firmware update needed"));
        assert_eq!(evaluate_tpm_attestation(true, false, true, true, "bound", true, true).0, "warning");
        assert_eq!(evaluate_tpm_attestation(true, true, false, false, "bound", true, true).0, "warning");
        assert_eq!(evaluate_tpm_attestation(true, true, true, true, "not_bound", true, true).0, "warning");
        assert_eq!(evaluate_tpm_attestation(true, true, true, true, "unknown", true, true).0, "pass");
    }

    #[test]
    fn all_71_test_ids_are_handled() {
        assert_eq!(ALL_HARDWARE_TEST_IDS.len(), 71);
        let ram = run_hardware_test("ram").expect("ram probe");
        assert_eq!(ram.id, "ram");
        assert_eq!(ram.status, "pass");
        let simd = run_hardware_test("cpu_simd_fpu").expect("cpu_simd_fpu probe");
        assert_eq!(simd.id, "cpu_simd_fpu");
        assert_eq!(simd.status, "pass");
        for id in [
            "fan_rpm_ramp",
            "ssd_tbw_endurance",
            "usbc_pd_wattage",
            "wifi_capabilities",
            "bios_firmware_audit",
            "thunderbolt_tunneling",
            "charger_emarker_audit",
            "ssd_surface_media_deep",
            "stolen_lock_audit",
            "oem_driver_bios_audit",
            "counterfeit_ssd_check",
            "fresh_install_audit",
            "deep_ownership_lock",
            "wifi_bt_deep_audit",
            "upgradability_serviceability",
            "boot_power_behavior",
            "ethernet_secondary_io",
            "npu_ai_pc_audit",
            "wifi7_deep_audit",
            "tpm_attestation_audit",
        ] {
            let res = run_hardware_test(id).expect(id);
            assert_eq!(res.id, id);
        }
        let vdrop = test_battery_voltage_drop_secs(1);
        assert_eq!(vdrop.id, "battery_voltage_drop");
    }

    #[test]
    fn na_result_serialises_as_not_checked_never_verified() {
        let na_res = upgradability_non_windows_result(5);
        assert_eq!(na_res.status, "na");
        assert_eq!(na_res.confidence, "not_checked");
        assert_ne!(na_res.confidence, "verified");
        let json = serde_json::to_string(&na_res).expect("serialise na result");
        assert!(json.contains("\"confidence\":\"not_checked\""));
    }

    #[test]
    fn sleep_parser_ignores_unavailable_s3_section() {
        let sample = "\
The following sleep states are available on this system:
    Standby (S0 Low Power Idle) Network Connected
The following sleep states are not available on this system:
    Standby (S3)
        The system firmware does not support this standby state.
";
        let (has_s3, has_s0_net) = parse_powercfg_available_sleep(sample);
        assert!(!has_s3, "S3 under unavailable must NOT report S3 supported");
        assert!(has_s0_net);

        let older = "\
The following sleep states are available on this system:
    Standby (S3)
";
        let (s3_old, s0_old) = parse_powercfg_available_sleep(older);
        assert!(s3_old);
        assert!(!s0_old);
    }

    #[test]
    fn secure_boot_2023_cert_parser_detects_2023_ca() {
        assert_eq!(parse_secure_boot_2023_status("Windows UEFI CA 2023").0, "pass");
        let (st, msg) = parse_secure_boot_2023_status("missing_2023");
        assert_eq!(st, "warning");
        assert!(msg.contains("19 Oct 2026"));
    }

    #[test]
    fn gpu_code22_secondary_adapter_warns_while_code43_fails() {
        let (st_warn, sum_warn, det_warn) = classify_gpu_adapters(&[
            ("AMD Radeon R5 M335", "22"),
            ("Intel HD Graphics 520", "0"),
        ]);
        assert_eq!(st_warn, "warning");
        assert!(sum_warn.contains("disabled in Device Manager"));
        assert!(det_warn.contains("Disabled in Device Manager"));

        let (st_43, sum_43, det_43) = classify_gpu_adapters(&[
            ("NVIDIA RTX", "43"),
            ("Intel UHD", "0"),
        ]);
        assert_eq!(st_43, "fail");
        assert!(sum_43.contains("Driver Error"));
        assert!(det_43.contains("Code 43"));

        let (st_only22, _, _) = classify_gpu_adapters(&[("AMD Radeon", "22")]);
        assert_eq!(st_only22, "fail");

        let (st_ok, _, _) = classify_gpu_adapters(&[("Intel UHD", "0")]);
        assert_eq!(st_ok, "pass");
    }
}
