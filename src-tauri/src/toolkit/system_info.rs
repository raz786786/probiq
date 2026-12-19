use crate::toolkit::ps::{run_ps_json};
use crate::toolkit::{fail_result, make_result, na_result, validate, ToolkitResult};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::fs;
use std::time::Instant;

#[cfg(test)]
pub const KNOWN_IDS: &[&str] = &[
    "sysinfo_summary",
    "cpu_details",
    "memory_modules",
    "gpu_details",
    "storage_devices",
    "monitors_edid",
    "usb_devices",
    "pci_devices",
    "problem_devices",
    "audio_devices",
    "network_adapters_detail",
    "os_details",
    "export_full_inventory",
];

fn s(v: &Value, key: &str) -> String {
    match v.get(key) {
        Some(Value::String(x)) => x.trim().to_string(),
        Some(Value::Number(n)) => n.to_string(),
        Some(Value::Bool(b)) => b.to_string(),
        _ => String::new(),
    }
}

fn human_bytes(bytes: u64) -> String {
    const GIB: f64 = 1024.0 * 1024.0 * 1024.0;
    const MIB: f64 = 1024.0 * 1024.0;
    if bytes as f64 >= GIB {
        format!("{:.1} GiB", bytes as f64 / GIB)
    } else {
        format!("{:.1} MiB", bytes as f64 / MIB)
    }
}

pub fn explain_device_error_code(code: u32) -> &'static str {
    match code {
        0 => "Working normally.",
        1 => "Device is not configured correctly — reinstall its driver.",
        3 => "Driver may be corrupted or system is low on memory.",
        10 => "Device cannot start — try restarting device or updating OEM driver.",
        12 => "Not enough free system resources (IRQ/memory conflict).",
        14 => "Restart the laptop to finish configuring this device.",
        18 => "Reinstall the drivers for this device.",
        19 => "Registry configuration problem — OEM driver reinstall needed.",
        22 => "Device is disabled in Device Manager.",
        24 => "Device is not present, not working properly, or missing drivers.",
        28 => "No driver is installed for this device (missing OEM chipset/driver).",
        31 => "Windows cannot load the driver required for this device.",
        32 => "A driver service for this device has been disabled.",
        39 => "Windows cannot load the device driver (corrupt or missing).",
        43 => "Windows stopped this device because it reported a hardware/driver fault.",
        45 => "Hardware is currently disconnected.",
        _ => "See Device Manager Properties for exact Windows driver status.",
    }
}

pub fn run(id: &str, params: &HashMap<String, String>, started: Instant) -> ToolkitResult {
    match id {
        "sysinfo_summary" => sysinfo_summary(id, started),
        "cpu_details" => cpu_details(id, started),
        "memory_modules" => memory_modules(id, started),
        "gpu_details" => gpu_details(id, started),
        "storage_devices" => storage_devices(id, started),
        "monitors_edid" => monitors_edid(id, started),
        "usb_devices" => usb_devices(id, started),
        "pci_devices" => pci_devices(id, started),
        "problem_devices" => problem_devices(id, started),
        "audio_devices" => audio_devices(id, started),
        "network_adapters_detail" => network_adapters_detail(id, started),
        "os_details" => os_details(id, started),
        "export_full_inventory" => export_full_inventory(id, params, started),
        _ => na_result(id, "Unknown system_info tool.", started),
    }
}

