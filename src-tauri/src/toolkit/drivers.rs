use crate::toolkit::ps::{run_cmd, run_ps_json, run_ps_text};
use crate::toolkit::{fail_result, make_result, na_result, validate, ToolkitResult};
use serde_json::Value;
use std::collections::HashMap;
use std::time::Instant;

#[cfg(test)]
pub const KNOWN_IDS: &[&str] = &[
    "driver_age_audit",
    "unsigned_drivers",
    "driver_store_duplicates",
    "driver_store_remove",
    "export_drivers",
    "oem_support_page",
    "get_oem_updater",
    "device_restart",
    "rescan_devices",
];

fn s(v: &Value, key: &str) -> String {
    match v.get(key) {
        Some(Value::String(x)) => x.trim().to_string(),
        Some(Value::Number(n)) => n.to_string(),
        Some(Value::Bool(b)) => b.to_string(),
        _ => String::new(),
    }
}

pub fn build_oem_support_url(manufacturer: &str, serial: &str) -> (&'static str, String) {
    let m = manufacturer.to_lowercase();
    let sn = serial.trim();
    if m.contains("dell") {
        ("Dell Support", format!("https://www.dell.com/support/home/en-us/product-support/servicetag/{}/drivers", sn))
    } else if m.contains("hp") || m.contains("hewlett") {
        ("HP Support", "https://support.hp.com/drivers".to_string())
    } else if m.contains("lenovo") {
        ("Lenovo Support", format!("https://pcsupport.lenovo.com/search?query={}", sn))
    } else if m.contains("asus") {
        ("ASUS Support", "https://www.asus.com/support/Download-Center/".to_string())
    } else if m.contains("acer") {
        ("Acer Support", "https://www.acer.com/support".to_string())
    } else if m.contains("msi") || m.contains("micro-star") {
        ("MSI Support", "https://www.msi.com/support/download".to_string())
    } else if m.contains("samsung") {
        ("Samsung Support", "https://www.samsung.com/support/".to_string())
    } else if m.contains("microsoft") {
        ("Microsoft Surface Support", "https://support.microsoft.com/surface".to_string())
    } else {
        ("OEM Support", "https://www.microsoft.com/windows".to_string())
    }
}

pub fn run(id: &str, params: &HashMap<String, String>, started: Instant) -> ToolkitResult {
    match id {
        "driver_age_audit" => driver_age_audit(id, started),
        "unsigned_drivers" => unsigned_drivers(id, started),
        "driver_store_duplicates" => driver_store_duplicates(id, started),
        "driver_store_remove" => driver_store_remove(id, params, started),
        "export_drivers" => export_drivers(id, params, started),
        "oem_support_page" => oem_support_page(id, started),
        "get_oem_updater" => get_oem_updater(id, params, started),
        "device_restart" => device_restart(id, params, started),
        "rescan_devices" => rescan_devices(id, started),
        _ => na_result(id, "Unknown drivers tool.", started),
    }
}

fn driver_age_audit(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(not(target_os = "windows"))]
    {
        return na_result(id, "Signed driver age audit requires Windows.", started);
    }
    #[cfg(target_os = "windows")]
    {
        let script = r#"
$cutoff = (Get-Date).AddYears(-5)
Get-CimInstance Win32_PnPSignedDriver |
  Where-Object { $_.DriverDate -and $_.DriverDate -lt $cutoff -and $_.DriverProviderName -notlike '*Microsoft*' } |
  Sort-Object DriverDate |
  Select-Object -First 40 DeviceName, DriverProviderName, DriverVersion, @{N='Date';E={$_.DriverDate.ToString('yyyy-MM-dd')}}
"#;
        match run_ps_json(script, &[], 15) {
            Ok(val) => {
                let rows: Vec<Vec<String>> = val.as_array().into_iter().flatten().map(|o| vec![s(o, "DeviceName"), s(o, "DriverProviderName"), s(o, "DriverVersion"), s(o, "Date")]).collect();
                make_result(id, if rows.is_empty() { "pass" } else { "info" }, format!("{} third-party driver(s) older than 5 years", rows.len()), "Old drivers can still be completely normal — only update via your laptop maker if fixing an issue.", vec!["Device".into(), "Provider".into(), "Version".into(), "Driver Date".into()], rows, val.to_string(), None, started)
            }
            Err(e) => fail_result(id, e, started),
        }
    }
}

