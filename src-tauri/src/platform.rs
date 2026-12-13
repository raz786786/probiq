use crate::models::{
    BatteryHealth, ConnectivityProbeResult, CoreTempReading, CoreTempSpread, CpuInfo, DiskInfo,
    GpuInfo, LiveTelemetry, MemoryInfo, NetworkIfaceInfo, SensorInfo, StorageProbeResult,
    SystemIdentity, SystemOverview, ThermalBurstResult,
};
use chrono::Utc;
use rayon::prelude::*;
use std::fs::{self, File};
use std::io::{Read, Write};
use std::net::{SocketAddr, TcpStream};
use std::path::PathBuf;
use std::process::Command;
use std::time::{Duration, Instant};
use sysinfo::{Components, Disks, Networks, System};

pub fn compute_battery_health_percent(design_wh: f32, full_wh: f32) -> (f32, f32) {
    if design_wh <= 0.0 || full_wh <= 0.0 {
        return (100.0, 0.0);
    }
    let health = ((full_wh / design_wh) * 100.0).clamp(0.0, 100.0);
    let wear = (100.0 - health).clamp(0.0, 100.0);
    ((health * 10.0).round() / 10.0, (wear * 10.0).round() / 10.0)
}

fn collect_disks() -> Vec<DiskInfo> {
    let disks = Disks::new_with_refreshed_list();
    disks
        .list()
        .iter()
        .map(|d| {
            let total = d.total_space();
            let avail = d.available_space();
            let used = total.saturating_sub(avail);
            let used_percent = if total > 0 {
                (used as f32 / total as f32) * 100.0
            } else {
                0.0
            };
            DiskInfo {
                name: d.name().to_string_lossy().to_string(),
                mount_point: d.mount_point().to_string_lossy().to_string(),
                file_system: d.file_system().to_string_lossy().to_string(),
                kind: format!("{:?}", d.kind()),
                total_bytes: total,
                available_bytes: avail,
                used_percent: (used_percent * 10.0).round() / 10.0,
                is_removable: d.is_removable(),
            }
        })
        .collect()
}

fn collect_networks() -> Vec<NetworkIfaceInfo> {
    let networks = Networks::new_with_refreshed_list();
    networks
        .iter()
        .map(|(name, data)| NetworkIfaceInfo {
            name: name.to_string(),
            mac_address: data.mac_address().to_string(),
            received_bytes: data.total_received(),
            transmitted_bytes: data.total_transmitted(),
        })
        .collect()
}

fn collect_sensors() -> Vec<SensorInfo> {
    let components = Components::new_with_refreshed_list();
    components
        .iter()
        .map(|c| SensorInfo {
            label: c.label().to_string(),
            temperature_c: c.temperature(),
            critical_c: c.critical(),
        })
        .collect()
}

