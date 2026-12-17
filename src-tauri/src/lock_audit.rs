use crate::platform::collect_battery_health;
use serde::{Deserialize, Serialize};
use std::process::Command;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LockAuditCheckRow {
    pub id: String,
    pub label: String,
    pub status: String,
    pub confidence: String,
    pub value: String,
    pub note: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LockAuditSummary {
    pub mdm_status: String,
    pub computrace_status: String,
    pub win11_eligible: bool,
    pub win11_note: String,
    pub bios_release_date: String,
    pub battery_cycle_count: Option<u32>,
    pub age_flag: String,
    pub checks: Vec<LockAuditCheckRow>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SerialTripleMatchResult {
    pub sticker_vs_bios: String,
    pub bios_vs_oem: String,
    pub sticker_vs_oem: String,
    pub all_matched: bool,
    pub ship_date_note: String,
}

pub fn parse_dsregcmd_output(raw: &str) -> (&'static str, String) {
    let lower = raw.to_lowercase();
    let entra_joined = lower.contains("azureadjoined : yes") || lower.contains("enterprisejoined : yes");
    let domain_joined = lower.contains("domainjoined : yes");
    let mdm_url = raw
        .lines()
        .find(|l| l.to_lowercase().contains("mdmurl") && l.contains(':'))
        .map(|l| l.split_once(':').map(|(_, v)| v.trim()).unwrap_or(""))
        .unwrap_or("")
        .to_string();

    if entra_joined || domain_joined || !mdm_url.is_empty() {
        return (
            "enrolled",
            format!(
                "Enrolled — walk away (EntraJoined={}, DomainJoined={}, MdmUrl={})",
                entra_joined,
                domain_joined,
                if mdm_url.is_empty() { "None" } else { &mdm_url }
            ),
        );
    }
    if lower.contains("azureadjoined : no") && lower.contains("domainjoined : no") {
        return (
            "not_enrolled",
            "Not enrolled (dsregcmd /status shows AzureAdJoined: NO, DomainJoined: NO)".to_string(),
        );
    }
    (
        "not_checked",
        "Not checked — dsregcmd output unavailable or incomplete".to_string(),
    )
}

pub fn classify_computrace_state(raw: &str) -> (&'static str, &'static str) {
    let lower = raw.to_lowercase();
    if lower.contains("activated") && !lower.contains("not activated") && !lower.contains("deactivated") {
        return (
            "activated",
            "Activated = walk away — can remote lock/wipe, survives SSD swap and clean install",
        );
    }
    if lower.contains("permanently disabled") || lower.contains("disabled") {
        return ("disabled", "Disabled = clean (permanently deactivated)");
    }
    if lower.contains("not activated") || lower.contains("enabled") {
        return (
            "enabled_not_activated",
            "Enabled/Not Activated = BIOS hook only — disable permanently in BIOS if buying",
        );
    }
    (
        "not_checked",
        "Not checked — could not read Computrace/Absolute status from OS; inspect BIOS Security menu manually",
    )
}

pub fn evaluate_age_vs_cycles(cycles: Option<u32>, seller_claims_new: bool) -> String {
    match cycles {
        Some(c) if seller_claims_new && c >= 80 => format!(
            "Refurbished-as-new warning: {} cycles recorded (genuine new units typically show 0–5 cycles; 80–400 cycles indicates prior use)",
            c
        ),
        Some(c) if c <= 5 => format!("{} cycles (consistent with new/unused range 0–5 cycles)", c),
        Some(c) => format!("{} battery cycle(s) recorded", c),
        None => "Cycle count unavailable from firmware".to_string(),
    }
}

pub fn evaluate_serial_triple_match(
    chassis_sticker: &str,
    bios_serial: &str,
    oem_portal_serial: &str,
    oem_ship_date: &str,
    seller_claimed_age: &str,
) -> SerialTripleMatchResult {
    let norm = |s: &str| s.trim().to_uppercase();
    let s1 = norm(chassis_sticker);
    let s2 = norm(bios_serial);
    let s3 = norm(oem_portal_serial);

    let cmp_pair = |a: &str, b: &str| -> String {
        if a.is_empty() || b.is_empty() {
            "NOT CHECKED".to_string()
        } else if a == b {
            "MATCH".to_string()
        } else {
            "MISMATCH".to_string()
        }
    };

    let p1 = cmp_pair(&s1, &s2);
    let p2 = cmp_pair(&s2, &s3);
    let p3 = cmp_pair(&s1, &s3);
    let all_matched = p1 == "MATCH" && p2 == "MATCH" && p3 == "MATCH";
    let ship_date_note = if oem_ship_date.trim().is_empty() && seller_claimed_age.trim().is_empty() {
        "No ship date or claimed age entered".to_string()
    } else {
        format!(
            "OEM ship date: {} vs Seller claimed age: {}",
            if oem_ship_date.trim().is_empty() { "Not fetched" } else { oem_ship_date.trim() },
            if seller_claimed_age.trim().is_empty() { "Not entered" } else { seller_claimed_age.trim() }
        )
    };

    SerialTripleMatchResult {
        sticker_vs_bios: p1,
        bios_vs_oem: p2,
        sticker_vs_oem: p3,
        all_matched,
        ship_date_note,
    }
}

fn check_win11_cpu_family(cpu_brand: &str) -> bool {
    let lower = cpu_brand.to_lowercase();
    if lower.contains("ultra") || lower.contains("ryzen") {
        // Ryzen 2000+ (except very old 1xxx) or Core Ultra
        return !lower.contains("ryzen 3 1") && !lower.contains("ryzen 5 1") && !lower.contains("ryzen 7 1");
    }
    if let Some(idx) = lower.find("i7-").or_else(|| lower.find("i5-")).or_else(|| lower.find("i3-")).or_else(|| lower.find("i9-")) {
        let rest = &lower[idx + 3..];
        let digits: String = rest.chars().take_while(|c| c.is_ascii_digit()).collect();
        if let Ok(model) = digits.parse::<u32>() {
            return model >= 8000;
        }
    }
    false
}

pub fn run_lock_audit(cpu_brand: &str, bios_release_date: &str, tpm_ready: bool, secure_boot: bool) -> LockAuditSummary {
    let battery = collect_battery_health();
    let cycles = battery.cycle_count;

    #[cfg(target_os = "windows")]
    let dsreg_raw = {
        use std::os::windows::process::CommandExt;
        Command::new("dsregcmd")
            .arg("/status")
            .creation_flags(0x08000000)
            .output()
            .ok()
            .map(|o| String::from_utf8_lossy(&o.stdout).to_string())
            .unwrap_or_default()
    };
    #[cfg(target_os = "macos")]
    let dsreg_raw = Command::new("profiles")
        .args(["status", "-type", "enrollment"])
        .output()
        .ok()
        .map(|o| String::from_utf8_lossy(&o.stdout).to_string())
        .unwrap_or_default();
    #[cfg(target_os = "linux")]
    let dsreg_raw = String::new();

    #[cfg(target_os = "windows")]
    let (mdm_state, mdm_msg) = parse_dsregcmd_output(&dsreg_raw);
    #[cfg(target_os = "macos")]
    let (mdm_state, mdm_msg) = if dsreg_raw.to_lowercase().contains("enrolled via dep: yes") {
        ("enrolled", format!("MDM/DEP enrolled — walk away ({})", dsreg_raw.trim()))
    } else if dsreg_raw.is_empty() {
        ("not_checked", "Not checked — profiles command returned empty".to_string())
    } else {
        ("not_enrolled", format!("Not enrolled ({})", dsreg_raw.trim()))
    };
    #[cfg(target_os = "linux")]
    let (mdm_state, mdm_msg) = {
        let _ = dsreg_raw;
        ("not_checked", "Not checked — no MDM equivalent read on Linux".to_string())
    };

    #[cfg(target_os = "windows")]
    let comp_raw = {
        use std::os::windows::process::CommandExt;
        Command::new("powershell")
            .args([
                "-NoProfile",
                "-NonInteractive",
                "-WindowStyle",
                "Hidden",
                "-Command",
                "Get-Service -Name rpcnet,rpcnetp -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Status",
            ])
            .creation_flags(0x08000000)
            .output()
            .ok()
            .map(|o| {
                let s = String::from_utf8_lossy(&o.stdout).trim().to_string();
                if s.is_empty() { "not_checked".into() } else { format!("rpcnet service status: {}", s) }
            })
            .unwrap_or_default()
    };
    #[cfg(not(target_os = "windows"))]
    let comp_raw = String::new();

    let (comp_state, comp_msg) = classify_computrace_state(&comp_raw);
    let win11_cpu_ok = check_win11_cpu_family(cpu_brand);
    let win11_eligible = win11_cpu_ok && tpm_ready && secure_boot;
    let win11_note = format!(
        "{} (CPU >= 8th-gen/Ryzen 2000+: {}, TPM 2.0: {}, Secure Boot: {}; note: Windows 10 support ended 14 Oct 2025)",
        if win11_eligible { "Eligible for Windows 11" } else { "Not eligible / requires attention" },
        win11_cpu_ok,
        tpm_ready,
        secure_boot
    );

    let age_flag = evaluate_age_vs_cycles(cycles, false);

    let checks = vec![
        LockAuditCheckRow {
            id: "bios_supervisor_pw".into(),
            label: "BIOS / Supervisor Password".into(),
            status: "not_checked".into(),
            confidence: "cannot_verify".into(),
            value: "Cannot verify in software".into(),
            note: "Reboot to BIOS (Dell F2, HP F10, Lenovo F1/Enter) and try changing a setting. On ThinkPad/EliteBook/Latitude, this password lives in a separate EC/security chip — a CMOS-battery pull does NOT clear it.".into(),
        },
        LockAuditCheckRow {
            id: "computrace".into(),
            label: "Absolute / Computrace".into(),
            status: comp_state.into(),
            confidence: if comp_state == "not_checked" { "not_checked".into() } else { "consistent".into() },
            value: comp_msg.into(),
            note: "OS check cannot prove BIOS persistence if disabled in Windows; inspect BIOS Security menu directly.".into(),
        },
        LockAuditCheckRow {
            id: "mdm_autopilot".into(),
            label: "MDM / Entra Autopilot Enrollment".into(),
            status: mdm_state.into(),
            confidence: if mdm_state == "not_checked" { "not_checked".into() } else { "verified".into() },
            value: mdm_msg.clone(),
            note: "Run via dsregcmd /status (Windows) or profiles (macOS). Any enrolled state is a walk-away warning.".into(),
        },
        LockAuditCheckRow {
            id: "win11_eligibility".into(),
            label: "TPM 2.0 / Secure Boot / Win11 Eligibility".into(),
            status: if win11_eligible { "pass".into() } else { "warning".into() },
            confidence: if tpm_ready { "consistent".into() } else { "not_checked".into() },
            value: win11_note.clone(),
            note: "Win10 support ended 14 Oct 2025.".into(),
        },
        LockAuditCheckRow {
            id: "first_boot_cycles".into(),
            label: "BIOS Date & Battery Cycle Age Check".into(),
            status: "consistent".into(),
            confidence: if cycles.is_some() { "verified".into() } else { "not_checked".into() },
            value: format!("BIOS Date: {} | {}", if bios_release_date.is_empty() { "Unknown" } else { bios_release_date }, age_flag),
            note: "Genuine-new units typically show 0–5 battery cycles; 80–400 cycles on a unit sold as new flags refurbished-as-new.".into(),
        },
    ];

    LockAuditSummary {
        mdm_status: mdm_msg,
        computrace_status: comp_msg.to_string(),
        win11_eligible,
        win11_note,
        bios_release_date: bios_release_date.to_string(),
        battery_cycle_count: cycles,
        age_flag,
        checks,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dsregcmd_parses_clean_and_enrolled_states() {
        let clean = "AzureAdJoined : NO\nEnterpriseJoined : NO\nDomainJoined : NO\n";
        let (st, msg) = parse_dsregcmd_output(clean);
        assert_eq!(st, "not_enrolled");
        assert!(msg.contains("Not enrolled"));

        let enrolled = "AzureAdJoined : YES\nMdmUrl : https://enrollment.manage.microsoft.com\n";
        let (st2, msg2) = parse_dsregcmd_output(enrolled);
        assert_eq!(st2, "enrolled");
        assert!(msg2.contains("walk away"));
    }

    #[test]
    fn serial_triple_match_flags_any_pair_mismatch() {
        let bad = evaluate_serial_triple_match("PF111", "PF111", "PF222", "2024-01-01", "6 months");
        assert!(!bad.all_matched);
        assert_eq!(bad.sticker_vs_bios, "MATCH");
        assert_eq!(bad.bios_vs_oem, "MISMATCH");
        assert_eq!(bad.sticker_vs_oem, "MISMATCH");

        let ok = evaluate_serial_triple_match("pf111", "PF111", "PF111", "2025-11-01", "1 year");
        assert!(ok.all_matched);
    }
}
