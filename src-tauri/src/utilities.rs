use crate::models::{UtilityItem, UtilityRunResult};
use crate::platform::{collect_battery_health, collect_connectivity_probe_summary, collect_system_overview};
use std::fs;
use std::path::PathBuf;
use std::process::Command;
use std::time::{Duration, Instant, SystemTime};
use sysinfo::{Disks, Pid, ProcessesToUpdate, System};

fn current_os() -> &'static str {
    std::env::consts::OS
}

fn is_available(supported_os: &str) -> bool {
    supported_os == "all" || supported_os == current_os()
}

pub fn list_utilities() -> Vec<UtilityItem> {
    let items = vec![
        ("temp_audit", "Temp Folder Audit", "Scan OS temp directory size and stale file count (read-only)", "cleaner", "all", "safe"),
        ("clean_temp", "Clean Stale Temp Files", "Safely remove temp files older than 24 hours", "cleaner", "all", "moderate"),
        ("flush_dns", "Flush DNS Resolver Cache", "Clear local DNS cache across Windows, Linux, or macOS", "network", "all", "safe"),
        ("show_routes", "Inspect Routing Table", "Display active IPv4/IPv6 network routes", "network", "all", "safe"),
        ("listening_ports", "List Listening TCP/UDP Ports", "Inspect open local sockets and listening services", "network", "all", "safe"),
        ("connectivity_check", "Quick Internet & DNS Check", "Verify active adapters and TCP reachability", "network", "all", "safe"),
        ("top_processes", "Top 15 Processes (CPU & RAM)", "Snapshot highest resource-consuming processes", "processes", "all", "safe"),
        ("disk_usage_summary", "Storage Volumes Report", "Detailed capacity, filesystem, and free space table", "system", "all", "safe"),
        ("battery_detail", "Battery & Power Telemetry", "Inspect battery health, wear %, cycles, voltage, and wattage", "power", "all", "safe"),
        ("uptime_boot", "OS Uptime & Kernel Info", "Show OS build, kernel version, host, and uptime", "system", "all", "safe"),
        ("env_audit", "Environment & PATH Audit", "List configured PATH entries and runtime variables", "system", "all", "safe"),
        ("export_hw_snapshot", "Export Hardware Snapshot JSON", "Save full SystemOverview JSON to Documents/temp", "system", "all", "safe"),
        ("win_power_plans", "Windows Power Plans", "List active and available Windows power schemes", "power", "windows", "safe"),
        ("win_startup_apps", "Windows Startup Commands", "Inspect registered Windows startup entries", "processes", "windows", "safe"),
        ("win_drivers_list", "Windows Signed Drivers", "Query installed kernel and device drivers", "system", "windows", "safe"),
        ("win_sfc_verify", "Windows System File Verify", "Run read-only SFC integrity check (sfc /verifyonly)", "system", "windows", "safe"),
        ("linux_failed_services", "Linux Failed Systemd Units", "Inspect failed systemd services via systemctl", "system", "linux", "safe"),
        ("linux_kernel_modules", "Linux Loaded Kernel Modules", "List active kernel modules via lsmod", "system", "linux", "safe"),
        ("mac_power_settings", "macOS Power Management (pmset)", "Inspect current macOS battery and sleep settings", "power", "macos", "safe"),
        ("mac_disk_list", "macOS Disk Topology", "List APFS containers and physical drives via diskutil", "system", "macos", "safe"),
    ];

    items
        .into_iter()
        .map(|(id, name, desc, cat, os, risk)| UtilityItem {
            id: id.to_string(),
            name: name.to_string(),
            description: desc.to_string(),
            category: cat.to_string(),
            supported_os: os.to_string(),
            available_on_current_os: is_available(os),
            risk: risk.to_string(),
        })
        .collect()
}

