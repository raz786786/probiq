use crate::toolkit::ps::{run_ps_json, run_ps_text};
use crate::toolkit::undo::{
    default_undo_path, list_undo_log, record_registry_tweak, revert_undo_entry, RegValue,
    RegistryBackend, WindowsRegistry,
};
use crate::toolkit::{fail_result, make_result, na_result, validate, ToolkitResult};
use std::collections::HashMap;
use std::time::Instant;

#[cfg(test)]
pub const KNOWN_IDS: &[&str] = &[
    "privacy_score",
    "apply_recommended",
    "revert_all_tweaks",
    "telemetry_level",
    "advertising_id",
    "tailored_experiences",
    "start_suggestions",
    "bing_start_search",
    "activity_history",
    "lock_screen_tips",
    "windows_tips",
    "feedback_prompts",
    "app_launch_tracking",
    "copilot_off",
    "recall_off",
    "widgets_off",
    "show_file_extensions",
    "show_hidden_files",
    "classic_context_menu",
    "taskbar_left",
    "end_task_taskbar",
    "game_dvr_off",
    "sticky_keys_prompt",
    "mouse_acceleration_off",
    "gpu_scheduling",
    "fast_startup",
    "bloatware_detect",
    "remove_appx",
];

struct RegOpDef {
    hive: &'static str,
    path: &'static str,
    name: &'static str,
    hardened: fn() -> RegValue,
    default_val: fn() -> RegValue,
}

struct TweakDef {
    id: &'static str,
    label: &'static str,
    recommended: bool,
    ops: &'static [RegOpDef],
    note: &'static str,
}

fn dw0() -> RegValue { RegValue::Dword(0) }
fn dw1() -> RegValue { RegValue::Dword(1) }
fn dw2() -> RegValue { RegValue::Dword(2) }
fn dw3() -> RegValue { RegValue::Dword(3) }
fn str_empty() -> RegValue { RegValue::String(String::new()) }
fn str_0() -> RegValue { RegValue::String("0".into()) }
fn str_1() -> RegValue { RegValue::String("1".into()) }
fn str_6() -> RegValue { RegValue::String("6".into()) }
fn str_10() -> RegValue { RegValue::String("10".into()) }
fn str_506() -> RegValue { RegValue::String("506".into()) }
fn str_510() -> RegValue { RegValue::String("510".into()) }

