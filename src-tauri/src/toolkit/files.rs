use crate::toolkit::ps::{run_cmd, run_ps_json, run_ps_text};
use crate::toolkit::{fail_result, make_result, na_result, validate, ToolkitResult};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::fs::{self, File};
use std::io::Read;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant, SystemTime};

#[cfg(test)]
pub const KNOWN_IDS: &[&str] = &[
    "space_map",
    "large_files",
    "duplicate_finder",
    "old_downloads",
    "cleanup_targets",
    "clean_targets",
    "empty_recycle_bin",
    "dism_component_cleanup",
    "storage_sense_status",
    "compact_os_status",
];

fn human_bytes(bytes: u64) -> String {
    const GIB: f64 = 1024.0 * 1024.0 * 1024.0;
    const MIB: f64 = 1024.0 * 1024.0;
    const KIB: f64 = 1024.0;
    if bytes as f64 >= GIB {
        format!("{:.2} GiB", bytes as f64 / GIB)
    } else if bytes as f64 >= MIB {
        format!("{:.2} MiB", bytes as f64 / MIB)
    } else {
        format!("{:.1} KiB", bytes as f64 / KIB)
    }
}

fn dir_size_limited(root: &Path, deadline: Instant) -> u64 {
    let mut total = 0u64;
    let mut stack = vec![root.to_path_buf()];
    while let Some(dir) = stack.pop() {
        if Instant::now() >= deadline {
            break;
        }
        let Ok(entries) = fs::read_dir(&dir) else {
            continue;
        };
        for entry in entries.flatten() {
            if let Ok(meta) = entry.metadata() {
                if meta.is_file() {
                    total = total.saturating_add(meta.len());
                } else if meta.is_dir() && !meta.file_type().is_symlink() {
                    stack.push(entry.path());
                }
            }
        }
    }
    total
}

fn sha256_file(path: &Path) -> Option<String> {
    let mut f = File::open(path).ok()?;
    let mut hasher = Sha256::new();
    let mut buf = [0u8; 65536];
    loop {
        let n = f.read(&mut buf).ok()?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
    }
    Some(hex::encode(hasher.finalize()))
}

pub fn run(id: &str, params: &HashMap<String, String>, started: Instant) -> ToolkitResult {
    match id {
        "space_map" => space_map(id, params, started),
        "large_files" => large_files(id, params, started),
        "duplicate_finder" => duplicate_finder(id, params, started),
        "old_downloads" => old_downloads(id, started),
        "cleanup_targets" => cleanup_targets(id, started),
        "clean_targets" => clean_targets(id, params, started),
        "empty_recycle_bin" => empty_recycle_bin(id, started),
        "dism_component_cleanup" => dism_component_cleanup(id, started),
        "storage_sense_status" => storage_sense_status(id, started),
        "compact_os_status" => compact_os_status(id, started),
        _ => na_result(id, "Unknown files tool.", started),
    }
}

fn space_map(id: &str, params: &HashMap<String, String>, started: Instant) -> ToolkitResult {
    let folder = match params.get("folder").map(|v| validate::validate_folder(v)) {
        Some(Ok(p)) => p,
        Some(Err(e)) => return fail_result(id, e, started),
        None => return fail_result(id, "Folder is required.", started),
    };
    let deadline = Instant::now() + Duration::from_secs(60);
    let mut folder_sizes: Vec<(u64, String)> = Vec::new();
    let mut files: Vec<(u64, String)> = Vec::new();

    if let Ok(entries) = fs::read_dir(&folder) {
        for entry in entries.flatten() {
            if Instant::now() >= deadline {
                break;
            }
            let p = entry.path();
            if let Ok(meta) = entry.metadata() {
                if meta.is_dir() && !meta.file_type().is_symlink() {
                    let sz = dir_size_limited(&p, deadline);
                    folder_sizes.push((sz, p.display().to_string()));
                } else if meta.is_file() {
                    files.push((meta.len(), p.display().to_string()));
                }
            }
        }
    }
    folder_sizes.sort_by(|a, b| b.0.cmp(&a.0));
    files.sort_by(|a, b| b.0.cmp(&a.0));

    let mut rows = Vec::new();
    for (sz, path) in folder_sizes.into_iter().take(50) {
        rows.push(vec!["Folder".into(), human_bytes(sz), path]);
    }
    for (sz, path) in files.into_iter().take(50) {
        rows.push(vec!["File".into(), human_bytes(sz), path]);
    }
    make_result(
        id,
        "pass",
        format!("Mapped {} largest items under {}", rows.len(), folder.display()),
        "Shows top 50 subfolders and top 50 direct files (capped at 60 seconds).",
        vec!["Type".into(), "Size".into(), "Path".into()],
        rows,
        "",
        None,
        started,
    )
}

