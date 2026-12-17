import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  BatteryCharging,
  Bluetooth,
  Camera,
  CheckCircle2,
  Copy,
  Cpu,
  ExternalLink,
  FileCheck2,
  HardDrive,
  History,
  Keyboard,
  Laptop,
  Lock,
  MemoryStick,
  Mic,
  Monitor,
  MousePointerClick,
  Play,
  PlugZap,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Store,
  Thermometer,
  Usb,
  Volume2,
  Wifi,
  Wrench,
  XOctagon,
} from "lucide-react";
import {
  runAutoAcousticLoopbackProbe,
  runAutoDisplayRefreshProbe,
  runAutoVramTextureProbe,
  runAutoWebcamFrameProbe,
  runAutoWebGlProbe,
} from "../services/autoMediaProbes";
import {
  collectSystemIdentity,
  runHardwareTest,
} from "../services/backend";
import { lookupLiveWarranty } from "../services/warrantyApi";
import {
  formatRepairCost,
  getPlainEnglishGuide,
  getRepairCostRange,
  type RepairCurrency,
} from "../data/plainEnglishGuides";
import { matchModelBaseline } from "../data/modelBaselines";
import {
  PROBLEM_GROUPS,
  classifyHonestLabel,
  getProblemGroupForTest,
  type ProblemGroupId,
} from "../data/problemGroups";
import type { AppPreferences } from "../i18n/translations";
import type {
  AutoHardwareTestResult,
  LaptopReport,
  LaptopTestItem,
  SystemIdentity,
  TestStatus,
} from "../types/hardware";
import StatusBadge from "./StatusBadge";
import AudioTest from "./tests/AudioTest";
import BiometricsSensorsTest from "./tests/BiometricsSensorsTest";
import DisplayTest from "./tests/DisplayTest";
import FanNoiseTest from "./tests/FanNoiseTest";
import HingeBatteryCheck from "./tests/HingeBatteryCheck";
import KeyboardTest from "./tests/KeyboardTest";
import LiquidDamageCheck from "./tests/LiquidDamageCheck";
import MicrophoneTest from "./tests/MicrophoneTest";
import PortsTest from "./tests/PortsTest";
import ReportModal from "./tests/ReportModal";
import TouchpadTest from "./tests/TouchpadTest";
import TouchscreenTest from "./tests/TouchscreenTest";
import WebcamTest from "./tests/WebcamTest";

interface LaptopTestLabProps {
  onToast: (msg: string) => void;
  initialSymptom?: ProblemGroupId | null;
  prefs?: AppPreferences;
}

interface AutoRowState {
  id: string;
  name: string;
  category: string;
  status: TestStatus;
  summary: string;
  details: string;
  metrics: string[];
  notes: string;
  duration_ms?: number;
  confidence?: string;
  confidence_note?: string;
  checked_at: string | null;
}

const COMPONENT_GROUPS = [
  "CPU & Processor",
  "Memory (RAM)",
  "Storage (SSD / HDD)",
  "Graphics (GPU)",
  "Power & Battery",
  "Thermals & Cooling",
  "Network & Wireless",
  "Display, Audio & Camera",
  "Input & External Ports",
  "Motherboard & Firmware",
  "OS, Security & Software",
] as const;

