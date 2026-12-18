use crate::toolkit::ps::{run_cmd, run_ps_json, run_ps_text};
use chrono::Utc;
use rand::Rng;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::fs;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", content = "value")]
pub enum RegValue {
    Dword(u32),
    String(String),
}

pub trait RegistryBackend {
    fn get(&self, hive: &str, path: &str, name: &str) -> Result<Option<RegValue>, String>;
    fn set(&self, hive: &str, path: &str, name: &str, val: &RegValue) -> Result<(), String>;
    fn delete(&self, hive: &str, path: &str, name: &str) -> Result<(), String>;
}

pub struct WindowsRegistry;

impl RegistryBackend for WindowsRegistry {
    fn get(&self, hive: &str, path: &str, name: &str) -> Result<Option<RegValue>, String> {
        #[cfg(not(target_os = "windows"))]
        {
            let _ = (hive, path, name);
            return Err("Registry operations require Windows.".to_string());
        }
        #[cfg(target_os = "windows")]
        {
            let full_path = format!("{}:\\{}", hive, path.trim_start_matches('\\'));
            let script = r#"
$p = $env:PROBIQ_REG_PATH
$n = $env:PROBIQ_REG_NAME
if (!(Test-Path -LiteralPath $p)) {
  [pscustomobject]@{ Exists = $false }
} else {
  $item = Get-Item -LiteralPath $p -ErrorAction SilentlyContinue
  $prop = Get-ItemProperty -LiteralPath $p -Name $n -ErrorAction SilentlyContinue
  if ($null -eq $prop) {
    [pscustomobject]@{ Exists = $false }
  } else {
    $val = $prop.$n
    $kind = if ($null -ne $item) { [string]$item.GetValueKind($n) } else { 'String' }
    [pscustomobject]@{ Exists = $true; Kind = $kind; Val = [string]$val }
  }
}
"#;
            let res = run_ps_json(
                script,
                &[("PROBIQ_REG_PATH", &full_path), ("PROBIQ_REG_NAME", name)],
                8,
            )?;
            let Some(obj) = res.as_array().and_then(|a| a.first()) else {
                return Ok(None);
            };
            if !obj.get("Exists").and_then(|v| v.as_bool()).unwrap_or(false) {
                return Ok(None);
            }
            let kind = obj.get("Kind").and_then(|v| v.as_str()).unwrap_or("String");
            let val_s = obj.get("Val").and_then(|v| v.as_str()).unwrap_or("");
            if kind.eq_ignore_ascii_case("DWord") {
                let n = val_s.trim().parse::<u32>().unwrap_or(0);
                Ok(Some(RegValue::Dword(n)))
            } else {
                Ok(Some(RegValue::String(val_s.to_string())))
            }
        }
    }

    fn set(&self, hive: &str, path: &str, name: &str, val: &RegValue) -> Result<(), String> {
        #[cfg(not(target_os = "windows"))]
        {
            let _ = (hive, path, name, val);
            return Err("Registry operations require Windows.".to_string());
        }
        #[cfg(target_os = "windows")]
        {
            let full_path = format!("{}:\\{}", hive, path.trim_start_matches('\\'));
            let (kind, val_str) = match val {
                RegValue::Dword(n) => ("DWord", n.to_string()),
                RegValue::String(s) => ("String", s.clone()),
            };
            let script = r#"
$p = $env:PROBIQ_REG_PATH
$n = $env:PROBIQ_REG_NAME
$k = $env:PROBIQ_REG_KIND
$v = $env:PROBIQ_REG_VAL
if (!(Test-Path -LiteralPath $p)) {
  New-Item -Path $p -Force | Out-Null
}
if ($k -eq 'DWord') {
  New-ItemProperty -LiteralPath $p -Name $n -Value ([uint32]$v) -PropertyType DWord -Force | Out-Null
} else {
  New-ItemProperty -LiteralPath $p -Name $n -Value $v -PropertyType String -Force | Out-Null
}
"OK"
"#;
            let (ok, out) = run_ps_text(
                script,
                &[
                    ("PROBIQ_REG_PATH", &full_path),
                    ("PROBIQ_REG_NAME", name),
                    ("PROBIQ_REG_KIND", kind),
                    ("PROBIQ_REG_VAL", &val_str),
                ],
                8,
            )?;
            if ok {
                Ok(())
            } else {
                Err(if out.is_empty() {
                    format!("Registry write denied at {}\\{}", full_path, name)
                } else {
                    out
                })
            }
        }
    }

