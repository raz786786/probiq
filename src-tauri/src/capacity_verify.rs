use chrono::Utc;
use serde::{Deserialize, Serialize};
use std::fs::{self, File};
use std::io::{Read, Seek, SeekFrom, Write};
use std::path::Path;
use std::time::Instant;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CapacityVerifyResult {
    pub drive_path: String,
    pub labelled_bytes: u64,
    pub tested_bytes: u64,
    pub verified_bytes: u64,
    pub percent_verified: f64,
    pub sampled_only: bool,
    pub counterfeit_flag: bool,
    pub confidence: String,
    pub verdict_line: String,
    pub duration_ms: u64,
}

pub fn is_same_physical_disk(target_disk: Option<u32>, sys_disk: Option<u32>) -> bool {
    match (target_disk, sys_disk) {
        (Some(t), Some(s)) => t == s,
        _ => false,
    }
}

#[cfg(target_os = "windows")]
pub fn windows_disk_number_for_drive(drive_letter: char) -> Option<u32> {
    use std::os::windows::process::CommandExt;
    let cmd = format!(
        "(Get-Partition -DriveLetter '{}' -ErrorAction SilentlyContinue).DiskNumber",
        drive_letter
    );
    let out = std::process::Command::new("powershell")
        .args(["-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-Command", &cmd])
        .creation_flags(0x08000000)
        .output()
        .ok()?;
    String::from_utf8_lossy(&out.stdout).trim().parse::<u32>().ok()
}

pub fn is_system_drive(mount_point: &str) -> bool {
    let trimmed = mount_point.trim();
    if trimmed == "/" || trimmed.eq_ignore_ascii_case("C:\\") || trimmed.eq_ignore_ascii_case("C:/") || trimmed.eq_ignore_ascii_case("C:") {
        return true;
    }
    if let Ok(sys_drive) = std::env::var("SystemDrive") {
        let sd = sys_drive.trim().to_uppercase();
        if !sd.is_empty() && trimmed.to_uppercase().starts_with(&sd) {
            return true;
        }
    }
    #[cfg(target_os = "windows")]
    {
        if let Some(target_letter) = trimmed.chars().next().filter(|c| c.is_ascii_alphabetic()) {
            let sys_letter = std::env::var("SystemDrive")
                .ok()
                .and_then(|s| s.chars().next())
                .unwrap_or('C');
            if target_letter.eq_ignore_ascii_case(&sys_letter) {
                return true;
            }
            if is_same_physical_disk(
                windows_disk_number_for_drive(target_letter),
                windows_disk_number_for_drive(sys_letter),
            ) {
                return true;
            }
        }
    }
    false
}

pub fn evaluate_capacity_verdict(
    verified_bytes: u64,
    expected_bytes: u64,
    sampled_only: bool,
    date_str: &str,
) -> (f64, bool, String, String) {
    let pct = if expected_bytes > 0 {
        (verified_bytes as f64 / expected_bytes as f64) * 100.0
    } else {
        0.0
    };
    let counterfeit = pct < 90.0;
    if counterfeit {
        return (
            pct,
            true,
            if sampled_only { "not_checked" } else { "verified" }.to_string(),
            format!(
                "Only {:.1}% of the labelled capacity read back correctly — strong counterfeit indicator.",
                pct
            ),
        );
    }
    if sampled_only {
        return (
            pct,
            false,
            "not_checked".to_string(),
            "Sampled check only — not proof of capacity.".to_string(),
        );
    }
    (
        pct,
        false,
        "verified".to_string(),
        format!("Capacity verified by full write+read on {}", date_str),
    )
}

pub fn run_capacity_engine(
    target_dir: &Path,
    write_bytes: u64,
    labelled_bytes: u64,
    sampled_only: bool,
) -> Result<CapacityVerifyResult, String> {
    let mount_str = target_dir.to_string_lossy().to_string();
    if is_system_drive(&mount_str) {
        return Err("Refusing to run capacity write verification on the system drive. Select an empty external/secondary drive only.".into());
    }
    run_capacity_engine_unchecked(target_dir, write_bytes, labelled_bytes, sampled_only)
}