static TWEAKS: &[TweakDef] = &[
    TweakDef {
        id: "telemetry_level",
        label: "Diagnostic telemetry minimum",
        recommended: true,
        ops: &[RegOpDef { hive: "HKLM", path: "SOFTWARE\\Policies\\Microsoft\\Windows\\DataCollection", name: "AllowTelemetry", hardened: dw1, default_val: dw3 }],
        note: "Sets AllowTelemetry=1 (Basic/Required).",
    },
    TweakDef {
        id: "advertising_id",
        label: "Disable Advertising ID",
        recommended: true,
        ops: &[RegOpDef { hive: "HKCU", path: "Software\\Microsoft\\Windows\\CurrentVersion\\AdvertisingInfo", name: "Enabled", hardened: dw0, default_val: dw1 }],
        note: "Turns off per-user advertising ID.",
    },
    TweakDef {
        id: "tailored_experiences",
        label: "Disable tailored diagnostic tips",
        recommended: true,
        ops: &[RegOpDef { hive: "HKCU", path: "Software\\Microsoft\\Windows\\CurrentVersion\\Privacy", name: "TailoredExperiencesWithDiagnosticDataEnabled", hardened: dw0, default_val: dw1 }],
        note: "Stops personalized diagnostic tips.",
    },
    TweakDef {
        id: "start_suggestions",
        label: "Disable Start menu app suggestions",
        recommended: true,
        ops: &[
            RegOpDef { hive: "HKCU", path: "Software\\Microsoft\\Windows\\CurrentVersion\\ContentDeliveryManager", name: "SubscribedContent-338388Enabled", hardened: dw0, default_val: dw1 },
            RegOpDef { hive: "HKCU", path: "Software\\Microsoft\\Windows\\CurrentVersion\\ContentDeliveryManager", name: "SystemPaneSuggestionsEnabled", hardened: dw0, default_val: dw1 },
        ],
        note: "Hides promoted app suggestions in Start.",
    },
    TweakDef {
        id: "bing_start_search",
        label: "Disable Bing web results in Start",
        recommended: true,
        ops: &[RegOpDef { hive: "HKCU", path: "Software\\Policies\\Microsoft\\Windows\\Explorer", name: "DisableSearchBoxSuggestions", hardened: dw1, default_val: dw0 }],
        note: "Keeps Start menu searches local.",
    },
    TweakDef {
        id: "activity_history",
        label: "Disable Windows Activity History",
        recommended: true,
        ops: &[RegOpDef { hive: "HKLM", path: "SOFTWARE\\Policies\\Microsoft\\Windows\\System", name: "PublishUserActivities", hardened: dw0, default_val: dw1 }],
        note: "Stops recording Activity History.",
    },
    TweakDef {
        id: "lock_screen_tips",
        label: "Hide lock screen tips & fun facts",
        recommended: true,
        ops: &[RegOpDef { hive: "HKCU", path: "Software\\Microsoft\\Windows\\CurrentVersion\\ContentDeliveryManager", name: "RotatingLockScreenOverlayEnabled", hardened: dw0, default_val: dw1 }],
        note: "Removes lock screen trivia & promos.",
    },
    TweakDef {
        id: "windows_tips",
        label: "Hide Windows notification tips",
        recommended: true,
        ops: &[RegOpDef { hive: "HKCU", path: "Software\\Microsoft\\Windows\\CurrentVersion\\ContentDeliveryManager", name: "SoftLandingEnabled", hardened: dw0, default_val: dw1 }],
        note: "Stops Windows feature nudges.",
    },
    TweakDef {
        id: "feedback_prompts",
        label: "Silence Feedback Hub prompts",
        recommended: true,
        ops: &[RegOpDef { hive: "HKCU", path: "Software\\Microsoft\\Siuf\\Rules", name: "NumberOfSIUFInPeriod", hardened: dw0, default_val: dw1 }],
        note: "Sets feedback prompts to Never.",
    },
    TweakDef {
        id: "app_launch_tracking",
        label: "Disable Start app launch tracking",
        recommended: true,
        ops: &[RegOpDef { hive: "HKCU", path: "Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced", name: "Start_TrackProgs", hardened: dw0, default_val: dw1 }],
        note: "Stops Start tracking app launches.",
    },
    TweakDef {
        id: "copilot_off",
        label: "Turn off Windows Copilot",
        recommended: true,
        ops: &[RegOpDef { hive: "HKCU", path: "Software\\Policies\\Microsoft\\Windows\\WindowsCopilot", name: "TurnOffWindowsCopilot", hardened: dw1, default_val: dw0 }],
        note: "Disables Windows Copilot policy.",
    },
    TweakDef {
        id: "recall_off",
        label: "Disable Windows Recall AI snapshots",
        recommended: true,
        ops: &[RegOpDef { hive: "HKLM", path: "SOFTWARE\\Policies\\Microsoft\\Windows\\WindowsAI", name: "DisableAIDataAnalysis", hardened: dw1, default_val: dw0 }],
        note: "Turns off Recall snapshot analysis.",
    },
    TweakDef {
        id: "widgets_off",
        label: "Hide taskbar Widgets",
        recommended: false,
        ops: &[RegOpDef { hive: "HKCU", path: "Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced", name: "TaskbarDa", hardened: dw0, default_val: dw1 }],
        note: "May report 'blocked by Windows' on newer builds.",
    },
    TweakDef {
        id: "show_file_extensions",
        label: "Show file extensions in Explorer",
        recommended: false,
        ops: &[RegOpDef { hive: "HKCU", path: "Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced", name: "HideFileExt", hardened: dw0, default_val: dw1 }],
        note: "Shows real .exe / .pdf extensions.",
    },
    TweakDef {
        id: "show_hidden_files",
        label: "Show hidden files & folders",
        recommended: false,
        ops: &[RegOpDef { hive: "HKCU", path: "Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced", name: "Hidden", hardened: dw1, default_val: dw2 }],
        note: "Makes hidden items visible in Explorer.",
    },
    TweakDef {
        id: "classic_context_menu",
        label: "Restore classic right-click menu (Win 11)",
        recommended: false,
        ops: &[RegOpDef { hive: "HKCU", path: "Software\\Classes\\CLSID\\{86ca1aa0-34aa-4e8b-a509-50c905bae2a2}\\InprocServer32", name: "(Default)", hardened: str_empty, default_val: str_empty }],
        note: "Restart Explorer after toggling to apply.",
    },
    TweakDef {
        id: "taskbar_left",
        label: "Align Windows 11 taskbar left",
        recommended: false,
        ops: &[RegOpDef { hive: "HKCU", path: "Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced", name: "TaskbarAl", hardened: dw0, default_val: dw1 }],
        note: "Moves taskbar icons to bottom-left.",
    },
    TweakDef {
        id: "end_task_taskbar",
        label: "Enable 'End task' on taskbar right-click",
        recommended: false,
        ops: &[RegOpDef { hive: "HKCU", path: "Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced\\TaskbarDeveloperSettings", name: "TaskbarEndTask", hardened: dw1, default_val: dw0 }],
        note: "Adds instant End task menu item.",
    },
    TweakDef {
        id: "game_dvr_off",
        label: "Disable background Game DVR",
        recommended: false,
        ops: &[
            RegOpDef { hive: "HKCU", path: "System\\GameConfigStore", name: "GameDVR_Enabled", hardened: dw0, default_val: dw1 },
            RegOpDef { hive: "HKCU", path: "Software\\Microsoft\\Windows\\CurrentVersion\\GameDVR", name: "AppCaptureEnabled", hardened: dw0, default_val: dw1 },
        ],
        note: "Stops background capture overhead.",
    },
    TweakDef {
        id: "sticky_keys_prompt",
        label: "Suppress 5x Shift Sticky Keys popup",
        recommended: false,
        ops: &[RegOpDef { hive: "HKCU", path: "Control Panel\\Accessibility\\StickyKeys", name: "Flags", hardened: str_506, default_val: str_510 }],
        note: "Silences accidental Shift hotkey dialog.",
    },
    TweakDef {
        id: "mouse_acceleration_off",
        label: "Disable mouse pointer acceleration",
        recommended: false,
        ops: &[
            RegOpDef { hive: "HKCU", path: "Control Panel\\Mouse", name: "MouseSpeed", hardened: str_0, default_val: str_1 },
            RegOpDef { hive: "HKCU", path: "Control Panel\\Mouse", name: "MouseThreshold1", hardened: str_0, default_val: str_6 },
            RegOpDef { hive: "HKCU", path: "Control Panel\\Mouse", name: "MouseThreshold2", hardened: str_0, default_val: str_10 },
        ],
        note: "Log out/in for cursor settings to reload.",
    },
    TweakDef {
        id: "gpu_scheduling",
        label: "Hardware-Accelerated GPU Scheduling",
        recommended: false,
        ops: &[RegOpDef { hive: "HKLM", path: "SYSTEM\\CurrentControlSet\\Control\\GraphicsDrivers", name: "HwSchMode", hardened: dw2, default_val: dw1 }],
        note: "Restart required to take effect.",
    },
    TweakDef {
        id: "fast_startup",
        label: "Disable Fast Startup (clean shutdown)",
        recommended: false,
        ops: &[RegOpDef { hive: "HKLM", path: "SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Power", name: "HiberbootEnabled", hardened: dw0, default_val: dw1 }],
        note: "Fixes many laptop sleep, Wi-Fi, and driver bugs.",
    },
];

