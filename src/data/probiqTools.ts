export type ModuleId =
  | "diagnose"
  | "repair"
  | "disks"
  | "rescue"
  | "benchmark"
  | "monitor"
  | "battery"
  | "care"
  | "drivers"
  | "network"
  | "security"
  | "trade";

export type ToolEffect = "read_only" | "changes_settings" | "erases_data";

export type ToolStatus = "have" | "improve" | "new";

export interface ModuleDef {
  id: ModuleId;
  name: string;
  summary: string;
}

export interface ToolDef {
  id: string;
  module: ModuleId;
  name: string;
  technical_name: string | null;
  description: string;
  effect: ToolEffect;
  os: ("windows" | "linux" | "macos")[];
  built_on: string;
  status: ToolStatus;
  symptoms?: string[];
  /** Optional direct navigation / handler key in Probiq desktop UI */
  targetPanel?:
    | "hardware_probe"
    | "lab"
    | "battery_truth"
    | "locks"
    | "capacity"
    | "benchmarks"
    | "monitor"
    | "problems"
    | "reports"
    | "utilities"
    | "network"
    | "ai"
    | "buyer_mode"
    | "buyer_hub";
}

export const EFFECT_META: Record<
  ToolEffect,
  { label: string; icon: string; rule: string }
> = {
  read_only: {
    label: "Only looks",
    icon: "○",
    rule: "Never changes files or settings — safe to run straight away.",
  },
  changes_settings: {
    label: "Changes settings",
    icon: "◐",
    rule: "Can be undone — shows planned change and records undo state.",
  },
  erases_data: {
    label: "Erases data",
    icon: "⚠",
    rule: "Cannot be undone — requires physical disk check, backup check, and typed confirmation.",
  },
};

export const EXCLUDED_ON_PURPOSE = [
  {
    name: "Registry cleaners",
    reason: "Remove harmless entries and risk breaking Windows without measurable speed gains.",
  },
  {
    name: "Third-party driver updaters",
    reason: "Often install wrong or adware-bundled drivers — Probiq links directly to your laptop maker instead.",
  },
  {
    name: "RAM boosters",
    reason: "Clearing cached OS memory slows app launching; Windows manages standby memory automatically.",
  },
  {
    name: "Disable Defender / Windows security switches",
    reason: "Exposes the laptop to malware and triggers OS security warnings.",
  },
] as const;

export const PROBIQ_MODULES: ModuleDef[] = [
  { id: "diagnose", name: "Diagnose", summary: "Run 71 checks & 12 physical tests by symptom or part" },
  { id: "repair", name: "Repair", summary: "Stutter finder, blue screen explainer, SFC/DISM & safe fixes" },
  { id: "disks", name: "Disks", summary: "SMART health, SSD endurance, fake drive capacity & partitioning" },
  { id: "rescue", name: "Backup & rescue", summary: "File recovery, verified backup, rescue USB & startup repair" },
  { id: "benchmark", name: "Benchmark", summary: "CPU, RAM, SSD, GPU, 20-min stability & model comparison" },
  { id: "monitor", name: "Monitor", summary: "Live sensors, min/max/avg, silent alerts & encrypted timeline" },
  { id: "battery", name: "Battery & cooling", summary: "Battery Truth, Sleep Doctor, thermals, fan curve & 80% limit" },
  { id: "care", name: "System care", summary: "Temp cleanup, space map, startup apps & clean uninstall" },
  { id: "drivers", name: "Drivers & firmware", summary: "Secure Boot 2023 certs, BIOS age, driver backup & rollback" },
  { id: "network", name: "Network", summary: "Internet speed, Wi-Fi 7/bands, drop logs, DNS & port scan" },
  { id: "security", name: "Security & privacy", summary: "BitLocker Guard, TPM, MDM/Autopilot, WinRing0 driver audit" },
  { id: "trade", name: "Buy, sell & workshop", summary: "Signed QR reports, Buyer Mode, serial triple-match & price finder" },
];