pub fn run_capacity_engine_unchecked(
    target_dir: &Path,
    write_bytes: u64,
    labelled_bytes: u64,
    sampled_only: bool,
) -> Result<CapacityVerifyResult, String> {
    let start = Instant::now();
    fs::create_dir_all(target_dir).map_err(|e| e.to_string())?;
    let probe_path = target_dir.join(format!("probiq_cap_verify_{}.bin", std::process::id()));

    let chunk_size = 64 * 1024;
    let total_chunks = ((write_bytes as usize).max(chunk_size)) / chunk_size;
    let mut written: u64 = 0;

    {
        let mut f = File::create(&probe_path).map_err(|e| e.to_string())?;
        for idx in 0..total_chunks {
            let block = expected_block(idx, chunk_size);
            f.write_all(&block).map_err(|e| e.to_string())?;
            written += chunk_size as u64;
        }
        f.sync_all().map_err(|e| e.to_string())?;
    }

    let verified = verify_file_blocks(&probe_path, total_chunks, chunk_size)?;
    let _ = fs::remove_file(&probe_path);

    let today = Utc::now().format("%Y-%m-%d").to_string();
    let effective_labelled = if labelled_bytes > 0 { labelled_bytes } else { written };
    let (pct, counterfeit_flag, confidence, verdict_line) =
        evaluate_capacity_verdict(verified, effective_labelled, sampled_only, &today);

    Ok(CapacityVerifyResult {
        drive_path: target_dir.to_string_lossy().to_string(),
        labelled_bytes: effective_labelled,
        tested_bytes: written,
        verified_bytes: verified,
        percent_verified: pct,
        sampled_only,
        counterfeit_flag,
        confidence,
        verdict_line,
        duration_ms: start.elapsed().as_millis() as u64,
    })
}

pub fn expected_block(chunk_index: usize, chunk_size: usize) -> Vec<u8> {
    let mut buf = vec![0u8; chunk_size];
    let mut state: u64 = 0x9E37_79B9_7F4A_7C15 ^ ((chunk_index as u64).wrapping_add(1));
    for word in buf.chunks_exact_mut(8) {
        state ^= state << 13;
        state ^= state >> 7;
        state ^= state << 17;
        word.copy_from_slice(&state.to_le_bytes());
    }
    buf
}

pub fn verify_file_blocks(path: &Path, total_chunks: usize, chunk_size: usize) -> Result<u64, String> {
    let mut f = File::open(path).map_err(|e| e.to_string())?;
    f.seek(SeekFrom::Start(0)).map_err(|e| e.to_string())?;
    let mut read_buf = vec![0u8; chunk_size];
    let mut verified_bytes: u64 = 0;

    for idx in 0..total_chunks {
        match f.read_exact(&mut read_buf) {
            Ok(()) => {
                let exp = expected_block(idx, chunk_size);
                if read_buf == exp {
                    verified_bytes += chunk_size as u64;
                }
            }
            Err(_) => break,
        }
    }
    Ok(verified_bytes)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn system_drive_is_blocked() {
        assert!(is_system_drive("C:\\"));
        assert!(is_system_drive("/"));
        assert!(is_same_physical_disk(Some(0), Some(0)));
        assert!(!is_same_physical_disk(Some(1), Some(0)));
    }

    #[test]
    fn same_physical_disk_as_system_drive_is_blocked() {
        assert!(is_same_physical_disk(Some(0), Some(0)));
        assert!(!is_same_physical_disk(Some(2), Some(0)));
        assert!(!is_same_physical_disk(None, Some(0)));
    }

    #[test]
    fn corrupted_readback_triggers_counterfeit_flag() {
        let dir = std::env::temp_dir().join("probiq_cap_unit_test");
        let _ = fs::create_dir_all(&dir);
        let probe = dir.join("corrupt_test.bin");
        let chunk_size = 64 * 1024;
        let total_chunks = 4usize;

        {
            let mut f = File::create(&probe).unwrap();
            for idx in 0..total_chunks {
                let mut block = expected_block(idx, chunk_size);
                if idx >= 1 {
                    block[0] ^= 0xFF; // simulate loop-over / fake NAND overwrite
                }
                f.write_all(&block).unwrap();
            }
        }

        let verified = verify_file_blocks(&probe, total_chunks, chunk_size).unwrap();
        let _ = fs::remove_file(&probe);
        let _ = fs::remove_dir(&dir);

        let labelled = (total_chunks * chunk_size) as u64;
        let (pct, flag, _conf, line) = evaluate_capacity_verdict(verified, labelled, false, "2026-12-18");
        assert!(pct < 90.0);
        assert!(flag);
        assert!(line.contains("strong counterfeit indicator"));
        assert!(!line.to_lowercase().contains("genuine"));
    }
}
