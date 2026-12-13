use crate::benchmarks::grade_from_score;
use crate::models::{
    DiagnosticIssue, DiagnosticsReport, ScoreAdjustment,
};
use crate::platform::{collect_battery_health, collect_system_overview};
use chrono::Utc;
use std::process::Command;
use sysinfo::{ProcessesToUpdate, System};

fn collect_recent_os_events() -> Vec<String> {
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        if let Ok(out) = Command::new("powershell")
            .args([
                "-NoProfile",
                "-WindowStyle",
                "Hidden",
                "-Command",
                "Get-WinEvent -FilterHashtable @{LogName='System'; Level=1,2,3} -MaxEvents 10 -ErrorAction SilentlyContinue | ForEach-Object { \"$($_.TimeCreated.ToString('yyyy-MM-dd HH:mm')) [$($_.LevelDisplayName)] $($_.ProviderName): $($_.Message -replace '\\s+', ' ')\" }",
            ])
            .creation_flags(0x08000000)
            .output()
        {
            if out.status.success() {
                let lines: Vec<String> = String::from_utf8_lossy(&out.stdout)
                    .lines()
                    .map(|l| l.trim().chars().take(180).collect::<String>())
                    .filter(|l| !l.is_empty())
                    .collect();
                if !lines.is_empty() {
                    return lines;
                }
            }
        }
    }

    #[cfg(target_os = "linux")]
    {
        if let Ok(out) = Command::new("journalctl")
            .args(["-p", "err", "-n", "10", "--no-pager", "-o", "short-iso"])
            .output()
        {
            if out.status.success() {
                let lines: Vec<String> = String::from_utf8_lossy(&out.stdout)
                    .lines()
                    .map(|l| l.trim().chars().take(180).collect::<String>())
                    .filter(|l| !l.is_empty())
                    .collect();
                if !lines.is_empty() {
                    return lines;
                }
            }
        }
    }

    #[cfg(target_os = "macos")]
    {
        if let Ok(out) = Command::new("log")
            .args(["show", "--last", "1h", "--predicate", "eventMessage CONTAINS[c] 'error'", "--style", "compact"])
            .output()
        {
            if out.status.success() {
                let lines: Vec<String> = String::from_utf8_lossy(&out.stdout)
                    .lines()
                    .take(10)
                    .map(|l| l.trim().chars().take(180).collect::<String>())
                    .filter(|l| !l.is_empty())
                    .collect();
                if !lines.is_empty() {
                    return lines;
                }
            }
        }
    }

    vec!["No critical OS log entries returned (or elevated permission required).".to_string()]
}

pub fn score_to_grade_100(score: u32) -> String {
    grade_from_score(score * 1000)
}

