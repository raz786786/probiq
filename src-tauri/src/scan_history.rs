use aes_gcm::aead::{Aead, KeyInit, OsRng};
use aes_gcm::{AeadCore, Aes256Gcm, Nonce};
use rand::RngCore;
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ScanHistoryEntry {
    pub id: String,
    pub fingerprint: String,
    pub timestamp: String,
    pub app_version: String,
    pub profile_version: String,
    pub profile_name: String,
    pub duration_ms: u64,
    pub conditions: String,
    pub passed: u32,
    pub warning: u32,
    pub fail: u32,
    pub battery_health_pct: Option<f64>,
    pub max_temp_c: Option<f64>,
    pub boot_time_sec: Option<f64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LegacyHistoryEntry {
    pub timestamp: String,
    pub passed: u32,
    pub warning: u32,
    pub fail: u32,
    #[serde(default, rename = "dedMin")]
    pub ded_min: Option<u32>,
    #[serde(default, rename = "dedMax")]
    pub ded_max: Option<u32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ScanDeltaSummary {
    pub latest_id: String,
    pub previous_id: String,
    pub same_profile: bool,
    pub profile_note: String,
    pub passed_delta: i32,
    pub warning_delta: i32,
    pub fail_delta: i32,
    pub battery_health_delta: Option<f64>,
    pub temp_delta_c: Option<f64>,
}

fn default_history_enc_path() -> PathBuf {
    let base = std::env::var_os("APPDATA")
        .or_else(|| std::env::var_os("XDG_CONFIG_HOME"))
        .or_else(|| std::env::var_os("HOME"))
        .map(PathBuf::from)
        .unwrap_or_else(std::env::temp_dir);
    let dir = base.join("Probiq");
    let _ = fs::create_dir_all(&dir);
    dir.join("scan_history.sqlite.enc")
}

fn load_or_create_history_key() -> [u8; 32] {
    if let Ok(entry) = keyring::Entry::new("Probiq", "scan_history_aes256_key") {
        if let Ok(existing_hex) = entry.get_password() {
            if let Ok(bytes) = hex::decode(existing_hex.trim()) {
                if bytes.len() == 32 {
                    let mut arr = [0u8; 32];
                    arr.copy_from_slice(&bytes);
                    return arr;
                }
            }
        }
        let mut fresh = [0u8; 32];
        OsRng.fill_bytes(&mut fresh);
        let _ = entry.set_password(&hex::encode(fresh));
        return fresh;
    }
    let mut ephemeral = [0u8; 32];
    OsRng.fill_bytes(&mut ephemeral);
    ephemeral
}

fn decrypt_sqlite_bytes(enc_path: &Path, key: &[u8; 32]) -> Result<Option<Vec<u8>>, String> {
    if !enc_path.exists() {
        return Ok(None);
    }
    let blob = fs::read(enc_path).map_err(|e| e.to_string())?;
    if blob.len() < 12 + 16 {
        return Err("Encrypted history blob truncated".into());
    }
    let (nonce_bytes, ciphertext) = blob.split_at(12);
    let cipher = Aes256Gcm::new_from_slice(key).map_err(|e| e.to_string())?;
    let nonce = Nonce::from_slice(nonce_bytes);
    let plaintext = cipher
        .decrypt(nonce, ciphertext)
        .map_err(|_| "Failed to decrypt scan history database".to_string())?;
    Ok(Some(plaintext))
}

fn encrypt_and_write_sqlite_bytes(enc_path: &Path, key: &[u8; 32], db_bytes: &[u8]) -> Result<(), String> {
    let cipher = Aes256Gcm::new_from_slice(key).map_err(|e| e.to_string())?;
    let nonce = Aes256Gcm::generate_nonce(&mut OsRng);
    let ciphertext = cipher
        .encrypt(&nonce, db_bytes)
        .map_err(|_| "Failed to encrypt scan history database".to_string())?;
    let mut out = Vec::with_capacity(12 + ciphertext.len());
    out.extend_from_slice(nonce.as_slice());
    out.extend_from_slice(&ciphertext);
    if let Some(parent) = enc_path.parent() {
        let _ = fs::create_dir_all(parent);
    }
    fs::write(enc_path, &out).map_err(|e| e.to_string())
}

fn open_decrypted_db(enc_path: &Path, key: &[u8; 32]) -> Result<(Connection, PathBuf), String> {
    let temp_db = std::env::temp_dir().join(format!("probiq_hist_work_{}.sqlite", std::process::id()));
    if let Some(plain) = decrypt_sqlite_bytes(enc_path, key)? {
        fs::write(&temp_db, &plain).map_err(|e| e.to_string())?;
    } else if temp_db.exists() {
        let _ = fs::remove_file(&temp_db);
    }

    let conn = Connection::open(&temp_db).map_err(|e| e.to_string())?;
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS scans (
            id TEXT PRIMARY KEY,
            fingerprint TEXT NOT NULL,
            timestamp TEXT NOT NULL,
            app_version TEXT NOT NULL,
            profile_version TEXT NOT NULL,
            profile_name TEXT NOT NULL,
            duration_ms INTEGER NOT NULL,
            conditions TEXT NOT NULL,
            passed INTEGER NOT NULL,
            warning INTEGER NOT NULL,
            fail INTEGER NOT NULL,
            battery_health_pct REAL,
            max_temp_c REAL,
            boot_time_sec REAL
        );",
    )
    .map_err(|e| e.to_string())?;
    Ok((conn, temp_db))
}

fn commit_and_close_db(conn: Connection, temp_db: PathBuf, enc_path: &Path, key: &[u8; 32]) -> Result<(), String> {
    drop(conn);
    let bytes = fs::read(&temp_db).map_err(|e| e.to_string())?;
    let _ = fs::remove_file(&temp_db);
    encrypt_and_write_sqlite_bytes(enc_path, key, &bytes)
}

pub fn save_scan_entry_at(enc_path: &Path, key: &[u8; 32], entry: ScanHistoryEntry) -> Result<(), String> {
    let (conn, temp_db) = open_decrypted_db(enc_path, key)?;
    conn.execute(
        "INSERT OR REPLACE INTO scans
         (id, fingerprint, timestamp, app_version, profile_version, profile_name, duration_ms, conditions, passed, warning, fail, battery_health_pct, max_temp_c, boot_time_sec)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14)",
        params![
            entry.id,
            entry.fingerprint,
            entry.timestamp,
            entry.app_version,
            entry.profile_version,
            entry.profile_name,
            entry.duration_ms as i64,
            entry.conditions,
            entry.passed,
            entry.warning,
            entry.fail,
            entry.battery_health_pct,
            entry.max_temp_c,
            entry.boot_time_sec
        ],
    )
    .map_err(|e| e.to_string())?;
    commit_and_close_db(conn, temp_db, enc_path, key)
}