fn unsigned_drivers(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(not(target_os = "windows"))]
    {
        return na_result(id, "Signed driver audit requires Windows.", started);
    }
    #[cfg(target_os = "windows")]
    {
        let script = r#"Get-CimInstance Win32_PnPSignedDriver | Where-Object { $_.IsSigned -eq $false -and $_.DeviceName } | Select-Object DeviceName, DriverProviderName, InfName"#;
        match run_ps_json(script, &[], 15) {
            Ok(val) => {
                let rows: Vec<Vec<String>> = val.as_array().into_iter().flatten().map(|o| vec![s(o, "DeviceName"), s(o, "DriverProviderName"), s(o, "InfName")]).collect();
                make_result(id, if rows.is_empty() { "pass" } else { "warn" }, if rows.is_empty() { "All loaded PnP drivers are signed".into() } else { format!("{} unsigned driver(s) detected", rows.len()) }, "Unsigned drivers weaken kernel security.", vec!["Device".into(), "Provider".into(), "INF".into()], rows, val.to_string(), None, started)
            }
            Err(e) => fail_result(id, e, started),
        }
    }
}

fn driver_store_duplicates(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(not(target_os = "windows"))]
    {
        return na_result(id, "pnputil DriverStore audit requires Windows.", started);
    }
    #[cfg(target_os = "windows")]
    {
        match run_cmd("pnputil", &["/enum-drivers"], &[], 20) {
            Ok((true, _, out)) => {
                let mut groups: HashMap<String, Vec<(String, String)>> = HashMap::new();
                let mut pub_name = String::new();
                let mut orig_name = String::new();
                let mut ver = String::new();
                for line in out.lines() {
                    let t = line.trim();
                    if let Some((_, v)) = t.split_once("Published Name:") { pub_name = v.trim().into(); }
                    else if let Some((_, v)) = t.split_once("Original Name:") { orig_name = v.trim().into(); }
                    else if let Some((_, v)) = t.split_once("Driver Version:") { ver = v.trim().into(); }
                    else if t.is_empty() && !pub_name.is_empty() && !orig_name.is_empty() {
                        groups.entry(orig_name.to_lowercase()).or_default().push((pub_name.clone(), ver.clone()));
                        pub_name.clear(); orig_name.clear(); ver.clear();
                    }
                }
                let mut rows = Vec::new();
                for (orig, items) in groups {
                    if items.len() > 1 {
                        for (pn, v) in items {
                            rows.push(vec![orig.clone(), pn, v]);
                        }
                    }
                }
                make_result(id, "info", format!("{} duplicate driver package row(s) found", rows.len()), "Only remove older unused oemNN.inf packages if you need disk space.", vec!["Original INF".into(), "Published".into(), "Version".into()], rows, out, None, started)
            }
            Ok((false, _, err)) | Err(err) => fail_result(id, err, started),
        }
    }
}

fn driver_store_remove(id: &str, params: &HashMap<String, String>, started: Instant) -> ToolkitResult {
    #[cfg(not(target_os = "windows"))]
    {
        let _ = params;
        return na_result(id, "pnputil requires Windows.", started);
    }
    #[cfg(target_os = "windows")]
    {
        let inf = match params.get("inf").map(|v| validate::validate_inf_name(v)) {
            Some(Ok(i)) => i,
            Some(Err(e)) => return fail_result(id, e, started),
            None => return fail_result(id, "INF name (e.g. oem42.inf) is required.", started),
        };
        match run_cmd("pnputil", &["/delete-driver", &inf], &[], 30) {
            Ok((true, _, out)) => make_result(id, "pass", format!("Removed unused package {}", inf), "Executed safely without /force.", vec!["INF".into(), "Output".into()], vec![vec![inf, out.clone()]], out, None, started),
            Ok((false, _, err)) | Err(err) => fail_result(id, err, started),
        }
    }
}

fn export_drivers(id: &str, params: &HashMap<String, String>, started: Instant) -> ToolkitResult {
    #[cfg(not(target_os = "windows"))]
    {
        let _ = params;
        return na_result(id, "pnputil export requires Windows.", started);
    }
    #[cfg(target_os = "windows")]
    {
        let folder = match params.get("folder").map(|v| validate::validate_folder(v)) {
            Some(Ok(p)) => p,
            Some(Err(e)) => return fail_result(id, e, started),
            None => return fail_result(id, "Destination folder is required.", started),
        };
        let dest = folder.to_string_lossy().to_string();
        match run_cmd("pnputil", &["/export-driver", "*", &dest], &[], 300) {
            Ok((true, _, out)) => make_result(id, "pass", format!("Backed up third-party drivers to {}", dest), "Ideal before a clean Windows reinstall.", vec!["Destination".into()], vec![vec![dest]], out, None, started),
            Ok((false, _, err)) | Err(err) => fail_result(id, err, started),
        }
    }
}