const INITIAL_AUTO_TESTS: AutoRowState[] = [
  // 1. CPU & Processor
  { id: "cpu", name: "CPU & Multi-Core Compute", category: "CPU & Processor", status: "pending", summary: "Multi-core instruction & clock verification", details: "", metrics: [], notes: "", checked_at: null },
  { id: "cpu_simd_fpu", name: "CPU Floating-Point & SIMD Integrity", category: "CPU & Processor", status: "pending", summary: "250k IEEE-754 FPU trig/SIMD accuracy & MFLOPS check", details: "", metrics: [], notes: "", checked_at: null },
  { id: "bd_prochot_clock", name: "BD PROCHOT & 0.4/0.8 GHz Clock Lock", category: "CPU & Processor", status: "pending", summary: "Detects EC/PROCHOT locks clamping CPU below 850 MHz", details: "", metrics: [], notes: "", checked_at: null },
  { id: "npu_ai_pc_audit", name: "NPU / Copilot+ AI-PC Hardware Audit", category: "CPU & Processor", status: "pending", summary: "Checks NPU + Copilot+ prerequisites (Vendor TOPS, not measured throughput)", details: "", metrics: [], notes: "", checked_at: null },
  // 2. Memory (RAM)
  { id: "ram", name: "RAM Integrity & Bandwidth", category: "Memory (RAM)", status: "pending", summary: "32 MB bit-pattern write/verify & GB/s throughput", details: "", metrics: [], notes: "", checked_at: null },
  { id: "ram_topology", name: "RAM Slots, Speed & Channels", category: "Memory (RAM)", status: "pending", summary: "Physical DIMM slots, clock MHz & dual-channel check", details: "", metrics: [], notes: "", checked_at: null },
  { id: "upgradeability", name: "RAM Expandability & Soldered Trap", category: "Memory (RAM)", status: "pending", summary: "Checks free SODIMM slots & max supported RAM", details: "", metrics: [], notes: "", checked_at: null },
  { id: "upgradability_serviceability", name: "Upgradability & Serviceability Slot Audit", category: "Memory (RAM)", status: "pending", summary: "Soldered vs socketed RAM, disk bays & Wi-Fi M.2 replaceability", details: "", metrics: [], notes: "", checked_at: null },
  { id: "ram_leak_commit", name: "RAM Commit Pressure & Memory Leak Audit", category: "Memory (RAM)", status: "pending", summary: "Detects runaway RSS memory leaks & swap exhaustion", details: "", metrics: [], notes: "", checked_at: null },
  // 3. Storage (SSD / HDD)
  { id: "storage", name: "Storage Speed & Integrity", category: "Storage (SSD / HDD)", status: "pending", summary: "16 MB synced write/read byte verification", details: "", metrics: [], notes: "", checked_at: null },
  { id: "ssd_sustained_throttle", name: "Sustained SSD Write & SLC Cache Check", category: "Storage (SSD / HDD)", status: "pending", summary: "48 MB dual-pass write detecting QLC/thermal collapse", details: "", metrics: [], notes: "", checked_at: null },
  { id: "ssd_wear_smart", name: "SSD Wear, Hours & SMART Counters", category: "Storage (SSD / HDD)", status: "pending", summary: "Wear %, Power-On Hours, drive temp & R/W errors", details: "", metrics: [], notes: "", checked_at: null },
  { id: "nvme_pcie_bus", name: "NVMe/PCIe Bus & Storage I/O Resets", category: "Storage (SSD / HDD)", status: "pending", summary: "Bus type (NVMe/SATA/HDD) & 30d Event 129/153 I/O resets", details: "", metrics: [], notes: "", checked_at: null },
  { id: "ntfs_fs_health", name: "NTFS File System & Dirty Volume Check", category: "Storage (SSD / HDD)", status: "pending", summary: "Checks Event 55/98 FS corruption & dirty volume bit", details: "", metrics: [], notes: "", checked_at: null },
  { id: "ssd_tbw_endurance", name: "SSD Endurance (Wear %) & SMART Swap Check", category: "Storage (SSD / HDD)", status: "pending", summary: "Wear %, Power-On Hours vs battery cycles & media errors", details: "", metrics: [], notes: "", checked_at: null },
  { id: "ssd_surface_media_deep", name: "SSD Surface Latency & Media Errors", category: "Storage (SSD / HDD)", status: "pending", summary: "SMART media_errors + 32-sector random 4K read latency probe", details: "", metrics: [], notes: "", checked_at: null },
  { id: "counterfeit_ssd_check", name: "Counterfeit SSD, Bus & Capacity Check", category: "Storage (SSD / HDD)", status: "pending", summary: "Verifies NVMe/SATA bus, real capacity & 4 MB aliasing integrity", details: "", metrics: [], notes: "", checked_at: null },
  // 4. Graphics (GPU)
  { id: "gpu", name: "GPU & WebGL Acceleration", category: "Graphics (GPU)", status: "pending", summary: "OS GPU driver health + automated WebGL shader check", details: "", metrics: [], notes: "", checked_at: null },
  { id: "gpu_basic_driver", name: "GPU Driver Binding & SUBSYS Check", category: "Graphics (GPU)", status: "pending", summary: "Catches Microsoft Basic Display & SUBSYS_00000000 dead dGPU", details: "", metrics: [], notes: "", checked_at: null },
  { id: "gpu_vram_stress", name: "GPU Driver Reset (TDR) & VRAM Check", category: "Graphics (GPU)", status: "pending", summary: "30d Event 4101 TDR resets + 64 MB per-pixel VRAM readback", details: "", metrics: [], notes: "", checked_at: null },
  // 5. Power & Battery
  { id: "battery", name: "Battery & Power Controller", category: "Power & Battery", status: "pending", summary: "Wear %, design vs full capacity, cycles & AC state", details: "", metrics: [], notes: "", checked_at: null },
  { id: "battery_stability", name: "Battery Cell & Cycle Stability", category: "Power & Battery", status: "pending", summary: "Samples cell voltage drift, temp & cycle wear", details: "", metrics: [], notes: "", checked_at: null },
  { id: "power_charger", name: "AC Charger & Power Delivery", category: "Power & Battery", status: "pending", summary: "Adapter wattage rate, voltage & charging status", details: "", metrics: [], notes: "", checked_at: null },
  { id: "usbc_pd_wattage", name: "USB-C PD & Charger Wattage Delivery", category: "Power & Battery", status: "pending", summary: "Reads live charging rate (W) to catch 65W/non-eMarker caps", details: "", metrics: [], notes: "", checked_at: null },
  { id: "charger_emarker_audit", name: "Charger Wattage Delivery Audit", category: "Power & Battery", status: "pending", summary: "Measures live charger wattage delivery under load (wattage only)", details: "", metrics: [], notes: "", checked_at: null },
  { id: "battery_voltage_drop", name: "Battery Voltage Sag & Gauge Drift", category: "Power & Battery", status: "pending", summary: "Samples sudden voltage collapse & gauge jumps under load", details: "", metrics: [], notes: "", checked_at: null },
  { id: "plugged_load_drain", name: "Plugged-In Load & Charger Hold Check", category: "Power & Battery", status: "pending", summary: "Detects weak/fake brick battery drain under AC load", details: "", metrics: [], notes: "", checked_at: null },
  { id: "idle_power_drain", name: "Idle Power Draw & Wake Blockers", category: "Power & Battery", status: "pending", summary: "Detects high idle drain from awake dGPU / C-state blockers", details: "", metrics: [], notes: "", checked_at: null },
  { id: "sleep_standby", name: "Sleep & Modern Standby Drain", category: "Power & Battery", status: "pending", summary: "Detects S0 Network-Connected sleep drain bug", details: "", metrics: [], notes: "", checked_at: null },
  { id: "boot_power_behavior", name: "POST Delay & Cold Boot Behavior Audit", category: "Power & Battery", status: "pending", summary: "Checks FwPOSTTime & Event 100 BootDuration for POST/boot hangs", details: "", metrics: [], notes: "", checked_at: null },
  // 6. Thermals & Cooling
  { id: "thermal", name: "Thermal & Cooling Headroom", category: "Thermals & Cooling", status: "pending", summary: "Pre/post-burst CPU sensor temperatures", details: "", metrics: [], notes: "", checked_at: null },
  { id: "thermal_throttle", name: "Sustained Thermal Throttle Check", category: "Thermals & Cooling", status: "pending", summary: "Detects dried paste or clogged fans under sustained load", details: "", metrics: [], notes: "", checked_at: null },
  { id: "sensor_sanity", name: "Motherboard Thermal Sensor Sanity", category: "Thermals & Cooling", status: "pending", summary: "Catches dead/shorted sensors reporting 0°C or 127°C", details: "", metrics: [], notes: "", checked_at: null },
  { id: "fan_rpm_ramp", name: "Fan RPM & Cooling Ramp", category: "Thermals & Cooling", status: "pending", summary: "Reads tachometer RPM vs temp (degrades gracefully if unexposed)", details: "", metrics: [], notes: "", checked_at: null },
  // 7. Network & Wireless
  { id: "wifi_net", name: "Wi-Fi, Ethernet & Internet", category: "Network & Wireless", status: "pending", summary: "Adapters, Wi-Fi status & live TCP latency", details: "", metrics: [], notes: "", checked_at: null },
  { id: "wifi_stability", name: "Wi-Fi Chipset, Jitter & Drop History", category: "Network & Wireless", status: "pending", summary: "Chipset vendor, 5-ping jitter/loss & 7d WLAN drops", details: "", metrics: [], notes: "", checked_at: null },
  { id: "bluetooth", name: "Bluetooth Controller", category: "Network & Wireless", status: "pending", summary: "Bluetooth radio & OS driver status", details: "", metrics: [], notes: "", checked_at: null },
  { id: "dns_proxy_hijack", name: "DNS Resolution, Proxy & HOSTS Hijack", category: "Network & Wireless", status: "pending", summary: "Checks malicious proxy/PAC, HOSTS redirects & DNS speed", details: "", metrics: [], notes: "", checked_at: null },
  { id: "wifi_capabilities", name: "Wi-Fi Standard (5/6/6E/7) & Link Rate", category: "Network & Wireless", status: "pending", summary: "Verifies negotiated 802.11ax/be/ac PHY mode, band & Mbps", details: "", metrics: [], notes: "", checked_at: null },
  { id: "wifi_bt_deep_audit", name: "Wi-Fi Signal & Band Audit", category: "Network & Wireless", status: "pending", summary: "Reads link band, RSSI %, OS build & BT count (not throughput/codec)", details: "", metrics: [], notes: "", checked_at: null },
  { id: "wifi7_deep_audit", name: "Wi-Fi 7 Signal & Band Audit", category: "Network & Wireless", status: "pending", summary: "Reads Wi-Fi 7 band, signal %, WPA3 & OS build (not throughput/MLO/BT codec)", details: "", metrics: [], notes: "", checked_at: null },
  // 8. Display, Audio & Camera
  { id: "display", name: "Display Panel & Real Refresh Rate", category: "Display, Audio & Camera", status: "pending", summary: "Monitors + measured Hz (60/120/144Hz), P3 gamut & DPR", details: "", metrics: [], notes: "", checked_at: null },
  { id: "audio_out", name: "Speakers & Acoustic Output", category: "Display, Audio & Camera", status: "pending", summary: "OS sound devices + automated 1.2kHz chirp loopback", details: "", metrics: [], notes: "", checked_at: null },
  { id: "microphone", name: "Microphone & Acoustic Loopback", category: "Display, Audio & Camera", status: "pending", summary: "OS capture endpoints + automated chirp SNR check", details: "", metrics: [], notes: "", checked_at: null },
  { id: "webcam", name: "Webcam Live Frame & Variance", category: "Display, Audio & Camera", status: "pending", summary: "OS camera drivers + automated live frame luminance check", details: "", metrics: [], notes: "", checked_at: null },
  // 9. Input & External Ports
  { id: "keyboard", name: "Keyboard Controller & HID", category: "Input & External Ports", status: "pending", summary: "OS keyboard HID controller & driver health", details: "", metrics: [], notes: "", checked_at: null },
  { id: "touchpad", name: "Touchpad & Pointing Device", category: "Input & External Ports", status: "pending", summary: "OS pointing/trackpad HID controller health", details: "", metrics: [], notes: "", checked_at: null },
  { id: "usb_ports", name: "USB Controllers & Ports", category: "Input & External Ports", status: "pending", summary: "USB host controllers, hubs & device error check", details: "", metrics: [], notes: "", checked_at: null },
  { id: "thunderbolt_usbc", name: "USB-C PD & Thunderbolt Controller", category: "Input & External Ports", status: "pending", summary: "UCM / USB4 / Thunderbolt controller driver & bus health", details: "", metrics: [], notes: "", checked_at: null },
  { id: "thunderbolt_tunneling", name: "Thunderbolt / USB4 Controller Presence Check", category: "Input & External Ports", status: "pending", summary: "Distinguishes Thunderbolt/USB4 PCIe controllers from plain USB-C", details: "", metrics: [], notes: "", checked_at: null },
  { id: "ethernet_secondary_io", name: "Ethernet Link Negotiation, SD & Sensors", category: "Input & External Ports", status: "pending", summary: "Checks 1Gbps vs 100Mbps Ethernet wire-pair fault, SD & ALS/IR", details: "", metrics: [], notes: "", checked_at: null },
  // 10. Motherboard & Firmware
  { id: "firmware", name: "Motherboard, BIOS & TPM", category: "Motherboard & Firmware", status: "pending", summary: "Baseboard model, BIOS version & TPM status", details: "", metrics: [], notes: "", checked_at: null },
  { id: "acpi_ec_errors", name: "ACPI & Embedded Controller (EC) Audit", category: "Motherboard & Firmware", status: "pending", summary: "30d ACPI/EC timeout logs affecting fans, battery & sleep", details: "", metrics: [], notes: "", checked_at: null },
  { id: "bios_age_virt", name: "BIOS Age, Serial & Virtualization", category: "Motherboard & Firmware", status: "pending", summary: "BIOS release date, board-swap blank serial & VT-x/AMD-V", details: "", metrics: [], notes: "", checked_at: null },
  { id: "rtc_cmos", name: "RTC / CMOS Clock & Timer Sanity", category: "Motherboard & Firmware", status: "pending", summary: "Catches dead CMOS/RTC battery & clock drift", details: "", metrics: [], notes: "", checked_at: null },
  { id: "whea_bsod", name: "WHEA Hardware Errors & BSODs", category: "Motherboard & Firmware", status: "pending", summary: "30-day WHEA-Logger, BSOD, Kernel-Power 41 & minidumps", details: "", metrics: [], notes: "", checked_at: null },
  { id: "device_errors", name: "Device Manager & PCIe Bus Sweep", category: "Motherboard & Firmware", status: "pending", summary: "Catches Code 10 / Code 43 faults across all hardware", details: "", metrics: [], notes: "", checked_at: null },
  { id: "bios_firmware_audit", name: "BIOS/EC Version & Computrace Audit", category: "Motherboard & Firmware", status: "pending", summary: "Checks BIOS/EC version, age & Computrace/Absolute lock", details: "", metrics: [], notes: "", checked_at: null },
  { id: "oem_driver_bios_audit", name: "OEM Driver, Board-Swap & Serial Audit", category: "Motherboard & Firmware", status: "pending", summary: "Checks SMBIOS serial validity & Microsoft Basic fallback drivers", details: "", metrics: [], notes: "", checked_at: null },
  // 11. OS, Security & Software
  { id: "dpc_latency", name: "Scheduler / DPC Latency & Audio Jitter", category: "OS, Security & Software", status: "pending", summary: "Detects driver stalls causing audio crackle & stutter", details: "", metrics: [], notes: "", checked_at: null },
  { id: "biometrics", name: "Fingerprint & Biometrics Sensor", category: "OS, Security & Software", status: "pending", summary: "Checks fingerprint / IR biometric controller health", details: "", metrics: [], notes: "", checked_at: null },
  { id: "bitlocker_mdm", name: "MDM Corporate Lock & Encryption", category: "OS, Security & Software", status: "pending", summary: "Checks AzureAD/Domain/MDM enrollment & BitLocker/LUKS", details: "", metrics: [], notes: "", checked_at: null },
  { id: "stolen_lock_audit", name: "Stolen / Corporate Lock & Autopilot Audit", category: "OS, Security & Software", status: "pending", summary: "Unified Autopilot, Domain, BitLocker & Computrace buyer lock check", details: "", metrics: [], notes: "", checked_at: null },
  { id: "deep_ownership_lock", name: "Deep Ownership, Intune & Recovery-Key Audit", category: "OS, Security & Software", status: "pending", summary: "Checks Intune UPN, BitLocker key protectors, MDM & Computrace stub", details: "", metrics: [], notes: "", checked_at: null },
  { id: "fresh_install_audit", name: "Fresh-Install, Activation & Leftover User Check", category: "OS, Security & Software", status: "pending", summary: "Checks Windows activation, OS age & previous-owner user profiles", details: "", metrics: [], notes: "", checked_at: null },
  { id: "secure_boot", name: "UEFI Secure Boot & OS Mode", category: "OS, Security & Software", status: "pending", summary: "UEFI Secure Boot state & OS edition check", details: "", metrics: [], notes: "", checked_at: null },
  { id: "tpm_attestation_audit", name: "TPM Attestation, VBS/HVCI & Measured-Boot Audit", category: "OS, Security & Software", status: "pending", summary: "Checks TPM, Secure Boot, PCR7, VBS/HVCI, DMA & DHA (never clears TPM)", details: "", metrics: [], notes: "", checked_at: null },
  { id: "os_activation", name: "OS License & KMS Scam Check", category: "OS, Security & Software", status: "pending", summary: "Verifies genuine OEM/Retail OS vs KMS volume crack", details: "", metrics: [], notes: "", checked_at: null },
  { id: "boot_security_tamper", name: "OS Security & TestSigning Tamper Check", category: "OS, Security & Software", status: "pending", summary: "Checks Real-Time AV, unsigned TestSigning & hosts file", details: "", metrics: [], notes: "", checked_at: null },
  { id: "os_core_services", name: "OS Update Stack, Firewall & Core Services", category: "OS, Security & Software", status: "pending", summary: "Checks Windows Update, Firewall, Defender & EventLog health", details: "", metrics: [], notes: "", checked_at: null },
  { id: "os_app_crashes", name: "14-Day App Crashes, Hangs & GPU TDR Log", category: "OS, Security & Software", status: "pending", summary: "Audits Event 1000/1002 app crashes & Event 4101 GPU resets", details: "", metrics: [], notes: "", checked_at: null },
];

