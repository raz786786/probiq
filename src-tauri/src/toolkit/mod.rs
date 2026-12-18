pub mod apps;
pub mod backup;
pub mod battery;
pub mod catalog;
pub mod disks;
pub mod drivers;
pub mod elevation;
pub mod extras;
pub mod files;
pub mod network;
pub mod plans;
pub mod privacy;
pub mod ps;
pub mod repair;
pub mod rescue;
pub mod safety;
pub mod security;
pub mod startup;
pub mod system_info;
pub mod thermals;
pub mod undo;
pub mod validate;

use catalog::{get_catalog, get_tool, tool_supports_current_os, CatalogTool};
use plans::{render_confirm_phrase, PlanStore, ToolPlan};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::time::Instant;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ToolkitResult {
    pub id: String,
    pub status: String, // pass | warn | fail | info | na
    pub summary: String,
    pub explanation: String,
    pub columns: Vec<String>,
    pub rows: Vec<Vec<String>>,
    pub raw: String,
    pub undo_id: Option<String>,
    pub needs_admin: bool,
    pub duration_ms: u64,
}

pub fn make_result(
    id: &str,
    status: &str,
    summary: impl Into<String>,
    explanation: impl Into<String>,
    columns: Vec<String>,
    rows: Vec<Vec<String>>,
    raw: impl Into<String>,
    undo_id: Option<String>,
    started: Instant,
) -> ToolkitResult {
    ToolkitResult {
        id: id.to_string(),
        status: status.to_string(),
        summary: summary.into(),
        explanation: explanation.into(),
        columns,
        rows,
        raw: raw.into(),
        undo_id,
        needs_admin: false,
        duration_ms: started.elapsed().as_millis() as u64,
    }
}

pub fn na_result(id: &str, reason: impl Into<String>, started: Instant) -> ToolkitResult {
    let msg = reason.into();
    make_result(id, "na", msg.clone(), msg, vec![], vec![], String::new(), None, started)
}

pub fn fail_result(id: &str, reason: impl Into<String>, started: Instant) -> ToolkitResult {
    let msg = reason.into();
    make_result(id, "fail", msg.clone(), msg, vec![], vec![], String::new(), None, started)
}

pub fn needs_admin_result(id: &str, started: Instant) -> ToolkitResult {
    ToolkitResult {
        id: id.to_string(),
        status: "na".to_string(),
        summary: "Needs administrator — use Restart as administrator".to_string(),
        explanation: "Windows blocks standard user accounts from changing or reading this setting. Click 'Restart as administrator' at the top and re-run.".to_string(),
        columns: vec![],
        rows: vec![],
        raw: String::new(),
        undo_id: None,
        needs_admin: true,
        duration_ms: started.elapsed().as_millis() as u64,
    }
}

pub fn known_ids() -> Vec<&'static str> {
    let mut ids = Vec::with_capacity(240);
    ids.extend_from_slice(system_info::KNOWN_IDS);
    ids.extend_from_slice(disks::KNOWN_IDS);
    ids.extend_from_slice(files::KNOWN_IDS);
    ids.extend_from_slice(repair::KNOWN_IDS);
    ids.extend_from_slice(privacy::KNOWN_IDS);
    ids.extend_from_slice(startup::KNOWN_IDS);
    ids.extend_from_slice(apps::KNOWN_IDS);
    ids.extend_from_slice(security::KNOWN_IDS);
    ids.extend_from_slice(battery::KNOWN_IDS);
    ids.extend_from_slice(thermals::KNOWN_IDS);
    ids.extend_from_slice(network::KNOWN_IDS);
    ids.extend_from_slice(drivers::KNOWN_IDS);
    ids.extend_from_slice(backup::KNOWN_IDS);
    ids.extend_from_slice(rescue::KNOWN_IDS);
    ids.extend_from_slice(extras::KNOWN_IDS);
    ids
}

