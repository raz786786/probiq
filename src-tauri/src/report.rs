use crate::models::{ExportReportResult, LaptopReport};
use crate::report_seal::{seal_report, SignedReportEnvelope};
use std::fs;
use std::path::PathBuf;

fn escape_html(input: &str) -> String {
    input
        .replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
        .replace('\'', "&#39;")
}

fn badge_style(status: &str) -> (&'static str, &'static str, &'static str) {
    match status {
        "pass" => ("#dcfce7", "#166534", "PASS"),
        "warning" => ("#fef9c3", "#854d0e", "WARNING"),
        "fail" => ("#fee2e2", "#991b1b", "FAIL"),
        "skipped" => ("#f1f5f9", "#475569", "SKIPPED"),
        "na" => ("#e0f2fe", "#075985", "N/A"),
        _ => ("#f1f5f9", "#334155", "PENDING"),
    }
}

pub fn render_html_report(report: &LaptopReport) -> String {
    let passed = report.tests.iter().filter(|t| t.status == "pass").count();
    let warnings = report.tests.iter().filter(|t| t.status == "warning").count();
    let failed = report.tests.iter().filter(|t| t.status == "fail").count();
    let skipped = report
        .tests
        .iter()
        .filter(|t| t.status == "skipped" || t.status == "pending" || t.status == "na")
        .count();

    let overall_label = if failed > 0 {
        "Issues Detected"
    } else if warnings > 0 {
        "Passed with Warnings"
    } else if passed > 0 {
        "Verified Healthy"
    } else {
        "Incomplete Inspection"
    };
    let report_title = if report.full_profile_certified {
        "Probiq Full-Profile Diagnostic Certificate"
    } else {
        "Probiq Laptop Diagnostic Report — Quick Scan"
    };
    let seal = seal_report(report);
    let report_tier = seal.tier.as_str();
    let sha256_seal = seal.sha256_hex.as_str();
    let qr_svg = seal.qr_svg.as_str();

    let mut categories: Vec<String> = Vec::new();
    for canonical in [
        "CPU & Processor",
        "Memory (RAM)",
        "Storage (SSD / HDD)",
        "Graphics (GPU)",
        "Power & Battery",
        "Thermals & Cooling",
        "Network & Wireless",
        "Display, Audio & Camera",
        "Input & External Ports",
        "Motherboard & Firmware",
        "OS, Security & Software",
    ] {
        if report.tests.iter().any(|t| t.category == canonical) {
            categories.push(canonical.to_string());
        }
    }
    for item in &report.tests {
        if !categories.iter().any(|c| c == &item.category) {
            categories.push(item.category.clone());
        }
    }

    let mut fault_cards_html = String::new();
    let mut rows_html = String::new();

    for cat in &categories {
        let items: Vec<_> = report.tests.iter().filter(|t| &t.category == cat).collect();
        let c_pass = items.iter().filter(|t| t.status == "pass").count();
        let c_warn = items.iter().filter(|t| t.status == "warning").count();
        let c_fail = items.iter().filter(|t| t.status == "fail").count();

        let (card_bg, card_border, badge_bg, badge_fg, verdict) = if c_fail > 0 {
            ("#fef2f2", "#fecaca", "#fee2e2", "#991b1b", "FAULTY")
        } else if c_warn > 0 {
            ("#fefce8", "#fde68a", "#fef9c3", "#854d0e", "CAUTION")
        } else if c_pass > 0 {
            ("#f0fdf4", "#bbf7d0", "#dcfce7", "#166534", "HEALTHY")
        } else {
            ("#f8fafc", "#e2e8f0", "#f1f5f9", "#475569", "N/A")
        };

        fault_cards_html.push_str(&format!(
            r#"<div class="comp-card" style="background:{};border-color:{};">
                <div class="comp-top"><strong>{}</strong><span class="badge" style="background:{};color:{};">{}</span></div>
                <div class="muted">{} passed · {} warn · {} fail ({} tests)</div>
            </div>"#,
            card_bg,
            card_border,
            escape_html(cat),
            badge_bg,
            badge_fg,
            verdict,
            c_pass,
            c_warn,
            c_fail,
            items.len()
        ));

        rows_html.push_str(&format!(
            r#"<tr class="cat-header">
                <td colspan="3"><strong>{}</strong> <span class="muted">({} pass · {} warn · {} fail)</span></td>
            </tr>"#,
            escape_html(cat),
            c_pass,
            c_warn,
            c_fail
        ));

        for item in items {
            let (bg, fg, label) = badge_style(&item.status);
            let conf_label = match item.confidence.as_str() {
                "verified" => "Verified",
                "consistent" => "Consistent",
                "cannot_verify" => "Cannot verify in software",
                _ => "Not checked",
            };
            rows_html.push_str(&format!(
                r#"<tr>
                    <td><strong>{}</strong><div class="muted">{} · {} · <strong>{}</strong></div></td>
                    <td><span class="badge" style="background:{};color:{};">{}</span></td>
                    <td>{}<div class="muted">{}</div>{}{}</td>
                </tr>"#,
                escape_html(&item.name),
                escape_html(&item.category),
                escape_html(&item.kind),
                conf_label,
                bg,
                fg,
                label,
                escape_html(&item.summary),
                escape_html(&item.details),
                if item.plain_explanation.trim().is_empty() {
                    String::new()
                } else {
                    format!(
                        r#"<div class="plain-help"><strong>In Simple Terms:</strong> {}</div>"#,
                        escape_html(&item.plain_explanation)
                    )
                },
                if item.notes.trim().is_empty() {
                    String::new()
                } else {
                    format!(
                        r#"<div class="note">Note: {}</div>"#,
                        escape_html(&item.notes)
                    )
                }
            ));
        }
    }

    let gpus_text = report
        .identity
        .gpus
        .iter()
        .map(|g| g.name.as_str())
        .collect::<Vec<_>>()
        .join(", ");

    format!(
        r#"<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>Probiq Laptop Inspection Report — {}</title>
<style>
  body {{ font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #f8fafc; color: #0f172a; margin: 0; padding: 32px; }}
  .container {{ max-width: 980px; margin: 0 auto; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 14px; padding: 32px; box-shadow: 0 8px 30px rgba(15,23,42,0.06); }}
  .header {{ display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 1px solid #e2e8f0; padding-bottom: 20px; margin-bottom: 24px; }}
  h1 {{ margin: 0 0 6px; font-size: 24px; }}
  .muted {{ color: #64748b; font-size: 12px; margin-top: 2px; }}
  .print-btn {{ background: #2563eb; color: #fff; border: none; border-radius: 8px; padding: 10px 16px; font-weight: 600; cursor: pointer; }}
  .summary-grid {{ display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 24px; }}
  .kpi {{ border: 1px solid #e2e8f0; border-radius: 10px; padding: 14px; background: #f8fafc; }}
  .kpi-num {{ font-size: 24px; font-weight: 700; }}
  .section-title {{ font-size: 13px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: #334155; margin: 0 0 10px; }}
  .comp-grid {{ display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin-bottom: 24px; }}
  .comp-card {{ border: 1px solid #e2e8f0; border-radius: 10px; padding: 10px 12px; font-size: 12px; }}
  .comp-top {{ display: flex; justify-content: space-between; align-items: center; gap: 6px; margin-bottom: 4px; }}
  .cat-header td {{ background: #f1f5f9; color: #0f172a; font-size: 12px; text-transform: uppercase; letter-spacing: 0.04em; padding: 10px; }}
  .identity {{ display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 16px; margin-bottom: 24px; font-size: 13px; }}
  table {{ width: 100%; border-collapse: collapse; }}
  th, td {{ text-align: left; padding: 12px 10px; border-bottom: 1px solid #e2e8f0; vertical-align: top; font-size: 13px; }}
  th {{ font-size: 12px; text-transform: uppercase; letter-spacing: 0.05em; color: #64748b; }}
  .badge {{ display: inline-block; padding: 3px 10px; border-radius: 999px; font-size: 11px; font-weight: 700; }}
  .note {{ margin-top: 6px; padding: 6px 8px; background: #fefce8; border-left: 3px solid #eab308; font-size: 12px; }}
  .plain-help {{ margin-top: 6px; padding: 7px 10px; background: #fef2f2; border-left: 3px solid #ef4444; border-radius: 6px; font-size: 12px; color: #1e293b; }}
  @media print {{ .print-btn {{ display: none; }} body {{ padding: 0; background: #fff; }} .container {{ box-shadow: none; border: none; }} }}
</style>
</head>
<body>
<div class="container">
  <div class="header">
    <div>
      <h1>{}</h1>
      <div class="muted">Report ID: {} · Generated: {} · Tier: <strong>{}</strong> · Verdict: <strong>{}</strong></div>
      <div class="muted" style="margin-top:4px;font-family:monospace;font-size:11px;">App v{} · Profile v{} · Conditions: {} · Duration: {} ms</div>
      <div class="muted" style="margin-top:4px;font-family:monospace;font-size:11px;">Report hash (SHA-256): {}</div>
      <div class="muted" style="margin-top:2px;font-size:11px;">Signed by this device — offline seal — verify hash locally ({})</div>
    </div>
    <div style="display:flex;align-items:center;gap:10px;">
      {}
      <button class="print-btn" onclick="window.print()">Print / Save PDF</button>
    </div>
  </div>

  <div class="summary-grid">
    <div class="kpi"><div class="kpi-num" style="color:#16a34a;">{}</div><div class="muted">Passed</div></div>
    <div class="kpi"><div class="kpi-num" style="color:#ca8a04;">{}</div><div class="muted">Warnings</div></div>
    <div class="kpi"><div class="kpi-num" style="color:#dc2626;">{}</div><div class="muted">Failed</div></div>
    <div class="kpi"><div class="kpi-num" style="color:#475569;">{}</div><div class="muted">Skipped / Pending</div></div>
  </div>

  <div class="section-title">Hardware Component Fault Map</div>
  <div class="comp-grid">
    {}
  </div>

  <div class="identity">
    <div><strong>Device:</strong> {} {}</div>
    <div><strong>Hostname:</strong> {}</div>
    <div><strong>OS:</strong> {} {} ({})</div>
    <div><strong>CPU:</strong> {}</div>
    <div><strong>RAM:</strong> {:.1} GB</div>
    <div><strong>GPU:</strong> {}</div>
  </div>

  {}

  <table>
    <thead>
      <tr>
        <th style="width:28%;">Test</th>
        <th style="width:14%;">Status</th>
        <th>Summary & Details</th>
      </tr>
    </thead>
    <tbody>
      {}
    </tbody>
  </table>
  <p class="muted" style="margin-top:14px;">Scope Disclaimer: A pass indicates no fault was triggered during this inspection session. Intermittent or load-dependent faults may require extended testing.</p>
</div>
</body>
</html>"#,
        escape_html(&report.identity.model),
        report_title,
        escape_html(&report.report_id),
        escape_html(&report.generated_at),
        report_tier,
        overall_label,
        escape_html(&seal.app_version),
        escape_html(&seal.profile_version),
        escape_html(if report.conditions.is_empty() { "Standard session" } else { &report.conditions }),
        report.duration_ms,
        sha256_seal,
        escape_html(&seal.signer_label),
        qr_svg,
        passed,
        warnings,
        failed,
        skipped,
        fault_cards_html,
        escape_html(&report.identity.manufacturer),
        escape_html(&report.identity.model),
        escape_html(&report.identity.host_name),
        escape_html(&report.identity.os_name),
        escape_html(&report.identity.os_version),
        escape_html(&report.identity.arch),
        escape_html(&report.identity.cpu_brand),
        report.identity.total_memory_gb,
        escape_html(&gpus_text),
        if report.inspector_note.trim().is_empty() {
            String::new()
        } else {
            format!(
                r#"<div class="note" style="margin-bottom:20px;"><strong>Inspector Summary Note:</strong> {}</div>"#,
                escape_html(&report.inspector_note)
            )
        },
        rows_html
    )
}

fn default_export_path(report_id: &str, ext: &str) -> PathBuf {
    let base = std::env::var_os("USERPROFILE")
        .or_else(|| std::env::var_os("HOME"))
        .map(PathBuf::from)
        .map(|home| {
            let docs = home.join("Documents");
            if docs.exists() {
                docs
            } else {
                home
            }
        })
        .unwrap_or_else(std::env::temp_dir);

    base.join(format!("Probiq_Report_{}.{}", report_id, ext))
}

fn csv_cell(val: &str) -> String {
    let escaped = val.replace('"', "\"\"");
    format!("\"{}\"", escaped)
}

pub fn render_csv_report(report: &LaptopReport) -> String {
    let mut out = String::from("Category,Subsystem,Kind,Status,Summary,Details,PlainExplanation,Notes,CheckedAt\n");
    for t in &report.tests {
        out.push_str(&format!(
            "{},{},{},{},{},{},{},{},{}\n",
            csv_cell(&t.category),
            csv_cell(&t.name),
            csv_cell(&t.kind),
            csv_cell(&t.status),
            csv_cell(&t.summary),
            csv_cell(&t.details),
            csv_cell(&t.plain_explanation),
            csv_cell(&t.notes),
            csv_cell(t.checked_at.as_deref().unwrap_or("")),
        ));
    }
    out
}

pub fn export_report(
    report: LaptopReport,
    format: String,
    output_path: Option<String>,
) -> Result<ExportReportResult, String> {
    let fmt = format.to_lowercase();
    let (ext, content) = match fmt.as_str() {
        "json" => {
            let seal = seal_report(&report);
            let envelope = SignedReportEnvelope { report: report.clone(), seal };
            ("json", serde_json::to_string_pretty(&envelope).map_err(|e| e.to_string())?)
        }
        "html" => ("html", render_html_report(&report)),
        "csv" => ("csv", render_csv_report(&report)),
        other => return Err(format!("Unsupported export format: {}", other)),
    };

    let target_path = match output_path {
        Some(p) if !p.trim().is_empty() => {
            let pb = PathBuf::from(p.trim());
            if pb.components().any(|c| matches!(c, std::path::Component::ParentDir)) {
                return Err("Export path cannot contain '..' traversal segments.".to_string());
            }
            let valid_ext = pb
                .extension()
                .and_then(|e| e.to_str())
                .map(|e| e.eq_ignore_ascii_case(ext))
                .unwrap_or(false);
            if !valid_ext {
                return Err(format!("Export file extension must be .{}", ext));
            }
            pb
        }
        _ => default_export_path(&report.report_id, ext),
    };

    if let Some(parent) = target_path.parent() {
        if !parent.as_os_str().is_empty() {
            fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
    }

    fs::write(&target_path, content.as_bytes()).map_err(|e| e.to_string())?;

    Ok(ExportReportResult {
        path: target_path.to_string_lossy().to_string(),
        format: ext.to_string(),
        bytes_written: content.len(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::{GpuInfo, LaptopTestItem, SystemIdentity};
    use crate::platform::{compute_battery_health_percent, run_storage_quick_probe};

    fn sample_report() -> LaptopReport {
        LaptopReport {
            report_id: "test-001".to_string(),
            generated_at: "2026-12-04T00:00:00Z".to_string(),
            inspector_note: "Checked <script>alert(1)</script> laptop".to_string(),
            app_version: "4.0.0".to_string(),
            profile_version: "v4.0".to_string(),
            profile_name: "Quick scan".to_string(),
            duration_ms: 1200,
            conditions: "AC plugged".to_string(),
            run_by_user: "tester".to_string(),
            skipped_summary: vec![],
            full_profile_certified: false,
            identity: SystemIdentity {
                status: "pass".to_string(),
                os_platform: "windows".to_string(),
                os_name: "Windows".to_string(),
                os_version: "11".to_string(),
                kernel_version: "26100".to_string(),
                arch: "x86_64".to_string(),
                host_name: "LAPTOP-TEST".to_string(),
                manufacturer: "Lenovo".to_string(),
                model: "ThinkPad X1".to_string(),
                serial_number: "PF-TEST-001".to_string(),
                cpu_brand: "Intel Core Ultra 7".to_string(),
                total_memory_gb: 32.0,
                gpus: vec![GpuInfo {
                    name: "Intel Arc".to_string(),
                    vendor: "Intel".to_string(),
                    details: "Integrated".to_string(),
                }],
                summary: "Healthy".to_string(),
            },
            tests: vec![
                LaptopTestItem {
                    id: "battery".to_string(),
                    name: "Battery Health".to_string(),
                    category: "Power".to_string(),
                    kind: "auto".to_string(),
                    status: "pass".to_string(),
                    summary: "92% health".to_string(),
                    details: "8% wear".to_string(),
                    notes: String::new(),
                    plain_explanation: String::new(),
                    confidence: "verified".to_string(),
                    confidence_note: "Measured".to_string(),
                    checked_at: Some("2026-12-04T00:00:00Z".to_string()),
                },
                LaptopTestItem {
                    id: "keyboard".to_string(),
                    name: "Keyboard Matrix".to_string(),
                    category: "Input".to_string(),
                    kind: "interactive".to_string(),
                    status: "fail".to_string(),
                    summary: "Spacebar unresponsive".to_string(),
                    details: "61/62 keys".to_string(),
                    notes: "Needs keycap check".to_string(),
                    plain_explanation: "A keyboard key is not registering presses. Test every key in the manual check tab.".to_string(),
                    confidence: "cannot_verify".to_string(),
                    confidence_note: "Human physical test".to_string(),
                    checked_at: Some("2026-12-04T00:00:00Z".to_string()),
                },
            ],
        }
    }

    #[test]
    fn battery_health_math_works() {
        let (health, wear) = compute_battery_health_percent(50.0, 42.5);
        assert_eq!(health, 85.0);
        assert_eq!(wear, 15.0);

        let (health_zero, wear_zero) = compute_battery_health_percent(0.0, 0.0);
        assert_eq!(health_zero, 100.0);
        assert_eq!(wear_zero, 0.0);
    }

    #[test]
    fn html_report_escapes_and_summarizes() {
        let html = render_html_report(&sample_report());
        assert!(html.contains("Probiq Laptop Diagnostic Report"));
        assert!(html.contains("Hardware Component Fault Map"));
        assert!(html.contains("In Simple Terms:"));
        assert!(html.contains("ThinkPad X1"));
        assert!(html.contains("&lt;script&gt;alert(1)&lt;/script&gt;"));
        assert!(!html.contains("<script>alert(1)</script>"));
        assert!(html.contains("Issues Detected"));
    }

    #[test]
    fn quick_scan_report_never_contains_certified_wording() {
        let rep = sample_report();
        let html = render_html_report(&rep);
        assert!(!html.to_lowercase().contains("certified"));
        assert!(!html.to_lowercase().contains("certificate"));
        assert!(html.contains("Report hash (SHA-256):"));
        assert!(html.contains("offline seal"));
    }

    #[test]
    fn json_export_round_trip_writes_file() {
        let temp_file = std::env::temp_dir().join("probiq_unit_test_report.json");
        let res = export_report(
            sample_report(),
            "json".to_string(),
            Some(temp_file.to_string_lossy().to_string()),
        )
        .expect("export should succeed");

        assert_eq!(res.format, "json");
        assert!(res.bytes_written > 100);
        let raw = fs::read_to_string(&temp_file).expect("read back exported json");
        let parsed: SignedReportEnvelope = serde_json::from_str(&raw).expect("valid signed envelope json");
        assert_eq!(parsed.report.report_id, "test-001");
        assert_eq!(parsed.seal.sha256_hex.len(), 64);
        let _ = fs::remove_file(&temp_file);
    }

    #[test]
    fn storage_probe_cleans_up_temp_file() {
        let res = run_storage_quick_probe();
        assert!(res.integrity_verified);
        assert!(res.write_mb_s > 0.0);
        assert!(res.read_mb_s > 0.0);
        let leftover = fs::read_dir(std::env::temp_dir())
            .unwrap()
            .filter_map(|e| e.ok())
            .any(|e| {
                e.file_name()
                    .to_string_lossy()
                    .starts_with("probiq_disk_probe_")
            });
        assert!(!leftover);
    }

    #[test]
    fn export_rejects_traversal_and_wrong_extension() {
        let bad_trav = export_report(
            sample_report(),
            "json".to_string(),
            Some("../evil.json".to_string()),
        );
        assert!(bad_trav.is_err());

        let bad_ext = export_report(
            sample_report(),
            "html".to_string(),
            Some("C:/temp/evil.exe".to_string()),
        );
        assert!(bad_ext.is_err());
    }

    #[test]
    fn html_report_includes_deterministic_sha256_seal() {
        let rep = sample_report();
        let seal1 = seal_report(&rep);
        let seal2 = seal_report(&rep);
        assert_eq!(seal1.sha256_hex.len(), 64);
        assert_eq!(seal1.sha256_hex, seal2.sha256_hex);
        let html = render_html_report(&rep);
        assert!(html.contains(&seal1.sha256_hex));
        assert!(html.contains("Quick scan report"));
        assert!(html.contains("<svg"));
    }
}