const REPAIR_HINTS: Record<string, string> = {
  whea_bsod: "Hardware errors (WHEA/BSOD) point to unstable CPU/RAM/PCIe or motherboard faults — high repair risk.",
  device_errors: "Code 10/43 device fault detected — could be a dead dGPU, Wi-Fi card, or motherboard bus controller.",
  ram: "RAM bit-pattern integrity failed — faulty memory stick or soldered RAM defect.",
  ram_topology: "Single-channel RAM hurts performance; verify whether a second slot is available.",
  upgradeability: "8 GB or less with 0 free slots — cannot upgrade RAM later.",
  storage: "Storage integrity/speed check failed or drive nearly full — replace or clean drive.",
  ssd_wear_smart: "SSD shows high wear, high temperature, or R/W errors — back up and budget for a new NVMe SSD.",
  nvme_pcie_bus: "Storage bus I/O resets (Event 129/153) or slow HDD detected — check M.2 seating or replace drive.",
  gpu_vram_stress: "GPU TDR resets (Event 4101) or VRAM readback error — possible overheating or failing dGPU/VRAM.",
  thermal: "High operating temperature — clean vents/fans and verify cooling airflow.",
  thermal_throttle: "Sustained thermal throttling detected — likely dried thermal paste or dust-clogged heatsink.",
  battery: "Battery capacity degraded — factor battery replacement cost into purchase/repair budget.",
  battery_stability: "Elevated battery cycle count, heat, or voltage drift — aging cells.",
  power_charger: "Charger unplugged or abnormal wattage — test with original OEM wattage power brick.",
  sleep_standby: "Modern Standby (S0 Network Connected) active — disable network in sleep to avoid hot-bag drain.",
  wifi_stability: "High packet jitter/loss or WLAN driver resets — verify Wi-Fi card & internal antenna cables.",
  bitlocker_mdm: "Corporate MDM/Domain or encryption lock detected — seller must unenroll before transfer.",
  os_activation: "Unactivated or KMS volume license — reinstall clean OS and verify OEM key.",
  rtc_cmos: "Invalid system clock year — dead CMOS/RTC battery (or BIOS time not set).",
  bios_age_virt: "Blank/generic serial or old BIOS — check if motherboard was swapped and update BIOS.",
  dpc_latency: "High DPC/scheduler jitter spikes — may cause audio crackle or stuttering; update drivers/BIOS.",
  bd_prochot_clock: "CPU locked at 400–800 MHz under load (BD PROCHOT) — check charger wattage/ID pin, EC reset, or motherboard sensor.",
  gpu_basic_driver: "Basic Display fallback or SUBSYS_00000000 — possible dead dGPU, VBIOS fault, or missing OEM graphics driver.",
  acpi_ec_errors: "ACPI/Embedded Controller timeout errors — BIOS update or EC reset recommended.",
  ntfs_fs_health: "NTFS corruption/dirty volume detected — run chkdsk and inspect SSD health before trusting data.",
  idle_power_drain: "High idle battery power draw — background app or driver keeping discrete GPU awake.",
  sensor_sanity: "Board thermal sensor reading out of bounds (0°C/127°C) — faulty thermistor or EC sensor fault.",
  boot_security_tamper: "Antivirus disabled, TestSigning ON, or suspicious hosts entries — wipe and clean-install OS if buying used.",
  ssd_sustained_throttle: "Sustained SSD write collapsed — DRAM-less QLC cache exhaustion or SSD thermal throttling.",
  cpu_simd_fpu: "CPU floating-point/SIMD check failed — unstable CPU undervolt/overclock or silicon error.",
  ram_leak_commit: "RAM commit >82% or heavy swap pressure — close leaking apps or upgrade RAM before judging laptop.",
  plugged_load_drain: "Battery discharges while AC charger is connected under load — under-wattage/fake adapter or DC jack fault.",
  dns_proxy_hijack: "Active system HTTP/PAC proxy or custom HOSTS redirect found — check for malware/adware proxy hijacking.",
  os_core_services: "Core OS service (Update/Firewall/Defender/EventLog) disabled — likely broken OS debloater or tampered install.",
  os_app_crashes: "High recent app crash/hang count or Display TDR reset (4101) — driver instability, thermals, or corrupted OS.",
  fan_rpm_ramp: "Fan reading 0 RPM at high temp — verify fan spin/airflow during load ($45–$110 replacement).",
  ssd_tbw_endurance: "Heavy SSD endurance wear or POH mismatch vs battery cycles — verify SSD isn't swapped/worn ($50–$120).",
  usbc_pd_wattage: "Slow USB-C charging wattage — test with full-wattage OEM charger & 100W eMarker cable.",
  wifi_capabilities: "Legacy Wi-Fi 802.11n negotiated — update driver or check Wi-Fi card hardware.",
  battery_voltage_drop: "Sharp battery voltage sag or gauge jump under load — battery cell aging or calibration drift ($60–$140).",
  bios_firmware_audit: "Active Computrace agent or 7+ year old BIOS — verify ownership transfer and update firmware cleanly.",
  thunderbolt_tunneling: "Standard USB-C port only (no Thunderbolt/USB4 PCIe tunneling controller found).",
  charger_emarker_audit: "Low wattage under load — verify genuine OEM charger brick & 100W eMarker USB-C cable.",
  ssd_surface_media_deep: "SSD media errors or >150ms NAND latency stalls detected — replace SSD before buying.",
  stolen_lock_audit: "MDM/Autopilot or Computrace lock flag — DO NOT PAY until seller proves clean unenrollment.",
  oem_driver_bios_audit: "Blank/generic SMBIOS serial or Microsoft Basic fallback driver — inspect for swapped board or dead chip.",
  counterfeit_ssd_check: "SSD bus mismatch or aliasing error — inspect for SATA-instead-of-NVMe or counterfeit drive.",
  fresh_install_audit: "Leftover seller user profiles, old install, or unactivated Windows — wipe and clean-install OS.",
  deep_ownership_lock: "Intune/MDM enrollment, BitLocker, or Computrace found — verify full unenrollment before paying.",
  wifi_bt_deep_audit: "Low Wi-Fi signal (<45%) or legacy 160MHz/WPA2 cap — check antenna connectors & drivers.",
  upgradability_serviceability: "RAM is soldered with zero open slots — buy the capacity you need long term.",
  boot_power_behavior: "Slow POST (>20s) or slow OS boot (>60s) — inspect USB devices, BIOS settings & SSD health.",
  ethernet_secondary_io: "Ethernet linked at 100 Mbps (broken Gigabit pair) or secondary SD/sensor fault.",
  npu_ai_pc_audit: "No >=40 TOPS NPU or Copilot+ prerequisite missing — do not pay Copilot+ premium.",
  wifi7_deep_audit: "Wi-Fi 7 / 6 GHz capped or WPA2 blocking 6 GHz — switch to WPA3 and Windows 11 24H2+.",
  tpm_attestation_audit: "TPM/VBS/HVCI checklist incomplete — enable Secure Boot / Core Isolation or update BIOS.",
};

const DEAL_BREAKER_IDS = [
  "battery",
  "ssd_tbw_endurance",
  "ssd_surface_media_deep",
  "ram",
  "gpu_basic_driver",
  "gpu_vram_stress",
  "bd_prochot_clock",
  "thermal_throttle",
  "whea_bsod",
  "stolen_lock_audit",
  "oem_driver_bios_audit",
  "thunderbolt_tunneling",
  "usbc_pd_wattage",
  "charger_emarker_audit",
  "wifi_net",
] as const;

function getWarrantyLookupInfo(manufacturer: string): { label: string; url: string } {
  const m = manufacturer.toLowerCase();
  if (m.includes("lenovo")) return { label: "Lenovo Warranty", url: "https://pcsupport.lenovo.com/us/en/warranty-lookup" };
  if (m.includes("dell")) return { label: "Dell Support / Tag", url: "https://www.dell.com/support/home/en-us/products" };
  if (m.includes("hp") || m.includes("hewlett")) return { label: "HP Warranty Check", url: "https://support.hp.com/us-en/check-warranty" };
  if (m.includes("apple")) return { label: "Apple Check Coverage", url: "https://checkcoverage.apple.com/" };
  if (m.includes("asus")) return { label: "ASUS Warranty Inquiry", url: "https://www.asus.com/support/warranty-status-inquiry/" };
  if (m.includes("acer")) return { label: "Acer Support Lookup", url: "https://www.acer.com/us-en/support/warranty" };
  if (m.includes("msi")) return { label: "MSI Warranty Lookup", url: "https://account.msi.com/services/warranty" };
  return { label: "Search OEM Serial", url: "https://www.google.com/search?q=laptop+warranty+check" };
}

const MANUAL_TESTS = [
  { id: "display", name: "LCD/OLED Dead Pixels & Burn-In" },
  { id: "keyboard", name: "Physical Keycaps, NKRO & Chatter" },
  { id: "touchpad", name: "Trackpad Canvas, Clicks & Pinch" },
  { id: "hinge", name: "Hinge Play, Lid Flicker & Swelling STOP" },
  { id: "fannoise", name: "Fan Bearing & Coil-Whine Acoustic Check" },
  { id: "audio", name: "Left/Right Speaker Balance" },
  { id: "microphone", name: "Mic Voice Playback" },
  { id: "webcam", name: "Camera Lens Clarity" },
  { id: "ports", name: "Physical Plug/Unplug Check" },
  { id: "touchscreen", name: "Touchscreen & Stylus Dead-Zones" },
  { id: "liquid", name: "Liquid Damage & Corrosion STOP" },
  { id: "biometrics_io", name: "Biometrics, HDMI & SD Slot" },
] as const;

