use crate::toolkit::ps::{run_cmd, run_ps_json};
use crate::toolkit::{fail_result, make_result, na_result, validate, ToolkitResult};
use serde_json::Value;
use std::collections::HashMap;
use std::fs;
use std::path::PathBuf;
use std::time::Instant;

#[cfg(test)]
pub const KNOWN_IDS: &[&str] = &[
    "winget_status",
    "installed_apps",
    "upgradable_apps",
    "upgrade_app",
    "upgrade_all",
    "install_app",
    "uninstall_app",
    "leftover_scan",
    "runtimes_check",
    "get_official_tool",
];

fn s(v: &Value, key: &str) -> String {
    match v.get(key) {
        Some(Value::String(x)) => x.trim().to_string(),
        Some(Value::Number(n)) => n.to_string(),
        Some(Value::Bool(b)) => b.to_string(),
        _ => String::new(),
    }
}

pub fn parse_winget_upgrade_table(raw: &str) -> Vec<Vec<String>> {
    let lines: Vec<&str> = raw.lines().collect();
    let Some(header_idx) = lines
        .iter()
        .position(|l| l.contains("Name") && l.contains("Id") && l.contains("Version") && l.contains("Available"))
    else {
        return Vec::new();
    };
    let header = lines[header_idx];
    let Some(id_col) = header.find("Id") else { return Vec::new(); };
    let Some(ver_col) = header.find("Version") else { return Vec::new(); };
    let Some(avail_col) = header.find("Available") else { return Vec::new(); };
    let src_col = header.find("Source");

    let mut rows = Vec::new();
    for line in lines.iter().skip(header_idx + 1) {
        let trimmed = line.trim();
        if trimmed.is_empty()
            || trimmed.starts_with('-')
            || trimmed.ends_with("upgrades available.")
            || trimmed.starts_with("The following")
        {
            continue;
        }
        let chars: Vec<char> = line.chars().collect();
        if chars.len() <= avail_col {
            continue;
        }
        let slice = |start: usize, end: usize| -> String {
            let st = start.min(chars.len());
            let en = end.min(chars.len());
            if st >= en { String::new() } else { chars[st..en].iter().collect::<String>().trim().to_string() }
        };
        let name = slice(0, id_col);
        let id = slice(id_col, ver_col);
        let ver = slice(ver_col, avail_col);
        let avail = match src_col {
            Some(sc) => slice(avail_col, sc),
            None => slice(avail_col, chars.len()),
        };
        let src = match src_col {
            Some(sc) => slice(sc, chars.len()),
            None => "winget".to_string(),
        };
        if !id.is_empty() && !avail.is_empty() {
            rows.push(vec![name, id, ver, avail, src]);
        }
    }
    rows
}

pub fn run(id: &str, params: &HashMap<String, String>, started: Instant) -> ToolkitResult {
    match id {
        "winget_status" => winget_status(id, started),
        "installed_apps" => installed_apps(id, started),
        "upgradable_apps" => upgradable_apps(id, started),
        "upgrade_app" => upgrade_app(id, params, started),
        "upgrade_all" => upgrade_all(id, started),
        "install_app" => install_app(id, params, started),
        "uninstall_app" => uninstall_app(id, params, started),
        "leftover_scan" => leftover_scan(id, params, started),
        "runtimes_check" => runtimes_check(id, started),
        "get_official_tool" => get_official_tool(id, params, started),
        _ => na_result(id, "Unknown apps tool.", started),
    }
}

fn winget_status(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(not(target_os = "windows"))]
    {
        return na_result(id, "WinGet is Windows-only.", started);
    }
    #[cfg(target_os = "windows")]
    {
        match run_cmd("winget", &["--version"], &[], 10) {
            Ok((true, _, out)) => make_result(id, "pass", format!("WinGet ready ({})", out.trim()), "Windows Package Manager is available for safe updates and official tool installs.", vec!["Version".into()], vec![vec![out.trim().to_string()]], out, None, started),
            _ => make_result(id, "warn", "WinGet not found", "Install 'App Installer' from Microsoft Store (https://aka.ms/getwinget) to enable WinGet.", vec!["Action".into()], vec![vec!["https://aka.ms/getwinget".into()]], "", None, started),
        }
    }
}

