export type RepairCurrency = "USD" | "PKR" | "EUR" | "GBP" | "AED" | "INR";

export interface PlainEnglishGuide {
  meaning: string;
  action: string;
  fixSteps?: string[];
  repairCostUsd?: [number, number];
  repairCostPkr?: [number, number];
}

const USD_RATES: Record<RepairCurrency, { mult: number; roundTo: number; label: string }> = {
  USD: { mult: 1, roundTo: 1, label: "US est." },
  PKR: { mult: 280, roundTo: 500, label: "PK est." },
  EUR: { mult: 0.92, roundTo: 5, label: "EU est." },
  GBP: { mult: 0.79, roundTo: 5, label: "UK est." },
  AED: { mult: 3.67, roundTo: 10, label: "UAE est." },
  INR: { mult: 84, roundTo: 100, label: "IN est." },
};

export function getRepairCostRange(
  guide: PlainEnglishGuide,
  currency: RepairCurrency
): [number, number] | null {
  if (currency === "PKR") {
    if (guide.repairCostPkr && guide.repairCostPkr[1] > 0) return guide.repairCostPkr;
    if (guide.repairCostUsd && guide.repairCostUsd[1] > 0) {
      return [
        Math.round((guide.repairCostUsd[0] * 280) / 500) * 500,
        Math.round((guide.repairCostUsd[1] * 280) / 500) * 500,
      ];
    }
    return null;
  }
  if (!guide.repairCostUsd || guide.repairCostUsd[1] <= 0) return null;
  if (currency === "USD") return guide.repairCostUsd;
  const cfg = USD_RATES[currency];
  return [
    Math.max(cfg.roundTo, Math.round((guide.repairCostUsd[0] * cfg.mult) / cfg.roundTo) * cfg.roundTo),
    Math.max(cfg.roundTo, Math.round((guide.repairCostUsd[1] * cfg.mult) / cfg.roundTo) * cfg.roundTo),
  ];
}

export function formatRepairCost(
  range: [number, number],
  currency: RepairCurrency
): string {
  const estDate = "est. Dec 2026";
  switch (currency) {
    case "PKR":
      return `PKR ${range[0].toLocaleString()}–${range[1].toLocaleString()} (PK est.)`;
    case "EUR":
      return `€${range[0].toLocaleString()}–€${range[1].toLocaleString()} (EU ${estDate})`;
    case "GBP":
      return `£${range[0].toLocaleString()}–£${range[1].toLocaleString()} (UK ${estDate})`;
    case "AED":
      return `AED ${range[0].toLocaleString()}–${range[1].toLocaleString()} (UAE ${estDate})`;
    case "INR":
      return `₹${range[0].toLocaleString()}–₹${range[1].toLocaleString()} (IN ${estDate})`;
    default:
      return `$${range[0]}–$${range[1]} (US est.)`;
  }
}

/**
 * Everyday, non-technical explanations, cost-ordered fix steps, and repair-cost
 * estimates across all 71 automated hardware/OS checks.
 */
