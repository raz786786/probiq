use crate::toolkit::ps::{run_cmd, run_ps_json, run_ps_text};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct InstalledApp {
    pub id: String,
    pub name: String,
    pub publisher: String,
    pub version: String,
    pub install_date: String,
    pub size_mb: f64,
    pub source: String, // "Registry (64-bit)" | "Registry (32-bit)" | "User" | "Microsoft Store"
    pub uninstall_string: String,
    pub quiet_uninstall_string: String,
    pub install_location: String,
    pub package_full_name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UninstallRequest {
    pub id: String,
    pub name: String,
    pub source: String,
    pub uninstall_string: String,
    pub quiet_uninstall_string: String,
    pub package_full_name: String,
    pub prefer_quiet: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UninstallOutcome {
    pub id: String,
    pub name: String,
    pub ok: bool,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LeftoverItem {
    pub path: String,
    pub kind: String, // "folder" | "file"
    pub app_name: String,
    pub size_kb: u64,
    pub confidence: String, // "High" | "Medium" | "Low"
    pub reason: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LeftoverRemoveOutcome {
    pub path: String,
    pub ok: bool,
    pub message: String,
}

fn s(v: &Value, key: &str) -> String {
    match v.get(key) {
        Some(Value::String(x)) => x.trim().to_string(),
        Some(Value::Number(n)) => n.to_string(),
        Some(Value::Bool(b)) => b.to_string(),
        _ => String::new(),
    }
}

fn f(v: &Value, key: &str) -> f64 {
    match v.get(key) {
        Some(Value::Number(n)) => n.as_f64().unwrap_or(0.0),
        Some(Value::String(x)) => x.trim().parse::<f64>().unwrap_or(0.0),
        _ => 0.0,
    }
}

pub fn scan_installed_apps() -> Result<Vec<InstalledApp>, String> {
    #[cfg(not(target_os = "windows"))]
    {
        return Ok(Vec::new());
    }
    #[cfg(target_os = "windows")]
    {
        let script = r#"
$items = New-Object System.Collections.Generic.List[object]
$roots = @(
  @{ Path = 'HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*'; Source = 'Registry (64-bit)' },
  @{ Path = 'HKLM:\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*'; Source = 'Registry (32-bit)' },
  @{ Path = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*'; Source = 'User' }
)
foreach ($r in $roots) {
  Get-ItemProperty -Path $r.Path -ErrorAction SilentlyContinue | ForEach-Object {
    if (-not $_.DisplayName) { return }
    if ($_.SystemComponent -eq 1) { return }
    if (-not $_.UninstallString -and -not $_.QuietUninstallString) { return }
    $sizeMb = 0
    if ($_.EstimatedSize) {
      $sizeMb = [math]::Round(([double]$_.EstimatedSize) / 1024.0, 1)
    }
    $items.Add([PSCustomObject]@{
      id = [string]$_.PSChildName
      name = [string]$_.DisplayName
      publisher = [string]$_.Publisher
      version = [string]$_.DisplayVersion
      install_date = [string]$_.InstallDate
      size_mb = $sizeMb
      source = $r.Source
      uninstall_string = [string]$_.UninstallString
      quiet_uninstall_string = [string]$_.QuietUninstallString
      install_location = [string]$_.InstallLocation
      package_full_name = ''
    })
  }
}
Get-AppxPackage -ErrorAction SilentlyContinue | Where-Object {
  -not $_.IsFramework -and -not $_.NonRemovable -and $_.SignatureKind -eq 'Store'
} | ForEach-Object {
  $items.Add([PSCustomObject]@{
    id = [string]$_.PackageFamilyName
    name = [string]$_.Name
    publisher = [string]$_.Publisher
    version = [string]$_.Version
    install_date = ''
    size_mb = 0
    source = 'Microsoft Store'
    uninstall_string = ''
    quiet_uninstall_string = ''
    install_location = [string]$_.InstallLocation
    package_full_name = [string]$_.PackageFullName
  })
}
$items
"#;
        let val = run_ps_json(script, &[], 25)?;
        let mut seen = HashSet::new();
        let mut apps = Vec::new();
        for obj in val.as_array().into_iter().flatten() {
            let name = s(obj, "name");
            if name.is_empty() {
                continue;
            }
            let source = s(obj, "source");
            let id_raw = s(obj, "id");
            let key = format!("{}::{}", source.to_lowercase(), name.to_lowercase());
            if !seen.insert(key) {
                continue;
            }
            let id = if id_raw.is_empty() {
                format!("{}-{}", source.to_lowercase().replace(' ', "_"), apps.len())
            } else {
                format!("{}:{}", source.to_lowercase().replace(' ', "_"), id_raw)
            };
            apps.push(InstalledApp {
                id,
                name,
                publisher: s(obj, "publisher"),
                version: s(obj, "version"),
                install_date: s(obj, "install_date"),
                size_mb: (f(obj, "size_mb") * 10.0).round() / 10.0,
                source,
                uninstall_string: s(obj, "uninstall_string"),
                quiet_uninstall_string: s(obj, "quiet_uninstall_string"),
                install_location: s(obj, "install_location"),
                package_full_name: s(obj, "package_full_name"),
            });
        }
        apps.sort_by(|a, b| {
            b.size_mb
                .partial_cmp(&a.size_mb)
                .unwrap_or(std::cmp::Ordering::Equal)
                .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
        });
        Ok(apps)
    }
}

fn split_args(rest: &str) -> Vec<String> {
    let mut args = Vec::new();
    let mut cur = String::new();
    let mut in_quotes = false;
    for ch in rest.chars() {
        match ch {
            '"' => in_quotes = !in_quotes,
            ' ' | '\t' if !in_quotes => {
                if !cur.is_empty() {
                    args.push(std::mem::take(&mut cur));
                }
            }
            _ => cur.push(ch),
        }
    }
    if !cur.is_empty() {
        args.push(cur);
    }
    args
}

pub fn parse_uninstall_command(raw_cmd: &str, quiet_msi: bool) -> Option<(String, Vec<String>)> {
    let trimmed = raw_cmd.trim();
    if trimmed.is_empty() {
        return None;
    }

    let lower = trimmed.to_lowercase();
    if lower.contains("msiexec") {
        // Extract {GUID} if present and build clean uninstall invocation
        if let (Some(start), Some(end)) = (trimmed.find('{'), trimmed.find('}')) {
            if end > start + 8 {
                let guid = &trimmed[start..=end];
                let mut args = vec!["/x".to_string(), guid.to_string()];
                if quiet_msi {
                    args.push("/qn".to_string());
                    args.push("/norestart".to_string());
                }
                return Some(("msiexec.exe".to_string(), args));
            }
        }
    }

    if let Some(after_quote) = trimmed.strip_prefix('"') {
        let end_quote = after_quote.find('"')?;
        let exe = after_quote[..end_quote].trim().to_string();
        if exe.is_empty() {
            return None;
        }
        let rest = after_quote[end_quote + 1..].trim();
        return Some((exe, split_args(rest)));
    }

    // Unquoted path: try splitting at ".exe" boundary first to handle spaces in Program Files
    if let Some(idx) = lower.find(".exe") {
        let end = idx + 4;
        let exe = trimmed[..end].trim().to_string();
        let rest = trimmed[end..].trim();
        return Some((exe, split_args(rest)));
    }

    let mut parts = split_args(trimmed);
    if parts.is_empty() {
        return None;
    }
    let exe = parts.remove(0);
    Some((exe, parts))
}

fn is_protected_app_name(name: &str) -> bool {
    let n = name.trim().to_lowercase();
    n.is_empty()
        || n == "probiq"
        || n.starts_with("microsoft visual c++")
        || n.starts_with("windows desktop runtime")
        || n.contains("windows security")
        || n.contains("webview2 runtime")
}

pub fn uninstall_apps(items: &[UninstallRequest]) -> Vec<UninstallOutcome> {
    items
        .iter()
        .map(|req| {
            if is_protected_app_name(&req.name) {
                return UninstallOutcome {
                    id: req.id.clone(),
                    name: req.name.clone(),
                    ok: false,
                    message: "Protected system runtime or Probiq itself — skipped for safety."
                        .to_string(),
                };
            }

            if !cfg!(target_os = "windows") {
                return UninstallOutcome {
                    id: req.id.clone(),
                    name: req.name.clone(),
                    ok: false,
                    message: "Bulk uninstall is currently supported on Windows.".to_string(),
                };
            }

            if req.source == "Microsoft Store" {
                if req.package_full_name.trim().is_empty() {
                    return UninstallOutcome {
                        id: req.id.clone(),
                        name: req.name.clone(),
                        ok: false,
                        message: "Missing Store package identifier.".to_string(),
                    };
                }
                let script = "Remove-AppxPackage -Package $env:PROBIQ_APPX_PKG -ErrorAction Stop";
                return match run_ps_text(
                    script,
                    &[("PROBIQ_APPX_PKG", req.package_full_name.trim())],
                    120,
                ) {
                    Ok((true, _)) => UninstallOutcome {
                        id: req.id.clone(),
                        name: req.name.clone(),
                        ok: true,
                        message: "Removed Microsoft Store app.".to_string(),
                    },
                    Ok((false, err)) => UninstallOutcome {
                        id: req.id.clone(),
                        name: req.name.clone(),
                        ok: false,
                        message: if err.is_empty() {
                            "Store uninstall returned an error.".to_string()
                        } else {
                            err
                        },
                    },
                    Err(e) => UninstallOutcome {
                        id: req.id.clone(),
                        name: req.name.clone(),
                        ok: false,
                        message: e,
                    },
                };
            }

            let chosen = if req.prefer_quiet && !req.quiet_uninstall_string.trim().is_empty() {
                req.quiet_uninstall_string.trim()
            } else {
                req.uninstall_string.trim()
            };

            let Some((prog, args)) = parse_uninstall_command(chosen, req.prefer_quiet) else {
                return UninstallOutcome {
                    id: req.id.clone(),
                    name: req.name.clone(),
                    ok: false,
                    message: "Could not parse the app's uninstall command.".to_string(),
                };
            };

            let arg_refs: Vec<&str> = args.iter().map(|a| a.as_str()).collect();
            match run_cmd(&prog, &arg_refs, &[], 180) {
                Ok((true, code, _)) => UninstallOutcome {
                    id: req.id.clone(),
                    name: req.name.clone(),
                    ok: true,
                    message: format!("Uninstall completed (exit code {}).", code),
                },
                Ok((false, code, out)) => UninstallOutcome {
                    id: req.id.clone(),
                    name: req.name.clone(),
                    ok: false,
                    message: if out.is_empty() {
                        format!("Uninstaller exited with code {}.", code)
                    } else {
                        format!("Exit {}: {}", code, out.chars().take(180).collect::<String>())
                    },
                },
                Err(e) => UninstallOutcome {
                    id: req.id.clone(),
                    name: req.name.clone(),
                    ok: false,
                    message: e,
                },
            }
        })
        .collect()
}

pub fn is_protected_leftover_path(raw: &str) -> bool {
    let trimmed = raw.trim().trim_end_matches(['\\', '/']);
    if trimmed.is_empty() {
        return true;
    }
    let norm = trimmed.replace('/', "\\").to_lowercase();

    // Must be an absolute Windows drive path like C:\... (never root like C: or C:\)
    if norm.len() <= 3 || !norm.as_bytes().get(1).is_some_and(|&b| b == b':') {
        return true;
    }

    let parts: Vec<&str> = norm.split('\\').filter(|p| !p.is_empty()).collect();
    if parts.len() <= 1 {
        return true;
    }

    let tail = parts.last().copied().unwrap_or("");
    let protected_exact = [
        "windows",
        "system32",
        "syswow64",
        "winsxs",
        "program files",
        "program files (x86)",
        "programdata",
        "users",
        "appdata",
        "local",
        "roaming",
        "locallow",
        "temp",
        "microsoft",
        "probiq",
        "common files",
    ];
    if protected_exact.contains(&tail) {
        return true;
    }

    // Block anything directly inside Windows system dirs
    if parts.len() >= 2 && (parts[1] == "windows" || parts[1] == "system volume information") {
        return true;
    }

    // Block deleting top-level user profile folders (e.g., C:\Users\Alice)
    if parts.len() == 3 && parts[1] == "users" {
        return true;
    }

    // Require at least depth >= 4 inside Program Files / ProgramData / Users\*\AppData\*
    if parts.len() <= 3
        && (parts[1] == "program files"
            || parts[1] == "program files (x86)"
            || parts[1] == "programdata")
    {
        return false; // e.g. C:\Program Files\SomeApp is depth 3 — allowed if not in protected_exact
    }

    false
}

fn sanitize_token(name: &str) -> String {
    name.chars()
        .filter(|c| c.is_ascii_alphanumeric())
        .collect::<String>()
        .to_lowercase()
}

pub fn score_leftover_confidence(
    dir_name: &str,
    dir_path: &str,
    app_name: &str,
    exact_install_loc: Option<&str>,
) -> Option<(&'static str, String)> {
    if is_protected_leftover_path(dir_path) {
        return None;
    }
    if let Some(loc) = exact_install_loc {
        let a = loc.trim().trim_end_matches(['\\', '/']).replace('/', "\\").to_lowercase();
        let b = dir_path.trim().trim_end_matches(['\\', '/']).replace('/', "\\").to_lowercase();
        if !a.is_empty() && a == b {
            return Some(("High", "Exact former install folder".to_string()));
        }
    }

    let folder_tok = sanitize_token(dir_name);
    let app_tok = sanitize_token(app_name);
    if folder_tok.len() < 5 || app_tok.len() < 5 {
        return None;
    }

    if folder_tok == app_tok {
        return Some(("High", "Exact folder name match".to_string()));
    }
    if folder_tok.contains(&app_tok) || (folder_tok.len() >= 6 && app_tok.contains(&folder_tok)) {
        return Some(("Medium", "Partial app name match — review before removing".to_string()));
    }
    None
}

fn dir_size_kb_bounded(path: &Path, max_files: usize) -> u64 {
    let mut stack = vec![path.to_path_buf()];
    let mut total_bytes: u64 = 0;
    let mut seen = 0usize;
    while let Some(cur) = stack.pop() {
        let Ok(entries) = fs::read_dir(cur) else {
            continue;
        };
        for entry in entries.flatten() {
            seen += 1;
            if seen > max_files {
                return total_bytes / 1024;
            }
            let Ok(meta) = entry.metadata() else {
                continue;
            };
            if meta.is_file() {
                total_bytes = total_bytes.saturating_add(meta.len());
            } else if meta.is_dir() {
                stack.push(entry.path());
            }
        }
    }
    total_bytes / 1024
}

pub fn scan_app_leftovers(app_names: &[String], install_locations: &[String]) -> Vec<LeftoverItem> {
    let mut results = Vec::new();
    let mut seen_paths = HashSet::new();

    #[cfg(not(target_os = "windows"))]
    {
        let _ = (app_names, install_locations, &mut results, &mut seen_paths);
        return results;
    }

    #[cfg(target_os = "windows")]
    {
        // First check exact install_location paths passed by the caller
        for (idx, loc) in install_locations.iter().enumerate() {
            let trimmed = loc.trim();
            if trimmed.is_empty() || is_protected_leftover_path(trimmed) {
                continue;
            }
            let p = Path::new(trimmed);
            if p.exists() && p.is_dir() {
                let key = trimmed.to_lowercase();
                if seen_paths.insert(key) {
                    let app_name = app_names
                        .get(idx)
                        .cloned()
                        .unwrap_or_else(|| "Uninstalled App".to_string());
                    results.push(LeftoverItem {
                        path: trimmed.to_string(),
                        kind: "folder".to_string(),
                        app_name,
                        size_kb: dir_size_kb_bounded(p, 5000),
                        confidence: "High".to_string(),
                        reason: "Exact former install folder".to_string(),
                    });
                }
            }
        }

        // Scan common leftover parent directories one level deep
        let mut scan_roots: Vec<PathBuf> = Vec::new();
        for env_key in ["LOCALAPPDATA", "APPDATA", "PROGRAMDATA"] {
            if let Ok(val) = std::env::var(env_key) {
                if !val.trim().is_empty() {
                    scan_roots.push(PathBuf::from(val));
                }
            }
        }
        for root in scan_roots {
            let Ok(entries) = fs::read_dir(&root) else {
                continue;
            };
            for entry in entries.flatten() {
                let path = entry.path();
                if !path.is_dir() {
                    continue;
                }
                let path_str = path.to_string_lossy().to_string();
                let key = path_str.to_lowercase();
                if seen_paths.contains(&key) {
                    continue;
                }
                let dir_name = entry.file_name().to_string_lossy().to_string();
                for app_name in app_names {
                    if let Some((conf, reason)) =
                        score_leftover_confidence(&dir_name, &path_str, app_name, None)
                    {
                        if seen_paths.insert(key.clone()) {
                            results.push(LeftoverItem {
                                path: path_str.clone(),
                                kind: "folder".to_string(),
                                app_name: app_name.clone(),
                                size_kb: dir_size_kb_bounded(&path, 4000),
                                confidence: conf.to_string(),
                                reason,
                            });
                        }
                        break;
                    }
                }
            }
        }

        results.sort_by(|a, b| {
            let rank = |c: &str| match c {
                "High" => 0,
                "Medium" => 1,
                _ => 2,
            };
            rank(&a.confidence)
                .cmp(&rank(&b.confidence))
                .then_with(|| b.size_kb.cmp(&a.size_kb))
        });
        results
    }
}

pub fn remove_app_leftovers(paths: &[String]) -> Vec<LeftoverRemoveOutcome> {
    paths
        .iter()
        .map(|raw| {
            let trimmed = raw.trim();
            if is_protected_leftover_path(trimmed) {
                return LeftoverRemoveOutcome {
                    path: trimmed.to_string(),
                    ok: false,
                    message: "Blocked: protected system or root folder.".to_string(),
                };
            }
            if !cfg!(target_os = "windows") {
                return LeftoverRemoveOutcome {
                    path: trimmed.to_string(),
                    ok: false,
                    message: "Recycle Bin cleanup is supported on Windows.".to_string(),
                };
            }
            let script = r#"
Add-Type -AssemblyName Microsoft.VisualBasic
$p = $env:PROBIQ_DEL_PATH
if (-not (Test-Path -LiteralPath $p)) { Write-Output 'MISSING'; exit 0 }
$item = Get-Item -LiteralPath $p -Force
if ($item.PSIsContainer) {
  [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteDirectory($p, 'OnlyErrorDialogs', 'SendToRecycleBin')
} else {
  [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteFile($p, 'OnlyErrorDialogs', 'SendToRecycleBin')
}
Write-Output 'RECYCLED'
"#;
            match run_ps_text(script, &[("PROBIQ_DEL_PATH", trimmed)], 60) {
                Ok((true, out)) if out.contains("RECYCLED") => LeftoverRemoveOutcome {
                    path: trimmed.to_string(),
                    ok: true,
                    message: "Moved to Recycle Bin.".to_string(),
                },
                Ok((true, out)) if out.contains("MISSING") => LeftoverRemoveOutcome {
                    path: trimmed.to_string(),
                    ok: true,
                    message: "Already removed.".to_string(),
                },
                Ok((_, out)) => LeftoverRemoveOutcome {
                    path: trimmed.to_string(),
                    ok: false,
                    message: if out.is_empty() {
                        "Could not move item to Recycle Bin.".to_string()
                    } else {
                        out
                    },
                },
                Err(e) => LeftoverRemoveOutcome {
                    path: trimmed.to_string(),
                    ok: false,
                    message: e,
                },
            }
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::{is_protected_leftover_path, parse_uninstall_command, score_leftover_confidence};

    #[test]
    fn parse_uninstall_command_handles_msi_and_quoted_exe() {
        let (prog, args) = parse_uninstall_command(
            "MsiExec.exe /I{12345678-1234-1234-1234-1234567890AB}",
            true,
        )
        .expect("should parse msiexec");
        assert_eq!(prog, "msiexec.exe");
        assert_eq!(
            args,
            vec!["/x", "{12345678-1234-1234-1234-1234567890AB}", "/qn", "/norestart"]
        );

        let (exe, exe_args) =
            parse_uninstall_command("\"C:\\Program Files\\DemoApp\\uninstall.exe\" /S", true)
                .expect("should parse quoted exe");
        assert_eq!(exe, "C:\\Program Files\\DemoApp\\uninstall.exe");
        assert_eq!(exe_args, vec!["/S"]);
    }

    #[test]
    fn leftover_safety_blocks_system_roots_and_scores_confidence() {
        assert!(is_protected_leftover_path("C:\\"));
        assert!(is_protected_leftover_path("C:\\Windows\\System32\\drivers"));
        assert!(is_protected_leftover_path("C:\\Users\\Alice"));
        assert!(is_protected_leftover_path("C:\\Users\\Alice\\AppData\\Local\\Microsoft"));
        assert!(is_protected_leftover_path("C:\\Users\\Alice\\AppData\\Local\\Probiq"));
        assert!(!is_protected_leftover_path("C:\\Users\\Alice\\AppData\\Local\\OldDemoApp"));

        let exact = score_leftover_confidence(
            "OldDemoApp",
            "C:\\Users\\Alice\\AppData\\Local\\OldDemoApp",
            "OldDemoApp",
            None,
        );
        assert_eq!(exact.map(|x| x.0), Some("High"));

        let partial = score_leftover_confidence(
            "OldDemoAppCache",
            "C:\\Users\\Alice\\AppData\\Local\\OldDemoAppCache",
            "OldDemoApp",
            None,
        );
        assert_eq!(partial.map(|x| x.0), Some("Medium"));

        assert!(score_leftover_confidence(
            "Microsoft",
            "C:\\Users\\Alice\\AppData\\Local\\Microsoft",
            "Microsoft",
            None,
        )
        .is_none());
    }
}