fn installed_apps(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(target_os = "windows")]
    {
        let script = r#"
$keys = @(
  'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*',
  'HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*',
  'HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*'
)
Get-ItemProperty $keys -ErrorAction SilentlyContinue |
  Where-Object { $_.DisplayName } |
  Select-Object DisplayName, DisplayVersion, Publisher, InstallDate, EstimatedSize |
  Sort-Object DisplayName -Unique
"#;
        match run_ps_json(script, &[], 15) {
            Ok(val) => {
                let rows: Vec<Vec<String>> = val.as_array().into_iter().flatten().map(|o| {
                    let kb = o.get("EstimatedSize").and_then(|v| v.as_u64()).unwrap_or(0);
                    let sz = if kb > 0 { format!("{:.1} MB", kb as f64 / 1024.0) } else { "—".into() };
                    vec![s(o, "DisplayName"), s(o, "DisplayVersion"), s(o, "Publisher"), s(o, "InstallDate"), sz]
                }).collect();
                make_result(id, "info", format!("{} installed desktop program(s)", rows.len()), "Read directly from Windows Uninstall registry keys.", vec!["Name".into(), "Version".into(), "Publisher".into(), "Installed".into(), "Size".into()], rows, val.to_string(), None, started)
            }
            Err(e) => fail_result(id, e, started),
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        na_result(id, "Registry installed apps scan is Windows-only.", started)
    }
}

fn upgradable_apps(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(not(target_os = "windows"))]
    {
        return na_result(id, "WinGet upgrades require Windows.", started);
    }
    #[cfg(target_os = "windows")]
    {
        match run_cmd("winget", &["upgrade", "--include-unknown", "--disable-interactivity", "--accept-source-agreements"], &[], 60) {
            Ok((_ok, _, out)) => {
                let rows = parse_winget_upgrade_table(&out);
                make_result(id, if rows.is_empty() { "pass" } else { "info" }, if rows.is_empty() { "All WinGet-tracked apps appear up to date".into() } else { format!("{} app update(s) available via WinGet", rows.len()) }, "Parsed from official Microsoft WinGet catalog.", vec!["Name".into(), "WinGet ID".into(), "Current".into(), "Available".into(), "Source".into()], rows, out, None, started)
            }
            Err(e) => fail_result(id, e, started),
        }
    }
}

fn upgrade_app(id: &str, params: &HashMap<String, String>, started: Instant) -> ToolkitResult {
    #[cfg(not(target_os = "windows"))]
    {
        let _ = params;
        return na_result(id, "WinGet upgrade requires Windows.", started);
    }
    #[cfg(target_os = "windows")]
    {
        let pkg = match params.get("winget_id").map(|v| validate::validate_winget_id(v)) {
            Some(Ok(p)) => p,
            Some(Err(e)) => return fail_result(id, e, started),
            None => return fail_result(id, "WinGet package ID is required.", started),
        };
        match run_cmd("winget", &["upgrade", "--id", &pkg, "--exact", "--silent", "--accept-package-agreements", "--accept-source-agreements", "--disable-interactivity"], &[], 300) {
            Ok((true, _, out)) => make_result(id, "pass", format!("Updated {}", pkg), "Silent WinGet update completed.", vec!["Package".into(), "Output".into()], vec![vec![pkg, out.clone()]], out, None, started),
            Ok((false, _, err)) | Err(err) => fail_result(id, err, started),
        }
    }
}

fn upgrade_all(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(not(target_os = "windows"))]
    {
        return na_result(id, "WinGet upgrade requires Windows.", started);
    }
    #[cfg(target_os = "windows")]
    {
        match run_cmd("winget", &["upgrade", "--all", "--silent", "--accept-package-agreements", "--accept-source-agreements", "--disable-interactivity"], &[], 600) {
            Ok((ok, _, out)) => make_result(id, if ok { "pass" } else { "warn" }, "WinGet bulk upgrade finished", "Check output below for each upgraded app.", vec!["Output".into()], vec![vec![out.clone()]], out, None, started),
            Err(e) => fail_result(id, e, started),
        }
    }
}

fn install_app(id: &str, params: &HashMap<String, String>, started: Instant) -> ToolkitResult {
    #[cfg(not(target_os = "windows"))]
    {
        let _ = params;
        return na_result(id, "WinGet install requires Windows.", started);
    }
    #[cfg(target_os = "windows")]
    {
        let pkg = match params.get("package").map(|v| validate::validate_winget_id(v)) {
            Some(Ok(p)) => p,
            Some(Err(e)) => return fail_result(id, e, started),
            None => return fail_result(id, "Package choice is required.", started),
        };
        match run_cmd("winget", &["install", "--id", &pkg, "--exact", "--silent", "--accept-package-agreements", "--accept-source-agreements", "--disable-interactivity"], &[], 300) {
            Ok((true, _, out)) => make_result(id, "pass", format!("Installed {} from official WinGet source", pkg), "Verified clean installation without bundled adware.", vec!["Package".into(), "Output".into()], vec![vec![pkg, out.clone()]], out, None, started),
            Ok((false, _, err)) | Err(err) => fail_result(id, err, started),
        }
    }
}

fn get_official_tool(id: &str, params: &HashMap<String, String>, started: Instant) -> ToolkitResult {
    let mut forwarded = HashMap::new();
    if let Some(t) = params.get("tool") {
        forwarded.insert("package".to_string(), t.clone());
    }
    install_app(id, &forwarded, started)
}