fn detect_gpus() -> Vec<GpuInfo> {
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        if let Ok(output) = Command::new("powershell")
            .args([
                "-NoProfile",
                "-WindowStyle",
                "Hidden",
                "-Command",
                "Get-CimInstance Win32_VideoController | ForEach-Object { \"$($_.Name)|$($_.AdapterCompatibility)|$($_.DriverVersion)\" }",
            ])
            .creation_flags(0x08000000)
            .output()
        {
            if output.status.success() {
                let text = String::from_utf8_lossy(&output.stdout);
                let gpus: Vec<GpuInfo> = text
                    .lines()
                    .filter(|l| !l.trim().is_empty())
                    .map(|line| {
                        let parts: Vec<&str> = line.split('|').collect();
                        GpuInfo {
                            name: parts.first().unwrap_or(&"Unknown GPU").trim().to_string(),
                            vendor: parts.get(1).unwrap_or(&"Graphics Adapter").trim().to_string(),
                            details: parts
                                .get(2)
                                .filter(|d| !d.trim().is_empty())
                                .map(|d| format!("Driver {}", d.trim()))
                                .unwrap_or_else(|| "Active Display Adapter".to_string()),
                        }
                    })
                    .collect();
                if !gpus.is_empty() {
                    return gpus;
                }
            }
        }
    }

    #[cfg(target_os = "linux")]
    {
        if let Ok(output) = Command::new("sh")
            .args(["-c", "lspci | grep -iE 'vga|3d|display'"])
            .output()
        {
            if output.status.success() {
                let text = String::from_utf8_lossy(&output.stdout);
                let gpus: Vec<GpuInfo> = text
                    .lines()
                    .filter(|l| !l.trim().is_empty())
                    .map(|line| GpuInfo {
                        name: line
                            .split(':')
                            .skip(2)
                            .collect::<Vec<_>>()
                            .join(":")
                            .trim()
                            .to_string(),
                        vendor: "PCI Display Adapter".to_string(),
                        details: line.trim().to_string(),
                    })
                    .collect();
                if !gpus.is_empty() {
                    return gpus;
                }
            }
        }
    }

    #[cfg(target_os = "macos")]
    {
        if let Ok(output) = Command::new("system_profiler")
            .args(["SPDisplaysDataType"])
            .output()
        {
            if output.status.success() {
                let text = String::from_utf8_lossy(&output.stdout);
                let mut gpus = Vec::new();
                for line in text.lines() {
                    let trimmed = line.trim();
                    if trimmed.starts_with("Chipset Model:") {
                        let name = trimmed.trim_start_matches("Chipset Model:").trim().to_string();
                        gpus.push(GpuInfo {
                            name,
                            vendor: "Apple / PCI Graphics".to_string(),
                            details: "Metal-capable Display".to_string(),
                        });
                    }
                }
                if !gpus.is_empty() {
                    return gpus;
                }
            }
        }
    }

    vec![GpuInfo {
        name: "Integrated / OS Display Adapter".to_string(),
        vendor: std::env::consts::OS.to_string(),
        details: "Hardware GPU telemetry requires vendor driver extension".to_string(),
    }]
}

fn detect_system_model() -> (String, String) {
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        if let Ok(output) = Command::new("powershell")
            .args([
                "-NoProfile",
                "-WindowStyle",
                "Hidden",
                "-Command",
                "$cs = Get-CimInstance Win32_ComputerSystem; \"$($cs.Manufacturer)|$($cs.Model)\"",
            ])
            .creation_flags(0x08000000)
            .output()
        {
            if output.status.success() {
                let text = String::from_utf8_lossy(&output.stdout);
                let parts: Vec<&str> = text.trim().split('|').collect();
                let mfg = parts.first().unwrap_or(&"Unknown").trim().to_string();
                let model = parts.get(1).unwrap_or(&"PC / Laptop").trim().to_string();
                if !mfg.is_empty() || !model.is_empty() {
                    return (mfg, model);
                }
            }
        }
    }

    #[cfg(target_os = "linux")]
    {
        let mfg = fs::read_to_string("/sys/devices/virtual/dmi/id/sys_vendor")
            .unwrap_or_else(|_| "Linux System".to_string())
            .trim()
            .to_string();
        let model = fs::read_to_string("/sys/devices/virtual/dmi/id/product_name")
            .unwrap_or_else(|_| "PC / Laptop".to_string())
            .trim()
            .to_string();
        return (mfg, model);
    }

    #[cfg(target_os = "macos")]
    {
        if let Ok(output) = Command::new("sysctl")
            .args(["-n", "hw.model"])
            .output()
        {
            if output.status.success() {
                let model = String::from_utf8_lossy(&output.stdout).trim().to_string();
                return ("Apple Inc.".to_string(), model);
            }
        }
    }

    ("Generic".to_string(), "Workstation / Laptop".to_string())
}