export const PLAIN_ENGLISH_GUIDES: Record<string, PlainEnglishGuide> = {
  cpu: {
    meaning:
      "Your main processor (CPU) ran slower than expected or showed abnormal speeds during the quick workload.",
    action:
      "Plug in the charger, set Windows Power Mode to Balanced/Best Performance, close heavy background apps, and test again.",
  },
  cpu_simd_fpu: {
    meaning:
      "The processor made a math rounding mistake during precision calculations — this can cause random app crashes or file glitches.",
    action:
      "Reset any CPU overclock or undervolt back to factory defaults in BIOS. If it still fails on stock settings, avoid buying this laptop.",
  },
  bd_prochot_clock: {
    meaning:
      "The laptop is stuck in an ultra-slow emergency speed limit (around 0.4–0.8 GHz), making everything lag painfully.",
    action:
      "This is usually caused by a wrong/cheap power charger, a loose charger pin, or a faulty motherboard sensor. Test with an original charger or skip this unit.",
  },
  ram: {
    meaning:
      "Memory (RAM) data verification found errors or sluggish speed — damaged RAM causes sudden blue screens, freezes, and corrupted files.",
    action:
      "Note: In-OS RAM tests only check free RAM; run bootable MemTest86 for 4+ passes at stock speed for full proof. Replace faulty removable sticks, or avoid if RAM is soldered.",
    fixSteps: [
      "Disable XMP/EXPO overclocking and re-test",
      "Reseat or swap individual RAM sticks",
      "Run bootable MemTest86 (4+ passes)",
    ],
    repairCostUsd: [35, 95],
    repairCostPkr: [7000, 18000],
  },
  ram_topology: {
    meaning:
      "Memory is running in single-channel mode (one stick) instead of dual-channel (two sticks), cutting graphics and CPU speed noticeably.",
    action:
      "Check if a spare RAM slot is free so you can add a matching stick later for much smoother performance.",
  },
  upgradeability: {
    meaning:
      "This laptop has 8 GB or less RAM with no empty slot left to add more in the future.",
    action:
      "Make sure 8 GB is enough for your daily tasks (web browsing, office apps), or look for a 16 GB or upgradeable model.",
  },
  ram_leak_commit: {
    meaning:
      "Memory is almost completely full right now, forcing Windows to use the slower storage drive as overflow (causing stutters and slowdowns).",
    action:
      "Close heavy browser tabs or background apps and re-test. If it fills up again right after a fresh reboot, check for a misbehaving startup program.",
  },
  storage: {
    meaning:
      "The SSD or hard drive failed a read/write speed check, had a data error, or is nearly out of free space.",
    action:
      "If the drive is over 90% full, free up space and re-run. If a data error occurred, back up important files immediately — the drive may need replacement.",
  },
  ssd_sustained_throttle: {
    meaning:
      "The SSD starts fast but drops sharply during a longer file write — common in cheap drives without cache or drives overheating inside the laptop.",
    action:
      "Expect slower performance when copying large videos or installing big games. Ensure the drive isn't overheating during long transfers.",
  },
  ssd_wear_smart: {
    meaning:
      "The storage drive's built-in health meter shows heavy lifetime wear, overheating, or hardware read/write errors.",
    action:
      "A worn SSD can fail suddenly and lose data. Back up files right away and factor the cost of a new SSD into the repair or purchase price.",
    fixSteps: [
      "Back up important files immediately",
      "Cross-check Power-On Hours vs battery cycles",
      "Replace NVMe SSD ($50–$120)",
    ],
    repairCostUsd: [50, 120],
    repairCostPkr: [10000, 22000],
  },
  nvme_pcie_bus: {
    meaning:
      "Windows recorded storage connection timeouts (the drive briefly stopped responding and had to be reset by the system), or a slow spinning HDD is installed.",
    action:
      "Back up important data first. This points to a loose/failing SSD, bad cable, or aging hard drive — budget for a drive check or replacement.",
    fixSteps: [
      "Back up important data first",
      "Reseat M.2 SSD / update storage firmware",
      "Replace SSD ($50–$120)",
    ],
    repairCostUsd: [50, 120],
    repairCostPkr: [10000, 22000],
  },
  ntfs_fs_health: {
    meaning:
      "Windows logged file system warnings or errors on the drive, which usually happens after unsafe forced shutdowns or an unstable drive.",
    action:
      "Back up your files, open Command Prompt as Administrator, and run 'chkdsk /scan' to check for and repair file system corruption.",
  },
  gpu: {
    meaning:
      "The graphics chip or its video driver did not initialize properly, which affects video playback, screen smoothness, and games.",
    action:
      "Install the latest official Intel/AMD/NVIDIA graphics driver from the laptop maker, then re-test.",
  },
  gpu_basic_driver: {
    meaning:
      "Windows is using a bare-bones fallback display driver or showing a blank GPU ID — a classic sign of missing drivers or a dead dedicated graphics chip.",
    action:
      "Install official graphics drivers. If a dedicated NVIDIA/AMD GPU still shows an error code or blank ID afterward, avoid buying — motherboard repair is costly.",
    fixSteps: [
      "Install official OEM/NVIDIA/AMD drivers",
      "If SUBSYS_00000000 or Code 43 remains, walk away ($300–$700 board/GPU repair)",
    ],
    repairCostUsd: [300, 700],
    repairCostPkr: [30000, 55000],
  },
  gpu_vram_stress: {
    meaning:
      "The graphics driver crashed and restarted recently, or failed a graphics memory texture check.",
    action:
      "Update graphics drivers and check laptop temperatures. Repeated driver resets often mean an overheating or failing graphics chip.",
    fixSteps: [
      "Clean GPU/CPU vents and update graphics driver",
      "If TDR crashes persist, GPU/motherboard service runs $300–$700",
    ],
    repairCostUsd: [300, 700],
    repairCostPkr: [30000, 55000],
  },
  battery: {
    meaning:
      "The battery holds less than 80% of its original factory capacity (<70% is heavily worn), so unplugged battery life will be noticeably shorter.",
    action:
      "Below 70%, walk away or negotiate the battery replacement cost ($60–$140) off the price. Note: calibration only resets the gauge percentage and does not restore lost capacity.",
    fixSteps: [
      "Check cycle count & voltage drop test",
      "Negotiate OEM battery replacement ($60–$140)",
    ],
    repairCostUsd: [60, 140],
    repairCostPkr: [12000, 25000],
  },
  battery_stability: {
    meaning:
      "The battery shows a high number of charge cycles, elevated heat, or uneven voltage, meaning its cells are aging.",
    action:
      "Expect faster battery drain over the coming months and keep a battery replacement in mind.",
  },
  power_charger: {
    meaning:
      "The charger is currently unplugged or not delivering expected power/voltage to the laptop.",
    action:
      "Plug in the original power adapter firmly and re-run this check to verify the charging port and power brick work.",
    repairCostUsd: [35, 90],
    repairCostPkr: [5500, 14000],
  },
  plugged_load_drain: {
    meaning:
      "Even with the charger plugged in, the battery is losing charge under workload — meaning the charger isn't strong enough or the charging port is faulty.",
    action:
      "Verify you are using the genuine, correct-wattage charger (not an under-powered phone/USB-C brick), or inspect the DC charging port.",
  },
  idle_power_drain: {
    meaning:
      "The laptop is using unusually high battery power even while sitting idle, which drains the battery quickly on the go.",
    action:
      "Check Task Manager or background apps (or a dedicated GPU staying awake) that prevent the laptop from entering power-saving sleep states.",
  },
  sleep_standby: {
    meaning:
      "Modern Standby keeps Wi-Fi active during sleep, which can wake the laptop inside a backpack and make it hot with a dead battery.",
    action:
      "Turn off 'Network connectivity in Standby' in Windows Power settings or use Hibernate instead of Sleep when traveling.",
  },
  thermal: {
    meaning:
      "The processor ran very hot during a short burst of work, meaning heat isn't leaving the laptop efficiently.",
    action:
      "Make sure cooling vents aren't blocked by dust or a soft bed/pillow. If it still runs hot on a flat desk, the fans likely need cleaning.",
  },
  thermal_throttle: {
    meaning:
      "Under steady work, the CPU had to slow itself down to keep from overheating — a sign of dust-clogged fans or dried-out thermal paste.",
    action:
      "Follow cheapest-first fixes: clean dust from vents/fans, apply fresh thermal paste, or replace worn cooling fans.",
    fixSteps: [
      "Use on hard flat desk & clear blocked vents (Free)",
      "Blow out dust from heatsink fins & fan blades ($0–$20)",
      "Replace dried thermal paste ($15–$50 service)",
      "Replace grinding/dead fan assembly ($45–$110)",
    ],
    repairCostUsd: [30, 95],
    repairCostPkr: [4500, 15000],
  },
  sensor_sanity: {
    meaning:
      "A motherboard temperature sensor is reporting impossible numbers (like 0°C or 127°C), which can trick cooling fans into running wrong.",
    action:
      "Try updating the laptop's BIOS. If impossible readings remain, a motherboard thermal sensor may be damaged.",
  },
  wifi_net: {
    meaning:
      "Wi-Fi or internet connection could not be reached right now, or no wireless network card responded.",
    action:
      "Make sure Airplane Mode is off and you are connected to Wi-Fi, then click Run on this test again.",
  },
  wifi_stability: {
    meaning:
      "Your Wi-Fi connection showed high lag spikes, dropped data packets, or recent wireless driver disconnects.",
    action:
      "Move closer to the router or update Wi-Fi drivers. Frequent disconnects right next to the router can mean a loose antenna wire or failing Wi-Fi card.",
  },
  bluetooth: {
    meaning:
      "The Bluetooth radio wasn't detected or its driver is disabled/reporting an issue.",
    action:
      "Enable Bluetooth in Windows Settings or install the Bluetooth driver from the manufacturer's support page.",
  },
  dns_proxy_hijack: {
    meaning:
      "A hidden web proxy or custom website redirect (HOSTS file) is active, or internet name lookups are blocked — common with leftover adware or corporate locks.",
    action:
      "Check Windows Proxy Settings and turn off unknown proxies, scan for malware/adware, or reset Windows Network settings if unintentional.",
  },
  display: {
    meaning:
      "The screen controller reported a driver issue or could not verify panel refresh details cleanly.",
    action:
      "Update the display driver and open 'Physical Eye/Key Check' above to visually check the screen for dead pixels or bright spots.",
  },
  audio_out: {
    meaning:
      "Speakers or audio output devices had an issue, or the sound driver is missing/disabled.",
    action:
      "Check Windows sound output settings, ensure speakers aren't muted, and update audio drivers. You can also test Left/Right balance in the manual check tab.",
  },
  microphone: {
    meaning:
      "No active microphone input responded or microphone access is turned off in privacy settings.",
    action:
      "Check Windows Settings -> Privacy & Security -> Microphone, ensure the mic switch/key isn't muted, and update the audio driver.",
  },
  webcam: {
    meaning:
      "The built-in webcam did not respond, has a physical privacy slider closed, or its camera permission is turned off.",
    action:
      "Slide open any physical camera shutter on the bezel, check the keyboard camera toggle key, and allow Camera access in Windows Privacy settings.",
  },
  keyboard: {
    meaning:
      "The keyboard controller reported a driver error or failed to enumerate normally.",
    action:
      "Open the 'Physical Eye/Key Check' tab and press every key individually to make sure no keys are dead or double-typing.",
  },
  touchpad: {
    meaning:
      "The trackpad/touchpad hardware didn't respond normally or was toggled off.",
    action:
      "Press the touchpad enable shortcut key (often Fn + F6/F7/F9) or check Windows Touchpad settings, then test clicking and scrolling.",
  },
  usb_ports: {
    meaning:
      "One or more USB ports or internal USB controllers reported an error or stopped responding.",
    action:
      "Plug a mouse or USB flash drive into every physical USB port to find out which port is dead or loose.",
  },
  thunderbolt_usbc: {
    meaning:
      "The USB-C / Thunderbolt fast-port controller reported a driver or connection error.",
    action:
      "Update Thunderbolt/USB4 drivers and test charging/display output using a known working USB-C cable.",
  },
  firmware: {
    meaning:
      "System motherboard details or the TPM security chip didn't report properly (TPM is required for Windows 11 and security features).",
    action:
      "Check BIOS settings to make sure TPM / Security Device is enabled if you plan to run Windows 11.",
  },
  acpi_ec_errors: {
    meaning:
      "Windows logged power/motherboard controller timeouts, which can cause random fan glitches, charging quirks, or sleep issues.",
    action:
      "Update the laptop's BIOS from the manufacturer's website to see if the controller errors stop.",
  },
  bios_age_virt: {
    meaning:
      "The BIOS firmware is quite old, virtualization is turned off, or the motherboard serial number is blank (common after a third-party board repair).",
    action:
      "Verify the serial number matches the sticker on the bottom of the laptop and update the BIOS if it's several years out of date.",
  },
  rtc_cmos: {
    meaning:
      "The laptop's internal clock date looks wrong, which happens when the tiny motherboard clock battery (CMOS) is dead or BIOS wasn't set.",
    action:
      "Set the correct date and time, shut down completely for 5 minutes, and turn it back on. If the clock resets again, the CMOS battery needs replacing.",
  },
  whea_bsod: {
    meaning:
      "Windows recorded recent critical hardware crashes (Blue Screens or unexpected power losses) in the last 30 days — a major warning sign of unstable parts.",
    action:
      "Unless this happened once from a forced power-button shutdown, treat frequent crashes as a red flag for faulty RAM, SSD, or motherboard.",
  },
  device_errors: {
    meaning:
      "One or more internal hardware parts (like Wi-Fi, graphics, or audio) is marked as broken or disabled in Windows Device Manager (Error Code 10 or 43).",
    action:
      "Open Device Manager to see which device has a yellow warning icon. Try reinstalling its driver; if Code 43 remains on a GPU or Wi-Fi card, hardware may be defective.",
  },
  dpc_latency: {
    meaning:
      "A background driver is stalling Windows briefly, which can cause audio crackling, mouse stutters, or video choppiness.",
    action:
      "Update your Wi-Fi, audio, and graphics drivers, and test again while plugged in to see if stuttering disappears.",
  },
  biometrics: {
    meaning:
      "The fingerprint reader or Windows Hello face sensor reported an error.",
    action:
      "Update the fingerprint/biometric driver and try registering a fingerprint in Windows Sign-in options.",
  },
  bitlocker_mdm: {
    meaning:
      "This laptop is still linked to a company/school management account (MDM/Domain) or has drive encryption locked — if wiped, it could lock you out.",
    action:
      "Do NOT buy a used laptop while corporate MDM is still enrolled. Ask the seller to completely remove their company/school account and verify a clean reset.",
  },
  secure_boot: {
    meaning:
      "UEFI Secure Boot is turned off, leaving the startup process less protected against tampering and blocking some games/anti-cheat or Windows 11 features.",
    action:
      "Enable Secure Boot inside the BIOS security menu if you want standard factory protection.",
  },
  os_activation: {
    meaning:
      "Windows is not activated, or is using an unofficial/temporary volume license crack that can expire and stop working later.",
    action:
      "Ask the seller for proof of a genuine Windows license or plan to wipe and clean-install Windows using a valid key.",
  },
  boot_security_tamper: {
    meaning:
      "Built-in antivirus is disabled, unsigned driver Test Mode is turned on, or custom hosts redirects were found — signs of tampered software.",
    action:
      "If buying a used laptop, perform a full clean Windows reinstall from a Microsoft USB drive before logging into any personal accounts.",
  },
  os_core_services: {
    meaning:
      "Essential Windows protections like Windows Update, Firewall, Defender, or system logs are turned off or broken (common in stripped/unofficial Windows builds).",
    action:
      "Turn Windows Firewall and Updates back on, or reinstall clean official Windows so the laptop receives security patches normally.",
  },
  os_app_crashes: {
    meaning:
      "Programs have been crashing repeatedly over the past 14 days, or the graphics driver unexpectedly reset.",
    action:
      "Update Windows and device drivers. If apps still crash constantly during normal use, suspect corrupted Windows files or unstable RAM.",
  },
  fan_rpm_ramp: {
    meaning:
      "An exposed cooling fan reported 0 RPM while the CPU was hot (>=70°C), which can cause sudden thermal shutdowns.",
    action:
      "Listen for fan airflow or grinding noise during Stress. If the fan never spins when hot, budget $45–$110 for a replacement cooling fan.",
    fixSteps: [
      "Verify physical airflow from exhaust vents during CPU Stress",
      "Check for dust jamming fan blades ($0–$20)",
      "Replace faulty cooling fan ($45–$110)",
    ],
    repairCostUsd: [45, 110],
    repairCostPkr: [4500, 14000],
  },
  ssd_tbw_endurance: {
    meaning:
      "The SSD has used most of its rated write endurance, logged media errors, or shows suspiciously low Power-On Hours compared to high battery cycles.",
    action:
      "Remember SMART counters can be reset on refurbished drives. Back up important files and budget $50–$120 for a new branded NVMe SSD.",
    fixSteps: [
      "Back up files & compare SSD hours with battery cycle count",
      "Budget for a fresh branded NVMe SSD ($50–$120)",
    ],
    repairCostUsd: [50, 120],
    repairCostPkr: [10000, 22000],
  },
  usbc_pd_wattage: {
    meaning:
      "The laptop is charging noticeably slower than expected (<12W) while below 80% battery under load.",
    action:
      "Compare against the laptop's OEM rated wattage (typically 45W–100W) and verify your USB-C cable has an eMarker chip using a hardware meter.",
    repairCostUsd: [30, 85],
    repairCostPkr: [5500, 14000],
  },
  wifi_capabilities: {
    meaning:
      "Wi-Fi negotiated an older slow standard (802.11n / Wi-Fi 4) or WPA2 prevented 6 GHz operation on a Wi-Fi 7 card.",
    action:
      "Switch router to WPA3 + 5/6 GHz or update wireless drivers. If hardware is capped at 802.11n on a newer laptop, verify the Wi-Fi card wasn't swapped.",
    repairCostUsd: [25, 50],
    repairCostPkr: [4000, 9000],
  },
  battery_voltage_drop: {
    meaning:
      "Battery voltage dropped sharply or percentage jumped unexpectedly during the 10-second 1 Hz load test — aging cell sag or uncalibrated fuel gauge.",
    action:
      "Note: calibration resets the fuel gauge only and cannot restore worn capacity. Never continue stress-testing if the battery pack looks swollen.",
    fixSteps: [
      "Run OEM battery calibration cycle (if not swollen)",
      "Replace worn battery pack ($60–$140 / PKR 12k–25k)",
    ],
    repairCostUsd: [60, 140],
    repairCostPkr: [12000, 25000],
  },
  bios_firmware_audit: {
    meaning:
      "An Absolute/rpcnet service was detected or the BIOS firmware is 7+ years out of date.",
    action:
      "Verify Computrace/Absolute & BIOS Supervisor status directly inside BIOS Security (a running service alone isn't proof of active lock). Never flash BIOS unless plugged into reliable AC power.",
    repairCostUsd: [0, 0],
    repairCostPkr: [0, 0],
  },
  thunderbolt_tunneling: {
    meaning:
      "This USB-C port supports standard USB data/power, NOT real Thunderbolt or USB4 PCIe tunneling (very common on lookalike USB-C laptops).",
    action:
      "Do not pay extra for 'Thunderbolt 4' claims unless you see an active Thunderbolt/USB4 Host Router, or test with an actual eGPU/Thunderbolt dock.",
    repairCostUsd: [0, 0],
    repairCostPkr: [0, 0],
  },
  charger_emarker_audit: {
    meaning:
      "Charger Wattage Delivery Audit: Probiq measures the wattage this charger actually delivers under load. It does not read the cable's eMarker chip or the charger's PDO list — Windows does not expose those without an inline PD meter.",
    action:
      "Ask for the heavy OEM adapter matching the laptop's brick label (e.g. 65W/135W/180W), or test with an inline USB-C PD meter before deducting full charger cost.",
    fixSteps: [
      "Test with seller's original heavy OEM brick & thick USB-C cable",
      "Budget for OEM charger ($35–$90 / PKR 5.5k–16k)",
    ],
    repairCostUsd: [35, 90],
    repairCostPkr: [5500, 16000],
  },
  ssd_surface_media_deep: {
    meaning:
      "The SSD logged real media errors or showed severe random read-latency stalls (>150 ms) — early warning of failing NAND flash even when TBW looks okay.",
    action:
      "TBW percentage alone misses dying flash cells. Back up data immediately and budget to replace the NVMe SSD before buying.",
    repairCostUsd: [50, 120],
    repairCostPkr: [10000, 22000],
  },
  stolen_lock_audit: {
    meaning:
      "The laptop is linked to a corporate/school MDM, Active Directory Domain, Autopilot tenant, or active Computrace service — wiping Windows could lock the laptop permanently.",
    action:
      "STOP: Never pay until the seller removes company MDM/Domain enrollment or clears Computrace in BIOS Security and shows a fresh Windows out-of-box setup.",
    repairCostUsd: [100, 250],
    repairCostPkr: [18000, 45000],
  },
  oem_driver_bios_audit: {
    meaning:
      "A core component (GPU/Wi-Fi/Storage) is using a broken/generic Microsoft Basic fallback driver, or the motherboard serial looks wiped (`Default string` / blank).",
    action:
      "Verify the bottom-case serial matches BIOS serial and install official OEM GPU/chipset drivers to confirm the hardware isn't dead underneath.",
    repairCostUsd: [60, 200],
    repairCostPkr: [12000, 40000],
  },
  counterfeit_ssd_check: {
    meaning:
      "The storage bus (NVMe vs SATA) looks suspicious, no physical drive metadata was found, or the write/read aliasing check failed — risk of a swapped or fake flash drive.",
    action:
      "Check whether the seller advertised an NVMe SSD vs slower SATA SSD and inspect the drive brand/capacity carefully (run full H2testw/F3 on suspect drives).",
    repairCostUsd: [50, 120],
    repairCostPkr: [10000, 22000],
  },
  fresh_install_audit: {
    meaning:
      "Windows is not activated, the installation is old (>180 days), or previous owner user folders remain on the drive.",
    action:
      "Ask if a genuine Windows key is tied to the motherboard, then wipe all partitions and do a clean Windows install before signing in.",
    repairCostUsd: [0, 30],
    repairCostPkr: [0, 4000],
  },
  deep_ownership_lock: {
    meaning:
      "Intune enrollment, Azure AD/Enterprise join, BitLocker recovery lock, or Computrace stub was found — risk of remote lockout after wipe.",
    action:
      "Confirm BIOS Supervisor password manually and require the seller to unenroll the device completely from company MDM/Autopilot before paying.",
    repairCostUsd: [100, 250],
    repairCostPkr: [18000, 45000],
  },
  wifi_bt_deep_audit: {
    meaning:
      "Wi-Fi Signal & Band Audit: Probiq reads the negotiated Wi-Fi link (band, channel, signal %, link Mbps) and the OS build. It does not measure real throughput, channel width, MLO, or the Bluetooth audio codec — those are covered in Wi-Fi 7 Deep Audit.",
    action:
      "Test right next to a 5/6 GHz router; if signal remains low (<45%), inspect internal M.2 antenna snap connectors and update wireless drivers.",
    repairCostUsd: [20, 55],
    repairCostPkr: [3500, 9500],
  },
  upgradability_serviceability: {
    meaning:
      "RAM is soldered with zero open upgrade slots (LPDDR/unified), so whatever memory capacity is installed now cannot be upgraded later.",
    action:
      "Think carefully before buying an 8 GB soldered laptop — pay extra up front for 16 GB+ if your work needs more RAM.",
    repairCostUsd: [0, 0],
    repairCostPkr: [0, 0],
  },
  boot_power_behavior: {
    meaning:
      "BIOS POST took over 20 seconds or Windows boot took over 60 seconds — often USB enumeration hangs, failing SSDs, or heavy startup bloat.",
    action:
      "Check cold Restart timing in BIOS and disable fast-startup masking to be sure the laptop isn't stalling on POST.",
    repairCostUsd: [0, 60],
    repairCostPkr: [0, 10000],
  },
  ethernet_secondary_io: {
    meaning:
      "Wired Ethernet negotiated 100 Mbps instead of 1000 Mbps Gigabit (usually a broken pin/pair in the port or cable) or a secondary sensor/card reader reported an error.",
    action:
      "Try a verified Cat6 Ethernet cable and check Device Manager for the SD card reader, IR camera, and biometric sensor.",
    repairCostUsd: [25, 70],
    repairCostPkr: [4000, 12000],
  },
  npu_ai_pc_audit: {
    meaning:
      "Probiq detects the NPU and checks the Copilot+ requirements. TOPS is the vendor's silicon figure for this CPU family, not a measured speed — Probiq does not run a live inference in this build, so it cannot tell you how fast the NPU actually is.",
    action:
      "If no >=40 TOPS NPU is detected, do not pay a 'Copilot+ AI PC' price premium. Update Intel NPU / AMD Ryzen AI / QNN drivers if present.",
    repairCostUsd: [0, 0],
    repairCostPkr: [0, 0],
  },
  wifi7_deep_audit: {
    meaning:
      "Wi-Fi 7 Signal & Band Audit: Probiq reads the negotiated Wi-Fi 7 link (band, channel, signal %, link Mbps) and the OS build. It does not measure real throughput, channel width, MLO, or the Bluetooth audio codec.",
    action:
      "Switch router security to WPA3 and Windows 11 24H2+ for 6 GHz readiness; test close to the router if signal is <45%.",
    repairCostUsd: [20, 55],
    repairCostPkr: [3500, 9500],
  },
  tpm_attestation_audit: {
    meaning:
      "Checks TPM readiness, UEFI Secure Boot, VBS, and HVCI memory integrity without ever clearing TPM keys.",
    action:
      "Enable Secure Boot, TPM, and VBS/Core Isolation in BIOS/Windows Security — missing attestation often requires a BIOS firmware update.",
    repairCostUsd: [0, 0],
    repairCostPkr: [0, 0],
  },
};

export function getPlainEnglishGuide(id: string): PlainEnglishGuide {
  return (
    PLAIN_ENGLISH_GUIDES[id] ?? {
      meaning:
        "This hardware or software check flagged a problem or warning that needs attention.",
      action:
        "Click Run on this item to re-check, update related drivers/settings, or inspect this part before buying.",
    }
  );
}