static BLOAT_PATTERNS: &[(&str, &str)] = &[
    ("CandyCrush", "Promo game"),
    ("TikTok", "Promo social app"),
    ("Disney", "Promo streaming app"),
    ("SpotifyAB", "Promo music app"),
    ("McAfee", "Trial antivirus bloat"),
    ("Norton", "Trial antivirus bloat"),
    ("WildTangent", "Pre-installed game launcher"),
    ("Booking", "Promo travel app"),
    ("ExpressVPN", "Trial VPN app"),
    ("Clipchamp", "Bundled video editor"),
    ("BingNews", "Bundled MSN News"),
    ("BingWeather", "Bundled MSN Weather"),
    ("MicrosoftSolitaireCollection", "Bundled ad-supported Solitaire"),
    ("XboxApp", "Optional Xbox app"),
    ("GamingApp", "Optional Xbox app"),
];

pub fn run(id: &str, params: &HashMap<String, String>, started: Instant) -> ToolkitResult {
    match id {
        "privacy_score" => privacy_score(id, started),
        "apply_recommended" => apply_recommended(id, started),
        "revert_all_tweaks" => revert_all_tweaks(id, started),
        "bloatware_detect" => bloatware_detect(id, started),
        "remove_appx" => remove_appx(id, params, started),
        other => {
            if let Some(tweak) = TWEAKS.iter().find(|t| t.id == other) {
                apply_single_tweak(tweak, params, started)
            } else {
                na_result(id, "Unknown privacy tool.", started)
            }
        }
    }
}