pub fn collect_battery_health() -> BatteryHealth {
    let manager = match starship_battery::Manager::new() {
        Ok(m) => m,
        Err(e) => {
            return BatteryHealth {
                present: false,
                status: "na".to_string(),
                state: "Unavailable".to_string(),
                charge_percent: None,
                health_percent: None,
                wear_percent: None,
                design_capacity_wh: None,
                full_charge_capacity_wh: None,
                cycle_count: None,
                voltage_v: None,
                energy_rate_w: None,
                temperature_c: None,
                vendor: None,
                model: None,
                technology: None,
                ac_plugged: true,
                summary: format!("Battery controller unavailable: {}", e),
            };
        }
    };

    let batteries = match manager.batteries() {
        Ok(b) => b,
        Err(e) => {
            return BatteryHealth {
                present: false,
                status: "na".to_string(),
                state: "Unavailable".to_string(),
                charge_percent: None,
                health_percent: None,
                wear_percent: None,
                design_capacity_wh: None,
                full_charge_capacity_wh: None,
                cycle_count: None,
                voltage_v: None,
                energy_rate_w: None,
                temperature_c: None,
                vendor: None,
                model: None,
                technology: None,
                ac_plugged: true,
                summary: format!("Failed to enumerate batteries: {}", e),
            };
        }
    };

    for bat_res in batteries {
        if let Ok(bat) = bat_res {
            let state_enum = bat.state();
            let state_str = format!("{:?}", state_enum);
            let ac_plugged = matches!(
                state_enum,
                starship_battery::State::Charging | starship_battery::State::Full
            );

            let charge_pct = (bat.state_of_charge().value * 100.0).clamp(0.0, 100.0);
            let design_wh = bat.energy_full_design().value / 3600.0;
            let full_wh = bat.energy_full().value / 3600.0;
            let (health_pct, wear_pct) = compute_battery_health_percent(design_wh, full_wh);

            let status = if health_pct >= 80.0 {
                "pass"
            } else if health_pct >= 70.0 {
                "warning"
            } else {
                "fail"
            };

            let temp_c = bat
                .temperature()
                .map(|t| (t.value - 273.15).max(-50.0))
                .map(|c| (c * 10.0).round() / 10.0);

            let summary = format!(
                "Battery Health {:.1}% (Wear {:.1}%) · Charge {:.0}% · State: {}",
                health_pct, wear_pct, charge_pct, state_str
            );

            return BatteryHealth {
                present: true,
                status: status.to_string(),
                state: state_str,
                charge_percent: Some((charge_pct * 10.0).round() / 10.0),
                health_percent: Some(health_pct),
                wear_percent: Some(wear_pct),
                design_capacity_wh: Some((design_wh * 100.0).round() / 100.0),
                full_charge_capacity_wh: Some((full_wh * 100.0).round() / 100.0),
                cycle_count: bat.cycle_count(),
                voltage_v: Some((bat.voltage().value * 100.0).round() / 100.0),
                energy_rate_w: Some((bat.energy_rate().value * 100.0).round() / 100.0),
                temperature_c: temp_c,
                vendor: bat.vendor().map(|s| s.to_string()),
                model: bat.model().map(|s| s.to_string()),
                technology: Some(format!("{:?}", bat.technology())),
                ac_plugged,
                summary,
            };
        }
    }

    BatteryHealth {
        present: false,
        status: "na".to_string(),
        state: "Desktop / No Battery".to_string(),
        charge_percent: None,
        health_percent: None,
        wear_percent: None,
        design_capacity_wh: None,
        full_charge_capacity_wh: None,
        cycle_count: None,
        voltage_v: None,
        energy_rate_w: None,
        temperature_c: None,
        vendor: None,
        model: None,
        technology: None,
        ac_plugged: true,
        summary: "No battery detected (Desktop or AC-only power configuration).".to_string(),
    }
}

pub fn collect_system_overview() -> SystemOverview {
    let mut sys = System::new_all();
    sys.refresh_cpu_all();
    std::thread::sleep(Duration::from_millis(180));
    sys.refresh_cpu_all();
    sys.refresh_memory();

    let cpus = sys.cpus();
    let brand = cpus
        .first()
        .map(|c| c.brand().trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "Unknown Processor".to_string());
    let vendor = cpus
        .first()
        .map(|c| c.vendor_id().trim().to_string())
        .unwrap_or_else(|| "Unknown".to_string());
    let freq = cpus.first().map(|c| c.frequency()).unwrap_or(0);
    let per_core: Vec<f32> = cpus.iter().map(|c| c.cpu_usage()).collect();

    let total_mem = sys.total_memory();
    let used_mem = sys.used_memory();
    let mem_pct = if total_mem > 0 {
        (used_mem as f32 / total_mem as f32) * 100.0
    } else {
        0.0
    };

    SystemOverview {
        os_name: System::name().unwrap_or_else(|| std::env::consts::OS.to_string()),
        os_version: System::os_version().unwrap_or_else(|| "Unknown".to_string()),
        kernel_version: System::kernel_version().unwrap_or_else(|| "Unknown".to_string()),
        host_name: System::host_name().unwrap_or_else(|| "localhost".to_string()),
        uptime_seconds: System::uptime(),
        cpu: CpuInfo {
            brand,
            vendor,
            physical_cores: sys.physical_core_count().unwrap_or(cpus.len()),
            logical_cores: cpus.len(),
            frequency_mhz: freq,
            arch: std::env::consts::ARCH.to_string(),
            global_usage_percent: (sys.global_cpu_usage() * 10.0).round() / 10.0,
            per_core_usage: per_core,
        },
        memory: MemoryInfo {
            total_bytes: total_mem,
            used_bytes: used_mem,
            available_bytes: sys.available_memory(),
            swap_total_bytes: sys.total_swap(),
            swap_used_bytes: sys.used_swap(),
            usage_percent: (mem_pct * 10.0).round() / 10.0,
        },
        disks: collect_disks(),
        gpus: detect_gpus(),
        networks: collect_networks(),
        sensors: collect_sensors(),
        battery: collect_battery_health(),
    }
}