pub fn list_scan_entries_at(enc_path: &Path, key: &[u8; 32], fingerprint: &str) -> Result<Vec<ScanHistoryEntry>, String> {
    let (conn, temp_db) = open_decrypted_db(enc_path, key)?;
    let mut stmt = conn
        .prepare(
            "SELECT id, fingerprint, timestamp, app_version, profile_version, profile_name, duration_ms, conditions, passed, warning, fail, battery_health_pct, max_temp_c, boot_time_sec
             FROM scans
             WHERE fingerprint = ?1 OR ?1 = ''
             ORDER BY timestamp DESC
             LIMIT 100",
        )
        .map_err(|e| e.to_string())?;

    let rows = stmt
        .query_map(params![fingerprint], |r| {
            Ok(ScanHistoryEntry {
                id: r.get(0)?,
                fingerprint: r.get(1)?,
                timestamp: r.get(2)?,
                app_version: r.get(3)?,
                profile_version: r.get(4)?,
                profile_name: r.get(5)?,
                duration_ms: r.get::<_, i64>(6)? as u64,
                conditions: r.get(7)?,
                passed: r.get(8)?,
                warning: r.get(9)?,
                fail: r.get(10)?,
                battery_health_pct: r.get(11)?,
                max_temp_c: r.get(12)?,
                boot_time_sec: r.get(13)?,
            })
        })
        .map_err(|e| e.to_string())?;

    let mut list = Vec::new();
    for item in rows {
        if let Ok(entry) = item {
            list.push(entry);
        }
    }
    drop(stmt);
    commit_and_close_db(conn, temp_db, enc_path, key)?;
    Ok(list)
}

pub fn migrate_legacy_entries_at(
    enc_path: &Path,
    key: &[u8; 32],
    fingerprint: &str,
    legacy: Vec<LegacyHistoryEntry>,
) -> Result<usize, String> {
    let mut imported = 0usize;
    for (idx, old) in legacy.into_iter().enumerate() {
        let entry = ScanHistoryEntry {
            id: format!("legacy-{}-{}", old.timestamp, idx),
            fingerprint: fingerprint.to_string(),
            timestamp: old.timestamp,
            app_version: "2.2.2".to_string(),
            profile_version: "v2.2.2".to_string(),
            profile_name: "Legacy quick scan (migrated)".to_string(),
            duration_ms: 0,
            conditions: "Imported from v2.2.2 localStorage".to_string(),
            passed: old.passed,
            warning: old.warning,
            fail: old.fail,
            battery_health_pct: None,
            max_temp_c: None,
            boot_time_sec: None,
        };
        save_scan_entry_at(enc_path, key, entry)?;
        imported += 1;
    }
    Ok(imported)
}