fn oem_support_page(id: &str, started: Instant) -> ToolkitResult {
    let ident = crate::platform::collect_system_identity();
    let (brand, url) = build_oem_support_url(&ident.manufacturer, &ident.serial_number);
    make_result(id, "info", format!("Official {} driver & BIOS page", brand), url.clone(), vec!["Manufacturer".into(), "Model".into(), "Serial".into(), "Official URL".into()], vec![vec![ident.manufacturer, ident.model, ident.serial_number, url]], "", None, started)
}

fn get_oem_updater(id: &str, params: &HashMap<String, String>, started: Instant) -> ToolkitResult {
    #[cfg(not(target_os = "windows"))]
    {
        let _ = params;
        return na_result(id, "OEM driver updaters require Windows.", started);
    }
    #[cfg(target_os = "windows")]
    {
        let pkg = match params.get("vendor_tool").map(|v| validate::validate_winget_id(v)) {
            Some(Ok(p)) => p,
            Some(Err(e)) => return fail_result(id, e, started),
            None => "Dell.CommandUpdate".into(),
        };
        match run_cmd("winget", &["install", "--id", &pkg, "--exact", "--silent", "--accept-package-agreements", "--accept-source-agreements", "--disable-interactivity"], &[], 300) {
            Ok((true, _, out)) => make_result(id, "pass", format!("Installed official {}", pkg), "Official manufacturer updater installed via WinGet.", vec!["Package".into()], vec![vec![pkg]], out, None, started),
            Ok((false, _, err)) | Err(err) => fail_result(id, err, started),
        }
    }
}

fn device_restart(id: &str, params: &HashMap<String, String>, started: Instant) -> ToolkitResult {
    #[cfg(not(target_os = "windows"))]
    {
        let _ = params;
        return na_result(id, "PnP device restart requires Windows.", started);
    }
    #[cfg(target_os = "windows")]
    {
        let dev_id = match params.get("device_id").map(|v| validate::validate_device_id(v)) {
            Some(Ok(d)) => d,
            Some(Err(e)) => return fail_result(id, e, started),
            None => return fail_result(id, "PnP Device InstanceId is required.", started),
        };
        let script = r#"
Disable-PnpDevice -InstanceId $env:PROBIQ_DEV -Confirm:$false -ErrorAction Stop
Start-Sleep -Milliseconds 600
Enable-PnpDevice -InstanceId $env:PROBIQ_DEV -Confirm:$false -ErrorAction Stop
"Restarted $env:PROBIQ_DEV"
"#;
        match run_ps_text(script, &[("PROBIQ_DEV", &dev_id)], 20) {
            Ok((true, out)) => make_result(id, "pass", format!("Restarted device {}", dev_id), "Device was disabled and re-enabled cleanly.", vec!["Instance ID".into()], vec![vec![dev_id]], out, None, started),
            Ok((false, err)) | Err(err) => fail_result(id, err, started),
        }
    }
}

fn rescan_devices(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(not(target_os = "windows"))]
    {
        return na_result(id, "pnputil /scan-devices requires Windows.", started);
    }
    #[cfg(target_os = "windows")]
    {
        match run_cmd("pnputil", &["/scan-devices"], &[], 20) {
            Ok((true, _, out)) => make_result(id, "pass", "Completed Plug and Play hardware rescan", out.clone(), vec!["Output".into()], vec![vec![out.clone()]], out, None, started),
            Ok((false, _, err)) | Err(err) => fail_result(id, err, started),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::build_oem_support_url;

    #[test]
    fn oem_support_url_builder_maps_major_vendors() {
        assert!(build_oem_support_url("Dell Inc.", "ABC1234").1.contains("dell.com"));
        assert!(build_oem_support_url("LENOVO", "PF12345").1.contains("pcsupport.lenovo.com"));
        assert!(build_oem_support_url("HP", "5CD1234").1.contains("support.hp.com"));
        assert!(build_oem_support_url("ASUSTeK COMPUTER INC.", "").1.contains("asus.com"));
        assert!(build_oem_support_url("Acer", "").1.contains("acer.com"));
        assert!(build_oem_support_url("Micro-Star International", "").1.contains("msi.com"));
        assert!(build_oem_support_url("Samsung Electronics", "").1.contains("samsung.com"));
        assert!(build_oem_support_url("Microsoft Corporation", "").1.contains("surface"));
    }
}