pub fn collect_live_telemetry() -> LiveTelemetry {
    let mut sys = System::new();
    sys.refresh_cpu_all();
    std::thread::sleep(Duration::from_millis(120));
    sys.refresh_cpu_all();
    sys.refresh_memory();

    let cpus = sys.cpus();
    let per_core: Vec<f32> = cpus.iter().map(|c| c.cpu_usage()).collect();
    let freq = cpus.first().map(|c| c.frequency()).unwrap_or(0);

    let total_mem = sys.total_memory();
    let used_mem = sys.used_memory();
    let mem_pct = if total_mem > 0 {
        (used_mem as f32 / total_mem as f32) * 100.0
    } else {
        0.0
    };

    let swap_total = sys.total_swap();
    let swap_used = sys.used_swap();
    let swap_pct = if swap_total > 0 {
        (swap_used as f32 / swap_total as f32) * 100.0
    } else {
        0.0
    };

    let sensors = collect_sensors();
    let max_temp_c = sensors
        .iter()
        .filter_map(|s| s.temperature_c)
        .filter(|t| *t > 0.0 && *t < 130.0)
        .reduce(f32::max);

    let networks = collect_networks();
    let (rx, tx) = networks.iter().fold((0u64, 0u64), |acc, n| {
        (
            acc.0.saturating_add(n.received_bytes),
            acc.1.saturating_add(n.transmitted_bytes),
        )
    });

    let bat = collect_battery_health();

    LiveTelemetry {
        timestamp_ms: Utc::now().timestamp_millis(),
        cpu_usage_percent: (sys.global_cpu_usage() * 10.0).round() / 10.0,
        per_core_usage: per_core,
        cpu_freq_mhz: freq,
        memory_usage_percent: (mem_pct * 10.0).round() / 10.0,
        memory_used_bytes: used_mem,
        swap_usage_percent: (swap_pct * 10.0).round() / 10.0,
        max_temp_c,
        net_rx_bytes: rx,
        net_tx_bytes: tx,
        battery_percent: bat.charge_percent,
        ac_plugged: if bat.present {
            Some(bat.ac_plugged)
        } else {
            None
        },
    }
}