type CompactTool = [
  string, // id
  ModuleId,
  string, // name
  string | null, // technical_name
  string, // description
  ToolEffect,
  ("windows" | "linux" | "macos")[],
  string, // built_on
  ToolStatus,
  ToolDef["targetPanel"]?,
  string[]?
];

const RAW_TOOLS: CompactTool[] = [
  // Key Trust / P0 / Upgraded Tools
  ["full_laptop_check", "diagnose", "Full laptop check", "71 Automated + 12 Guided Checks", "Runs every safe check and lists problems, worst first", "read_only", ["windows", "linux", "macos"], "Probiq test engine", "have", "lab", ["slow", "overheating", "battery", "screen", "sound"]],
  ["check_by_symptom", "diagnose", "Check by symptom", null, "Pick what is wrong and run only the checks that matter", "read_only", ["windows", "linux", "macos"], "Probiq test engine", "have", "lab", ["slow", "overheating", "battery", "screen", "sound"]],
  ["check_by_part", "diagnose", "Check by part", null, "Click a part on the laptop picture to test it", "read_only", ["windows", "linux", "macos"], "Probiq test engine", "new", "lab"],
  ["cpu", "diagnose", "Processor health", "CPU & Multi-Core Compute", "Runs every core and checks clock speed", "read_only", ["windows", "linux", "macos"], "Probiq test engine", "have", "hardware_probe", ["slow"]],
  ["cpu_simd_fpu", "diagnose", "Processor maths accuracy", "CPU Floating-Point & SIMD Integrity", "Checks that floating-point calculations come out right", "read_only", ["windows", "linux", "macos"], "Probiq test engine", "have", "hardware_probe", ["slow"]],
  ["bd_prochot_clock", "diagnose", "Is the processor stuck at a slow speed", "BD PROCHOT & 0.4/0.8 GHz Clock Lock", "Finds a fault that holds CPU speed far below normal", "read_only", ["windows", "linux", "macos"], "Probiq test engine", "have", "hardware_probe", ["slow", "overheating"]],
  ["npu_ai_pc_audit", "diagnose", "AI chip check", "NPU / Copilot+ AI-PC Hardware Audit", "Looks for an AI chip and vendor TOPS tier", "read_only", ["windows", "linux", "macos"], "Probiq test engine", "have", "hardware_probe"],
  ["ram", "diagnose", "Memory health and speed", "RAM Integrity & Bandwidth", "Writes and reads back free memory to catch errors", "read_only", ["windows", "linux", "macos"], "Probiq test engine", "have", "hardware_probe", ["slow"]],
  ["ram_topology", "diagnose", "Memory slots and speed", "RAM Slots, Speed & Channels", "Shows each slot, its size, channel mode and speed", "read_only", ["windows", "linux", "macos"], "Probiq test engine", "have", "hardware_probe", ["slow"]],
  ["upgradeability_serviceability", "diagnose", "What can be upgraded", "Upgradability & Serviceability Slot Audit", "Shows which parts are soldered and which can be swapped", "read_only", ["windows", "linux", "macos"], "Probiq test engine", "have", "hardware_probe"],
  ["ram_leak_commit", "diagnose", "Is an app using up memory", "RAM Commit Pressure & Memory Leak Audit", "Names apps taking excessive commit memory", "read_only", ["windows", "linux", "macos"], "Probiq test engine", "have", "hardware_probe", ["slow"]],
  ["gpu", "diagnose", "Graphics health", "GPU & WebGL Acceleration", "Checks the graphics chip, WebGL and driver", "read_only", ["windows", "linux", "macos"], "Probiq test engine", "have", "hardware_probe", ["screen", "slow"]],
  ["gpu_vram_stress", "diagnose", "Graphics crashes and video memory", "GPU Driver Reset (TDR) & VRAM Check", "Checks recent Display 4101 crashes and fills GPU textures", "read_only", ["windows", "linux", "macos"], "Probiq test engine", "have", "hardware_probe", ["screen"]],
  ["display", "diagnose", "Screen and refresh rate", "Display Panel & Real Refresh Rate", "Shows resolution and measured refresh rate", "read_only", ["windows", "linux", "macos"], "Probiq test engine", "have", "hardware_probe", ["screen"]],
  ["audio_out", "diagnose", "Speaker check", "Speakers & Acoustic Output", "Plays tones and checks the sound device", "read_only", ["windows", "linux", "macos"], "Probiq test engine", "have", "hardware_probe", ["sound", "no sound"]],
  ["microphone", "diagnose", "Microphone check", "Microphone & Acoustic Loopback", "Checks that the microphone hears test tones", "read_only", ["windows", "linux", "macos"], "Probiq test engine", "have", "hardware_probe", ["sound", "no sound"]],
  ["webcam", "diagnose", "Webcam check", "Webcam Live Frame & Variance", "Checks that the camera produces a real moving picture", "read_only", ["windows", "linux", "macos"], "Probiq test engine", "have", "hardware_probe", ["screen"]],
  ["keyboard", "diagnose", "Keyboard connection check", "Keyboard Controller & HID", "Checks the keyboard driver and guided matrix", "read_only", ["windows", "linux", "macos"], "Probiq test engine", "have", "hardware_probe", ["input"]],
  ["touchpad", "diagnose", "Trackpad connection check", "Touchpad & Pointing Device", "Checks the trackpad driver and dead zones", "read_only", ["windows", "linux", "macos"], "Probiq test engine", "have", "hardware_probe", ["input"]],
  ["usb_ports", "diagnose", "USB ports check", "USB Controllers & Ports", "Checks USB controllers and per-port speed", "read_only", ["windows", "linux", "macos"], "Probiq test engine", "have", "hardware_probe", ["ports"]],
  ["thunderbolt_tunneling", "diagnose", "Does it have Thunderbolt or USB4", "Thunderbolt / USB4 Controller Presence Check", "Tells you which kind of USB-C port this laptop has", "read_only", ["windows", "linux", "macos"], "Probiq test engine", "have", "hardware_probe", ["ports"]],
  ["biometrics", "diagnose", "Fingerprint and face sensor", "Fingerprint & Biometrics Sensor", "Checks biometric reader presence and driver status", "read_only", ["windows", "linux", "macos"], "Probiq test engine", "have", "hardware_probe", ["input"]],
  ["deep_memory_test", "diagnose", "Deep memory test", "Windows Memory Diagnostic (mdsched)", "Restarts into full boot-time RAM check beyond in-OS testing", "changes_settings", ["windows"], "mdsched, MemTest86+ USB", "new", "utilities", ["slow"]],
  ["screen_flicker_check", "diagnose", "Screen flicker & PWM check", "5% Grey / PWM Camera Check", "Low-brightness flicker and OLED uniformity inspection", "read_only", ["windows", "linux", "macos"], "Guided display check", "new", "lab", ["screen"]],

  // Benchmark
  ["processor_benchmark", "benchmark", "Processor benchmark", "Rust Rayon Multi/Single-Core Benchmark", "Single and all-core compute speed (0–100,000)", "read_only", ["windows", "linux", "macos"], "Probiq", "have", "benchmarks", ["slow"]],
  ["memory_benchmark", "benchmark", "Memory benchmark", "64 MB Bandwidth & Stride Latency", "Read, write and copy speed plus cache/RAM delay", "read_only", ["windows", "linux", "macos"], "Probiq", "have", "benchmarks", ["slow"]],
  ["storage_benchmark", "benchmark", "Storage benchmark", "Synced Sequential + Random 4K IOPS", "Read and write throughput with temp cleanup", "read_only", ["windows", "linux", "macos"], "Probiq", "have", "benchmarks", ["storage", "slow"]],
  ["graphics_benchmark", "benchmark", "Graphics benchmark", "WebGL2 Shader Render Score", "Frame rate and GPU frame pacing test", "read_only", ["windows", "linux", "macos"], "Probiq", "have", "benchmarks", ["screen", "slow"]],
  ["20_minute_stability_test", "benchmark", "20-minute stability test", "Sustained Error-Counting Stress & 20-Loop ≥97% FPS", "Repeats 20 loops, checks fpsLow/fpsHigh ≥ 97% and counts per-core errors", "read_only", ["windows", "linux", "macos"], "Probiq", "have", "benchmarks", ["overheating", "slow"]],
  ["compare_with_the_same_model", "benchmark", "Compare with the same model", "12 Curated Model Baselines", "Shows expected CPU, thermal, battery and known traps", "read_only", ["windows", "linux", "macos"], "Baseline data pack", "new", "benchmarks"],
  ["usb_port_speed_test", "benchmark", "USB port speed test", "Sequential Port Throughput", "Tests real write/read speed of an attached drive per port", "read_only", ["windows", "linux", "macos"], "Probiq", "have", "benchmarks", ["ports"]],

  // Monitor
  ["live_sensors", "monitor", "Live sensors", "CPU, GPU, RAM, Battery & Temp Telemetry", "Live graphs, min/max/avg and adjustable silent alert limits", "read_only", ["windows", "linux", "macos"], "sysinfo", "have", "monitor", ["overheating", "slow"]],
  ["scan_timeline", "monitor", "Scan timeline", "AES-256 Encrypted SQLite Scan History", "Encrypted history of past checks with before/after delta", "read_only", ["windows", "linux", "macos"], "Probiq", "have", "monitor"],
  ["top_processes", "monitor", "Busiest apps", "Top Processes (CPU & RAM)", "Shows the apps using the most CPU and memory right now", "read_only", ["windows", "linux", "macos"], "Probiq utilities", "have", "utilities", ["slow", "overheating"]],

  // Battery & cooling
  ["battery_truth", "battery", "Battery Truth", "Full ÷ Design mWh + Mandatory Swelling Check", "Health % from real firmware capacity, 30s live log and swelling warnings", "read_only", ["windows", "linux", "macos"], "Probiq", "have", "battery_truth", ["battery"]],
  ["sleep_standby", "battery", "Battery use in sleep", "Available Sleep States (S3 vs Modern Standby S0)", "Parses only available powercfg /a states so unavailable S3 never misleads", "read_only", ["windows", "linux", "macos"], "Probiq test engine", "improve", "hardware_probe", ["battery", "sleep"]],
  ["sleep_doctor", "battery", "Sleep doctor", "powercfg /lastwake & /waketimers Audit", "Names what woke or drained the laptop overnight", "read_only", ["windows"], "powercfg", "new", "hardware_probe", ["battery", "sleep"]],
  ["battery_voltage_drop", "battery", "Sudden battery drops", "10s Load Voltage Sag Probe", "Samples voltage for 10 seconds under load", "read_only", ["windows", "linux", "macos"], "Probiq test engine", "have", "hardware_probe", ["battery"]],
  ["usbc_pd_wattage", "battery", "USB-C charging power", "USB-C PD & Charger Wattage Audit", "Checks charge wattage against OEM rating", "read_only", ["windows", "linux", "macos"], "Probiq test engine", "have", "hardware_probe", ["battery", "ports"]],
  ["thermal", "battery", "Processor temperature", "Thermal Burst & Sensor Check (±~2 °C, firmware-reported)", "Shows heat before and after a short CPU burst", "read_only", ["windows", "linux", "macos"], "Probiq test engine", "have", "hardware_probe", ["overheating"]],
  ["fan_rpm_ramp", "battery", "Fan speed check", "Fan RPM & Cooling Ramp", "Checks fan behavior and guided acoustic comparison", "read_only", ["windows", "linux", "macos"], "Probiq test engine", "have", "hardware_probe", ["overheating"]],

  // Disks
  ["ssd_capacity_full_write", "disks", "Full capacity check", "H2testw / F3 Full Write+Read (Non-System Drives)", "Writes and reads back an empty drive to expose fake capacity; blocks OS physical disk", "read_only", ["windows", "linux", "macos"], "Probiq", "have", "capacity", ["storage"]],
  ["ssd_wear_smart", "disks", "SSD wear and hours used", "SSD SMART Counters", "Shows wear, hours and read/write errors ('no warning signs detected')", "read_only", ["windows", "linux", "macos"], "Probiq test engine", "have", "hardware_probe", ["storage"]],
  ["ssd_tbw_endurance", "disks", "SSD life left", "TBW Endurance & SMART Check", "Reads smartctl/NVMe SMART endurance and never passes on empty data", "read_only", ["windows", "linux", "macos"], "Probiq test engine", "have", "hardware_probe", ["storage"]],
  ["ssd_sustained_throttle", "disks", "Does the SSD slow down on big copies", "SLC Sustained-Write Cliff Check", "Detects DRAM-less drives that drop sharply after cache fills", "read_only", ["windows", "linux", "macos"], "Probiq test engine", "have", "hardware_probe", ["storage", "slow"]],
  ["counterfeit_ssd_check", "disks", "Is the SSD fake", "Bus, Model & Capacity Audit", "Checks bus type, model and serial consistency", "read_only", ["windows", "linux", "macos"], "Probiq test engine", "have", "hardware_probe", ["storage"]],
  ["disk_usage_summary", "disks", "Free space on each drive", "Storage Volumes Report", "Shows free, used and physical disk layout", "read_only", ["windows", "linux", "macos"], "Probiq utilities", "have", "utilities", ["storage"]],

  // Repair
  ["dpc_latency", "repair", "Timer delay check", "80-Sample OS Timer Sleep Jitter (No Driver Attribution)", "Measures OS timer sleep overshoot jitter that correlates with audio stutter", "read_only", ["windows", "linux", "macos"], "Probiq test engine", "improve", "hardware_probe", ["sound", "slow"]],
  ["whea_bsod", "repair", "Hardware errors and blue screens", "WHEA Hardware Errors & 30d Bugchecks", "Lists hardware error events and recent blue screens", "read_only", ["windows", "linux", "macos"], "Probiq test engine", "have", "hardware_probe", ["slow"]],
  ["os_core_services", "repair", "Are Windows updates and firewall working", "Windows Update & Defender Services", "Checks core Windows repair and security services", "read_only", ["windows", "linux", "macos"], "Probiq test engine", "have", "hardware_probe"],
  ["os_app_crashes", "repair", "Recent app crashes", "14-Day App Crashes & Hangs", "Lists applications that crashed in the last 14 days", "read_only", ["windows", "linux", "macos"], "Probiq test engine", "have", "hardware_probe", ["slow"]],
  ["win_sfc_verify", "repair", "Check Windows files", "sfc /verifyonly", "Checks protected Windows system files without altering them", "read_only", ["windows"], "Probiq utilities", "improve", "utilities"],
  ["diagnostic_advisor", "repair", "Diagnostic Advisor", "Local Offline Hardware Repair Advisor", "Plain-English answers and fix prioritization from test results", "read_only", ["windows", "linux", "macos"], "Probiq", "have", "ai"],

  // Drivers & firmware
  ["secure_boot_certificate_check", "drivers", "Secure Boot 2023 certificate check", "Get-SecureBootUEFI db (Windows UEFI CA 2023)", "Checks whether the 2023 certificates arrived before 2011 cert expiry (19 Oct 2026)", "read_only", ["windows"], "Get-SecureBootUEFI", "new", "hardware_probe", ["security"]],
  ["bios_firmware_audit", "drivers", "BIOS version and tracking lock", "BIOS Age, Serial & Computrace Check", "Shows BIOS age (warns 7+ yrs) and rpcnet service presence", "read_only", ["windows", "linux", "macos"], "Probiq test engine", "have", "hardware_probe"],
  ["win_drivers_list", "drivers", "Installed drivers list", "Windows Signed Drivers", "Lists loaded signed drivers without third-party updater bloat", "read_only", ["windows"], "Probiq utilities", "have", "utilities"],
  ["firmware", "drivers", "Motherboard, BIOS and TPM", "System Firmware & SMBIOS Identity", "Reads manufacturer, model, serial and TPM readiness", "read_only", ["windows", "linux", "macos"], "Probiq test engine", "have", "hardware_probe"],

  // Network
  ["wifi_net", "network", "Internet connection check", "Wi-Fi, Ethernet & Internet", "Checks active adapters and external connectivity", "read_only", ["windows", "linux", "macos"], "Probiq test engine", "have", "network", ["network"]],
  ["wifi_capabilities", "network", "Wi-Fi version and speed", "Wi-Fi 5/6/6E/7 PHY, Channel Width & 6 GHz", "Reads band, channel width and link speed", "read_only", ["windows", "linux", "macos"], "Probiq test engine", "have", "hardware_probe", ["network"]],
  ["ping_a_site", "network", "Ping a site", "Latency & Reachability Probe", "Measures round-trip latency to a host safely", "read_only", ["windows", "linux", "macos"], "Probiq", "have", "network", ["network"]],
  ["port_scan", "network", "Port scan", "Local/Host TCP Port Check", "Checks common listening ports", "read_only", ["windows", "linux", "macos"], "Probiq", "have", "network", ["network"]],
  ["internet_speed_test", "network", "Internet speed test", "HTTPS Download Throughput", "Measures real download speed in Mbps", "read_only", ["windows", "linux", "macos"], "Probiq", "have", "network", ["network"]],
  ["flush_dns", "network", "Clear saved web addresses", "Flush DNS Resolver Cache", "Clears stale DNS cache safely", "changes_settings", ["windows", "linux", "macos"], "Probiq utilities", "have", "utilities", ["network"]],

  // Security & privacy
  ["bitlocker_guard", "security", "BitLocker guard", "manage-bde -protectors -get C:", "Verifies whether a 48-digit recovery key exists before BIOS or partition steps", "read_only", ["windows"], "manage-bde", "new", "hardware_probe", ["security"]],
  ["vulnerable_driver_check", "security", "Vulnerable driver check (WinRing0)", "Defender WinRing0 Driver Audit + PawnIO Guidance", "Finds Microsoft Defender-blocked WinRing0 drivers (Probiq never ships WinRing0)", "read_only", ["windows"], "Driver blocklist check", "new", "hardware_probe", ["security"]],
  ["tpm_attestation_audit", "security", "Security chip & PCR7 check", "TPM 2.0, 3-State PCR7, VBS/HVCI & Kernel DMA", "Reports PCR7 Bound / Not Bound / Unknown (N/A) and inferred DHA", "read_only", ["windows", "linux", "macos"], "Probiq test engine", "have", "hardware_probe", ["security"]],
  ["bitlocker_mdm", "security", "Company lock and encryption", "MDM / Entra Autopilot Enrollment", "Runs dsregcmd /status to spot corporate ownership locks", "read_only", ["windows", "linux", "macos"], "Probiq test engine", "have", "locks", ["security"]],

  // System care
  ["temp_audit", "care", "Temporary files size", "Temp Folder Audit", "Measures stale temp file usage across OS temp dirs", "read_only", ["windows", "linux", "macos"], "Probiq utilities", "have", "utilities"],
  ["clean_temp", "care", "Delete old temporary files", "Clean Stale Temp Files", "Removes temporary files older than 24 hours", "erases_data", ["windows", "linux", "macos"], "Probiq utilities", "have", "utilities"],
  ["os_activation", "care", "Is Windows genuine", "OS Activation & KMS Check", "Detects volume/KMS cracks vs OEM retail activation", "read_only", ["windows", "linux", "macos"], "Probiq test engine", "have", "hardware_probe"],

  // Backup & rescue
  ["recovery_tools_check", "rescue", "Recovery tools check", "WinRE / Recovery Partition Verify", "Checks recovery readiness before partition or BIOS changes", "read_only", ["windows"], "reagentc", "new", "locks"],

  // Buy, sell & workshop (kept in optional extra / trade module)
  ["guided_buying_check", "trade", "Guided buying check", "Buyer Mode (11 Ordered Steps)", "Eleven steps with local photos, required skip reasons and Buy/Negotiate/Pass verdict", "read_only", ["windows", "linux", "macos"], "Buyer Mode", "have", "buyer_mode"],
  ["serial_number_match", "trade", "Serial number match", "Chassis Sticker = BIOS = OEM Portal", "Three-pair MATCH/MISMATCH check blocking certified verdict on mismatch", "read_only", ["windows", "linux", "macos"], "Locks & History", "have", "locks"],
  ["signed_report", "trade", "Signed report", "SHA-256 + Ed25519 Keyring Offline Seal + QR", "Tamper-evident HTML/JSON/CSV report with offline QR seal", "read_only", ["windows", "linux", "macos"], "Probiq", "have", "reports"],
  ["verify_a_report", "trade", "Verify a report", "Offline Canonical SHA-256 + Ed25519 Verifier", "Detects even a 1-character edit after signing", "read_only", ["windows", "linux", "macos"], "Probiq", "have", "reports"],
  ["check_the_advert_is_true", "trade", "Check the advert is true", "Listing Spec Verifier", "Compares advertised CPU/RAM/SSD/GPU against detected hardware", "read_only", ["windows", "linux", "macos"], "BuyerToolkit", "have", "buyer_hub"],
  ["find_a_fair_price", "trade", "Find a fair price", "Live Marketplace Listing Links (No Invented Prices)", "Builds verified search URLs for Pakistan, US, UK, UAE, India, Canada, Germany", "read_only", ["windows", "linux", "macos"], "Price Finder", "have", "buyer_hub"],
  ["warranty_lookup", "trade", "Warranty lookup", "Dell Live / HP Code-Complete / Lenovo Link-Only", "Looks up OEM warranty using BIOS serial and shop-owned API keys", "read_only", ["windows", "linux", "macos"], "OEM APIs", "have", "reports"],
];