pub fn run_full_diagnostics() -> DiagnosticsReport {
    let overview = collect_system_overview();
    let battery = collect_battery_health();

    let mut sys = System::new();
    sys.refresh_processes(ProcessesToUpdate::All, true);
    std::thread::sleep(std::time::Duration::from_millis(120));
    sys.refresh_processes(ProcessesToUpdate::All, true);

    let mut issues: Vec<DiagnosticIssue> = Vec::new();
    let mut deductions: Vec<ScoreAdjustment> = Vec::new();
    let mut commendations: Vec<ScoreAdjustment> = Vec::new();
    let mut score: i32 = 100;

    // 1. Thermal Check
    let max_temp = overview
        .sensors
        .iter()
        .filter_map(|s| s.temperature_c)
        .filter(|t| *t > 0.0 && *t < 130.0)
        .reduce(f32::max);

    if let Some(temp) = max_temp {
        if temp >= 90.0 {
            score -= 25;
            deductions.push(ScoreAdjustment {
                label: format!("Critical thermal load ({:.1}°C)", temp),
                points: -25,
            });
            issues.push(DiagnosticIssue {
                severity: "critical".to_string(),
                component: "Thermals".to_string(),
                title: format!("Critical Temperature Detected ({:.1}°C)", temp),
                description: "A system thermal sensor is at or above 90°C, risking throttling or shutdown.".to_string(),
                recommendation: "Clean cooling vents/fans, check fan curve, and verify heatsink/thermal paste contact.".to_string(),
            });
        } else if temp >= 80.0 {
            score -= 10;
            deductions.push(ScoreAdjustment {
                label: format!("Elevated temperature ({:.1}°C)", temp),
                points: -10,
            });
            issues.push(DiagnosticIssue {
                severity: "warning".to_string(),
                component: "Thermals".to_string(),
                title: format!("Elevated Temperature ({:.1}°C)", temp),
                description: "System temperature is above ideal idle/light-load levels.".to_string(),
                recommendation: "Ensure unobstructed airflow and clean dust from vents.".to_string(),
            });
        } else {
            commendations.push(ScoreAdjustment {
                label: format!("Cool thermal operating range ({:.1}°C)", temp),
                points: 0,
            });
        }
    }

    // 2. Memory Pressure Check
    if overview.memory.usage_percent >= 92.0 {
        score -= 18;
        deductions.push(ScoreAdjustment {
            label: format!("High RAM usage ({:.1}%)", overview.memory.usage_percent),
            points: -18,
        });
        issues.push(DiagnosticIssue {
            severity: "critical".to_string(),
            component: "Memory".to_string(),
            title: "Severe Memory Pressure".to_string(),
            description: format!("RAM utilization is {:.1}%, causing heavy swap/paging.", overview.memory.usage_percent),
            recommendation: "Close background memory-heavy apps or upgrade system RAM.".to_string(),
        });
    } else if overview.memory.usage_percent >= 80.0 {
        score -= 8;
        deductions.push(ScoreAdjustment {
            label: format!("Elevated RAM usage ({:.1}%)", overview.memory.usage_percent),
            points: -8,
        });
        issues.push(DiagnosticIssue {
            severity: "warning".to_string(),
            component: "Memory".to_string(),
            title: "High Memory Utilization".to_string(),
            description: format!("RAM usage is {:.1}%.", overview.memory.usage_percent),
            recommendation: "Review startup and browser tabs to free physical memory.".to_string(),
        });
    } else {
        commendations.push(ScoreAdjustment {
            label: format!("Healthy memory headroom ({:.1}% used)", overview.memory.usage_percent),
            points: 0,
        });
    }

    // 3. Disk Space Check
    let mut disk_problem = false;
    for d in &overview.disks {
        if d.total_bytes == 0 {
            continue;
        }
        let free_pct = 100.0 - d.used_percent;
        if free_pct < 5.0 {
            disk_problem = true;
            score -= 20;
            deductions.push(ScoreAdjustment {
                label: format!("Drive {} critically full ({:.1}% free)", d.mount_point, free_pct),
                points: -20,
            });
            issues.push(DiagnosticIssue {
                severity: "critical".to_string(),
                component: "Storage".to_string(),
                title: format!("Critical Low Disk Space on {}", d.mount_point),
                description: format!("Only {:.1}% free space remains, which degrades SSD wear-leveling and OS updates.", free_pct),
                recommendation: "Run the Temp Cleaner utility and archive or remove large unused files.".to_string(),
            });
        } else if free_pct < 12.0 {
            disk_problem = true;
            score -= 8;
            deductions.push(ScoreAdjustment {
                label: format!("Drive {} low free space ({:.1}% free)", d.mount_point, free_pct),
                points: -8,
            });
            issues.push(DiagnosticIssue {
                severity: "warning".to_string(),
                component: "Storage".to_string(),
                title: format!("Low Free Space on {}", d.mount_point),
                description: format!("{:.1}% free space remaining.", free_pct),
                recommendation: "Keep at least 15% free space on SSDs for sustained write performance.".to_string(),
            });
        }
    }
    if !disk_problem && !overview.disks.is_empty() {
        commendations.push(ScoreAdjustment {
            label: "All storage volumes have healthy free-space margins".to_string(),
            points: 0,
        });
    }

    // 4. Battery Health Check
    if battery.present {
        if let Some(hp) = battery.health_percent {
            if hp < 60.0 {
                score -= 15;
                deductions.push(ScoreAdjustment {
                    label: format!("Degraded battery capacity ({:.1}%)", hp),
                    points: -15,
                });
                issues.push(DiagnosticIssue {
                    severity: "critical".to_string(),
                    component: "Battery".to_string(),
                    title: format!("Battery Replacement Recommended ({:.1}% Health)", hp),
                    description: "Full-charge capacity has dropped below 60% of original design capacity.".to_string(),
                    recommendation: "Consider replacing the battery pack for reliable untethered runtime.".to_string(),
                });
            } else if hp < 80.0 {
                score -= 6;
                deductions.push(ScoreAdjustment {
                    label: format!("Moderate battery wear ({:.1}% health)", hp),
                    points: -6,
                });
                issues.push(DiagnosticIssue {
                    severity: "warning".to_string(),
                    component: "Battery".to_string(),
                    title: format!("Moderate Battery Wear ({:.1}% Health)", hp),
                    description: "Battery shows normal aging wear.".to_string(),
                    recommendation: "Avoid keeping the laptop at 100% under high heat for extended periods.".to_string(),
                });
            } else {
                commendations.push(ScoreAdjustment {
                    label: format!("Strong battery health ({:.1}%)", hp),
                    points: 0,
                });
            }
        }
    }

    // 5. Uptime Check
    let uptime_days = overview.uptime_seconds / 86400;
    if uptime_days >= 14 {
        score -= 5;
        deductions.push(ScoreAdjustment {
            label: format!("Long uptime without reboot ({} days)", uptime_days),
            points: -5,
        });
        issues.push(DiagnosticIssue {
            severity: "info".to_string(),
            component: "System".to_string(),
            title: format!("Extended Uptime ({} days)", uptime_days),
            description: "Pending OS patches and kernel memory fragments accumulate over multi-week uptimes.".to_string(),
            recommendation: "Schedule a clean reboot to apply updates and reset kernel caches.".to_string(),
        });
    } else {
        commendations.push(ScoreAdjustment {
            label: format!("Fresh system uptime ({}d)", uptime_days),
            points: 0,
        });
    }

    // 6. High-CPU process check
    let mut high_cpu_procs: Vec<String> = sys
        .processes()
        .values()
        .filter(|p| p.cpu_usage() > 65.0)
        .map(|p| format!("{} (PID {}, {:.1}% CPU)", p.name().to_string_lossy(), p.pid(), p.cpu_usage()))
        .collect();
    high_cpu_procs.truncate(3);

    if !high_cpu_procs.is_empty() {
        score -= 5;
        deductions.push(ScoreAdjustment {
            label: format!("High-CPU background process(es): {}", high_cpu_procs.len()),
            points: -5,
        });
        issues.push(DiagnosticIssue {
            severity: "warning".to_string(),
            component: "Processes".to_string(),
            title: "High CPU Background Activity".to_string(),
            description: high_cpu_procs.join(" · "),
            recommendation: "Inspect these processes in the Utilities tab if unexpected.".to_string(),
        });
    }

    // 7. Network interface readiness
    let non_loopback = overview
        .networks
        .iter()
        .filter(|n| !n.name.to_lowercase().contains("loopback") && n.name != "lo")
        .count();
    if non_loopback == 0 {
        score -= 10;
        deductions.push(ScoreAdjustment {
            label: "No active non-loopback network interfaces".to_string(),
            points: -10,
        });
        issues.push(DiagnosticIssue {
            severity: "warning".to_string(),
            component: "Network".to_string(),
            title: "No Active Network Adapters".to_string(),
            description: "No Ethernet or Wi-Fi adapter is reporting active counters.".to_string(),
            recommendation: "Check Wi-Fi toggle, Ethernet cable, or network drivers.".to_string(),
        });
    } else {
        commendations.push(ScoreAdjustment {
            label: format!("{} active network interface(s) detected", non_loopback),
            points: 0,
        });
    }

    let final_score = score.clamp(0, 100) as u32;
    let recent_events = collect_recent_os_events();

    DiagnosticsReport {
        generated_at: Utc::now().to_rfc3339(),
        health_score: final_score,
        grade: score_to_grade_100(final_score),
        issues,
        deductions,
        commendations,
        recent_events,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn health_score_maps_to_expected_grade() {
        assert_eq!(score_to_grade_100(95), "S");
        assert_eq!(score_to_grade_100(78), "A");
        assert_eq!(score_to_grade_100(62), "B");
        assert_eq!(score_to_grade_100(45), "C");
        assert_eq!(score_to_grade_100(30), "D");
        assert_eq!(score_to_grade_100(10), "F");
    }
}