pub fn validate_params_for_tool(
    tool: &CatalogTool,
    params: &HashMap<String, String>,
) -> Result<(), String> {
    for p in &tool.params {
        let raw_val = params
            .get(&p.key)
            .map(|s| s.as_str())
            .or(p.default.as_deref())
            .unwrap_or("")
            .trim();
        if p.required && raw_val.is_empty() {
            return Err(format!("Parameter '{}' is required.", p.label));
        }
        if raw_val.is_empty() && !p.required {
            continue;
        }
        match p.param_type.as_str() {
            "drive_letter" => {
                validate::validate_drive_letter(raw_val)?;
            }
            "disk_number" => {
                validate::validate_disk_number(raw_val)?;
            }
            "winget_id" => {
                validate::validate_winget_id(raw_val)?;
            }
            "device_id" => {
                validate::validate_device_id(raw_val)?;
            }
            "host" => {
                validate::validate_host(raw_val)?;
            }
            "folder" => {
                validate::validate_folder(raw_val)?;
            }
            "choice" => {
                let choices = p.choices.as_deref().unwrap_or(&[]);
                validate::validate_choice(raw_val, choices)?;
            }
            "number" => {
                validate::validate_number(raw_val, 0, 1_000_000)?;
            }
            "boolean" => {
                validate::validate_bool(raw_val)?;
            }
            "text" => {
                if p.key == "label" {
                    validate::validate_label(raw_val)?;
                } else if p.key == "inf" {
                    validate::validate_inf_name(raw_val)?;
                } else {
                    validate::validate_safe_name(raw_val, 160)?;
                }
            }
            _ => {
                validate::validate_safe_name(raw_val, 160)?;
            }
        }
    }
    Ok(())
}

pub fn plan_tool(id: &str, params: &HashMap<String, String>, plans: &PlanStore) -> ToolPlan {
    let Some(tool) = get_tool(id) else {
        return ToolPlan {
            token: String::new(),
            id: id.to_string(),
            preview: vec![],
            confirm_phrase: String::new(),
            blocked_reason: Some(format!("Unknown tool id '{}'.", id)),
        };
    };

    if !tool_supports_current_os(tool) {
        return ToolPlan {
            token: String::new(),
            id: id.to_string(),
            preview: vec![],
            confirm_phrase: String::new(),
            blocked_reason: Some(format!(
                "Not available on this OS ({}).",
                catalog::current_os_name()
            )),
        };
    }

    if tool.admin && !elevation::is_elevated() {
        return ToolPlan {
            token: String::new(),
            id: id.to_string(),
            preview: vec![],
            confirm_phrase: String::new(),
            blocked_reason: Some("Needs administrator — use Restart as administrator.".to_string()),
        };
    }

    if let Err(err) = validate_params_for_tool(tool, params) {
        return ToolPlan {
            token: String::new(),
            id: id.to_string(),
            preview: vec![],
            confirm_phrase: String::new(),
            blocked_reason: Some(err),
        };
    }

    let template = tool
        .confirm_template
        .as_deref()
        .unwrap_or("CONFIRM");
    let confirm_phrase = render_confirm_phrase(template, params);

    let (preview, blocked_reason) = if tool.module == "disks" {
        disks::check_erase_plan(id, params)
    } else {
        (
            vec![
                format!("Action: {} ({})", tool.name, tool.technical),
                tool.plain.clone(),
            ],
            None,
        )
    };

    plans.create_plan(id, params, preview, confirm_phrase, blocked_reason)
}