fn large_files(id: &str, params: &HashMap<String, String>, started: Instant) -> ToolkitResult {
    let folder = match params.get("folder").map(|v| validate::validate_folder(v)) {
        Some(Ok(p)) => p,
        Some(Err(e)) => return fail_result(id, e, started),
        None => return fail_result(id, "Folder is required.", started),
    };
    let min_mb = params.get("min_mb").and_then(|v| v.parse::<u64>().ok()).unwrap_or(100);
    let min_bytes = min_mb.saturating_mul(1024 * 1024);
    let deadline = Instant::now() + Duration::from_secs(60);
    let mut found: Vec<(u64, String)> = Vec::new();
    let mut stack = vec![folder.clone()];

    while let Some(dir) = stack.pop() {
        if Instant::now() >= deadline {
            break;
        }
        let Ok(entries) = fs::read_dir(&dir) else {
            continue;
        };
        for entry in entries.flatten() {
            let p = entry.path();
            if let Ok(meta) = entry.metadata() {
                if meta.is_file() && meta.len() >= min_bytes {
                    found.push((meta.len(), p.display().to_string()));
                } else if meta.is_dir() && !meta.file_type().is_symlink() {
                    stack.push(p);
                }
            }
        }
    }
    found.sort_by(|a, b| b.0.cmp(&a.0));
    let rows: Vec<Vec<String>> = found
        .into_iter()
        .take(100)
        .map(|(sz, path)| vec![human_bytes(sz), path])
        .collect();
    make_result(
        id,
        "info",
        format!("Found {} file(s) >= {} MB", rows.len(), min_mb),
        "Read-only scan sorted largest first (up to 100 rows).",
        vec!["Size".into(), "Path".into()],
        rows,
        "",
        None,
        started,
    )
}

fn duplicate_finder(id: &str, params: &HashMap<String, String>, started: Instant) -> ToolkitResult {
    let folder = match params.get("folder").map(|v| validate::validate_folder(v)) {
        Some(Ok(p)) => p,
        Some(Err(e)) => return fail_result(id, e, started),
        None => return fail_result(id, "Folder is required.", started),
    };
    let mut by_size: HashMap<u64, Vec<PathBuf>> = HashMap::new();
    let mut stack = vec![folder];
    let mut scanned = 0usize;
    while let Some(dir) = stack.pop() {
        if scanned >= 20_000 {
            break;
        }
        let Ok(entries) = fs::read_dir(&dir) else {
            continue;
        };
        for entry in entries.flatten() {
            if scanned >= 20_000 {
                break;
            }
            let p = entry.path();
            if let Ok(meta) = entry.metadata() {
                if meta.is_file() && meta.len() > 0 {
                    scanned += 1;
                    by_size.entry(meta.len()).or_default().push(p);
                } else if meta.is_dir() && !meta.file_type().is_symlink() {
                    stack.push(p);
                }
            }
        }
    }

    let mut rows = Vec::new();
    for (sz, paths) in by_size {
        if paths.len() < 2 {
            continue;
        }
        let mut by_hash: HashMap<String, Vec<PathBuf>> = HashMap::new();
        for p in paths {
            if let Some(h) = sha256_file(&p) {
                by_hash.entry(h).or_default().push(p);
            }
        }
        for (h, group) in by_hash {
            if group.len() >= 2 {
                let short = &h[..12.min(h.len())];
                rows.push(vec![
                    human_bytes(sz),
                    group.len().to_string(),
                    short.to_string(),
                    group
                        .iter()
                        .map(|p| p.display().to_string())
                        .collect::<Vec<_>>()
                        .join(" | "),
                ]);
            }
        }
        if rows.len() >= 100 {
            break;
        }
    }
    make_result(
        id,
        "info",
        format!("Scanned {} file(s); found {} duplicate group(s)", scanned, rows.len()),
        "Groups identical sizes first, then verifies byte-exact duplicates with SHA-256. Read-only — nothing deleted.",
        vec!["Size each".into(), "Copies".into(), "SHA-256".into(), "Paths".into()],
        rows,
        "",
        None,
        started,
    )
}