fn sysinfo_summary(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(target_os = "windows")]
    {
        let script = r#"
$cs = Get-CimInstance Win32_ComputerSystem
$bios = Get-CimInstance Win32_BIOS
$bb = Get-CimInstance Win32_BaseBoard
$os = Get-CimInstance Win32_OperatingSystem
[pscustomobject]@{
  Manufacturer = $cs.Manufacturer
  Model = $cs.Model
  Serial = $bios.SerialNumber
  BIOS = "$($bios.SMBIOSBIOSVersion) ($($bios.ReleaseDate))"
  Board = "$($bb.Manufacturer) $($bb.Product)"
  OS = "$($os.Caption) ($($os.Version))"
  Build = $os.BuildNumber
  RAM_GB = [math]::Round($cs.TotalPhysicalMemory / 1GB, 1)
  Arch = $os.OSArchitecture
}
"#;
        match run_ps_json(script, &[], 12) {
            Ok(val) => {
                let raw = val.to_string();
                let mut rows = Vec::new();
                if let Some(o) = val.as_array().and_then(|a| a.first()) {
                    for (k, label) in [
                        ("Manufacturer", "Manufacturer"),
                        ("Model", "Model"),
                        ("Serial", "Serial Number"),
                        ("BIOS", "BIOS Version & Date"),
                        ("Board", "Motherboard"),
                        ("OS", "Operating System"),
                        ("Build", "OS Build"),
                        ("RAM_GB", "Installed RAM (GB)"),
                        ("Arch", "Architecture"),
                    ] {
                        rows.push(vec![label.to_string(), s(o, k)]);
                    }
                }
                make_result(
                    id,
                    "pass",
                    "Collected complete machine & OS identity",
                    "Full SMBIOS, motherboard, BIOS, serial, memory, and OS summary read directly from Windows WMI/CIM.",
                    vec!["Field".into(), "Value".into()],
                    rows,
                    raw,
                    None,
                    started,
                )
            }
            Err(e) => fail_result(id, e, started),
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        let ov = crate::platform::collect_system_overview();
        let rows = vec![
            vec!["Host".into(), ov.hostname],
            vec!["OS".into(), format!("{} {}", ov.os_name, ov.os_version)],
            vec!["Kernel".into(), ov.kernel_version],
            vec!["CPU".into(), ov.cpu.brand],
            vec!["RAM".into(), human_bytes(ov.memory.total_bytes)],
        ];
        make_result(id, "pass", "Collected OS summary", "Read via sysinfo.", vec!["Field".into(), "Value".into()], rows, "", None, started)
    }
}

fn cpu_details(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(target_os = "windows")]
    {
        let script = r#"Get-CimInstance Win32_Processor | Select-Object Name, Manufacturer, NumberOfCores, NumberOfLogicalProcessors, MaxClockSpeed, L2CacheSize, L3CacheSize, SocketDesignation"#;
        match run_ps_json(script, &[], 10) {
            Ok(val) => {
                let raw = val.to_string();
                let rows: Vec<Vec<String>> = val
                    .as_array()
                    .into_iter()
                    .flatten()
                    .map(|o| {
                        vec![
                            s(o, "Name"),
                            format!("{}C / {}T", s(o, "NumberOfCores"), s(o, "NumberOfLogicalProcessors")),
                            format!("{} MHz", s(o, "MaxClockSpeed")),
                            format!("{} KB / {} KB", s(o, "L2CacheSize"), s(o, "L3CacheSize")),
                            s(o, "SocketDesignation"),
                        ]
                    })
                    .collect();
                make_result(
                    id,
                    "pass",
                    format!("{} CPU package(s) inspected", rows.len()),
                    "Cores, threads, max rated clock, cache sizes, and CPU socket from Win32_Processor.",
                    vec!["CPU Name".into(), "Cores/Threads".into(), "Max Clock".into(), "L2 / L3 Cache".into(), "Socket".into()],
                    rows,
                    raw,
                    None,
                    started,
                )
            }
            Err(e) => fail_result(id, e, started),
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        let ov = crate::platform::collect_system_overview();
        make_result(
            id,
            "pass",
            ov.cpu.brand.clone(),
            "Processor summary collected via sysinfo.",
            vec!["CPU".into(), "Cores".into(), "Freq (MHz)".into()],
            vec![vec![ov.cpu.brand, ov.cpu.physical_cores.to_string(), ov.cpu.frequency_mhz.to_string()]],
            "",
            None,
            started,
        )
    }
}