pub fn run_storage_quick_probe() -> StorageProbeResult {
    let disks = collect_disks();
    let mut low_space_mounts = Vec::new();
    let mut critical_space = false;

    for d in &disks {
        if d.total_bytes == 0 {
            continue;
        }
        let free_pct = 100.0 - d.used_percent;
        if free_pct < 5.0 {
            critical_space = true;
            low_space_mounts.push(format!("{} ({:.1}% free - critical)", d.mount_point, free_pct));
        } else if free_pct < 10.0 {
            low_space_mounts.push(format!("{} ({:.1}% free - low)", d.mount_point, free_pct));
        }
    }

    let test_size_mb: usize = 16;
    let total_bytes = test_size_mb * 1024 * 1024;
    let temp_path: PathBuf = std::env::temp_dir().join(format!(
        "probiq_disk_probe_{}.tmp",
        Utc::now().timestamp_nanos_opt().unwrap_or(0)
    ));

    let payload: Vec<u8> = (0..total_bytes)
        .map(|i| ((i.wrapping_mul(31) ^ (i >> 5)) & 0xFF) as u8)
        .collect();

    let mut write_mb_s = 0.0;
    let mut read_mb_s = 0.0;
    let mut integrity_verified = false;

    let probe_res: std::io::Result<()> = (|| {
        let w_start = Instant::now();
        {
            let mut file = File::create(&temp_path)?;
            file.write_all(&payload)?;
            file.sync_all()?;
        }
        let w_secs = w_start.elapsed().as_secs_f64().max(0.001);
        write_mb_s = (test_size_mb as f64) / w_secs;

        let r_start = Instant::now();
        let mut buf = Vec::with_capacity(total_bytes);
        {
            let mut file = File::open(&temp_path)?;
            file.read_to_end(&mut buf)?;
        }
        let r_secs = r_start.elapsed().as_secs_f64().max(0.001);
        read_mb_s = (test_size_mb as f64) / r_secs;

        integrity_verified = buf == payload;
        Ok(())
    })();

    let _ = fs::remove_file(&temp_path);

    if let Err(e) = probe_res {
        return StorageProbeResult {
            status: "fail".to_string(),
            write_mb_s: 0.0,
            read_mb_s: 0.0,
            integrity_verified: false,
            test_size_mb,
            low_space_mounts,
            disks,
            summary: format!("Storage read/write verification failed: {}", e),
        };
    }

    let status = if !integrity_verified || critical_space {
        "fail"
    } else if !low_space_mounts.is_empty() {
        "warning"
    } else {
        "pass"
    };

    let summary = format!(
        "Write {:.0} MB/s · Read {:.0} MB/s · {} MB Integrity: {}",
        write_mb_s,
        read_mb_s,
        test_size_mb,
        if integrity_verified { "Verified" } else { "Mismatch" }
    );

    StorageProbeResult {
        status: status.to_string(),
        write_mb_s: (write_mb_s * 10.0).round() / 10.0,
        read_mb_s: (read_mb_s * 10.0).round() / 10.0,
        integrity_verified,
        test_size_mb,
        low_space_mounts,
        disks,
        summary,
    }
}

pub fn run_thermal_burst_probe() -> ThermalBurstResult {
    let mut sys = System::new();
    sys.refresh_cpu_all();
    std::thread::sleep(Duration::from_millis(120));
    sys.refresh_cpu_all();
    let baseline_cpu = sys.global_cpu_usage();

    let baseline_sensors = collect_sensors();
    let baseline_temp = baseline_sensors
        .iter()
        .filter_map(|s| s.temperature_c)
        .filter(|t| *t > 0.0 && *t < 130.0)
        .reduce(f32::max);

    let threads = sys.cpus().len().max(2);
    let burst_start = Instant::now();
    let target_duration = Duration::from_millis(1800);

    let total_ops: u64 = (0..threads)
        .into_par_iter()
        .map(|seed| {
            let mut x: u64 = (seed as u64).wrapping_add(0x9E37_79B9_7F4A_7C15);
            let mut ops: u64 = 0;
            loop {
                for _ in 0..50_000 {
                    x = x.wrapping_mul(6364136223846793005).wrapping_add(1442695040888963407);
                    x ^= x >> 27;
                }
                ops += 50_000;
                if burst_start.elapsed() >= target_duration {
                    break;
                }
            }
            std::hint::black_box(x);
            ops
        })
        .sum();

    let elapsed_ms = burst_start.elapsed().as_millis() as u64;
    sys.refresh_cpu_all();
    let peak_cpu = sys.global_cpu_usage().max(baseline_cpu);

    let peak_sensors = collect_sensors();
    let peak_temp = peak_sensors
        .iter()
        .filter_map(|s| s.temperature_c)
        .filter(|t| *t > 0.0 && *t < 130.0)
        .reduce(f32::max);

    let sensor_available = peak_temp.is_some() || baseline_temp.is_some();
    let ops_per_sec = (total_ops as f64) / (elapsed_ms.max(1) as f64 / 1000.0);

    let status = match peak_temp {
        Some(t) if t >= 95.0 => "fail",
        Some(t) if t >= 85.0 => "warning",
        _ => "pass",
    };

    let summary = match (baseline_temp, peak_temp) {
        (Some(b), Some(p)) => format!(
            "CPU Burst {:.2}M ops/s · Temp {:.1}°C → {:.1}°C (Headroom OK)",
            ops_per_sec / 1_000_000.0,
            b,
            p
        ),
        _ => format!(
            "CPU Burst {:.2}M ops/s across {} threads (OS did not expose thermal sensor)",
            ops_per_sec / 1_000_000.0,
            threads
        ),
    };

    ThermalBurstResult {
        status: status.to_string(),
        baseline_temp_c: baseline_temp,
        peak_temp_c: peak_temp,
        baseline_cpu_percent: (baseline_cpu * 10.0).round() / 10.0,
        peak_cpu_percent: (peak_cpu * 10.0).round() / 10.0,
        burst_duration_ms: elapsed_ms,
        ops_per_sec: ops_per_sec.round(),
        sensor_available,
        summary,
    }
}