pub fn compare_scans(latest: &ScanHistoryEntry, previous: &ScanHistoryEntry) -> ScanDeltaSummary {
    let same_profile = latest.profile_name == previous.profile_name
        && latest.profile_version == previous.profile_version;
    let profile_note = if same_profile {
        format!("Same profile ({} {}) as {}", latest.profile_name, latest.profile_version, previous.timestamp)
    } else {
        format!(
            "different profile from {} (was {} {}, now {} {})",
            previous.timestamp,
            previous.profile_name,
            previous.profile_version,
            latest.profile_name,
            latest.profile_version
        )
    };
    let battery_health_delta = match (latest.battery_health_pct, previous.battery_health_pct) {
        (Some(a), Some(b)) => Some(((a - b) * 10.0).round() / 10.0),
        _ => None,
    };
    let temp_delta_c = match (latest.max_temp_c, previous.max_temp_c) {
        (Some(a), Some(b)) => Some(((a - b) * 10.0).round() / 10.0),
        _ => None,
    };

    ScanDeltaSummary {
        latest_id: latest.id.clone(),
        previous_id: previous.id.clone(),
        same_profile,
        profile_note,
        passed_delta: latest.passed as i32 - previous.passed as i32,
        warning_delta: latest.warning as i32 - previous.warning as i32,
        fail_delta: latest.fail as i32 - previous.fail as i32,
        battery_health_delta,
        temp_delta_c,
    }
}

pub fn save_scan_entry(entry: ScanHistoryEntry) -> Result<(), String> {
    let path = default_history_enc_path();
    let key = load_or_create_history_key();
    save_scan_entry_at(&path, &key, entry)
}

pub fn list_scan_entries(fingerprint: String) -> Result<Vec<ScanHistoryEntry>, String> {
    let path = default_history_enc_path();
    let key = load_or_create_history_key();
    list_scan_entries_at(&path, &key, &fingerprint)
}

pub fn migrate_legacy_history(fingerprint: String, legacy: Vec<LegacyHistoryEntry>) -> Result<usize, String> {
    let path = default_history_enc_path();
    let key = load_or_create_history_key();
    migrate_legacy_entries_at(&path, &key, &fingerprint, legacy)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn migrates_v222_history_entry_into_timeline() {
        let enc = std::env::temp_dir().join("probiq_test_hist_migrate.sqlite.enc");
        let _ = fs::remove_file(&enc);
        let key = [0x42u8; 32];
        let count = migrate_legacy_entries_at(
            &enc,
            &key,
            "FP-T480-01",
            vec![LegacyHistoryEntry {
                timestamp: "2026-12-12T10:00:00Z".into(),
                passed: 64,
                warning: 3,
                fail: 1,
                ded_min: Some(120),
                ded_max: Some(250),
            }],
        )
        .expect("migration");
        assert_eq!(count, 1);

        let rows = list_scan_entries_at(&enc, &key, "FP-T480-01").expect("list");
        assert_eq!(rows.len(), 1);
        assert_eq!(rows[0].passed, 64);
        assert_eq!(rows[0].app_version, "2.2.2");
        let _ = fs::remove_file(&enc);
    }

    #[test]
    fn encrypted_db_cannot_be_opened_as_plain_sqlite() {
        let enc = std::env::temp_dir().join("probiq_test_hist_enc.sqlite.enc");
        let _ = fs::remove_file(&enc);
        let key = [0x77u8; 32];
        save_scan_entry_at(
            &enc,
            &key,
            ScanHistoryEntry {
                id: "s1".into(),
                fingerprint: "FP-1".into(),
                timestamp: "2026-12-18T00:00:00Z".into(),
                app_version: "2.5.0".into(),
                profile_version: "v2.5".into(),
                profile_name: "Quick scan".into(),
                duration_ms: 5000,
                conditions: "AC".into(),
                passed: 68,
                warning: 2,
                fail: 0,
                battery_health_pct: Some(88.0),
                max_temp_c: Some(74.0),
                boot_time_sec: Some(9.2),
            },
        )
        .expect("save encrypted");

        let raw_header = fs::read(&enc).unwrap();
        assert!(!raw_header.starts_with(b"SQLite format 3"));
        let plain_conn = Connection::open(&enc).unwrap();
        let plain_res: Result<i64, _> = plain_conn.query_row("SELECT COUNT(*) FROM scans", [], |r| r.get(0));
        assert!(plain_res.is_err());
        drop(plain_conn);
        let _ = fs::remove_file(&enc);
    }

    #[test]
    fn different_profile_retest_flags_mismatch() {
        let a = ScanHistoryEntry {
            id: "a".into(),
            fingerprint: "FP".into(),
            timestamp: "2026-12-18T01:00:00Z".into(),
            app_version: "2.5.0".into(),
            profile_version: "v2.5".into(),
            profile_name: "Sustained (20 min)".into(),
            duration_ms: 1200000,
            conditions: "AC".into(),
            passed: 70,
            warning: 0,
            fail: 0,
            battery_health_pct: Some(86.0),
            max_temp_c: Some(81.0),
            boot_time_sec: None,
        };
        let b = ScanHistoryEntry {
            id: "b".into(),
            profile_name: "Quick scan".into(),
            timestamp: "2026-12-10T01:00:00Z".into(),
            ..a.clone()
        };
        let delta = compare_scans(&a, &b);
        assert!(!delta.same_profile);
        assert!(delta.profile_note.contains("different profile from 2026-12-10T01:00:00Z"));
    }
}