fn memory_modules(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(target_os = "windows")]
    {
        let script = r#"Get-CimInstance Win32_PhysicalMemory | Select-Object DeviceLocator, Capacity, Speed, ConfiguredClockSpeed, Manufacturer, PartNumber"#;
        match run_ps_json(script, &[], 10) {
            Ok(val) => {
                let raw = val.to_string();
                let rows: Vec<Vec<String>> = val
                    .as_array()
                    .into_iter()
                    .flatten()
                    .map(|o| {
                        let cap = o.get("Capacity").and_then(|v| v.as_u64()).unwrap_or(0);
                        vec![
                            s(o, "DeviceLocator"),
                            human_bytes(cap),
                            format!("{} / {} MT/s", s(o, "ConfiguredClockSpeed"), s(o, "Speed")),
                            s(o, "Manufacturer"),
                            s(o, "PartNumber"),
                        ]
                    })
                    .collect();
                make_result(
                    id,
                    "pass",
                    format!("{} populated RAM slot(s) found", rows.len()),
                    "Shows installed DIMM/SODIMM modules, running speed vs. rated speed, manufacturer, and part number.",
                    vec!["Slot".into(), "Size".into(), "Running / Rated".into(), "Manufacturer".into(), "Part Number".into()],
                    rows,
                    raw,
                    None,
                    started,
                )
            }
            Err(e) => fail_result(id, e, started),
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        na_result(id, "Physical RAM slot inspection is currently Windows-only.", started)
    }
}

fn gpu_details(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(target_os = "windows")]
    {
        let script = r#"Get-CimInstance Win32_VideoController | Select-Object Name, AdapterRAM, DriverVersion, DriverDate, VideoModeDescription, Status"#;
        match run_ps_json(script, &[], 10) {
            Ok(val) => {
                let raw = val.to_string();
                let rows: Vec<Vec<String>> = val
                    .as_array()
                    .into_iter()
                    .flatten()
                    .map(|o| {
                        let ram = o.get("AdapterRAM").and_then(|v| v.as_u64()).unwrap_or(0);
                        vec![
                            s(o, "Name"),
                            if ram > 0 { human_bytes(ram) } else { "Shared/Dynamic".into() },
                            s(o, "DriverVersion"),
                            s(o, "DriverDate"),
                            s(o, "VideoModeDescription"),
                            s(o, "Status"),
                        ]
                    })
                    .collect();
                make_result(
                    id,
                    "pass",
                    format!("{} graphics adapter(s) detected", rows.len()),
                    "Lists integrated and dedicated GPUs, driver versions, active video modes, and adapter status. Note: Win32_VideoController caps AdapterRAM at 4 GiB on some GPUs.",
                    vec!["GPU".into(), "Adapter RAM".into(), "Driver Ver".into(), "Driver Date".into(), "Mode".into(), "Status".into()],
                    rows,
                    raw,
                    None,
                    started,
                )
            }
            Err(e) => fail_result(id, e, started),
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        na_result(id, "GPU driver inventory is currently Windows-only.", started)
    }
}

fn storage_devices(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(target_os = "windows")]
    {
        let script = r#"Get-PhysicalDisk | Select-Object DeviceId, FriendlyName, MediaType, BusType, Size, HealthStatus, FirmwareVersion | Sort-Object DeviceId"#;
        match run_ps_json(script, &[], 10) {
            Ok(val) => {
                let raw = val.to_string();
                let rows: Vec<Vec<String>> = val
                    .as_array()
                    .into_iter()
                    .flatten()
                    .map(|o| {
                        let sz = o.get("Size").and_then(|v| v.as_u64()).unwrap_or(0);
                        vec![
                            s(o, "DeviceId"),
                            s(o, "FriendlyName"),
                            human_bytes(sz),
                            s(o, "MediaType"),
                            s(o, "BusType"),
                            s(o, "HealthStatus"),
                            s(o, "FirmwareVersion"),
                        ]
                    })
                    .collect();
                make_result(
                    id,
                    "pass",
                    format!("{} physical drive(s) found", rows.len()),
                    "Lists every SSD, HDD, and USB drive with bus protocol (NVMe/SATA/USB), health, and firmware.",
                    vec!["ID".into(), "Model".into(), "Size".into(), "Media".into(), "Bus".into(), "Health".into(), "Firmware".into()],
                    rows,
                    raw,
                    None,
                    started,
                )
            }
            Err(e) => fail_result(id, e, started),
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        match crate::toolkit::ps::run_sh("lsblk -J -o NAME,MODEL,SIZE,ROTA,TRAN || diskutil list", &[], 10) {
            Ok((true, out)) => make_result(id, "info", "Listed storage devices", "Raw OS disk topology.", vec!["Output".into()], vec![vec![out.clone()]], out, None, started),
            Ok((false, err)) | Err(err) => fail_result(id, err, started),
        }
    }
}