fn check_wireless_adapters(networks: &[NetworkIfaceInfo]) -> (bool, bool) {
    let mut wifi = networks.iter().any(|n| {
        let lower = n.name.to_lowercase();
        lower.contains("wi-fi")
            || lower.contains("wifi")
            || lower.contains("wlan")
            || lower.contains("wlp")
            || lower.contains("en0")
    });
    let mut bluetooth = networks
        .iter()
        .any(|n| n.name.to_lowercase().contains("bluetooth"));

    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        if let Ok(out) = Command::new("powershell")
            .args([
                "-NoProfile",
                "-WindowStyle",
                "Hidden",
                "-Command",
                "Get-PnpDevice -Class Bluetooth,Net -Status OK | Select-Object -ExpandProperty FriendlyName",
            ])
            .creation_flags(0x08000000)
            .output()
        {
            if out.status.success() {
                let text = String::from_utf8_lossy(&out.stdout).to_lowercase();
                if text.contains("wi-fi") || text.contains("wireless") || text.contains("802.11") {
                    wifi = true;
                }
                if text.contains("bluetooth") {
                    bluetooth = true;
                }
            }
        }
    }

    #[cfg(target_os = "linux")]
    {
        if fs::read_dir("/sys/class/bluetooth").map(|mut d| d.next().is_some()).unwrap_or(false) {
            bluetooth = true;
        }
    }

    #[cfg(target_os = "macos")]
    {
        if let Ok(out) = Command::new("system_profiler")
            .args(["SPBluetoothDataType"])
            .output()
        {
            if out.status.success() && !String::from_utf8_lossy(&out.stdout).trim().is_empty() {
                bluetooth = true;
            }
        }
    }

    (wifi, bluetooth)
}

pub fn run_connectivity_probe() -> ConnectivityProbeResult {
    let all_nets = collect_networks();
    let active_interfaces: Vec<NetworkIfaceInfo> = all_nets
        .into_iter()
        .filter(|n| {
            let lower = n.name.to_lowercase();
            !lower.contains("loopback") && lower != "lo"
        })
        .collect();

    let (wifi_detected, bluetooth_detected) = check_wireless_adapters(&active_interfaces);

    let targets: [SocketAddr; 2] = [
        "1.1.1.1:443".parse().unwrap(),
        "8.8.8.8:53".parse().unwrap(),
    ];

    let mut internet_reachable = false;
    let mut latency_ms = None;

    for addr in targets {
        let start = Instant::now();
        if TcpStream::connect_timeout(&addr, Duration::from_millis(1800)).is_ok() {
            internet_reachable = true;
            latency_ms = Some(start.elapsed().as_millis() as u64);
            break;
        }
    }

    let status = if active_interfaces.is_empty() {
        "fail"
    } else if !internet_reachable {
        "warning"
    } else {
        "pass"
    };

    let summary = format!(
        "{} interface(s) · Internet: {} · Wi-Fi: {} · Bluetooth: {}",
        active_interfaces.len(),
        if internet_reachable {
            format!("Online ({} ms)", latency_ms.unwrap_or(0))
        } else {
            "Offline".to_string()
        },
        if wifi_detected { "Detected" } else { "Not detected" },
        if bluetooth_detected {
            "Detected"
        } else {
            "Not detected"
        }
    );

    ConnectivityProbeResult {
        status: status.to_string(),
        active_interfaces,
        internet_reachable,
        latency_ms,
        wifi_detected,
        bluetooth_detected,
        summary,
    }
}