pub fn run_tool(
    id: &str,
    params: &HashMap<String, String>,
    plan_token: Option<String>,
    confirm: Option<String>,
    plans: &PlanStore,
) -> ToolkitResult {
    let started = Instant::now();
    let Some(tool) = get_tool(id) else {
        return fail_result(id, format!("Unknown toolkit tool '{}'.", id), started);
    };

    if !tool_supports_current_os(tool) {
        return na_result(
            id,
            format!("Not available on this OS ({}).", catalog::current_os_name()),
            started,
        );
    }

    if tool.admin && !elevation::is_elevated() {
        return needs_admin_result(id, started);
    }

    if let Err(err) = validate_params_for_tool(tool, params) {
        return fail_result(id, err, started);
    }

    if tool.effect == "erases_data" {
        let tok = plan_token.as_deref().unwrap_or("");
        let conf = confirm.as_deref().unwrap_or("");
        if let Err(err) = plans.consume(tok, id, params, conf) {
            return fail_result(id, err, started);
        }
    }

    match tool.module.as_str() {
        "system_info" => system_info::run(id, params, started),
        "disks" => disks::run(id, params, started),
        "files" => files::run(id, params, started),
        "repair" => repair::run(id, params, started),
        "privacy" => privacy::run(id, params, started),
        "startup" => startup::run(id, params, started),
        "apps" => apps::run(id, params, started),
        "security" => security::run(id, params, started),
        "battery" => battery::run(id, params, started),
        "thermals" => thermals::run(id, params, started),
        "network" => network::run(id, params, started),
        "drivers" => drivers::run(id, params, started),
        "backup" => backup::run(id, params, started),
        "rescue" => rescue::run(id, params, started),
        _ => extras::run(id, params, started),
    }
}

pub fn param_or_default(tool: &CatalogTool, params: &HashMap<String, String>, key: &str) -> String {
    params
        .get(key)
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .or_else(|| {
            tool.params
                .iter()
                .find(|p| p.key == key)
                .and_then(|p| p.default.clone())
        })
        .unwrap_or_default()
}

pub fn status_is_valid(status: &str) -> bool {
    matches!(status, "pass" | "warn" | "fail" | "info" | "na")
}