const ICON_MAP: Record<string, typeof Cpu> = {
  cpu: Cpu,
  ram: MemoryStick,
  ram_topology: MemoryStick,
  upgradeability: Sparkles,
  storage: HardDrive,
  ssd_wear_smart: HardDrive,
  gpu: Monitor,
  battery: BatteryCharging,
  battery_stability: BatteryCharging,
  power_charger: PlugZap,
  sleep_standby: Activity,
  thermal: Thermometer,
  thermal_throttle: Thermometer,
  wifi_net: Wifi,
  wifi_stability: Wifi,
  bluetooth: Bluetooth,
  audio_out: Volume2,
  microphone: Mic,
  webcam: Camera,
  keyboard: Keyboard,
  touchpad: MousePointerClick,
  usb_ports: Usb,
  thunderbolt_usbc: Usb,
  display: Laptop,
  firmware: ShieldCheck,
  bios_age_virt: ShieldCheck,
  rtc_cmos: Activity,
  biometrics: Lock,
  bitlocker_mdm: Lock,
  secure_boot: ShieldAlert,
  os_activation: ShieldCheck,
  whea_bsod: AlertTriangle,
  dpc_latency: Activity,
  device_errors: XOctagon,
  gpu_vram_stress: Monitor,
  gpu_basic_driver: Monitor,
  nvme_pcie_bus: HardDrive,
  ntfs_fs_health: HardDrive,
  ssd_sustained_throttle: HardDrive,
  bd_prochot_clock: Cpu,
  acpi_ec_errors: ShieldAlert,
  idle_power_drain: BatteryCharging,
  sensor_sanity: Thermometer,
  boot_security_tamper: Lock,
  cpu_simd_fpu: Cpu,
  ram_leak_commit: MemoryStick,
  plugged_load_drain: PlugZap,
  dns_proxy_hijack: Wifi,
  os_core_services: ShieldCheck,
  os_app_crashes: AlertTriangle,
  fan_rpm_ramp: Thermometer,
  ssd_tbw_endurance: HardDrive,
  usbc_pd_wattage: PlugZap,
  wifi_capabilities: Wifi,
  battery_voltage_drop: BatteryCharging,
  bios_firmware_audit: ShieldAlert,
  thunderbolt_tunneling: Usb,
  charger_emarker_audit: PlugZap,
  ssd_surface_media_deep: HardDrive,
  stolen_lock_audit: ShieldAlert,
  oem_driver_bios_audit: ShieldCheck,
  counterfeit_ssd_check: HardDrive,
  fresh_install_audit: ShieldCheck,
  deep_ownership_lock: ShieldAlert,
  wifi_bt_deep_audit: Wifi,
  upgradability_serviceability: MemoryStick,
  boot_power_behavior: Activity,
  ethernet_secondary_io: Usb,
  npu_ai_pc_audit: Cpu,
  wifi7_deep_audit: Wifi,
  tpm_attestation_audit: ShieldCheck,
};

const LAB_STORAGE_KEY = "probiq_last_hardware_lab_v1";
const LAB_HISTORY_KEY = "probiq_lab_history_v1";
const CURRENCY_KEY = "probiq_currency_v1";

interface LabHistoryEntry {
  timestamp: string;
  passed: number;
  warning: number;
  fail: number;
  dedMin: number;
  dedMax: number;
}