fn run_cmd_capture(program: &str, args: &[&str]) -> (bool, String) {
    let mut cmd = Command::new(program);
    cmd.args(args);
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }
    match cmd.output() {
        Ok(out) => {
            let stdout = String::from_utf8_lossy(&out.stdout).trim().to_string();
            let stderr = String::from_utf8_lossy(&out.stderr).trim().to_string();
            let combined = match (stdout.is_empty(), stderr.is_empty()) {
                (false, true) => stdout,
                (true, false) => stderr,
                (false, false) => format!("{}\n{}", stdout, stderr),
                (true, true) => "(no output)".to_string(),
            };
            (out.status.success(), combined)
        }
        Err(e) => (false, format!("Failed to launch `{}`: {}", program, e)),
    }
}

pub fn run_utility(id: &str) -> UtilityRunResult {
    let start = Instant::now();
    let (success, summary, output) = match id {
        "temp_audit" => {
            let dir = std::env::temp_dir();
            let mut count = 0usize;
            let mut bytes = 0u64;
            if let Ok(entries) = fs::read_dir(&dir) {
                for entry in entries.flatten() {
                    if let Ok(meta) = entry.metadata() {
                        if meta.is_file() {
                            count += 1;
                            bytes = bytes.saturating_add(meta.len());
                        }
                    }
                }
            }
            let mb = bytes as f64 / (1024.0 * 1024.0);
            (
                true,
                format!("{} files ({:.2} MB) in {}", count, mb, dir.display()),
                format!("Temp Path: {}\nFiles: {}\nTotal Size: {:.2} MB", dir.display(), count, mb),
            )
        }
        "clean_temp" => {
            let dir = std::env::temp_dir();
            let cutoff = SystemTime::now() - Duration::from_secs(24 * 3600);
            let mut deleted = 0usize;
            let mut skipped = 0usize;
            let mut freed = 0u64;
            if let Ok(entries) = fs::read_dir(&dir) {
                for entry in entries.flatten() {
                    let path = entry.path();
                    if let Ok(meta) = entry.metadata() {
                        if meta.is_file() {
                            let is_old = meta.modified().map(|m| m < cutoff).unwrap_or(false);
                            if is_old {
                                let len = meta.len();
                                if fs::remove_file(&path).is_ok() {
                                    deleted += 1;
                                    freed = freed.saturating_add(len);
                                } else {
                                    skipped += 1;
                                }
                            }
                        }
                    }
                }
            }
            let mb = freed as f64 / (1024.0 * 1024.0);
            (
                true,
                format!("Removed {} stale files ({:.2} MB freed)", deleted, mb),
                format!(
                    "Cleaned directory: {}\nDeleted (>24h old): {} files\nFreed: {:.2} MB\nLocked/Skipped: {}",
                    dir.display(),
                    deleted,
                    mb,
                    skipped
                ),
            )
        }
        "flush_dns" => {
            #[cfg(target_os = "windows")]
            let (ok, out) = run_cmd_capture("ipconfig", &["/flushdns"]);
            #[cfg(target_os = "linux")]
            let (ok, out) = run_cmd_capture("resolvectl", &["flush-caches"]);
            #[cfg(target_os = "macos")]
            let (ok, out) = run_cmd_capture("dscacheutil", &["-flushcache"]);
            (
                ok,
                if ok { "DNS cache flushed".to_string() } else { "DNS flush failed".to_string() },
                out,
            )
        }
        "show_routes" => {
            #[cfg(target_os = "windows")]
            let (ok, out) = run_cmd_capture("route", &["print"]);
            #[cfg(target_os = "linux")]
            let (ok, out) = run_cmd_capture("ip", &["route"]);
            #[cfg(target_os = "macos")]
            let (ok, out) = run_cmd_capture("netstat", &["-rn"]);
            (ok, "Routing table snapshot".to_string(), out)
        }
        "listening_ports" => {
            #[cfg(target_os = "windows")]
            let (ok, out) = run_cmd_capture("netstat", &["-ano"]);
            #[cfg(target_os = "linux")]
            let (ok, out) = run_cmd_capture("ss", &["-tuln"]);
            #[cfg(target_os = "macos")]
            let (ok, out) = run_cmd_capture("lsof", &["-iTCP", "-sTCP:LISTEN", "-P", "-n"]);
            let trimmed: String = out.lines().take(60).collect::<Vec<_>>().join("\n");
            (ok, "Listening sockets snapshot".to_string(), trimmed)
        }
        "connectivity_check" => {
            let msg = collect_connectivity_probe_summary();
            (true, msg.clone(), msg)
        }
        "top_processes" => {
            let mut sys = System::new();
            sys.refresh_processes(ProcessesToUpdate::All, true);
            std::thread::sleep(Duration::from_millis(120));
            sys.refresh_processes(ProcessesToUpdate::All, true);
            let mut procs: Vec<_> = sys.processes().values().collect();
            procs.sort_by(|a, b| b.cpu_usage().partial_cmp(&a.cpu_usage()).unwrap_or(std::cmp::Ordering::Equal));
            let lines: Vec<String> = procs
                .into_iter()
                .take(15)
                .map(|p| {
                    format!(
                        "PID {:<7} | CPU {:>5.1}% | RAM {:>7.1} MB | {}",
                        p.pid(),
                        p.cpu_usage(),
                        p.memory() as f64 / (1024.0 * 1024.0),
                        p.name().to_string_lossy()
                    )
                })
                .collect();
            (true, "Top 15 processes by CPU".to_string(), lines.join("\n"))
        }
        "disk_usage_summary" => {
            let disks = Disks::new_with_refreshed_list();
            let lines: Vec<String> = disks
                .list()
                .iter()
                .map(|d| {
                    let tot = d.total_space() as f64 / (1024.0 * 1024.0 * 1024.0);
                    let avail = d.available_space() as f64 / (1024.0 * 1024.0 * 1024.0);
                    format!(
                        "{:<10} | {:<6} | {:<6} | {:>6.1} GB free / {:>6.1} GB total",
                        d.mount_point().to_string_lossy(),
                        format!("{:?}", d.kind()),
                        d.file_system().to_string_lossy(),
                        avail,
                        tot
                    )
                })
                .collect();
            (true, format!("{} volume(s) inspected", lines.len()), lines.join("\n"))
        }
        "battery_detail" => {
            let bat = collect_battery_health();
            let out = serde_json::to_string_pretty(&bat).unwrap_or_else(|_| bat.summary.clone());
            (true, bat.summary, out)
        }
        "uptime_boot" => {
            let ov = collect_system_overview();
            let out = format!(
                "Host: {}\nOS: {} {}\nKernel: {}\nUptime: {} seconds ({:.2} hours)\nCPU: {}",
                ov.host_name,
                ov.os_name,
                ov.os_version,
                ov.kernel_version,
                ov.uptime_seconds,
                ov.uptime_seconds as f64 / 3600.0,
                ov.cpu.brand
            );
            (true, format!("{} {} · Uptime {:.1}h", ov.os_name, ov.os_version, ov.uptime_seconds as f64 / 3600.0), out)
        }
        "env_audit" => {
            let path_var = std::env::var("PATH").unwrap_or_default();
            let sep = if cfg!(windows) { ';' } else { ':' };
            let entries: Vec<&str> = path_var.split(sep).filter(|s| !s.is_empty()).collect();
            (
                true,
                format!("{} PATH entries configured", entries.len()),
                entries.join("\n"),
            )
        }
        "export_hw_snapshot" => {
            let ov = collect_system_overview();
            let base = std::env::var_os("USERPROFILE")
                .or_else(|| std::env::var_os("HOME"))
                .map(PathBuf::from)
                .unwrap_or_else(std::env::temp_dir);
            let target = base.join(format!("vitalengine_hw_snapshot_{}.json", chrono::Utc::now().timestamp()));
            match serde_json::to_string_pretty(&ov).and_then(|s| Ok(fs::write(&target, s))) {
                Ok(Ok(())) => (
                    true,
                    format!("Snapshot saved to {}", target.display()),
                    format!("Exported SystemOverview JSON to:\n{}", target.display()),
                ),
                Ok(Err(e)) => (false, "Write failed".to_string(), e.to_string()),
                Err(e) => (false, "Serialize failed".to_string(), e.to_string()),
            }
        }
        "win_power_plans" if cfg!(target_os = "windows") => {
            let (ok, out) = run_cmd_capture("powercfg", &["/list"]);
            (ok, "Windows power plans".to_string(), out)
        }
        "win_startup_apps" if cfg!(target_os = "windows") => {
            let (ok, out) = run_cmd_capture(
                "powershell",
                &[
                    "-NoProfile",
                    "-Command",
                    "Get-CimInstance Win32_StartupCommand | Select-Object Name, Location, Command | Format-Table -AutoSize | Out-String -Width 160",
                ],
            );
            (ok, "Windows startup apps".to_string(), out)
        }
        "win_drivers_list" if cfg!(target_os = "windows") => {
            let (ok, out) = run_cmd_capture("driverquery", &["/fo", "table"]);
            let trimmed: String = out.lines().take(50).collect::<Vec<_>>().join("\n");
            (ok, "Installed Windows drivers (top 50 rows)".to_string(), trimmed)
        }
        "win_sfc_verify" if cfg!(target_os = "windows") => {
            let (ok, out) = run_cmd_capture("sfc", &["/verifyonly"]);
            (
                ok,
                if ok { "SFC verify completed".to_string() } else { "SFC requires elevated Administrator terminal".to_string() },
                out,
            )
        }
        "linux_failed_services" if cfg!(target_os = "linux") => {
            let (ok, out) = run_cmd_capture("systemctl", &["--failed", "--no-pager"]);
            (ok, "Failed systemd units".to_string(), out)
        }
        "linux_kernel_modules" if cfg!(target_os = "linux") => {
            let (ok, out) = run_cmd_capture("lsmod", &[]);
            let trimmed: String = out.lines().take(50).collect::<Vec<_>>().join("\n");
            (ok, "Loaded kernel modules".to_string(), trimmed)
        }
        "mac_power_settings" if cfg!(target_os = "macos") => {
            let (ok, out) = run_cmd_capture("pmset", &["-g"]);
            (ok, "macOS power settings".to_string(), out)
        }
        "mac_disk_list" if cfg!(target_os = "macos") => {
            let (ok, out) = run_cmd_capture("diskutil", &["list"]);
            (ok, "macOS disk topology".to_string(), out)
        }
        other => (
            false,
            format!("Utility `{}` is unavailable on {}", other, current_os()),
            format!("This utility is not supported on OS `{}`.", current_os()),
        ),
    };

    UtilityRunResult {
        id: id.to_string(),
        success,
        summary,
        output,
        duration_ms: start.elapsed().as_millis() as u64,
    }
}