pub fn catalog_count() -> usize {
    get_catalog().tools.len()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::toolkit::undo::{
        record_registry_tweak, revert_with_backend_at, RegValue, RegistryBackend,
    };
    use std::collections::HashSet;
    use std::sync::Mutex;
    use std::time::Duration;

    struct InMemoryRegistry {
        data: Mutex<HashMap<(String, String, String), RegValue>>,
    }

    impl InMemoryRegistry {
        fn new() -> Self {
            Self {
                data: Mutex::new(HashMap::new()),
            }
        }
    }

    impl RegistryBackend for InMemoryRegistry {
        fn get(&self, hive: &str, path: &str, name: &str) -> Result<Option<RegValue>, String> {
            let guard = self.data.lock().unwrap();
            Ok(guard
                .get(&(hive.to_string(), path.to_string(), name.to_string()))
                .cloned())
        }

        fn set(&self, hive: &str, path: &str, name: &str, val: &RegValue) -> Result<(), String> {
            let mut guard = self.data.lock().unwrap();
            guard.insert(
                (hive.to_string(), path.to_string(), name.to_string()),
                val.clone(),
            );
            Ok(())
        }

        fn delete(&self, hive: &str, path: &str, name: &str) -> Result<(), String> {
            let mut guard = self.data.lock().unwrap();
            guard.remove(&(hive.to_string(), path.to_string(), name.to_string()));
            Ok(())
        }
    }

    #[test]
    fn catalog_matches_known_ids_and_erase_templates() {
        let cat = get_catalog();
        assert!(cat.modules.len() >= 19, "Expected >= 19 modules");
        assert!(cat.tools.len() >= 200, "Expected >= 200 toolkit tools");

        let known_set: HashSet<&str> = known_ids().into_iter().collect();
        let mut cat_set = HashSet::new();

        for tool in &cat.tools {
            assert!(
                cat_set.insert(tool.id.as_str()),
                "Duplicate tool id '{}' in catalog.json",
                tool.id
            );
            assert!(
                known_set.contains(tool.id.as_str()),
                "Catalog tool '{}' is missing from toolkit known_ids()",
                tool.id
            );
            if tool.effect == "erases_data" {
                let tmpl = tool.confirm_template.as_deref().unwrap_or("");
                assert!(
                    !tmpl.trim().is_empty(),
                    "erases_data tool '{}' must define confirm_template",
                    tool.id
                );
            }
        }

        for id in &known_set {
            assert!(
                cat_set.contains(id),
                "Dispatch id '{}' has no entry in catalog.json",
                id
            );
        }
    }

    #[test]
    fn validators_accept_valid_and_reject_injection_inputs() {
        assert_eq!(validate::validate_drive_letter("d:").unwrap(), "D");
        assert!(validate::validate_drive_letter("C:\\Windows").is_err());
        assert!(validate::validate_drive_letter("1").is_err());

        assert_eq!(validate::validate_disk_number("2").unwrap(), 2);
        assert!(validate::validate_disk_number("99").is_err());
        assert!(validate::validate_disk_number("0; calc").is_err());

        assert_eq!(validate::validate_label("Backup_2026-A").unwrap(), "Backup_2026-A");
        assert!(validate::validate_label("Bad$Label;rm").is_err());

        assert_eq!(validate::validate_winget_id("7zip.7zip").unwrap(), "7zip.7zip");
        assert!(validate::validate_winget_id("bad id & whoami").is_err());

        assert_eq!(validate::validate_inf_name("OEM42.INF").unwrap(), "oem42.inf");
        assert!(validate::validate_inf_name("system32.inf").is_err());

        assert_eq!(
            validate::validate_device_id("USB\\VID_046D&PID_C52B\\5&12AB").unwrap(),
            "USB\\VID_046D&PID_C52B\\5&12AB"
        );
        assert!(validate::validate_device_id("bad`id|calc").is_err());

        assert!(validate::validate_host("1.1.1.1").is_ok());
        assert!(validate::validate_host("1.1.1.1 && calc").is_err());
    }

    #[test]
    fn plan_store_enforces_token_params_expiry_and_phrase() {
        let store = PlanStore::default();
        let mut params = HashMap::new();
        params.insert("letter".to_string(), "D".to_string());

        let plan = store.create_plan(
            "format_volume",
            &params,
            vec!["Format D:".to_string()],
            "FORMAT D".to_string(),
            None,
        );
        assert!(!plan.token.is_empty());

        // Mismatched confirm phrase rejected
        assert!(store.consume(&plan.token, "format_volume", &params, "format d").is_err());
        // Mismatched tool id rejected
        assert!(store.consume(&plan.token, "wipe_disk", &params, "FORMAT D").is_err());
        // Changed params rejected
        let mut other_params = HashMap::new();
        other_params.insert("letter".to_string(), "E".to_string());
        assert!(store.consume(&plan.token, "format_volume", &other_params, "FORMAT D").is_err());
        // Exact match accepted once
        assert!(store.consume(&plan.token, "format_volume", &params, "FORMAT D").is_ok());
        // Replay rejected
        assert!(store.consume(&plan.token, "format_volume", &params, "FORMAT D").is_err());

        // Expired token rejected
        let expired = store.create_plan_with_ttl(
            "wipe_disk",
            &params,
            vec![],
            "ERASE DISK 1".to_string(),
            None,
            Duration::from_millis(1),
        );
        std::thread::sleep(Duration::from_millis(15));
        assert!(store.consume(&expired.token, "wipe_disk", &params, "ERASE DISK 1").is_err());
    }

    #[test]
    fn safety_blocks_protected_gpt_types_system_disk_bitlocker_and_fat32() {
        assert!(safety::is_protected_gpt_type("{c12a7328-f81f-11d2-ba4b-00a0c93ec93b}"));
        assert!(safety::is_protected_gpt_type("E3C9E316-0B5C-4DB8-817D-F92DF00215AE"));
        assert!(safety::is_protected_gpt_type("{de94bba4-06d1-4d40-a16a-bfd50179d6ac}"));
        assert!(!safety::is_protected_gpt_type("{ebd0a0a2-b9e5-4433-87c0-68b6b72699c7}"));

        assert!(safety::check_partition_fields_protected(false, false, false, "{ebd0a0a2-b9e5-4433-87c0-68b6b72699c7}", Some("D"), 'C', true, false).is_some());
        assert!(safety::check_partition_fields_protected(false, false, false, "{de94bba4-06d1-4d40-a16a-bfd50179d6ac}", None, 'C', false, false).is_some());
        assert!(safety::check_partition_fields_protected(false, false, false, "{ebd0a0a2-b9e5-4433-87c0-68b6b72699c7}", Some("C"), 'C', false, false).is_some());
        assert!(safety::check_partition_fields_protected(false, false, false, "{ebd0a0a2-b9e5-4433-87c0-68b6b72699c7}", Some("E"), 'C', false, true).is_some());
        assert!(safety::check_partition_fields_protected(false, false, false, "{ebd0a0a2-b9e5-4433-87c0-68b6b72699c7}", Some("E"), 'C', false, false).is_none());

        assert!(safety::validate_fat32_size("FAT32", 33 * 1024 * 1024 * 1024).is_err());
        assert!(safety::validate_fat32_size("FAT32", 32 * 1024 * 1024 * 1024).is_ok());
        assert!(safety::validate_fat32_size("exFAT", 256 * 1024 * 1024 * 1024).is_ok());
    }

    #[test]
    fn undo_restores_existing_value_and_deletes_previously_missing_key() {
        let reg = InMemoryRegistry::new();
        let tmp_dir = std::env::temp_dir().join(format!("probiq_undo_test_{}", std::process::id()));
        let _ = std::fs::create_dir_all(&tmp_dir);
        let undo_file = tmp_dir.join("undo.json");

        reg.set("HKCU", "Software\\Test", "ExistingKey", &RegValue::Dword(7)).unwrap();
        let u1 = record_registry_tweak(
            &reg,
            &undo_file,
            "tweak_existing",
            "Change existing value",
            &[("HKCU", "Software\\Test", "ExistingKey", RegValue::Dword(0))],
        )
        .unwrap();
        assert_eq!(reg.get("HKCU", "Software\\Test", "ExistingKey").unwrap(), Some(RegValue::Dword(0)));

        let u2 = record_registry_tweak(
            &reg,
            &undo_file,
            "tweak_new",
            "Add previously missing key",
            &[("HKCU", "Software\\Test", "NewKey", RegValue::String("enabled".to_string()))],
        )
        .unwrap();
        assert_eq!(
            reg.get("HKCU", "Software\\Test", "NewKey").unwrap(),
            Some(RegValue::String("enabled".to_string()))
        );

        revert_with_backend_at(&undo_file, &u1, &reg).unwrap();
        assert_eq!(reg.get("HKCU", "Software\\Test", "ExistingKey").unwrap(), Some(RegValue::Dword(7)));

        revert_with_backend_at(&undo_file, &u2, &reg).unwrap();
        assert_eq!(reg.get("HKCU", "Software\\Test", "NewKey").unwrap(), None);

        let _ = std::fs::remove_dir_all(&tmp_dir);
    }

    #[test]
    #[ignore]
    fn toolkit_smoke_readonly() {
        let cat = get_catalog();
        let plans = PlanStore::default();
        let mut counts = (0usize, 0usize, 0usize, 0usize, 0usize); // pass, warn, fail, info, na
        for tool in &cat.tools {
            if tool.effect != "read_only" || tool.admin || !tool_supports_current_os(tool) {
                continue;
            }
            if tool.params.iter().any(|p| p.required && p.default.is_none()) {
                continue;
            }
            let res = run_tool(&tool.id, &HashMap::new(), None, None, &plans);
            assert!(
                status_is_valid(&res.status),
                "Tool '{}' returned invalid status '{}'",
                tool.id,
                res.status
            );
            match res.status.as_str() {
                "pass" => counts.0 += 1,
                "warn" => counts.1 += 1,
                "fail" => counts.2 += 1,
                "info" => counts.3 += 1,
                "na" => counts.4 += 1,
                _ => {}
            }
        }
        println!(
            "toolkit_smoke_readonly summary -> pass: {}, warn: {}, fail: {}, info: {}, na: {}",
            counts.0, counts.1, counts.2, counts.3, counts.4
        );
    }
}