fn privacy_score(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(not(target_os = "windows"))]
    {
        return na_result(id, "Windows registry privacy audit requires Windows.", started);
    }
    #[cfg(target_os = "windows")]
    {
        let reg = WindowsRegistry;
        let mut hardened = 0usize;
        let mut rows = Vec::new();
        for tw in TWEAKS {
            let first = &tw.ops[0];
            let cur = reg.get(first.hive, first.path, first.name).ok().flatten();
            let target = (first.hardened)();
            let is_on = cur.as_ref() == Some(&target);
            if is_on {
                hardened += 1;
            }
            rows.push(vec![
                tw.label.to_string(),
                if tw.recommended { "Recommended".into() } else { "Preference".into() },
                if is_on { "Hardened / On".into() } else { "Windows Default".into() },
                tw.note.to_string(),
            ]);
        }
        make_result(
            id,
            "info",
            format!("{} of {} privacy & UI tweaks are active", hardened, TWEAKS.len()),
            "Read-only registry audit. Apply recommended privacy tweaks or individual items anytime with full undo.",
            vec!["Tweak".into(), "Type".into(), "Current State".into(), "Notes".into()],
            rows,
            "",
            None,
            started,
        )
    }
}

fn apply_single_tweak(
    tweak: &TweakDef,
    params: &HashMap<String, String>,
    started: Instant,
) -> ToolkitResult {
    #[cfg(not(target_os = "windows"))]
    {
        let _ = params;
        return na_result(tweak.id, "Registry tweaks require Windows.", started);
    }
    #[cfg(target_os = "windows")]
    {
        let state = params.get("state").map(|s| s.as_str()).unwrap_or("on");
        let reg = WindowsRegistry;
        let ops: Vec<(&str, &str, &str, RegValue)> = tweak
            .ops
            .iter()
            .map(|o| {
                let v = if state == "on" { (o.hardened)() } else { (o.default_val)() };
                (o.hive, o.path, o.name, v)
            })
            .collect();
        match record_registry_tweak(
            &reg,
            &default_undo_path(),
            tweak.id,
            &format!("{} ({})", tweak.label, state),
            &ops,
        ) {
            Ok(undo_id) => make_result(
                tweak.id,
                "pass",
                format!("Applied '{}' ({})", tweak.label, state),
                format!("{} Recorded in Undo history.", tweak.note),
                vec!["Tweak".into(), "State".into(), "Notes".into()],
                vec![vec![tweak.label.into(), state.into(), tweak.note.into()]],
                "",
                Some(undo_id),
                started,
            ),
            Err(e) => {
                if tweak.id == "widgets_off" && e.to_lowercase().contains("denied") {
                    make_result(
                        tweak.id,
                        "warn",
                        "Blocked by Windows on this build",
                        "Windows restricted direct TaskbarDa writes; toggle Widgets off in Settings -> Personalization -> Taskbar.",
                        vec!["Notice".into()],
                        vec![vec![e.clone()]],
                        e,
                        None,
                        started,
                    )
                } else {
                    fail_result(tweak.id, e, started)
                }
            }
        }
    }
}

fn apply_recommended(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(not(target_os = "windows"))]
    {
        return na_result(id, "Recommended privacy preset requires Windows.", started);
    }
    #[cfg(target_os = "windows")]
    {
        let restore_note = match run_ps_text(
            "Checkpoint-Computer -Description 'Probiq tweaks' -RestorePointType MODIFY_SETTINGS",
            &[],
            30,
        ) {
            Ok((true, _)) => "Created System Restore point 'Probiq tweaks'.".to_string(),
            Ok((false, out)) => format!(
                "Restore point note (Windows limits 1 per 24h or Protection off): {}",
                out.lines().next().unwrap_or("skipped")
            ),
            Err(e) => format!("Restore point skipped: {}", e),
        };

        let reg = WindowsRegistry;
        let mut applied = 0usize;
        let mut rows = vec![vec!["Restore Point".into(), restore_note.clone()]];
        for tw in TWEAKS.iter().filter(|t| t.recommended) {
            let ops: Vec<(&str, &str, &str, RegValue)> = tw
                .ops
                .iter()
                .map(|o| (o.hive, o.path, o.name, (o.hardened)()))
                .collect();
            match record_registry_tweak(
                &reg,
                &default_undo_path(),
                tw.id,
                &format!("{} (preset)", tw.label),
                &ops,
            ) {
                Ok(_) => {
                    applied += 1;
                    rows.push(vec![tw.label.into(), "Applied (undo recorded)".into()]);
                }
                Err(e) => {
                    rows.push(vec![tw.label.into(), format!("Skipped: {}", e)]);
                }
            }
        }
        make_result(
            id,
            "pass",
            format!("Applied {} recommended privacy tweaks", applied),
            format!("{} Every tweak can be undone individually or via 'Undo all applied Probiq privacy tweaks'.", restore_note),
            vec!["Item".into(), "Result".into()],
            rows,
            "",
            None,
            started,
        )
    }
}