pub fn kill_process(pid: u32) -> Result<String, String> {
    if pid <= 4 {
        return Err(format!("Refusing to terminate protected system PID {}", pid));
    }
    if pid == std::process::id() {
        return Err("Refusing to terminate the active VitalEngine process".to_string());
    }
    let mut sys = System::new();
    sys.refresh_processes(ProcessesToUpdate::All, true);
    let target = Pid::from_u32(pid);
    let Some(proc) = sys.process(target) else {
        return Err(format!("Process PID {} not found", pid));
    };
    let name = proc.name().to_string_lossy().to_string();
    if proc.kill() {
        Ok(format!("Terminated {} (PID {})", name, pid))
    } else {
        Err(format!("Permission denied terminating {} (PID {})", name, pid))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn utility_registry_filters_by_current_os() {
        let items = list_utilities();
        assert!(items.len() >= 18);
        assert!(items.iter().all(|u| u.available_on_current_os == (u.supported_os == "all" || u.supported_os == current_os())));
    }

    #[test]
    fn cross_platform_temp_audit_runs() {
        let res = run_utility("temp_audit");
        assert!(res.success);
        assert!(res.output.contains("Temp Path:"));
    }

    #[test]
    fn kill_process_blocks_system_and_self_pids() {
        assert!(kill_process(0).is_err());
        assert!(kill_process(4).is_err());
        assert!(kill_process(std::process::id()).is_err());
    }
}