fn old_downloads(id: &str, started: Instant) -> ToolkitResult {
    let dl = std::env::var_os("USERPROFILE")
        .or_else(|| std::env::var_os("HOME"))
        .map(|h| PathBuf::from(h).join("Downloads"));
    let Some(dl_dir) = dl.filter(|p| p.exists()) else {
        return na_result(id, "Downloads folder could not be located.", started);
    };
    let cutoff = SystemTime::now() - Duration::from_secs(90 * 24 * 3600);
    let mut rows = Vec::new();
    let mut total_bytes = 0u64;
    if let Ok(entries) = fs::read_dir(&dl_dir) {
        for entry in entries.flatten() {
            if let Ok(meta) = entry.metadata() {
                if meta.is_file() {
                    if let Ok(mod_t) = meta.modified() {
                        if mod_t < cutoff {
                            let sz = meta.len();
                            total_bytes = total_bytes.saturating_add(sz);
                            rows.push(vec![human_bytes(sz), entry.path().display().to_string()]);
                        }
                    }
                }
            }
        }
    }
    make_result(
        id,
        "info",
        format!("{} old file(s) ({}) in Downloads (>90d)", rows.len(), human_bytes(total_bytes)),
        "Read-only list of files untouched for more than 90 days.",
        vec!["Size".into(), "File".into()],
        rows,
        "",
        None,
        started,
    )
}

fn cleanup_targets(id: &str, started: Instant) -> ToolkitResult {
    let mut targets: Vec<(&str, PathBuf)> = vec![("User %TEMP%", std::env::temp_dir())];
    #[cfg(target_os = "windows")]
    {
        targets.push(("Windows Temp", PathBuf::from("C:\\Windows\\Temp")));
        targets.push(("Windows Update Downloads", PathBuf::from("C:\\Windows\\SoftwareDistribution\\Download")));
        targets.push(("Minidumps", PathBuf::from("C:\\Windows\\Minidump")));
        targets.push(("Windows.old", PathBuf::from("C:\\Windows.old")));
        if let Ok(local) = std::env::var("LOCALAPPDATA") {
            let l = PathBuf::from(local);
            targets.push(("Chrome Cache", l.join("Google\\Chrome\\User Data\\Default\\Cache")));
            targets.push(("Edge Cache", l.join("Microsoft\\Edge\\User Data\\Default\\Cache")));
        }
    }
    let deadline = Instant::now() + Duration::from_secs(25);
    let mut rows = Vec::new();
    let mut total = 0u64;
    for (name, path) in targets {
        if path.exists() {
            let sz = dir_size_limited(&path, deadline);
            total = total.saturating_add(sz);
            rows.push(vec![name.to_string(), human_bytes(sz), path.display().to_string()]);
        }
    }
    make_result(
        id,
        "info",
        format!("Measured {} across safe cleanup targets", human_bytes(total)),
        "Read-only measurement — Documents, Desktop, Pictures, and Downloads are never included in cleanup.",
        vec!["Target".into(), "Size".into(), "Location".into()],
        rows,
        "",
        None,
        started,
    )
}