    fn delete(&self, hive: &str, path: &str, name: &str) -> Result<(), String> {
        #[cfg(not(target_os = "windows"))]
        {
            let _ = (hive, path, name);
            return Err("Registry operations require Windows.".to_string());
        }
        #[cfg(target_os = "windows")]
        {
            let full_path = format!("{}:\\{}", hive, path.trim_start_matches('\\'));
            let script = r#"
$p = $env:PROBIQ_REG_PATH
$n = $env:PROBIQ_REG_NAME
if (Test-Path -LiteralPath $p) {
  Remove-ItemProperty -LiteralPath $p -Name $n -ErrorAction SilentlyContinue
}
"OK"
"#;
            let (ok, out) = run_ps_text(
                script,
                &[("PROBIQ_REG_PATH", &full_path), ("PROBIQ_REG_NAME", name)],
                8,
            )?;
            if ok {
                Ok(())
            } else {
                Err(out)
            }
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UndoEntry {
    pub undo_id: String,
    pub tool_id: String,
    pub created: String,
    pub description: String,
    pub kind: String,
    pub data: Value,
    pub reverted: bool,
}

pub fn default_undo_path() -> PathBuf {
    let base = std::env::var_os("APPDATA")
        .or_else(|| std::env::var_os("XDG_CONFIG_HOME"))
        .or_else(|| std::env::var_os("HOME"))
        .map(PathBuf::from)
        .unwrap_or_else(std::env::temp_dir);
    let dir = base.join("Probiq");
    let _ = fs::create_dir_all(&dir);
    dir.join("probiq_undo_log.json")
}

pub fn load_undo_log_at(path: &Path) -> Vec<UndoEntry> {
    let Ok(raw) = fs::read_to_string(path) else {
        return Vec::new();
    };
    serde_json::from_str::<Vec<UndoEntry>>(&raw).unwrap_or_default()
}

pub fn save_undo_log_at(path: &Path, entries: &[UndoEntry]) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Cannot create undo dir: {}", e))?;
    }
    let json = serde_json::to_string_pretty(entries)
        .map_err(|e| format!("Cannot serialize undo log: {}", e))?;
    fs::write(path, json).map_err(|e| format!("Cannot write undo log: {}", e))
}

pub fn record_at(
    path: &Path,
    tool_id: &str,
    description: &str,
    kind: &str,
    data: Value,
) -> Result<String, String> {
    let mut entries = load_undo_log_at(path);
    let mut rng = rand::thread_rng();
    let rnd: [u8; 6] = rng.gen();
    let undo_id = format!("undo_{}_{}", Utc::now().timestamp(), hex::encode(rnd));
    entries.insert(
        0,
        UndoEntry {
            undo_id: undo_id.clone(),
            tool_id: tool_id.to_string(),
            created: Utc::now().to_rfc3339(),
            description: description.to_string(),
            kind: kind.to_string(),
            data,
            reverted: false,
        },
    );
    if entries.len() > 250 {
        entries.truncate(250);
    }
    save_undo_log_at(path, &entries)?;
    Ok(undo_id)
}

pub fn record(tool_id: &str, description: &str, kind: &str, data: Value) -> Result<String, String> {
    record_at(&default_undo_path(), tool_id, description, kind, data)
}

pub fn list_undo_log() -> Vec<UndoEntry> {
    load_undo_log_at(&default_undo_path())
}

pub fn record_registry_tweak(
    reg: &dyn RegistryBackend,
    undo_path: &Path,
    tool_id: &str,
    description: &str,
    ops: &[(&str, &str, &str, RegValue)],
) -> Result<String, String> {
    let mut backups = Vec::new();
    for (hive, rpath, name, target) in ops {
        let prev = reg.get(hive, rpath, name)?;
        reg.set(hive, rpath, name, target)?;
        backups.push(json!({
            "hive": hive,
            "path": rpath,
            "name": name,
            "previous": prev
        }));
    }
    record_at(
        undo_path,
        tool_id,
        description,
        "registry",
        json!({ "ops": backups }),
    )
}

pub fn revert_with_backend_at(
    undo_path: &Path,
    undo_id: &str,
    reg: &dyn RegistryBackend,
) -> Result<String, String> {
    let mut entries = load_undo_log_at(undo_path);
    let Some(idx) = entries.iter().position(|e| e.undo_id == undo_id) else {
        return Err(format!("Undo entry '{}' not found.", undo_id));
    };
    if entries[idx].reverted {
        return Err("This change has already been reverted.".to_string());
    }
    let entry = entries[idx].clone();
    let msg = apply_revert(&entry, reg)?;
    entries[idx].reverted = true;
    save_undo_log_at(undo_path, &entries)?;
    Ok(msg)
}

pub fn revert_undo_entry(undo_id: &str) -> Result<String, String> {
    revert_with_backend_at(&default_undo_path(), undo_id, &WindowsRegistry)
}

fn apply_revert(entry: &UndoEntry, reg: &dyn RegistryBackend) -> Result<String, String> {
    match entry.kind.as_str() {
        "registry" => {
            let ops = entry
                .data
                .get("ops")
                .and_then(|v| v.as_array())
                .ok_or_else(|| "Malformed registry undo payload.".to_string())?;
            for op in ops.iter().rev() {
                let hive = op.get("hive").and_then(|v| v.as_str()).unwrap_or("HKCU");
                let rpath = op.get("path").and_then(|v| v.as_str()).unwrap_or("");
                let name = op.get("name").and_then(|v| v.as_str()).unwrap_or("");
                match op.get("previous") {
                    Some(prev) if !prev.is_null() => {
                        let rv: RegValue = serde_json::from_value(prev.clone())
                            .map_err(|e| format!("Invalid previous registry value: {}", e))?;
                        reg.set(hive, rpath, name, &rv)?;
                    }
                    _ => {
                        reg.delete(hive, rpath, name)?;
                    }
                }
            }
            Ok(format!("Reverted registry tweak: {}", entry.description))
        }
        "service" => {
            let svc = entry
                .data
                .get("service")
                .and_then(|v| v.as_str())
                .ok_or_else(|| "Missing service name.".to_string())?;
            let prev = entry
                .data
                .get("previous_mode")
                .and_then(|v| v.as_str())
                .ok_or_else(|| "Missing previous service mode.".to_string())?;
            let (ok, out) = run_ps_text(
                "Set-Service -Name $env:PROBIQ_U_SVC -StartupType $env:PROBIQ_U_MODE",
                &[("PROBIQ_U_SVC", svc), ("PROBIQ_U_MODE", prev)],
                10,
            )?;
            if ok {
                Ok(format!("Restored service '{}' startup type to '{}'.", svc, prev))
            } else {
                Err(out)
            }
        }
        "scheduled_task" => {
            let task = entry
                .data
                .get("task_name")
                .and_then(|v| v.as_str())
                .ok_or_else(|| "Missing task_name.".to_string())?;
            let was_enabled = entry
                .data
                .get("was_enabled")
                .and_then(|v| v.as_bool())
                .unwrap_or(true);
            let script = if was_enabled {
                "Enable-ScheduledTask -TaskName $env:PROBIQ_U_TASK | Out-Null"
            } else {
                "Disable-ScheduledTask -TaskName $env:PROBIQ_U_TASK | Out-Null"
            };
            let (ok, out) = run_ps_text(script, &[("PROBIQ_U_TASK", task)], 10)?;
            if ok {
                Ok(format!("Restored scheduled task '{}' state.", task))
            } else {
                Err(out)
            }
        }
        "drive_letter" => {
            let cur = entry.data.get("current_letter").and_then(|v| v.as_str()).unwrap_or("");
            let prev = entry.data.get("previous_letter").and_then(|v| v.as_str()).unwrap_or("");
            let (ok, out) = run_ps_text(
                "Set-Partition -DriveLetter $env:PROBIQ_U_CUR -NewDriveLetter $env:PROBIQ_U_PREV",
                &[("PROBIQ_U_CUR", cur), ("PROBIQ_U_PREV", prev)],
                10,
            )?;
            if ok {
                Ok(format!("Restored drive letter {}: back to {}:", cur, prev))
            } else {
                Err(out)
            }
        }
        "label" => {
            let letter = entry.data.get("letter").and_then(|v| v.as_str()).unwrap_or("");
            let prev = entry.data.get("previous_label").and_then(|v| v.as_str()).unwrap_or("");
            let (ok, out) = run_ps_text(
                "Set-Volume -DriveLetter $env:PROBIQ_U_LETTER -NewFileSystemLabel $env:PROBIQ_U_LABEL",
                &[("PROBIQ_U_LETTER", letter), ("PROBIQ_U_LABEL", prev)],
                10,
            )?;
            if ok {
                Ok(format!("Restored volume {}: label to '{}'.", letter, prev))
            } else {
                Err(out)
            }
        }
        "powercfg" => {
            let sub = entry.data.get("subgroup").and_then(|v| v.as_str()).unwrap_or("");
            let setting = entry.data.get("setting").and_then(|v| v.as_str()).unwrap_or("");
            let ac = entry.data.get("ac").and_then(|v| v.as_str());
            let dc = entry.data.get("dc").and_then(|v| v.as_str());
            let active_scheme = entry.data.get("active_scheme").and_then(|v| v.as_str());
            if let Some(scheme) = active_scheme {
                let (ok, _, out) = run_cmd("powercfg", &["/setactive", scheme], &[], 10)?;
                return if ok {
                    Ok(format!("Restored active power plan {}.", scheme))
                } else {
                    Err(out)
                };
            }
            if let Some(val) = ac {
                let (ok, _, out) = run_cmd(
                    "powercfg",
                    &["/setacvalueindex", "SCHEME_CURRENT", sub, setting, val],
                    &[],
                    10,
                )?;
                if !ok {
                    return Err(out);
                }
            }
            if let Some(val) = dc {
                let (ok, _, out) = run_cmd(
                    "powercfg",
                    &["/setdcvalueindex", "SCHEME_CURRENT", sub, setting, val],
                    &[],
                    10,
                )?;
                if !ok {
                    return Err(out);
                }
            }
            let _ = run_cmd("powercfg", &["/setactive", "SCHEME_CURRENT"], &[], 10);
            Ok(format!("Restored power setting {}.", entry.description))
        }
        "dns" => {
            let iface = entry.data.get("interface").and_then(|v| v.as_str()).unwrap_or("");
            let prev: Vec<String> = entry
                .data
                .get("previous_servers")
                .and_then(|v| v.as_array())
                .map(|a| a.iter().filter_map(|x| x.as_str().map(String::from)).collect())
                .unwrap_or_default();
            if prev.is_empty() {
                let (ok, out) = run_ps_text(
                    "Set-DnsClientServerAddress -InterfaceAlias $env:PROBIQ_U_IF -ResetServerAddresses",
                    &[("PROBIQ_U_IF", iface)],
                    10,
                )?;
                if ok {
                    Ok(format!("Reset DNS on '{}' back to Automatic (DHCP).", iface))
                } else {
                    Err(out)
                }
            } else {
                let joined = prev.join(",");
                let (ok, out) = run_ps_text(
                    "Set-DnsClientServerAddress -InterfaceAlias $env:PROBIQ_U_IF -ServerAddresses ($env:PROBIQ_U_DNS -split ',')",
                    &[("PROBIQ_U_IF", iface), ("PROBIQ_U_DNS", &joined)],
                    10,
                )?;
                if ok {
                    Ok(format!("Restored DNS on '{}' to {}.", iface, joined))
                } else {
                    Err(out)
                }
            }
        }
        "trim" => {
            let prev = entry.data.get("previous").and_then(|v| v.as_str()).unwrap_or("0");
            let (ok, _, out) = run_cmd("fsutil", &["behavior", "set", "DisableDeleteNotify", prev], &[], 10)?;
            if ok {
                Ok(format!("Restored DisableDeleteNotify to {}.", prev))
            } else {
                Err(out)
            }
        }
        "disk_flag" => {
            let disk = entry.data.get("disk").and_then(|v| v.as_str()).unwrap_or("");
            let flag = entry.data.get("flag").and_then(|v| v.as_str()).unwrap_or("");
            let val = entry.data.get("previous").and_then(|v| v.as_bool()).unwrap_or(false);
            let val_s = if val { "true" } else { "false" };
            let script = match flag {
                "IsReadOnly" => "Set-Disk -Number ([int]$env:PROBIQ_U_DISK) -IsReadOnly ([System.Convert]::ToBoolean($env:PROBIQ_U_VAL))",
                "IsOffline" => "Set-Disk -Number ([int]$env:PROBIQ_U_DISK) -IsOffline ([System.Convert]::ToBoolean($env:PROBIQ_U_VAL))",
                _ => return Err(format!("Unsupported disk_flag '{}'", flag)),
            };
            let (ok, out) = run_ps_text(script, &[("PROBIQ_U_DISK", disk), ("PROBIQ_U_VAL", val_s)], 10)?;
            if ok {
                Ok(format!("Restored Disk {} {}={}.", disk, flag, val_s))
            } else {
                Err(out)
            }
        }
        "hibernate" => {
            let state = entry.data.get("previous_on").and_then(|v| v.as_bool()).unwrap_or(true);
            let arg = if state { "on" } else { "off" };
            let (ok, _, out) = run_cmd("powercfg", &["/hibernate", arg], &[], 10)?;
            if ok {
                Ok(format!("Restored Windows Hibernate to {}.", arg))
            } else {
                Err(out)
            }
        }
        "winre" => {
            let prev = entry.data.get("previous_enabled").and_then(|v| v.as_bool()).unwrap_or(true);
            let arg = if prev { "/enable" } else { "/disable" };
            let (ok, _, out) = run_cmd("reagentc", &[arg], &[], 15)?;
            if ok {
                Ok(format!("Restored WinRE state ({}).", arg))
            } else {
                Err(out)
            }
        }
        "system_protection" => {
            let prev = entry.data.get("previous_enabled").and_then(|v| v.as_bool()).unwrap_or(true);
            let script = if prev {
                "Enable-ComputerRestore -Drive 'C:\\'"
            } else {
                "Disable-ComputerRestore -Drive 'C:\\'"
            };
            let (ok, out) = run_ps_text(script, &[], 10)?;
            if ok {
                Ok(format!("Restored System Protection on C:\\ to {}.", prev))
            } else {
                Err(out)
            }
        }
        "startup" => {
            let name = entry.data.get("name").and_then(|v| v.as_str()).unwrap_or("");
            let prev_disabled = entry.data.get("previous_disabled").and_then(|v| v.as_bool()).unwrap_or(false);
            let byte_val = if prev_disabled { "0x03" } else { "0x02" };
            let script = r#"
$path = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run'
$n = $env:PROBIQ_U_NAME
$b = [byte]([int]$env:PROBIQ_U_BYTE)
if (Test-Path -LiteralPath $path) {
  $arr = [byte[]]($b,0,0,0,0,0,0,0,0,0,0,0)
  Set-ItemProperty -LiteralPath $path -Name $n -Value $arr -Force
}
"#;
            let (ok, out) = run_ps_text(script, &[("PROBIQ_U_NAME", name), ("PROBIQ_U_BYTE", byte_val)], 8)?;
            if ok {
                Ok(format!("Restored startup entry '{}' state.", name))
            } else {
                Err(out)
            }
        }
        "rename_folder" => {
            let moves = entry
                .data
                .get("moves")
                .and_then(|v| v.as_array())
                .ok_or_else(|| "Missing folder moves.".to_string())?;
            for mv in moves {
                let from = mv.get("bak").and_then(|v| v.as_str()).unwrap_or("");
                let orig = mv.get("orig").and_then(|v| v.as_str()).unwrap_or("");
                if !from.is_empty() && !orig.is_empty() && Path::new(from).exists() && !Path::new(orig).exists() {
                    fs::rename(from, orig).map_err(|e| format!("Failed restoring folder {}: {}", orig, e))?;
                }
            }
            Ok(format!("Restored renamed cache folder(s) for {}.", entry.description))
        }
        _ => Err(format!("Undo is not supported for kind '{}'.", entry.kind)),
    }
}