fn revert_all_tweaks(id: &str, started: Instant) -> ToolkitResult {
    let entries = list_undo_log();
    let mut reverted = 0usize;
    let mut rows = Vec::new();
    for entry in entries {
        if !entry.reverted && entry.kind == "registry" {
            match revert_undo_entry(&entry.undo_id) {
                Ok(msg) => {
                    reverted += 1;
                    rows.push(vec![entry.description, msg]);
                }
                Err(e) => {
                    rows.push(vec![entry.description, format!("Error: {}", e)]);
                }
            }
        }
    }
    make_result(
        id,
        "pass",
        format!("Reverted {} Probiq registry tweak(s)", reverted),
        "Restored recorded prior values (or removed newly created registry keys).",
        vec!["Change".into(), "Outcome".into()],
        rows,
        "",
        None,
        started,
    )
}

fn bloatware_detect(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(not(target_os = "windows"))]
    {
        return na_result(id, "AppX bloatware scan requires Windows.", started);
    }
    #[cfg(target_os = "windows")]
    {
        let script = r#"Get-AppxPackage | Select-Object Name, Publisher, PackageFullName"#;
        match run_ps_json(script, &[], 12) {
            Ok(val) => {
                let raw = val.to_string();
                let mut rows = Vec::new();
                for o in val.as_array().into_iter().flatten() {
                    let name = o.get("Name").and_then(|v| v.as_str()).unwrap_or("");
                    if let Some((_, category)) = BLOAT_PATTERNS
                        .iter()
                        .find(|(pat, _)| name.to_lowercase().contains(&pat.to_lowercase()))
                    {
                        rows.push(vec![
                            name.to_string(),
                            (*category).to_string(),
                            o.get("PackageFullName").and_then(|v| v.as_str()).unwrap_or("").to_string(),
                        ]);
                    }
                }
                make_result(
                    id,
                    if rows.is_empty() { "pass" } else { "info" },
                    if rows.is_empty() {
                        "No common pre-installed promo bloatware detected".into()
                    } else {
                        format!("Found {} pre-installed / optional Store app(s)", rows.len())
                    },
                    "Xbox apps are marked optional. Any removed Store app can be reinstalled later from Microsoft Store.",
                    vec!["App Name".into(), "Category".into(), "Package Full Name".into()],
                    rows,
                    raw,
                    None,
                    started,
                )
            }
            Err(e) => fail_result(id, e, started),
        }
    }
}

fn remove_appx(id: &str, params: &HashMap<String, String>, started: Instant) -> ToolkitResult {
    #[cfg(not(target_os = "windows"))]
    {
        let _ = params;
        return na_result(id, "Remove-AppxPackage requires Windows.", started);
    }
    #[cfg(target_os = "windows")]
    {
        let app = match params.get("app").map(|v| validate::validate_safe_name(v, 160)) {
            Some(Ok(a)) => a,
            Some(Err(e)) => return fail_result(id, e, started),
            None => return fail_result(id, "Package name is required.", started),
        };
        let script = r#"
$pkgs = Get-AppxPackage | Where-Object { $_.Name -eq $env:PROBIQ_APP -or $_.PackageFullName -eq $env:PROBIQ_APP }
if (!$pkgs) { throw "No installed Store package matched '$env:PROBIQ_APP'." }
$pkgs | Remove-AppxPackage -ErrorAction Stop
"Removed $env:PROBIQ_APP for current user"
"#;
        match run_ps_text(script, &[("PROBIQ_APP", &app)], 30) {
            Ok((true, out)) => make_result(id, "pass", format!("Removed Store app '{}'", app), "Removed for your user account. Reinstall anytime from Microsoft Store.", vec!["Package".into(), "Result".into()], vec![vec![app, out.clone()]], out, None, started),
            Ok((false, err)) | Err(err) => fail_result(id, err, started),
        }
    }
}