fn monitors_edid(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(target_os = "windows")]
    {
        let script = r#"
$ids = Get-CimInstance -Namespace root\wmi -ClassName WmiMonitorID -ErrorAction SilentlyContinue
$sizes = Get-CimInstance -Namespace root\wmi -ClassName WmiMonitorBasicDisplayParams -ErrorAction SilentlyContinue
$i = 0
foreach ($m in $ids) {
  $mfg = ($m.ManufacturerName | Where-Object { $_ -ne 0 } | ForEach-Object { [char]$_ }) -join ''
  $name = ($m.UserFriendlyName | Where-Object { $_ -ne 0 } | ForEach-Object { [char]$_ }) -join ''
  $sz = if ($sizes -and $sizes.Count -gt $i) { $sizes[$i] } else { $sizes }
  $wcm = if ($sz) { [double]$sz.MaxHorizontalImageSize } else { 0 }
  $hcm = if ($sz) { [double]$sz.MaxVerticalImageSize } else { 0 }
  $diag = if ($wcm -gt 0 -and $hcm -gt 0) { [math]::Round([math]::Sqrt($wcm*$wcm + $hcm*$hcm) / 2.54, 1) } else { 0 }
  [pscustomobject]@{
    Manufacturer = $mfg
    PanelName = if ($name) { $name } else { 'Built-in / Generic' }
    Year = $m.YearOfManufacture
    Week = $m.WeekOfManufacture
    DiagonalInches = $diag
    SizeCm = "${wcm} x ${hcm} cm"
  }
  $i++
}
"#;
        match run_ps_json(script, &[], 10) {
            Ok(val) => {
                let raw = val.to_string();
                let rows: Vec<Vec<String>> = val
                    .as_array()
                    .into_iter()
                    .flatten()
                    .map(|o| {
                        vec![
                            s(o, "Manufacturer"),
                            s(o, "PanelName"),
                            format!("{} (W{})", s(o, "Year"), s(o, "Week")),
                            format!("{}\"", s(o, "DiagonalInches")),
                            s(o, "SizeCm"),
                        ]
                    })
                    .collect();
                make_result(
                    id,
                    "pass",
                    format!("{} monitor panel(s) decoded via EDID", rows.len()),
                    "Decoded EDID panel manufacturer code, build year/week, and physical diagonal inches.",
                    vec!["Mfg".into(), "Panel".into(), "Manufactured".into(), "Diagonal".into(), "Active Area".into()],
                    rows,
                    raw,
                    None,
                    started,
                )
            }
            Err(e) => fail_result(id, e, started),
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        na_result(id, "EDID WMI monitor decoding is Windows-only.", started)
    }
}

fn usb_devices(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(target_os = "windows")]
    {
        let script = r#"Get-PnpDevice -PresentOnly | Where-Object { $_.InstanceId -like 'USB*' } | Select-Object FriendlyName, Class, Status, InstanceId | Sort-Object Class, FriendlyName"#;
        match run_ps_json(script, &[], 10) {
            Ok(val) => {
                let raw = val.to_string();
                let rows: Vec<Vec<String>> = val
                    .as_array()
                    .into_iter()
                    .flatten()
                    .map(|o| vec![s(o, "FriendlyName"), s(o, "Class"), s(o, "Status"), s(o, "InstanceId")])
                    .collect();
                make_result(
                    id,
                    "pass",
                    format!("{} connected USB device(s)", rows.len()),
                    "All currently plugged USB controllers, hubs, webcams, audio, and peripherals.",
                    vec!["Device".into(), "Class".into(), "Status".into(), "Instance ID".into()],
                    rows,
                    raw,
                    None,
                    started,
                )
            }
            Err(e) => fail_result(id, e, started),
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        match crate::toolkit::ps::run_sh("lsusb", &[], 8) {
            Ok((true, out)) => make_result(id, "info", "Listed USB devices", "Read via lsusb.", vec!["Device".into()], out.lines().map(|l| vec![l.to_string()]).collect(), out, None, started),
            _ => na_result(id, "lsusb unavailable.", started),
        }
    }
}

