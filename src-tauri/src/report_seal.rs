use crate::models::LaptopReport;
use ed25519_dalek::{Signature, Signer, SigningKey, Verifier, VerifyingKey};
use qrcode::render::svg;
use qrcode::QrCode;
use rand::rngs::OsRng;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SignedReportSeal {
    pub report_id: String,
    pub generated_at: String,
    pub app_version: String,
    pub profile_version: String,
    pub tier: String,
    pub sha256_hex: String,
    pub signature_hex: String,
    pub public_key_hex: String,
    pub qr_svg: String,
    pub qr_payload: String,
    pub signer_label: String,
    pub canonical_json: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ReportVerificationResult {
    pub matched: bool,
    pub message: String,
    pub expected_sha256: String,
    pub recomputed_sha256: String,
    pub signature_valid: bool,
    pub signer_label: String,
    pub generated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SignedReportEnvelope {
    pub report: LaptopReport,
    pub seal: SignedReportSeal,
}

pub fn canonicalize_report_json(report: &LaptopReport) -> String {
    let app_version = if report.app_version.trim().is_empty() {
        "4.0.0"
    } else {
        report.app_version.trim()
    };
    let profile_version = if report.profile_version.trim().is_empty() {
        "v4.0"
    } else {
        report.profile_version.trim()
    };
    let run_by = if report.run_by_user.trim().is_empty() {
        std::env::var("USERNAME")
            .or_else(|_| std::env::var("USER"))
            .unwrap_or_else(|_| "local-user".into())
    } else {
        report.run_by_user.clone()
    };
    let mut skipped: Vec<String> = if !report.skipped_summary.is_empty() {
        report.skipped_summary.clone()
    } else {
        report
            .tests
            .iter()
            .filter(|t| matches!(t.status.as_str(), "na" | "skipped" | "pending"))
            .map(|t| format!("{}:{}", t.id, t.status))
            .collect()
    };
    skipped.sort();

    let mut tests_sorted: Vec<serde_json::Value> = report
        .tests
        .iter()
        .map(|t| {
            serde_json::json!({
                "id": t.id,
                "name": t.name,
                "category": t.category,
                "kind": t.kind,
                "status": t.status,
                "confidence": if t.confidence.is_empty() { "not_checked" } else { t.confidence.as_str() },
                "confidence_note": t.confidence_note,
                "summary": t.summary,
                "details": t.details,
                "notes": t.notes,
                "checked_at": t.checked_at,
            })
        })
        .collect();
    tests_sorted.sort_by(|a, b| {
        a.get("id")
            .and_then(|v| v.as_str())
            .cmp(&b.get("id").and_then(|v| v.as_str()))
    });

    let gpus: Vec<String> = report
        .identity
        .gpus
        .iter()
        .map(|g| format!("{} ({})", g.name, g.vendor))
        .collect();

    let canonical = serde_json::json!({
        "app_version": app_version,
        "conditions": if report.conditions.trim().is_empty() { "Standard session" } else { report.conditions.trim() },
        "duration_ms": report.duration_ms,
        "full_profile_certified": report.full_profile_certified,
        "generated_at": report.generated_at,
        "hardware_fingerprint": {
            "arch": report.identity.arch,
            "cpu_brand": report.identity.cpu_brand,
            "gpus": gpus,
            "host_name": report.identity.host_name,
            "manufacturer": report.identity.manufacturer,
            "model": report.identity.model,
            "os_name": report.identity.os_name,
            "os_version": report.identity.os_version,
            "serial_number": report.identity.serial_number,
            "total_memory_gb": report.identity.total_memory_gb,
        },
        "profile_name": if report.profile_name.trim().is_empty() { "Quick scan" } else { report.profile_name.trim() },
        "profile_version": profile_version,
        "report_id": report.report_id,
        "run_by_user": run_by,
        "skipped_or_na": skipped,
        "tests": tests_sorted,
    });

    serde_json::to_string(&canonical).unwrap_or_else(|_| "{}".into())
}

pub fn compute_canonical_sha256(canonical_json: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(canonical_json.as_bytes());
    hex::encode(hasher.finalize())
}

fn load_or_create_device_signing_key() -> SigningKey {
    if let Ok(entry) = keyring::Entry::new("Probiq", "ed25519_device_signing_key") {
        if let Ok(existing_hex) = entry.get_password() {
            if let Ok(bytes) = hex::decode(existing_hex.trim()) {
                if bytes.len() == 32 {
                    let mut arr = [0u8; 32];
                    arr.copy_from_slice(&bytes);
                    return SigningKey::from_bytes(&arr);
                }
            }
        }
        let fresh = SigningKey::generate(&mut OsRng);
        let _ = entry.set_password(&hex::encode(fresh.to_bytes()));
        return fresh;
    }
    SigningKey::generate(&mut OsRng)
}

pub fn build_qr_svg(payload: &str) -> String {
    match QrCode::new(payload.as_bytes()) {
        Ok(code) => code
            .render::<svg::Color>()
            .min_dimensions(88, 88)
            .dark_color(svg::Color("#0a0f0c"))
            .light_color(svg::Color("#ffffff"))
            .build(),
        Err(_) => String::from(
            r##"<svg xmlns="http://www.w3.org/2000/svg" width="88" height="88" viewBox="0 0 88 88"><rect width="88" height="88" fill="#ffffff" stroke="#cbd5e1"/></svg>"##,
        ),
    }
}

pub fn seal_report(report: &LaptopReport) -> SignedReportSeal {
    let app_version = if report.app_version.trim().is_empty() {
        "4.0.0".to_string()
    } else {
        report.app_version.clone()
    };
    let profile_version = if report.profile_version.trim().is_empty() {
        "v4.0".to_string()
    } else {
        report.profile_version.clone()
    };
    let tier = if report.full_profile_certified {
        "Full profile (certified)"
    } else {
        "Quick scan report"
    }
    .to_string();

    let canonical_json = canonicalize_report_json(report);
    let sha256_hex = compute_canonical_sha256(&canonical_json);
    let signing_key = load_or_create_device_signing_key();
    let signature: Signature = signing_key.sign(sha256_hex.as_bytes());
    let public_key_hex = hex::encode(signing_key.verifying_key().to_bytes());
    let signature_hex = hex::encode(signature.to_bytes());
    let passed = report.tests.iter().filter(|t| t.status == "pass").count();
    let failed = report.tests.iter().filter(|t| t.status == "fail").count();
    let verdict = if failed > 0 { "ISSUES" } else if passed > 0 { "OK" } else { "INCOMPLETE" };
    let hash_prefix: String = sha256_hex.chars().take(12).collect();
    let qr_payload = format!(
        "PROBIQ|OFFLINE|{}|{}|{}|{}",
        report.identity.model, verdict, report.generated_at, hash_prefix
    );
    let qr_svg = build_qr_svg(&qr_payload);
    let signer_label = format!(
        "offline seal — {} ({})",
        report.identity.host_name,
        public_key_hex.chars().take(12).collect::<String>()
    );

    SignedReportSeal {
        report_id: report.report_id.clone(),
        generated_at: report.generated_at.clone(),
        app_version,
        profile_version,
        tier,
        sha256_hex,
        signature_hex,
        public_key_hex,
        qr_svg,
        qr_payload,
        signer_label,
        canonical_json,
    }
}

pub fn verify_report_json(json_input: &str) -> Result<ReportVerificationResult, String> {
    let envelope: SignedReportEnvelope = serde_json::from_str(json_input)
        .map_err(|e| format!("Invalid signed report JSON: {}", e))?;
    let recomputed_canonical = canonicalize_report_json(&envelope.report);
    let recomputed_sha256 = compute_canonical_sha256(&recomputed_canonical);
    let hash_matched = recomputed_sha256.eq_ignore_ascii_case(&envelope.seal.sha256_hex);

    let sig_valid = (|| -> Option<bool> {
        let pk_bytes = hex::decode(&envelope.seal.public_key_hex).ok()?;
        let sig_bytes = hex::decode(&envelope.seal.signature_hex).ok()?;
        let pk_arr: [u8; 32] = pk_bytes.try_into().ok()?;
        let sig_arr: [u8; 64] = sig_bytes.try_into().ok()?;
        let vk = VerifyingKey::from_bytes(&pk_arr).ok()?;
        let sig = Signature::from_bytes(&sig_arr);
        Some(vk.verify(recomputed_sha256.as_bytes(), &sig).is_ok())
    })()
    .unwrap_or(false);

    let matched = hash_matched && sig_valid;
    let message = if matched {
        format!(
            "MATCH — Report hash & Ed25519 signature verified locally ({}).",
            envelope.seal.signer_label
        )
    } else {
        "This report was changed after it was signed — do not trust it.".to_string()
    };

    Ok(ReportVerificationResult {
        matched,
        message,
        expected_sha256: envelope.seal.sha256_hex,
        recomputed_sha256,
        signature_valid: sig_valid,
        signer_label: envelope.seal.signer_label,
        generated_at: envelope.seal.generated_at,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::{GpuInfo, LaptopTestItem, SystemIdentity};

    fn sample_report() -> LaptopReport {
        LaptopReport {
            report_id: "seal-001".into(),
            generated_at: "2026-12-18T00:00:00Z".into(),
            inspector_note: "Quick scan".into(),
            app_version: "4.0.0".into(),
            profile_version: "v4.0".into(),
            profile_name: "Quick scan".into(),
            duration_ms: 4200,
            conditions: "AC plugged, Balanced".into(),
            run_by_user: "tester".into(),
            skipped_summary: vec![],
            full_profile_certified: false,
            identity: SystemIdentity {
                status: "pass".into(),
                os_platform: "windows".into(),
                os_name: "Windows".into(),
                os_version: "11".into(),
                kernel_version: "22631".into(),
                arch: "x86_64".into(),
                host_name: "TEST-HOST".into(),
                manufacturer: "Lenovo".into(),
                model: "ThinkPad T480".into(),
                serial_number: "PF123456".into(),
                cpu_brand: "Intel Core i5-8350U".into(),
                total_memory_gb: 16.0,
                gpus: vec![GpuInfo {
                    name: "Intel UHD 620".into(),
                    vendor: "Intel".into(),
                    details: "".into(),
                }],
                summary: "".into(),
            },
            tests: vec![LaptopTestItem {
                id: "cpu".into(),
                name: "CPU".into(),
                category: "CPU & Processor".into(),
                kind: "auto".into(),
                status: "pass".into(),
                summary: "CPU healthy".into(),
                details: "4 cores".into(),
                notes: "".into(),
                plain_explanation: "".into(),
                confidence: "verified".into(),
                confidence_note: "Measured by Probiq".into(),
                checked_at: Some("2026-12-18T00:00:00Z".into()),
            }],
        }
    }

    #[test]
    fn tampering_one_char_causes_mismatch() {
        let rep = sample_report();
        let seal = seal_report(&rep);
        assert_eq!(seal.sha256_hex.len(), 64);
        assert!(seal.qr_payload.contains("PROBIQ|OFFLINE"));
        assert!(seal.qr_svg.contains("<svg"));

        let signed_json = serde_json::to_string(&SignedReportEnvelope {
            report: rep.clone(),
            seal: seal.clone(),
        })
        .unwrap();
        let ok_res = verify_report_json(&signed_json).expect("verify ok");
        assert!(ok_res.matched);
        assert!(ok_res.message.contains("MATCH"));

        let tampered_json = signed_json.replacen("CPU healthy", "CPU healtht", 1);
        let bad_res = verify_report_json(&tampered_json).expect("verify tampered");
        assert!(!bad_res.matched);
        assert_ne!(bad_res.recomputed_sha256, bad_res.expected_sha256);
        assert_eq!(
            bad_res.message,
            "This report was changed after it was signed — do not trust it."
        );
    }
}