function loadLabHistory(): LabHistoryEntry[] {
  try {
    const raw = localStorage.getItem(LAB_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

interface SavedLabSnapshot {
  tests?: AutoRowState[];
  manualResults?: Record<string, LaptopTestItem>;
  inspectorNote?: string;
  identity?: SystemIdentity | null;
}

function loadSavedLab(): {
  tests: AutoRowState[];
  manualResults: Record<string, LaptopTestItem>;
  inspectorNote: string;
  identity: SystemIdentity | null;
} {
  try {
    let raw = localStorage.getItem(LAB_STORAGE_KEY);
    if (!raw) {
      const legacy = localStorage.getItem("vitalengine_last_hardware_lab_v1");
      if (legacy) {
        raw = legacy;
        localStorage.setItem(LAB_STORAGE_KEY, legacy);
      }
    }
    if (!raw) {
      return {
        tests: INITIAL_AUTO_TESTS,
        manualResults: {},
        inspectorNote: "",
        identity: null,
      };
    }
    const parsed = JSON.parse(raw) as SavedLabSnapshot;
    const savedById = new Map((parsed.tests ?? []).map((t) => [t.id, t]));
    const mergedTests = INITIAL_AUTO_TESTS.map((base) => {
      const saved = savedById.get(base.id);
      if (!saved) return base;
      return {
        ...base,
        ...saved,
        category: base.category,
        name: base.name,
        status: saved.status === "running" ? "pending" : saved.status,
      };
    });
    return {
      tests: mergedTests,
      manualResults: parsed.manualResults ?? {},
      inspectorNote: parsed.inspectorNote ?? "",
      identity: parsed.identity ?? null,
    };
  } catch {
    return {
      tests: INITIAL_AUTO_TESTS,
      manualResults: {},
      inspectorNote: "",
      identity: null,
    };
  }
}

export default function LaptopTestLab({ onToast, initialSymptom = null, prefs }: LaptopTestLabProps) {
  const initialLab = useMemo(() => loadSavedLab(), []);
  const [mode, setMode] = useState<"auto" | "manual">("auto");
  const [groupBy, setGroupBy] = useState<"symptom" | "component">("symptom");
  const [tests, setTests] = useState<AutoRowState[]>(initialLab.tests);
  const [runningAll, setRunningAll] = useState(false);
  const [completedCount, setCompletedCount] = useState(0);
  const [filter, setFilter] = useState<"all" | "fail" | "warning" | "pass">("all");
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [selectedSymptom, setSelectedSymptom] = useState<ProblemGroupId | null>(initialSymptom);
  const [searchQuery, setSearchQuery] = useState("");
  const [identity, setIdentity] = useState<SystemIdentity | null>(initialLab.identity);
  const [inspectorNote, setInspectorNote] = useState(initialLab.inspectorNote);
  const [showReport, setShowReport] = useState(false);
  const [labHistory, setLabHistory] = useState<LabHistoryEntry[]>(() => loadLabHistory());
  const [showHistory, setShowHistory] = useState(false);
  const [shopMode, setShopMode] = useState(false);
  const [askingPrice, setAskingPrice] = useState("");
  const [warrantyStatus, setWarrantyStatus] = useState<"Unverified" | "Active" | "Expired">("Unverified");
  const [liveWarrantyNote, setLiveWarrantyNote] = useState<string | null>(null);
  const [lookingUpWarranty, setLookingUpWarranty] = useState(false);
  const [currency, setCurrency] = useState<RepairCurrency>(() => {
    if (prefs?.currency) return prefs.currency;
    try {
      return localStorage.getItem(CURRENCY_KEY) === "PKR" ? "PKR" : "USD";
    } catch {
      return "USD";
    }
  });

  useEffect(() => {
    if (initialSymptom !== undefined) {
      setSelectedSymptom(initialSymptom ?? null);
      if (initialSymptom) {
        setGroupBy("symptom");
        setMode("auto");
      }
    }
  }, [initialSymptom]);

  useEffect(() => {
    if (!identity) {
      collectSystemIdentity().then(setIdentity).catch(() => {});
    }
  }, [identity]);

  const acousticCacheRef = useRef<Awaited<ReturnType<typeof runAutoAcousticLoopbackProbe>> | null>(null);

  const [manualId, setManualId] = useState<(typeof MANUAL_TESTS)[number]["id"]>("display");
  const [manualResults, setManualResults] = useState<Record<string, LaptopTestItem>>(
    initialLab.manualResults
  );

  useEffect(() => {
    const hasData =
      tests.some((t) => t.status !== "pending") ||
      Object.keys(manualResults).length > 0 ||
      inspectorNote.trim().length > 0;
    if (!hasData) return;
    try {
      localStorage.setItem(
        LAB_STORAGE_KEY,
        JSON.stringify({ tests, manualResults, inspectorNote, identity })
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [tests, manualResults, inspectorNote, identity]);

  const updateRow = (id: string, patch: Partial<AutoRowState>) => {
    setTests((prev) => prev.map((t) => (t.id === id ? { ...t, ...patch } : t)));
  };

  const enrichWithAutomatedBrowserProbe = async (
    raw: AutoHardwareTestResult
  ): Promise<AutoHardwareTestResult> => {
    let status = raw.status;
    let summary = raw.summary;
    let details = raw.details;
    const metrics = [...raw.metrics];

    if (raw.id === "gpu") {
      const gl = await runAutoWebGlProbe();
      metrics.push(...gl.extraMetrics);
      if (gl.extraDetails) details = details ? `${details} · ${gl.extraDetails}` : gl.extraDetails;
    } else if (raw.id === "gpu_vram_stress") {
      const vram = await runAutoVramTextureProbe();
      metrics.push(...vram.extraMetrics);
      if (vram.extraDetails) details = details ? `${details} · ${vram.extraDetails}` : vram.extraDetails;
      if (vram.statusOverride === "fail") status = "fail";
    } else if (raw.id === "display") {
      const disp = await runAutoDisplayRefreshProbe();
      metrics.push(...disp.extraMetrics);
      if (disp.extraDetails) details = details ? `${details} · ${disp.extraDetails}` : disp.extraDetails;
    } else if (raw.id === "webcam") {
      const cam = await runAutoWebcamFrameProbe();
      metrics.push(...cam.extraMetrics);
      if (cam.extraSummary) summary = `${raw.summary} · ${cam.extraSummary}`;
      if (cam.statusOverride && raw.status === "pass") status = cam.statusOverride;
    } else if (raw.id === "audio_out" || raw.id === "microphone") {
      const acoustic =
        acousticCacheRef.current ?? (await runAutoAcousticLoopbackProbe());
      acousticCacheRef.current = acoustic;
      if (raw.id === "audio_out") {
        metrics.push(...acoustic.speakerMetrics);
      } else {
        metrics.push(...acoustic.micMetrics);
      }
      if (acoustic.loopbackSummary) {
        details = details ? `${details} · ${acoustic.loopbackSummary}` : acoustic.loopbackSummary;
      }
    }

    return {
      ...raw,
      status,
      summary,
      details,
      metrics,
    };
  };

  const runSingle = async (id: string): Promise<TestStatus> => {
    updateRow(id, { status: "running" });
    if (id === "audio_out" || id === "microphone") {
      acousticCacheRef.current = null;
    }
    try {
      const raw = await runHardwareTest(id);
      const enriched = await enrichWithAutomatedBrowserProbe(raw);
      updateRow(id, {
        status: enriched.status,
        summary: enriched.summary,
        details: enriched.details,
        metrics: enriched.metrics,
        duration_ms: enriched.duration_ms,
        confidence: enriched.confidence,
        confidence_note: enriched.confidence_note,
        checked_at: new Date().toISOString(),
      });
      return enriched.status;
    } catch (e) {
      updateRow(id, {
        status: "fail",
        summary: `Probe error: ${String(e)}`,
        checked_at: new Date().toISOString(),
      });
      return "fail";
    }
  };

  const runAllTests = async () => {
    setRunningAll(true);
    setTests(INITIAL_AUTO_TESTS);
    setSelectedCategory(null);
    setSelectedSymptom(null);
    setCompletedCount(0);
    setFilter("all");
    acousticCacheRef.current = null;
    collectSystemIdentity().then(setIdentity).catch(() => {});

    let pCount = 0;
    let wCount = 0;
    let fCount = 0;
    let dMin = 0;
    let dMax = 0;

    for (let i = 0; i < INITIAL_AUTO_TESTS.length; i++) {
      const id = INITIAL_AUTO_TESTS[i].id;
      const st = await runSingle(id);
      if (st === "pass") pCount++;
      else if (st === "warning") wCount++;
      else if (st === "fail") {
        fCount++;
        const cost = getRepairCostRange(getPlainEnglishGuide(id), currency);
        if (cost) {
          dMin += cost[0];
          dMax += cost[1];
        }
      }
      setCompletedCount(i + 1);
    }

    const entry: LabHistoryEntry = {
      timestamp: new Date().toISOString(),
      passed: pCount,
      warning: wCount,
      fail: fCount,
      dedMin: dMin,
      dedMax: dMax,
    };
    setLabHistory((prev) => {
      const next = [entry, ...prev].slice(0, 20);
      try {
        localStorage.setItem(LAB_HISTORY_KEY, JSON.stringify(next));
      } catch {
        // Ignore
      }
      return next;
    });

    setRunningAll(false);
    onToast(`All ${INITIAL_AUTO_TESTS.length} automated hardware tests completed. Buyer & Repair Verdict ready.`);
  };

  const runShopDealBreakers = async () => {
    setRunningAll(true);
    setSelectedCategory(null);
    setFilter("all");
    acousticCacheRef.current = null;
    collectSystemIdentity().then(setIdentity).catch(() => {});
    for (let i = 0; i < DEAL_BREAKER_IDS.length; i++) {
      await runSingle(DEAL_BREAKER_IDS[i]);
      setCompletedCount(i + 1);
    }
    setRunningAll(false);
    onToast(`Shop Mode: ${DEAL_BREAKER_IDS.length} critical deal-breaker checks finished.`);
  };

  const resetAll = () => {
    setTests(INITIAL_AUTO_TESTS);
    setSelectedCategory(null);
    setCompletedCount(0);
    setManualResults({});
    setInspectorNote("");
    acousticCacheRef.current = null;
    localStorage.removeItem(LAB_STORAGE_KEY);
    onToast("Hardware diagnostic ledger reset.");
  };

  const openReport = async () => {
    if (!identity) {
      try {
        setIdentity(await collectSystemIdentity());
      } catch {
        // Fallback below
      }
    }
    setShowReport(true);
  };

  const stats = useMemo(() => {
    const passed = tests.filter((t) => t.status === "pass").length;
    const warning = tests.filter((t) => t.status === "warning").length;
    const fail = tests.filter((t) => t.status === "fail").length;
    const na = tests.filter((t) => t.status === "na").length;
    const done = tests.filter((t) => t.status !== "pending" && t.status !== "running").length;
    return { passed, warning, fail, na, done };
  }, [tests]);

  const buyerVerdict = useMemo(() => {
    if (stats.done === 0) return null;
    const failedItems = tests.filter((t) => t.status === "fail");
    const warnItems = tests.filter((t) => t.status === "warning");
    const adviceList = [...failedItems, ...warnItems]
      .map((item) => {
        const hint = REPAIR_HINTS[item.id];
        return hint ? `${item.name}: ${hint}` : `${item.name}: ${item.summary}`;
      })
      .slice(0, 6);

    let dedMin = 0;
    let dedMax = 0;
    for (const item of failedItems) {
      const cost = getRepairCostRange(getPlainEnglishGuide(item.id), currency);
      if (cost) {
        dedMin += cost[0];
        dedMax += cost[1];
      }
    }

    if (failedItems.length > 0) {
      return {
        tier: "WALK AWAY / HARDWARE FAULT",
        color: "var(--red)",
        bg: "rgba(220, 38, 38, 0.1)",
        border: "rgba(220, 38, 38, 0.35)",
        Icon: XOctagon,
        dedMin,
        dedMax,
        message: `${failedItems.length} critical hardware failure(s) detected: ${failedItems
          .map((f) => f.name)
          .join(", ")}.`,
        advice: adviceList,
      };
    }
    if (warnItems.length > 0) {
      return {
        tier: "CAUTION / NEGOTIATE PRICE OR SERVICE",
        color: "var(--yellow)",
        bg: "rgba(217, 119, 6, 0.1)",
        border: "rgba(217, 119, 6, 0.35)",
        Icon: AlertTriangle,
        dedMin: 0,
        dedMax: 0,
        message: `${warnItems.length} caution flag(s) found (${warnItems
          .map((w) => w.name)
          .slice(0, 4)
          .join(", ")}${warnItems.length > 4 ? "..." : ""}). Review diagnosis below.`,
        advice: adviceList,
      };
    }
    return {
      tier: "VERIFIED SAFE TO BUY / HEALTHY",
      color: "var(--green)",
      bg: "rgba(22, 163, 74, 0.1)",
      border: "rgba(22, 163, 74, 0.35)",
      Icon: CheckCircle2,
      dedMin: 0,
      dedMax: 0,
      message: `${stats.passed} automated subsystem checks passed with 0 critical errors and 0 warnings.`,
      advice: [],
    };
  }, [tests, stats, currency]);

  const componentRollup = useMemo(() => {
    return COMPONENT_GROUPS.map((category) => {
      const items = tests.filter((t) => t.category === category);
      const passed = items.filter((t) => t.status === "pass").length;
      const warning = items.filter((t) => t.status === "warning").length;
      const fail = items.filter((t) => t.status === "fail").length;
      const done = items.filter((t) => t.status !== "pending" && t.status !== "running").length;
      const verdict =
        fail > 0 ? "FAULTY" : warning > 0 ? "CAUTION" : passed > 0 && done === items.length ? "HEALTHY" : done > 0 ? "SCANNING" : "PENDING";
      return { category, total: items.length, passed, warning, fail, done, verdict };
    });
  }, [tests]);

  const symptomRollup = useMemo(() => {
    return PROBLEM_GROUPS.map((grp) => {
      const items = tests.filter((t) => getProblemGroupForTest(t.id, t.category) === grp.id);
      const passed = items.filter((t) => t.status === "pass").length;
      const warning = items.filter((t) => t.status === "warning").length;
      const fail = items.filter((t) => t.status === "fail").length;
      const done = items.filter((t) => t.status !== "pending" && t.status !== "running").length;
      const verdict =
        fail > 0 ? "FAULTY" : warning > 0 ? "CAUTION" : passed > 0 && done === items.length ? "HEALTHY" : done > 0 ? "SCANNING" : "PENDING";
      return { id: grp.id, category: grp.label, total: items.length, passed, warning, fail, done, verdict };
    });
  }, [tests]);

  const visibleTests = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tests.filter((t) => {
      if (groupBy === "component" && selectedCategory && t.category !== selectedCategory) return false;
      if (groupBy === "symptom" && selectedSymptom && getProblemGroupForTest(t.id, t.category) !== selectedSymptom) {
        return false;
      }
      if (filter !== "all" && t.status !== filter) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q) ||
        t.summary.toLowerCase().includes(q)
      );
    });
  }, [tests, filter, groupBy, selectedCategory, selectedSymptom, searchQuery]);

  const groupedVisibleTests = useMemo(() => {
    if (groupBy === "symptom") {
      return PROBLEM_GROUPS.map((grp) => {
        const items = visibleTests.filter((t) => getProblemGroupForTest(t.id, t.category) === grp.id);
        const rollup = symptomRollup.find((c) => c.id === grp.id);
        return { category: grp.label, items, rollup };
      }).filter((g) => g.items.length > 0);
    }
    return COMPONENT_GROUPS.map((category) => {
      const items = visibleTests.filter((t) => t.category === category);
      const rollup = componentRollup.find((c) => c.category === category);
      return { category, items, rollup };
    }).filter((g) => g.items.length > 0);
  }, [visibleTests, groupBy, symptomRollup, componentRollup]);

  const fallbackIdentity: SystemIdentity = identity ?? {
    status: "pass",
    os_platform: navigator.platform,
    os_name: "System",
    os_version: "",
    kernel_version: "",
    arch: "",
    host_name: "local-machine",
    manufacturer: "Hardware",
    model: "Laptop / PC",
    cpu_brand: "Detected CPU",
    total_memory_gb: 0,
    gpus: [],
    summary: "",
  };

  const reportObj: LaptopReport = {
    report_id: new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19),
    generated_at: new Date().toISOString(),
    inspector_note:
      inspectorNote.trim() ||
      (buyerVerdict ? `${buyerVerdict.tier} — ${buyerVerdict.message}` : ""),
    identity: fallbackIdentity,
    tests: [
      ...tests.map((t) => {
        const isIssue = t.status === "fail" || t.status === "warning";
        const guide = isIssue ? getPlainEnglishGuide(t.id) : null;
        return {
          id: t.id,
          name: t.name,
          category: t.category,
          kind: "auto" as const,
          status: t.status,
          summary: t.summary,
          details: t.details || t.metrics.join(" · "),
          notes: t.notes,
          plain_explanation: guide ? `${guide.meaning} What to do: ${guide.action}` : "",
          checked_at: t.checked_at,
        };
      }),
      ...Object.values(manualResults),
    ],
  };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-5">
      {/* Header & Primary Action */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight">
            Automated Laptop & Hardware Diagnostic Lab ({tests.length} Subsystems)
          </h1>
          <p className="text-xs mt-0.5" style={{ color: "var(--text-secondary)" }}>
            1-click pre-purchase & pre-repair verification across 11 hardware & OS component groups: CPU/SIMD, RAM/Leaks, SSD/SMART, GPU/VRAM, Power/Load, Thermals, Network/DNS, Media, Ports, Firmware & Security
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            className={shopMode ? "btn-primary" : "btn-secondary"}
            onClick={() => setShopMode((s) => !s)}
          >
            <Store size={13} /> Shop Mode
          </button>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => {
              const next: RepairCurrency = currency === "USD" ? "PKR" : "USD";
              setCurrency(next);
              try {
                localStorage.setItem(CURRENCY_KEY, next);
              } catch {
                // Ignore
              }
            }}
          >
            Currency: {currency}
          </button>
          <button className="btn-secondary" disabled={runningAll} onClick={resetAll}>
            <RotateCcw size={13} /> Reset
          </button>
          <button className="btn-primary" disabled={runningAll} onClick={runAllTests}>
            <Play size={13} />
            {runningAll ? `Running (${completedCount}/${tests.length})...` : `Run All ${tests.length} Automated Tests`}
          </button>
          <button
            className="btn-primary"
            style={{ background: "var(--green)" }}
            onClick={openReport}
          >
            <FileCheck2 size={14} /> Export Report
          </button>
        </div>
      </div>

      {/* Buyer Verdict & Repair Diagnosis Banner */}
      {shopMode && (() => {
        const askNum = Number(askingPrice.replace(/[^0-9.]/g, "")) || 0;
        const avgDed = buyerVerdict ? Math.round((buyerVerdict.dedMin + buyerVerdict.dedMax) / 2) : 0;
        const maxOffer = Math.max(0, askNum - avgDed);
        const modelMatch = identity ? matchModelBaseline(identity.model, identity.cpu_brand) : null;
        const warrantyInfo = getWarrantyLookupInfo(identity?.manufacturer ?? "");
        const copyCounterSummary = () => {
          const text = [
            `Probiq Inspection — ${identity ? `${identity.manufacturer} ${identity.model}` : "Laptop"} (SN: ${identity?.serial_number || "N/A"})`,
            `Verdict: ${buyerVerdict?.tier ?? "Pending"} (${stats.passed}P / ${stats.warning}W / ${stats.fail}F)`,
            `Warranty Status: ${warrantyStatus}`,
            buyerVerdict && buyerVerdict.dedMax > 0
              ? `Repair Deduction (${currency}): ${formatRepairCost([buyerVerdict.dedMin, buyerVerdict.dedMax], currency)}`
              : "Repair Deduction: None",
            askNum > 0
              ? `Asking: ${currency} ${askNum.toLocaleString()} -> Suggested Counter: ${currency} ${maxOffer.toLocaleString()}`
              : "",
          ]
            .filter(Boolean)
            .join("\n");
          navigator.clipboard?.writeText(text).then(() => onToast("WhatsApp counter-offer summary copied!")).catch(() => {});
        };
        return (
          <div
            className="card p-4 space-y-3"
            style={{ border: "1px solid var(--accent)", background: "rgba(37, 99, 235, 0.06)" }}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-sm font-bold flex items-center gap-2">
                  <Store size={15} color="var(--accent)" />
                  Hafeez Center Shop Mode — 5-Minute Counter Inspection
                </div>
                <div className="text-xs" style={{ color: "var(--text-secondary)" }}>
                  15 rapid deal-breaker checks (MDM lock, TBW, NAND surface, dGPU, USB-C PD, Thunderbolt &amp; CPU throttle) + live counter-offer math.
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  className="btn-primary py-1.5 px-3 text-xs"
                  disabled={runningAll}
                  onClick={runShopDealBreakers}
                >
                  <Play size={13} /> Run 15 Deal-Breakers (~20s)
                </button>
                <button
                  type="button"
                  className="btn-secondary py-1.5 px-3 text-xs"
                  onClick={copyCounterSummary}
                >
                  <Copy size={13} /> Copy Counter Summary
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <div className="p-3 rounded-lg space-y-1.5" style={{ background: "var(--bg-primary)", border: "1px solid var(--border)" }}>
                <div className="font-semibold">Asking Price -&gt; Counter Offer ({currency})</div>
                <input
                  type="text"
                  value={askingPrice}
                  onChange={(e) => setAskingPrice(e.target.value)}
                  placeholder={currency === "PKR" ? "Asking price (e.g. 95000)" : "Asking price (e.g. 450)"}
                  className="w-full px-2.5 py-1 rounded text-xs outline-none"
                  style={{ background: "var(--bg-card)", border: "1px solid var(--border)", color: "var(--text-primary)" }}
                />
                <div className="font-mono-num" style={{ color: "var(--text-secondary)" }}>
                  Est. Counter Offer:{" "}
                  <strong style={{ color: askNum > 0 ? "var(--green)" : "var(--text-muted)" }}>
                    {askNum > 0 ? `${currency} ${maxOffer.toLocaleString()}` : "Enter asking price"}
                  </strong>
                </div>
              </div>

              <div className="p-3 rounded-lg space-y-1.5" style={{ background: "var(--bg-primary)", border: "1px solid var(--border)" }}>
                <div className="font-semibold flex items-center justify-between gap-2">
                  <span>Live Warranty Lookup — Dell live, HP code complete, not yet proven live, Lenovo link-only</span>
                  <select
                    value={warrantyStatus}
                    onChange={(e) => setWarrantyStatus(e.target.value as "Unverified" | "Active" | "Expired")}
                    className="px-1.5 py-0.5 rounded text-[11px] outline-none"
                    style={{ background: "var(--bg-card)", border: "1px solid var(--border)", color: "var(--text-primary)" }}
                  >
                    <option value="Unverified">Unverified</option>
                    <option value="Active">Active</option>
                    <option value="Expired">Expired</option>
                  </select>
                </div>
                <div className="flex items-center justify-between gap-2 font-mono-num">
                  <span className="truncate">SN: {identity?.serial_number || "Detecting..."}</span>
                  {identity?.serial_number && (
                    <button
                      type="button"
                      className="btn-secondary py-0.5 px-2 text-[11px]"
                      onClick={() => {
                        navigator.clipboard?.writeText(identity.serial_number ?? "");
                        onToast("Serial copied for OEM warranty lookup");
                      }}
                    >
                      <Copy size={11} /> Copy
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    className="btn-secondary py-0.5 px-2 text-[11px]"
                    disabled={lookingUpWarranty}
                    onClick={async () => {
                      setLookingUpWarranty(true);
                      try {
                        const res = await lookupLiveWarranty(
                          identity?.manufacturer ?? "",
                          identity?.serial_number ?? ""
                        );
                        setWarrantyStatus(res.status);
                        setLiveWarrantyNote(res.message);
                      } finally {
                        setLookingUpWarranty(false);
                      }
                    }}
                  >
                    {lookingUpWarranty ? "Checking..." : "Run Live Warranty Lookup"}
                  </button>
                  <a
                    href={warrantyInfo.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] underline"
                    style={{ color: "var(--accent)" }}
                  >
                    <ExternalLink size={11} /> {warrantyInfo.label}
                  </a>
                </div>
                {liveWarrantyNote && (
                  <div className="text-[11px]" style={{ color: liveWarrantyNote.includes("OLD STOCK") ? "var(--red)" : "var(--text-secondary)" }}>
                    {liveWarrantyNote}
                  </div>
                )}
              </div>

              <div className="p-3 rounded-lg space-y-1" style={{ background: "var(--bg-primary)", border: "1px solid var(--border)" }}>
                <div className="font-semibold">Same-Model Trap Check</div>
                {modelMatch ? (
                  <>
                    <div className="font-medium" style={{ color: "var(--accent)" }}>{modelMatch.label}</div>
                    <div className="text-[11px]" style={{ color: "var(--text-secondary)" }}>
                      {modelMatch.typicalUsedPricePkr} · {modelMatch.oemChargerWattage}W OEM Brick · {modelMatch.ramSlots}
                    </div>
                    <ul className="list-disc pl-4 space-y-0.5 text-[11px]" style={{ color: "var(--text-muted)" }}>
                      {modelMatch.knownTraps.map((trap, idx) => (
                        <li key={idx}>{trap}</li>
                      ))}
                    </ul>
                  </>
                ) : (
                  <div className="text-[11px]" style={{ color: "var(--text-muted)" }}>
                    {identity ? `${identity.manufacturer} ${identity.model}` : "Detecting model..."} — compare full specs in Benchmarks → Compare tab.
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {buyerVerdict && (
        <div
          className="p-4 rounded-xl space-y-2.5"
          style={{
            background: buyerVerdict.bg,
            border: `1px solid ${buyerVerdict.border}`,
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <buyerVerdict.Icon size={20} color={buyerVerdict.color} className="mt-0.5 shrink-0" />
              <div>
                <div className="text-sm font-bold" style={{ color: buyerVerdict.color }}>
                  Buyer & Repair Verdict: {buyerVerdict.tier}
                </div>
                <div className="text-xs mt-0.5" style={{ color: "var(--text-primary)" }}>
                  {buyerVerdict.message}
                </div>
              </div>
            </div>
            <span className="text-xs font-mono-num" style={{ color: "var(--text-secondary)" }}>
              {stats.done}/{tests.length} Checked
            </span>
          </div>
          {buyerVerdict.advice.length > 0 && (
            <ul className="pl-8 space-y-1 text-xs list-disc" style={{ color: "var(--text-primary)" }}>
              {buyerVerdict.advice.map((line, i) => (
                <li key={i}>{line}</li>
              ))}
            </ul>
          )}
          <div className="pl-8 flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px]" style={{ color: "var(--text-secondary)" }}>
            <span>
              {buyerVerdict.dedMax > 0 && (
                <strong style={{ color: "var(--red)" }}>
                  Estimated Price Deduction ({currency}): {formatRepairCost([buyerVerdict.dedMin, buyerVerdict.dedMax], currency)} ·{" "}
                </strong>
              )}
              Scope: A pass means no fault occurred during this inspection run; intermittent issues may require longer stress or MemTest86.
            </span>
            {labHistory.length > 0 && (
              <button
                type="button"
                className="btn-secondary py-0.5 px-2 text-[11px]"
                onClick={() => setShowHistory((s) => !s)}
              >
                <History size={11} /> {showHistory ? "Hide" : "History"} ({labHistory.length})
              </button>
            )}
          </div>
          {showHistory && labHistory.length > 0 && (
            <div className="pl-8 pt-1 space-y-1 text-[11px] font-mono-num" style={{ color: "var(--text-secondary)" }}>
              {labHistory.slice(0, 6).map((h, i) => (
                <div key={i}>
                  {new Date(h.timestamp).toLocaleString()} — {h.passed}P · {h.warning}W · {h.fail}F
                  {h.dedMax > 0 ? ` (Est. Repair $${h.dedMin}–$${h.dedMax})` : ""}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Mode & Progress Strip */}
      <div className="card p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              className={mode === "auto" ? "btn-primary" : "btn-secondary"}
              onClick={() => setMode("auto")}
            >
              <Cpu size={14} /> Automated Tests ({tests.length})
            </button>
            <button
              className={mode === "manual" ? "btn-primary" : "btn-secondary"}
              onClick={() => setMode("manual")}
            >
              <Wrench size={14} /> Guided Physical Checks (12)
            </button>
            {mode === "auto" && (
              <div className="flex gap-1 ml-1">
                <button
                  type="button"
                  onClick={() => setGroupBy("symptom")}
                  className={groupBy === "symptom" ? "btn-primary py-1 px-2.5 text-xs" : "btn-secondary py-1 px-2.5 text-xs"}
                >
                  By Problem (10)
                </button>
                <button
                  type="button"
                  onClick={() => setGroupBy("component")}
                  className={groupBy === "component" ? "btn-primary py-1 px-2.5 text-xs" : "btn-secondary py-1 px-2.5 text-xs"}
                >
                  By Component (11)
                </button>
              </div>
            )}
          </div>

          {mode === "auto" && (
            <div className="flex flex-wrap items-center gap-3">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter tests..."
                className="px-2.5 py-1 rounded-lg text-xs outline-none w-36"
                style={{
                  background: "var(--bg-primary)",
                  border: "1px solid var(--border)",
                  color: "var(--text-primary)",
                }}
              />
              <div className="flex items-center gap-3 text-xs font-mono-num">
                <span style={{ color: "var(--green)" }}>PASS {stats.passed}</span>
                <span style={{ color: "var(--yellow)" }}>WARN {stats.warning}</span>
                <span style={{ color: "var(--red)" }}>FAIL {stats.fail}</span>
                <span style={{ color: "var(--cyan)" }}>N/A {stats.na}</span>
              </div>
              <div className="flex gap-1">
                {(["all", "fail", "warning", "pass"] as const).map((f) => (
                  <button
                    key={f}
                    className={
                      filter === f
                        ? "btn-primary py-1 px-2.5 text-xs"
                        : "btn-secondary py-1 px-2.5 text-xs"
                    }
                    onClick={() => setFilter(f)}
                  >
                    {f.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {mode === "auto" && (
          <div className="space-y-1">
            <div
              className="flex justify-between text-[11px] font-mono-num"
              style={{ color: "var(--text-secondary)" }}
            >
              <span>AUTOMATED HARDWARE SCAN PROGRESS</span>
              <span>
                {stats.done} / {tests.length} SUBSYSTEMS
              </span>
            </div>
            <div
              className="w-full h-1.5 rounded-full overflow-hidden"
              style={{ background: "var(--border)" }}
            >
              <div
                className="h-full transition-all duration-150"
                style={{
                  width: `${(stats.done / tests.length) * 100}%`,
                  background: stats.fail > 0 ? "var(--red)" : "var(--green)",
                }}
              />
            </div>
          </div>
        )}
      </div>

      {/* Problem / Component Health Map */}
      {mode === "auto" && (
        <div className="card p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span
              className="text-xs font-semibold uppercase tracking-wider"
              style={{ color: "var(--text-secondary)" }}
            >
              {groupBy === "symptom"
                ? `Grouped by Symptom (${PROBLEM_GROUPS.length} Problems)`
                : `Hardware & Software Component Health Map (${COMPONENT_GROUPS.length} Groups)`}
            </span>
            {(selectedCategory || selectedSymptom) && (
              <button
                className="btn-secondary py-0.5 px-2.5 text-xs"
                onClick={() => {
                  setSelectedCategory(null);
                  setSelectedSymptom(null);
                }}
              >
                Show All ({tests.length})
              </button>
            )}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
            {groupBy === "symptom"
              ? symptomRollup.map((c) => {
                  const active = selectedSymptom === c.id;
                  const badgeColor =
                    c.verdict === "FAULTY"
                      ? "var(--red)"
                      : c.verdict === "CAUTION"
                        ? "var(--yellow)"
                        : c.verdict === "HEALTHY"
                          ? "var(--green)"
                          : "var(--text-muted)";
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() =>
                        setSelectedSymptom((prev) => (prev === c.id ? null : c.id))
                      }
                      className="text-left p-2.5 rounded-lg transition-all cursor-pointer"
                      style={{
                        background: active ? "var(--accent-glow)" : "var(--bg-primary)",
                        border: `1px solid ${
                          active
                            ? "var(--accent)"
                            : c.fail > 0
                              ? "rgba(220, 38, 38, 0.45)"
                              : c.warning > 0
                                ? "rgba(217, 119, 6, 0.4)"
                                : "var(--border)"
                        }`,
                      }}
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="text-xs font-semibold truncate">{c.category}</span>
                        <span
                          className="text-[10px] font-bold font-mono-num shrink-0"
                          style={{ color: badgeColor }}
                        >
                          {c.verdict}
                        </span>
                      </div>
                      <div
                        className="text-[11px] font-mono-num mt-1"
                        style={{ color: "var(--text-secondary)" }}
                      >
                        {c.passed}P · {c.warning}W · {c.fail}F ({c.total})
                      </div>
                    </button>
                  );
                })
              : componentRollup.map((c) => {
                  const active = selectedCategory === c.category;
                  const badgeColor =
                    c.verdict === "FAULTY"
                      ? "var(--red)"
                      : c.verdict === "CAUTION"
                        ? "var(--yellow)"
                        : c.verdict === "HEALTHY"
                          ? "var(--green)"
                          : "var(--text-muted)";
                  return (
                    <button
                      key={c.category}
                      type="button"
                      onClick={() =>
                        setSelectedCategory((prev) => (prev === c.category ? null : c.category))
                      }
                      className="text-left p-2.5 rounded-lg transition-all cursor-pointer"
                      style={{
                        background: active ? "var(--accent-glow)" : "var(--bg-primary)",
                        border: `1px solid ${
                          active
                            ? "var(--accent)"
                            : c.fail > 0
                              ? "rgba(220, 38, 38, 0.45)"
                              : c.warning > 0
                                ? "rgba(217, 119, 6, 0.4)"
                                : "var(--border)"
                        }`,
                      }}
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="text-xs font-semibold truncate">{c.category}</span>
                        <span
                          className="text-[10px] font-bold font-mono-num shrink-0"
                          style={{ color: badgeColor }}
                        >
                          {c.verdict}
                        </span>
                      </div>
                      <div
                        className="text-[11px] font-mono-num mt-1"
                        style={{ color: "var(--text-secondary)" }}
                      >
                        {c.passed}P · {c.warning}W · {c.fail}F ({c.total})
                      </div>
                    </button>
                  );
                })}
          </div>
        </div>
      )}

      {/* Diagnostic Ledger Table */}
      {mode === "auto" && (
        <>
          <div className="card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr
                    className="border-b text-[11px] font-semibold uppercase tracking-wider"
                    style={{
                      borderColor: "var(--border)",
                      color: "var(--text-muted)",
                      background: "var(--bg-secondary)",
                    }}
                  >
                    <th className="py-2.5 px-4 w-64">Subsystem</th>
                    <th className="py-2.5 px-3 w-24">Status</th>
                    <th className="py-2.5 px-3">Measured Output & Hardware Details</th>
                    <th className="py-2.5 px-3 w-40">Notes</th>
                    <th className="py-2.5 px-4 w-24 text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {groupedVisibleTests.map((group) => (
                    <Fragment key={group.category}>
                      <tr
                        style={{
                          background: "var(--bg-secondary)",
                          borderBottom: "1px solid var(--border)",
                        }}
                      >
                        <td colSpan={5} className="py-2 px-4">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-bold uppercase tracking-wider">
                              {group.category}
                            </span>
                            {group.rollup && (
                              <span
                                className="text-[11px] font-mono-num"
                                style={{
                                  color:
                                    group.rollup.fail > 0
                                      ? "var(--red)"
                                      : group.rollup.warning > 0
                                        ? "var(--yellow)"
                                        : group.rollup.passed > 0 &&
                                            group.rollup.done === group.rollup.total
                                          ? "var(--green)"
                                          : "var(--text-secondary)",
                                }}
                              >
                                {group.rollup.verdict} · {group.rollup.passed} pass · {group.rollup.warning} warn · {group.rollup.fail} fail ({group.items.length} shown)
                              </span>
                            )}
                          </div>
                        </td>
                      </tr>
                      {group.items.map((t) => {
                        const Icon = ICON_MAP[t.id] ?? Laptop;
                        return (
                          <tr
                            key={t.id}
                            className="border-b last:border-b-0 transition-colors hover:bg-[var(--bg-hover)]"
                            style={{ borderColor: "var(--border)" }}
                          >
                            <td className="py-3 px-4 align-top">
                              <div className="flex items-start gap-2.5">
                                <Icon
                                  size={15}
                                  className="mt-0.5 shrink-0"
                                  color="var(--text-secondary)"
                                />
                                <div>
                                  <div className="font-semibold text-[13px]">{t.name}</div>
                                  <div
                                    className="text-[11px] font-mono-num"
                                    style={{ color: "var(--text-muted)" }}
                                  >
                                    {t.category}
                                    {t.duration_ms != null ? ` · ${t.duration_ms}ms` : ""}
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td className="py-3 px-3 align-top space-y-1">
                              <StatusBadge status={t.status} />
                              <div
                                className="text-[10px] font-mono-num px-1.5 py-0.5 rounded inline-block"
                                title={t.confidence_note || ""}
                                style={{
                                  background: "var(--bg-secondary)",
                                  border: "1px solid var(--border)",
                                  color: "var(--text-muted)",
                                }}
                              >
                                {t.confidence ? t.confidence.replace("_", " ") : classifyHonestLabel(t.id, "auto", t.status)}
                              </div>
                            </td>
                            <td className="py-3 px-3 align-top space-y-1">
                              <div className="text-[13px] font-medium">{t.summary}</div>
                              {t.details && (
                                <div
                                  className="text-[11px] break-words"
                                  style={{ color: "var(--text-secondary)" }}
                                >
                                  {t.details}
                                </div>
                              )}
                              {t.metrics.length > 0 && (
                                <div className="flex flex-wrap gap-1.5 pt-0.5">
                                  {t.metrics.map((m, idx) => (
                                    <span
                                      key={idx}
                                      className="text-[10px] font-mono-num px-1.5 py-0.5 rounded"
                                      style={{
                                        background: "var(--bg-primary)",
                                        border: "1px solid var(--border)",
                                        color: "var(--text-secondary)",
                                      }}
                                    >
                                      {m}
                                    </span>
                                  ))}
                                </div>
                              )}
                              {(t.status === "fail" || t.status === "warning") && (() => {
                                const guide = getPlainEnglishGuide(t.id);
                                const isFail = t.status === "fail";
                                return (
                                  <div
                                    className="mt-2 p-2.5 rounded-lg text-xs space-y-1"
                                    style={{
                                      background: isFail
                                        ? "rgba(220, 38, 38, 0.08)"
                                        : "rgba(217, 119, 6, 0.09)",
                                      borderLeft: `3px solid ${
                                        isFail ? "var(--red)" : "var(--yellow)"
                                      }`,
                                    }}
                                  >
                                    <div
                                      className="font-semibold flex flex-wrap items-center justify-between gap-2"
                                      style={{ color: isFail ? "var(--red)" : "var(--yellow)" }}
                                    >
                                      <span>In Simple Terms: {guide.meaning}</span>
                                      {(() => {
                                        const rng = getRepairCostRange(guide, currency);
                                        return rng ? (
                                          <span className="font-mono-num text-[11px]">
                                            Est. Repair: {formatRepairCost(rng, currency)}
                                          </span>
                                        ) : null;
                                      })()}
                                    </div>
                                    <div style={{ color: "var(--text-primary)" }}>
                                      <strong>What to do:</strong> {guide.action}
                                    </div>
                                    {guide.fixSteps && guide.fixSteps.length > 0 && (
                                      <div className="pt-0.5" style={{ color: "var(--text-secondary)" }}>
                                        <strong>Fix Order (Cheapest First):</strong>{" "}
                                        {guide.fixSteps.map((st, idx) => `${idx + 1}) ${st}`).join(" → ")}
                                      </div>
                                    )}
                                  </div>
                                );
                              })()}
                            </td>
                            <td className="py-3 px-3 align-top">
                              <input
                                type="text"
                                value={t.notes}
                                onChange={(e) => updateRow(t.id, { notes: e.target.value })}
                                placeholder="Optional note..."
                                className="w-full px-2 py-1 rounded text-xs outline-none"
                                style={{
                                  background: "var(--bg-primary)",
                                  border: "1px solid var(--border)",
                                  color: "var(--text-primary)",
                                }}
                              />
                            </td>
                            <td className="py-3 px-4 align-top text-right">
                              <button
                                className="btn-secondary py-1 px-2.5 text-xs"
                                disabled={runningAll || t.status === "running"}
                                onClick={() => runSingle(t.id)}
                              >
                                <RefreshCw
                                  size={11}
                                  className={t.status === "running" ? "animate-spin" : ""}
                                />
                                {t.status === "running" ? "..." : "Run"}
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="card p-3.5 flex flex-wrap items-center gap-3">
            <label
              className="text-xs font-semibold shrink-0"
              style={{ color: "var(--text-secondary)" }}
            >
              Certificate Note:
            </label>
            <input
              type="text"
              value={inspectorNote}
              onChange={(e) => setInspectorNote(e.target.value)}
              placeholder="Optional physical note (e.g., hinges tight, screen glass clean, OEM 180W brick)..."
              className="flex-1 min-w-[240px] px-3 py-1.5 rounded-lg text-xs outline-none"
              style={{
                background: "var(--bg-primary)",
                border: "1px solid var(--border)",
                color: "var(--text-primary)",
              }}
            />
          </div>
        </>
      )}

      {mode === "manual" && (
        <div className="card p-6 space-y-5">
          <div
            className="p-3 rounded-lg text-xs"
            style={{
              background: "var(--bg-primary)",
              border: "1px solid var(--border)",
              color: "var(--text-secondary)",
            }}
          >
            <strong>Why these {MANUAL_TESTS.length} optional physical tools exist:</strong> Controllers, speakers, mic, webcam frames, and refresh rates are already tested automatically in the <strong>Automated Ledger ({tests.length})</strong> tab. Use these tools to inspect LCD/OLED burn-in, NKRO/chatter, touchpad dead zones, hinge/lid-cable flicker, and physical battery swelling.
          </div>

          <div className="flex flex-wrap gap-2">
            {MANUAL_TESTS.map((m) => (
              <button
                key={m.id}
                className={manualId === m.id ? "btn-primary" : "btn-secondary"}
                onClick={() => setManualId(m.id)}
              >
                {m.name}
              </button>
            ))}
          </div>

          {manualId === "display" && (
            <DisplayTest
              onComplete={(status, summary, details) => {
                setManualResults((p) => ({
                  ...p,
                  manual_display: {
                    id: "manual_display",
                    name: "Manual Display Inspection",
                    category: "Display, Audio & Camera",
                    kind: "interactive",
                    status,
                    summary,
                    details,
                    notes: "",
                    checked_at: new Date().toISOString(),
                  },
                }));
                onToast(`Manual display check recorded: ${status.toUpperCase()}`);
              }}
            />
          )}
          {manualId === "keyboard" && (
            <KeyboardTest
              onComplete={(status, summary, details) => {
                setManualResults((p) => ({
                  ...p,
                  manual_keyboard: {
                    id: "manual_keyboard",
                    name: "Manual Keyboard Key Matrix",
                    category: "Input & External Ports",
                    kind: "interactive",
                    status,
                    summary,
                    details,
                    notes: "",
                    checked_at: new Date().toISOString(),
                  },
                }));
                onToast(`Manual keyboard check recorded: ${status.toUpperCase()}`);
              }}
            />
          )}
          {manualId === "touchpad" && (
            <TouchpadTest
              onComplete={(status, summary, details) => {
                setManualResults((p) => ({
                  ...p,
                  manual_touchpad: {
                    id: "manual_touchpad",
                    name: "Manual Touchpad Check",
                    category: "Input & External Ports",
                    kind: "interactive",
                    status,
                    summary,
                    details,
                    notes: "",
                    checked_at: new Date().toISOString(),
                  },
                }));
                onToast(`Manual touchpad check recorded: ${status.toUpperCase()}`);
              }}
            />
          )}
          {manualId === "hinge" && (
            <HingeBatteryCheck
              onComplete={(status, summary, details) => {
                setManualResults((p) => ({
                  ...p,
                  manual_hinge: {
                    id: "manual_hinge",
                    name: "Physical Hinge, Lid Flicker & Battery Swell Check",
                    category: "Display, Audio & Camera",
                    kind: "interactive",
                    status,
                    summary,
                    details,
                    notes: "",
                    checked_at: new Date().toISOString(),
                  },
                }));
                onToast(`Manual hinge & body check recorded: ${status.toUpperCase()}`);
              }}
            />
          )}
          {manualId === "fannoise" && (
            <FanNoiseTest
              onComplete={(status, summary, details) => {
                setManualResults((p) => ({
                  ...p,
                  manual_fannoise: {
                    id: "manual_fannoise",
                    name: "Fan Bearing & Coil-Whine Acoustic Check",
                    category: "Thermals & Cooling",
                    kind: "interactive",
                    status,
                    summary,
                    details,
                    notes: "",
                    checked_at: new Date().toISOString(),
                  },
                }));
                onToast(`Acoustic fan check recorded: ${status.toUpperCase()}`);
              }}
            />
          )}
          {manualId === "audio" && (
            <AudioTest
              onComplete={(status, summary, details) => {
                setManualResults((p) => ({
                  ...p,
                  manual_audio: {
                    id: "manual_audio",
                    name: "Manual Stereo Speakers Check",
                    category: "Display, Audio & Camera",
                    kind: "interactive",
                    status,
                    summary,
                    details,
                    notes: "",
                    checked_at: new Date().toISOString(),
                  },
                }));
                onToast(`Manual audio check recorded: ${status.toUpperCase()}`);
              }}
            />
          )}
          {manualId === "microphone" && (
            <MicrophoneTest
              onComplete={(status, summary, details) => {
                setManualResults((p) => ({
                  ...p,
                  manual_mic: {
                    id: "manual_mic",
                    name: "Manual Microphone Playback",
                    category: "Display, Audio & Camera",
                    kind: "interactive",
                    status,
                    summary,
                    details,
                    notes: "",
                    checked_at: new Date().toISOString(),
                  },
                }));
                onToast(`Manual microphone check recorded: ${status.toUpperCase()}`);
              }}
            />
          )}
          {manualId === "webcam" && (
            <WebcamTest
              onComplete={(status, summary, details) => {
                setManualResults((p) => ({
                  ...p,
                  manual_webcam: {
                    id: "manual_webcam",
                    name: "Manual Webcam Video Check",
                    category: "Display, Audio & Camera",
                    kind: "interactive",
                    status,
                    summary,
                    details,
                    notes: "",
                    checked_at: new Date().toISOString(),
                  },
                }));
                onToast(`Manual webcam check recorded: ${status.toUpperCase()}`);
              }}
            />
          )}
          {manualId === "ports" && (
            <PortsTest
              onComplete={(status, summary, details) => {
                setManualResults((p) => ({
                  ...p,
                  manual_ports: {
                    id: "manual_ports",
                    name: "Manual Charger/Port Hot-Plug",
                    category: "Input & External Ports",
                    kind: "interactive",
                    status,
                    summary,
                    details,
                    notes: "",
                    checked_at: new Date().toISOString(),
                  },
                }));
                onToast(`Manual ports check recorded: ${status.toUpperCase()}`);
              }}
            />
          )}
          {manualId === "touchscreen" && (
            <TouchscreenTest
              onComplete={(status, summary, details) => {
                setManualResults((p) => ({
                  ...p,
                  manual_touchscreen: {
                    id: "manual_touchscreen",
                    name: "Touchscreen & Stylus Dead-Zones",
                    category: "Input & External Ports",
                    kind: "interactive",
                    status,
                    summary,
                    details,
                    notes: "",
                    checked_at: new Date().toISOString(),
                  },
                }));
                onToast(`Touchscreen/stylus check recorded: ${status.toUpperCase()}`);
              }}
            />
          )}
          {manualId === "liquid" && (
            <LiquidDamageCheck
              onComplete={(status, summary, details) => {
                setManualResults((p) => ({
                  ...p,
                  manual_liquid: {
                    id: "manual_liquid",
                    name: "Liquid Damage & Corrosion STOP Check",
                    category: "Motherboard & Firmware",
                    kind: "interactive",
                    status,
                    summary,
                    details,
                    notes: "",
                    checked_at: new Date().toISOString(),
                  },
                }));
                onToast(`Liquid damage check recorded: ${status.toUpperCase()}`);
              }}
            />
          )}
          {manualId === "biometrics_io" && (
            <BiometricsSensorsTest
              onComplete={(status, summary, details) => {
                setManualResults((p) => ({
                  ...p,
                  manual_biometrics_io: {
                    id: "manual_biometrics_io",
                    name: "Biometrics, HDMI & SD Slot Verification",
                    category: "Input & External Ports",
                    kind: "interactive",
                    status,
                    summary,
                    details,
                    notes: "",
                    checked_at: new Date().toISOString(),
                  },
                }));
                onToast(`Biometrics & secondary I/O check recorded: ${status.toUpperCase()}`);
              }}
            />
          )}
        </div>
      )}

      {showReport && (
        <ReportModal
          report={reportObj}
          currency={currency}
          onClose={() => setShowReport(false)}
          onToast={onToast}
        />
      )}
    </div>
  );
}