fn pci_devices(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(target_os = "windows")]
    {
        let script = r#"Get-PnpDevice -PresentOnly | Where-Object { $_.InstanceId -like 'PCI*' } | Select-Object FriendlyName, Class, Status, InstanceId | Sort-Object Class, FriendlyName"#;
        match run_ps_json(script, &[], 10) {
            Ok(val) => {
                let raw = val.to_string();
                let rows: Vec<Vec<String>> = val
                    .as_array()
                    .into_iter()
                    .flatten()
                    .map(|o| vec![s(o, "FriendlyName"), s(o, "Class"), s(o, "Status"), s(o, "InstanceId")])
                    .collect();
                make_result(
                    id,
                    "pass",
                    format!("{} PCIe internal device(s)", rows.len()),
                    "Internal motherboard PCI/PCIe controllers (GPU, NVMe, Wi-Fi, chipset, audio).",
                    vec!["Device".into(), "Class".into(), "Status".into(), "Instance ID".into()],
                    rows,
                    raw,
                    None,
                    started,
                )
            }
            Err(e) => fail_result(id, e, started),
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        match crate::toolkit::ps::run_sh("lspci", &[], 8) {
            Ok((true, out)) => make_result(id, "info", "Listed PCI devices", "Read via lspci.", vec!["Device".into()], out.lines().map(|l| vec![l.to_string()]).collect(), out, None, started),
            _ => na_result(id, "lspci unavailable.", started),
        }
    }
}

fn problem_devices(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(target_os = "windows")]
    {
        let script = r#"Get-CimInstance Win32_PnPEntity | Where-Object { $_.ConfigManagerErrorCode -ne 0 } | Select-Object Name, PNPClass, ConfigManagerErrorCode, DeviceID"#;
        match run_ps_json(script, &[], 10) {
            Ok(val) => {
                let raw = val.to_string();
                let rows: Vec<Vec<String>> = val
                    .as_array()
                    .into_iter()
                    .flatten()
                    .map(|o| {
                        let code = o.get("ConfigManagerErrorCode").and_then(|v| v.as_u64()).unwrap_or(0) as u32;
                        vec![
                            s(o, "Name"),
                            s(o, "PNPClass"),
                            format!("Code {}", code),
                            explain_device_error_code(code).to_string(),
                            s(o, "DeviceID"),
                        ]
                    })
                    .collect();
                let status = if rows.is_empty() { "pass" } else { "warn" };
                let summary = if rows.is_empty() {
                    "No failing or missing-driver devices found".to_string()
                } else {
                    format!("{} device(s) reporting Device Manager errors", rows.len())
                };
                make_result(
                    id,
                    status,
                    summary,
                    "Translates Windows Device Manager ConfigManagerErrorCode entries (e.g., Code 10, 22, 28, 43) into plain English.",
                    vec!["Device".into(), "Class".into(), "Code".into(), "Meaning".into(), "Instance ID".into()],
                    rows,
                    raw,
                    None,
                    started,
                )
            }
            Err(e) => fail_result(id, e, started),
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        na_result(id, "Device Manager error code audit is Windows-only.", started)
    }
}

fn audio_devices(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(target_os = "windows")]
    {
        let script = r#"Get-PnpDevice -PresentOnly | Where-Object { $_.Class -in @('AudioEndpoint', 'MEDIA') } | Select-Object FriendlyName, Class, Status, Manufacturer | Sort-Object Class, FriendlyName"#;
        match run_ps_json(script, &[], 10) {
            Ok(val) => {
                let raw = val.to_string();
                let rows: Vec<Vec<String>> = val
                    .as_array()
                    .into_iter()
                    .flatten()
                    .map(|o| vec![s(o, "FriendlyName"), s(o, "Class"), s(o, "Status"), s(o, "Manufacturer")])
                    .collect();
                make_result(
                    id,
                    "pass",
                    format!("{} audio device(s) / endpoint(s) active", rows.len()),
                    "Active sound cards, speakers, headphones, and microphone endpoints.",
                    vec!["Name".into(), "Class".into(), "Status".into(), "Manufacturer".into()],
                    rows,
                    raw,
                    None,
                    started,
                )
            }
            Err(e) => fail_result(id, e, started),
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        na_result(id, "Audio endpoint enumeration is currently Windows-only.", started)
    }
}