fn clean_targets(id: &str, params: &HashMap<String, String>, started: Instant) -> ToolkitResult {
    #[cfg(target_os = "windows")]
    {
        let target = params.get("target").map(|v| v.as_str()).unwrap_or("user_temp");
        if target == "windows_old_dism" {
            let (ok, _, out) = match run_cmd("cleanmgr", &["/sagerun:1"], &[], 120) {
                Ok(x) => x,
                Err(e) => return fail_result(id, e, started),
            };
            return make_result(id, if ok { "pass" } else { "warn" }, "Triggered Windows cleanup for Windows.old", out.clone(), vec!["Output".into()], vec![vec![out.clone()]], out, None, started);
        }
        let paths: Vec<PathBuf> = match target {
            "user_temp" => vec![std::env::temp_dir()],
            "windows_temp" => vec![PathBuf::from("C:\\Windows\\Temp")],
            "crash_dumps" => vec![PathBuf::from("C:\\Windows\\Minidump")],
            "update_download_cache" => vec![PathBuf::from("C:\\Windows\\SoftwareDistribution\\Download")],
            "delivery_optimization" => vec![PathBuf::from("C:\\Windows\\ServiceProfiles\\NetworkService\\AppData\\Local\\Microsoft\\Windows\\DeliveryOptimization\\Cache")],
            "browser_caches" => {
                let mut v = Vec::new();
                if let Ok(local) = std::env::var("LOCALAPPDATA") {
                    let l = PathBuf::from(local);
                    v.push(l.join("Google\\Chrome\\User Data\\Default\\Cache"));
                    v.push(l.join("Microsoft\\Edge\\User Data\\Default\\Cache"));
                }
                v
            }
            _ => return fail_result(id, "Unsupported cleanup category.", started),
        };
        let mut deleted = 0usize;
        let mut freed = 0u64;
        for dir in paths {
            if let Ok(entries) = fs::read_dir(&dir) {
                for entry in entries.flatten() {
                    if let Ok(meta) = entry.metadata() {
                        if meta.is_file() {
                            let len = meta.len();
                            if fs::remove_file(entry.path()).is_ok() {
                                deleted += 1;
                                freed = freed.saturating_add(len);
                            }
                        }
                    }
                }
            }
        }
        make_result(
            id,
            "pass",
            format!("Cleaned {} files ({}) from {}", deleted, human_bytes(freed), target),
            "Locked in-use files were skipped safely.",
            vec!["Target".into(), "Files Deleted".into(), "Freed".into()],
            vec![vec![target.into(), deleted.to_string(), human_bytes(freed)]],
            "",
            None,
            started,
        )
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = params;
        na_result(id, "Target cleanup categories are Windows-only.", started)
    }
}

fn empty_recycle_bin(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(target_os = "windows")]
    {
        match run_ps_text("Clear-RecycleBin -Force -ErrorAction SilentlyContinue; 'Emptied Recycle Bin'", &[], 30) {
            Ok((true, out)) => make_result(id, "pass", "Recycle Bin emptied", out.clone(), vec!["Result".into()], vec![vec![out.clone()]], out, None, started),
            Ok((false, err)) | Err(err) => fail_result(id, err, started),
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        na_result(id, "Clear-RecycleBin requires Windows.", started)
    }
}

fn dism_component_cleanup(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(target_os = "windows")]
    {
        match run_cmd("DISM", &["/Online", "/Cleanup-Image", "/StartComponentCleanup"], &[], 600) {
            Ok((true, _, out)) => make_result(id, "pass", "WinSxS component cleanup finished", "Superseded Windows Update copies removed safely.", vec!["DISM Output".into()], vec![vec![out.clone()]], out, None, started),
            Ok((false, _, err)) | Err(err) => fail_result(id, err, started),
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        na_result(id, "DISM requires Windows.", started)
    }
}

fn storage_sense_status(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(target_os = "windows")]
    {
        let script = r#"
$p = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\StorageSense\Parameters\StoragePolicy'
if (Test-Path $p) {
  $v = (Get-ItemProperty -LiteralPath $p -Name '01' -ErrorAction SilentlyContinue).'01'
  [pscustomobject]@{ Enabled = ($v -eq 1); Raw = [string]$v }
} else {
  [pscustomobject]@{ Enabled = $false; Raw = 'Not configured' }
}
"#;
        match run_ps_json(script, &[], 8) {
            Ok(val) => {
                let on = val.as_array().and_then(|a| a.first()).and_then(|o| o.get("Enabled")).and_then(|v| v.as_bool()).unwrap_or(false);
                make_result(id, if on { "pass" } else { "info" }, if on { "Storage Sense is enabled" } else { "Storage Sense is off" }, "Storage Sense automatically trims old temp files and Recycle Bin entries.", vec!["Enabled".into()], vec![vec![on.to_string()]], val.to_string(), None, started)
            }
            Err(e) => fail_result(id, e, started),
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        na_result(id, "Storage Sense requires Windows.", started)
    }
}

fn compact_os_status(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(target_os = "windows")]
    {
        match run_cmd("compact", &["/compactos:query"], &[], 15) {
            Ok((ok, _, out)) => make_result(id, if ok { "info" } else { "warn" }, out.lines().next().unwrap_or("Checked CompactOS").to_string(), "CompactOS compresses Windows system binaries to save ~2 GB on smaller SSDs.", vec!["Output".into()], vec![vec![out.clone()]], out, None, started),
            Err(e) => fail_result(id, e, started),
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        na_result(id, "CompactOS requires Windows.", started)
    }
}