export const PROBIQ_TOOLS: ToolDef[] = RAW_TOOLS.map(
  ([id, module, name, technical_name, description, effect, os, built_on, status, targetPanel, symptoms]) => ({
    id,
    module,
    name,
    technical_name,
    description,
    effect,
    os,
    built_on,
    status,
    targetPanel,
    symptoms,
  })
);

export function searchProbiqTools(
  query: string,
  opts?: { moduleId?: ModuleId | "all"; effect?: ToolEffect | "all"; symptom?: string }
): ToolDef[] {
  const q = query.trim().toLowerCase();
  return PROBIQ_TOOLS.filter((tool) => {
    if (opts?.moduleId && opts.moduleId !== "all" && tool.module !== opts.moduleId) {
      return false;
    }
    if (opts?.effect && opts.effect !== "all" && tool.effect !== opts.effect) {
      return false;
    }
    if (opts?.symptom) {
      const sym = opts.symptom.toLowerCase();
      const inSymptoms = tool.symptoms?.some((s) => s.toLowerCase().includes(sym));
      const inText = `${tool.name} ${tool.technical_name ?? ""} ${tool.description}`.toLowerCase().includes(sym);
      if (!inSymptoms && !inText) return false;
    }
    if (!q) return true;
    const modLabel = PROBIQ_MODULES.find((m) => m.id === tool.module)?.name ?? "";
    const symptomText = (tool.symptoms ?? []).join(" ");
    const haystack = `${tool.id} ${tool.name} ${tool.technical_name ?? ""} ${tool.description} ${modLabel} ${symptomText}`.toLowerCase();
    return haystack.includes(q);
  });
}