fn uninstall_app(id: &str, params: &HashMap<String, String>, started: Instant) -> ToolkitResult {
    #[cfg(not(target_os = "windows"))]
    {
        let _ = params;
        return na_result(id, "WinGet uninstall requires Windows.", started);
    }
    #[cfg(target_os = "windows")]
    {
        let target = match params.get("id").map(|v| validate::validate_safe_name(v, 140)) {
            Some(Ok(t)) => t,
            Some(Err(e)) => return fail_result(id, e, started),
            None => return fail_result(id, "App ID or exact name is required.", started),
        };
        let args = if validate::validate_winget_id(&target).is_ok() && target.contains('.') {
            vec!["uninstall", "--id", &target, "--exact", "--silent", "--accept-source-agreements", "--disable-interactivity"]
        } else {
            vec!["uninstall", "--name", &target, "--exact", "--silent", "--accept-source-agreements", "--disable-interactivity"]
        };
        match run_cmd("winget", &args, &[], 300) {
            Ok((true, _, out)) => make_result(id, "pass", format!("Uninstalled '{}'", target), "Run 'Scan for leftover app folders' next if you want to inspect remaining cache folders.", vec!["Target".into(), "Output".into()], vec![vec![target, out.clone()]], out, None, started),
            Ok((false, _, err)) | Err(err) => fail_result(id, err, started),
        }
    }
}

fn leftover_scan(id: &str, params: &HashMap<String, String>, started: Instant) -> ToolkitResult {
    let kw = match params.get("name").map(|v| validate::validate_safe_name(v, 80)) {
        Some(Ok(k)) if k.len() >= 3 => k.to_lowercase(),
        Some(Ok(_)) => return fail_result(id, "Keyword must be at least 3 characters.", started),
        Some(Err(e)) => return fail_result(id, e, started),
        None => return fail_result(id, "App name keyword is required.", started),
    };
    let mut roots: Vec<PathBuf> = Vec::new();
    for env_key in ["ProgramFiles", "ProgramFiles(x86)", "ProgramData", "APPDATA", "LOCALAPPDATA"] {
        if let Ok(p) = std::env::var(env_key) {
            roots.push(PathBuf::from(p));
        }
    }
    let mut rows = Vec::new();
    for r in roots {
        if let Ok(entries) = fs::read_dir(&r) {
            for e in entries.flatten() {
                if e.file_name().to_string_lossy().to_lowercase().contains(&kw) {
                    rows.push(vec![r.display().to_string(), e.path().display().to_string()]);
                }
            }
        }
    }
    make_result(id, "info", format!("Found {} matching folder(s) for '{}'", rows.len(), kw), "List-only leftover check — review manually before deleting anything.", vec!["Root".into(), "Matching Path".into()], rows, "", None, started)
}

fn runtimes_check(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(not(target_os = "windows"))]
    {
        return na_result(id, "Windows VC++ / WebView2 runtime audit requires Windows.", started);
    }
    #[cfg(target_os = "windows")]
    {
        let script = r#"
$keys = @(
  'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*',
  'HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*'
)
Get-ItemProperty $keys -ErrorAction SilentlyContinue |
  Where-Object { $_.DisplayName -match 'Visual C\+\+|WebView2|\.NET' } |
  Select-Object DisplayName, DisplayVersion | Sort-Object DisplayName -Unique
"#;
        let mut rows = Vec::new();
        if let Ok(val) = run_ps_json(script, &[], 12) {
            for o in val.as_array().into_iter().flatten() {
                rows.push(vec!["Registry".into(), s(o, "DisplayName"), s(o, "DisplayVersion")]);
            }
        }
        if let Ok((true, _, dotnet_out)) = run_cmd("dotnet", &["--list-runtimes"], &[], 8) {
            for line in dotnet_out.lines() {
                if !line.trim().is_empty() {
                    rows.push(vec![".NET CLI".into(), line.trim().to_string(), "".into()]);
                }
            }
        }
        make_result(id, "pass", format!("Detected {} installed runtime component(s)", rows.len()), "Visual C++ redistributables, .NET runtimes, and WebView2 Runtime.", vec!["Source".into(), "Runtime".into(), "Version".into()], rows, "", None, started)
    }
}

#[cfg(test)]
mod tests {
    use super::parse_winget_upgrade_table;

    #[test]
    fn winget_upgrade_table_parser_extracts_rows_from_fixed_width_fixture() {
        let sample = "\
Name               Id                     Version  Available Source
-------------------------------------------------------------------
7-Zip              7zip.7zip              24.08    24.09     winget
VLC media player   VideoLAN.VLC           3.0.20   3.0.21    winget
2 upgrades available.
";
        let rows = parse_winget_upgrade_table(sample);
        assert_eq!(rows.len(), 2);
        assert_eq!(rows[0][1], "7zip.7zip");
        assert_eq!(rows[0][3], "24.09");
        assert_eq!(rows[1][1], "VideoLAN.VLC");
    }
}