pub fn collect_system_identity() -> SystemIdentity {
    let mut sys = System::new_all();
    sys.refresh_cpu_all();
    sys.refresh_memory();

    let cpu_brand = sys
        .cpus()
        .first()
        .map(|c| c.brand().trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "Unknown Processor".to_string());

    let (manufacturer, model) = detect_system_model();
    let serial_number = detect_system_serial();
    let gpus = detect_gpus();
    let total_gb = (sys.total_memory() as f64) / 1024.0 / 1024.0 / 1024.0;

    let os_name = System::name().unwrap_or_else(|| std::env::consts::OS.to_string());
    let os_version = System::os_version().unwrap_or_else(|| "Unknown".to_string());

    SystemIdentity {
        status: "pass".to_string(),
        os_platform: std::env::consts::OS.to_string(),
        os_name: os_name.clone(),
        os_version: os_version.clone(),
        kernel_version: System::kernel_version().unwrap_or_else(|| "Unknown".to_string()),
        arch: std::env::consts::ARCH.to_string(),
        host_name: System::host_name().unwrap_or_else(|| "localhost".to_string()),
        manufacturer: manufacturer.clone(),
        model: model.clone(),
        serial_number,
        cpu_brand: cpu_brand.clone(),
        total_memory_gb: (total_gb * 10.0).round() / 10.0,
        gpus,
        summary: format!(
            "{} {} · {} · {:.1} GB RAM · {} {}",
            manufacturer, model, cpu_brand, total_gb, os_name, os_version
        ),
    }
}

fn detect_system_serial() -> String {
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        if let Ok(output) = Command::new("powershell")
            .args([
                "-NoProfile",
                "-WindowStyle",
                "Hidden",
                "-Command",
                "(Get-CimInstance Win32_BIOS -ErrorAction SilentlyContinue).SerialNumber",
            ])
            .creation_flags(0x08000000)
            .output()
        {
            if output.status.success() {
                let s = String::from_utf8_lossy(&output.stdout).trim().to_string();
                if !s.is_empty() {
                    return s;
                }
            }
        }
    }
    #[cfg(target_os = "linux")]
    {
        if let Ok(s) = fs::read_to_string("/sys/devices/virtual/dmi/id/product_serial") {
            let trimmed = s.trim().to_string();
            if !trimmed.is_empty() {
                return trimmed;
            }
        }
    }
    #[cfg(target_os = "macos")]
    {
        if let Ok(output) = Command::new("sh")
            .args(["-c", "system_profiler SPHardwareDataType 2>/dev/null | awk '/Serial Number/{print $NF}'"])
            .output()
        {
            if output.status.success() {
                let s = String::from_utf8_lossy(&output.stdout).trim().to_string();
                if !s.is_empty() {
                    return s;
                }
            }
        }
    }
    String::new()
}

pub fn collect_core_temp_spread() -> CoreTempSpread {
    let comps = Components::new_with_refreshed_list();
    let mut sensors: Vec<CoreTempReading> = comps
        .iter()
        .filter_map(|c| {
            let t = c.temperature()?;
            if t > 5.0 && t < 125.0 {
                let label = c.label().trim().to_string();
                Some(CoreTempReading {
                    label,
                    temp_c: (t * 10.0).round() / 10.0,
                })
            } else {
                None
            }
        })
        .collect();

    // Prefer per-core / CPU thermal sensors if 2+ exist
    let core_only: Vec<CoreTempReading> = sensors
        .iter()
        .filter(|s| {
            let l = s.label.to_lowercase();
            l.contains("core") || l.contains("cpu") || l.contains("tdie") || l.contains("package") || l.contains("ccd")
        })
        .cloned()
        .collect();
    if core_only.len() >= 2 {
        sensors = core_only;
    }

    if sensors.is_empty() {
        return CoreTempSpread {
            min_c: None,
            max_c: None,
            delta_c: None,
            sensor_count: 0,
            sensors,
        };
    }

    let min_c = sensors.iter().map(|s| s.temp_c).fold(f32::INFINITY, f32::min);
    let max_c = sensors.iter().map(|s| s.temp_c).fold(f32::NEG_INFINITY, f32::max);
    CoreTempSpread {
        min_c: Some(min_c),
        max_c: Some(max_c),
        delta_c: Some(((max_c - min_c) * 10.0).round() / 10.0),
        sensor_count: sensors.len(),
        sensors: sensors.into_iter().take(16).collect(),
    }
}

pub fn collect_connectivity_probe_summary() -> String {
    run_connectivity_probe().summary
}