fn network_adapters_detail(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(target_os = "windows")]
    {
        let script = r#"Get-NetAdapter | Select-Object Name, InterfaceDescription, Status, LinkSpeed, MacAddress, MediaType | Sort-Object Name"#;
        match run_ps_json(script, &[], 10) {
            Ok(val) => {
                let raw = val.to_string();
                let rows: Vec<Vec<String>> = val
                    .as_array()
                    .into_iter()
                    .flatten()
                    .map(|o| {
                        vec![
                            s(o, "Name"),
                            s(o, "InterfaceDescription"),
                            s(o, "Status"),
                            s(o, "LinkSpeed"),
                            s(o, "MacAddress"),
                        ]
                    })
                    .collect();
                make_result(
                    id,
                    "pass",
                    format!("{} network adapter(s) inspected", rows.len()),
                    "Wi-Fi and Ethernet adapters, negotiated link speeds, and hardware MAC addresses.",
                    vec!["Name".into(), "Adapter".into(), "Status".into(), "Link Speed".into(), "MAC".into()],
                    rows,
                    raw,
                    None,
                    started,
                )
            }
            Err(e) => fail_result(id, e, started),
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        na_result(id, "Adapter details tool is currently Windows-only.", started)
    }
}

fn os_details(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(target_os = "windows")]
    {
        let script = r#"Get-CimInstance Win32_OperatingSystem | Select-Object Caption, Version, BuildNumber, OSArchitecture, InstallDate, LastBootUpTime, RegisteredUser"#;
        match run_ps_json(script, &[], 10) {
            Ok(val) => {
                let raw = val.to_string();
                let mut rows = Vec::new();
                if let Some(o) = val.as_array().and_then(|a| a.first()) {
                    for (k, label) in [
                        ("Caption", "Edition"),
                        ("Version", "Version"),
                        ("BuildNumber", "Build"),
                        ("OSArchitecture", "Architecture"),
                        ("InstallDate", "Install Date"),
                        ("LastBootUpTime", "Last Boot"),
                    ] {
                        rows.push(vec![label.into(), s(o, k)]);
                    }
                }
                make_result(
                    id,
                    "pass",
                    "Collected Windows build & install history",
                    "Original Windows install date and last real boot time.",
                    vec!["Field".into(), "Value".into()],
                    rows,
                    raw,
                    None,
                    started,
                )
            }
            Err(e) => fail_result(id, e, started),
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        let ov = crate::platform::collect_system_overview();
        make_result(
            id,
            "pass",
            format!("{} {}", ov.os_name, ov.os_version),
            "Collected OS version and uptime.",
            vec!["Field".into(), "Value".into()],
            vec![vec!["OS".into(), ov.os_name], vec!["Version".into(), ov.os_version], vec!["Kernel".into(), ov.kernel_version]],
            "",
            None,
            started,
        )
    }
}

fn export_full_inventory(id: &str, params: &HashMap<String, String>, started: Instant) -> ToolkitResult {
    let folder = match params.get("folder").map(|v| validate::validate_folder(v)) {
        Some(Ok(p)) => p,
        Some(Err(e)) => return fail_result(id, e, started),
        None => return fail_result(id, "Destination folder is required.", started),
    };
    let ov = crate::platform::collect_system_overview();
    let ident = crate::platform::collect_system_identity();
    let payload = json!({
        "generated_at": chrono::Utc::now().to_rfc3339(),
        "overview": ov,
        "identity": ident,
    });
    let file_name = format!(
        "probiq-inventory-{}.json",
        chrono::Utc::now().format("%Y%m%d-%H%M%S")
    );
    let dest = folder.join(file_name);
    let text = match serde_json::to_string_pretty(&payload) {
        Ok(t) => t,
        Err(e) => return fail_result(id, format!("Serialization failed: {}", e), started),
    };
    match fs::write(&dest, text) {
        Ok(_) => make_result(
            id,
            "pass",
            format!("Saved inventory to {}", dest.display()),
            "Wrote complete machine inventory JSON into your chosen folder.",
            vec!["File".into(), "Status".into()],
            vec![vec![dest.display().to_string(), "Written".into()]],
            "",
            None,
            started,
        ),
        Err(e) => fail_result(id, format!("Failed writing file: {}", e), started),
    }
}

#[cfg(test)]
mod tests {
    use super::explain_device_error_code;

    #[test]
    fn device_error_codes_explain_common_faults() {
        assert!(explain_device_error_code(10).contains("cannot start"));
        assert!(explain_device_error_code(28).contains("No driver"));
        assert!(explain_device_error_code(43).contains("hardware/driver fault"));
    }
}
