import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  BatteryCharging,
  Bluetooth,
  Camera,
  CheckCircle2,
  Cpu,
  FileCheck2,
  HardDrive,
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
import { collectSystemIdentity, runHardwareTest } from "../services/backend";
import { getPlainEnglishGuide } from "../data/plainEnglishGuides";
import type {
  AutoHardwareTestResult,
  LaptopReport,
  LaptopTestItem,
  SystemIdentity,
  TestStatus,
} from "../types/hardware";
import StatusBadge from "./StatusBadge";
import AudioTest from "./tests/AudioTest";
import DisplayTest from "./tests/DisplayTest";
import KeyboardTest from "./tests/KeyboardTest";
import MicrophoneTest from "./tests/MicrophoneTest";
import PortsTest from "./tests/PortsTest";
import ReportModal from "./tests/ReportModal";
import TouchpadTest from "./tests/TouchpadTest";
import WebcamTest from "./tests/WebcamTest";

interface LaptopTestLabProps {
  onToast: (msg: string) => void;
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
  // 2. Memory (RAM)
  { id: "ram", name: "RAM Integrity & Bandwidth", category: "Memory (RAM)", status: "pending", summary: "32 MB bit-pattern write/verify & GB/s throughput", details: "", metrics: [], notes: "", checked_at: null },
  { id: "ram_topology", name: "RAM Slots, Speed & Channels", category: "Memory (RAM)", status: "pending", summary: "Physical DIMM slots, clock MHz & dual-channel check", details: "", metrics: [], notes: "", checked_at: null },
  { id: "upgradeability", name: "RAM Expandability & Soldered Trap", category: "Memory (RAM)", status: "pending", summary: "Checks free SODIMM slots & max supported RAM", details: "", metrics: [], notes: "", checked_at: null },
  { id: "ram_leak_commit", name: "RAM Commit Pressure & Memory Leak Audit", category: "Memory (RAM)", status: "pending", summary: "Detects runaway RSS memory leaks & swap exhaustion", details: "", metrics: [], notes: "", checked_at: null },
  // 3. Storage (SSD / HDD)
  { id: "storage", name: "Storage Speed & Integrity", category: "Storage (SSD / HDD)", status: "pending", summary: "16 MB synced write/read byte verification", details: "", metrics: [], notes: "", checked_at: null },
  { id: "ssd_sustained_throttle", name: "Sustained SSD Write & SLC Cache Check", category: "Storage (SSD / HDD)", status: "pending", summary: "48 MB dual-pass write detecting QLC/thermal collapse", details: "", metrics: [], notes: "", checked_at: null },
  { id: "ssd_wear_smart", name: "SSD Wear, Hours & SMART Counters", category: "Storage (SSD / HDD)", status: "pending", summary: "Wear %, Power-On Hours, drive temp & R/W errors", details: "", metrics: [], notes: "", checked_at: null },
  { id: "nvme_pcie_bus", name: "NVMe/PCIe Bus & Storage I/O Resets", category: "Storage (SSD / HDD)", status: "pending", summary: "Bus type (NVMe/SATA/HDD) & 30d Event 129/153 I/O resets", details: "", metrics: [], notes: "", checked_at: null },
  { id: "ntfs_fs_health", name: "NTFS File System & Dirty Volume Check", category: "Storage (SSD / HDD)", status: "pending", summary: "Checks Event 55/98 FS corruption & dirty volume bit", details: "", metrics: [], notes: "", checked_at: null },
  // 4. Graphics (GPU)
  { id: "gpu", name: "GPU & WebGL Acceleration", category: "Graphics (GPU)", status: "pending", summary: "OS GPU driver health + automated WebGL shader check", details: "", metrics: [], notes: "", checked_at: null },
  { id: "gpu_basic_driver", name: "GPU Driver Binding & SUBSYS Check", category: "Graphics (GPU)", status: "pending", summary: "Catches Microsoft Basic Display & SUBSYS_00000000 dead dGPU", details: "", metrics: [], notes: "", checked_at: null },
  { id: "gpu_vram_stress", name: "GPU Driver Reset (TDR) & VRAM Check", category: "Graphics (GPU)", status: "pending", summary: "30d Event 4101 TDR resets + 16 MB VRAM render readback", details: "", metrics: [], notes: "", checked_at: null },
  // 5. Power & Battery
  { id: "battery", name: "Battery & Power Controller", category: "Power & Battery", status: "pending", summary: "Wear %, design vs full capacity, cycles & AC state", details: "", metrics: [], notes: "", checked_at: null },
  { id: "battery_stability", name: "Battery Cell & Cycle Stability", category: "Power & Battery", status: "pending", summary: "Samples cell voltage drift, temp & cycle wear", details: "", metrics: [], notes: "", checked_at: null },
  { id: "power_charger", name: "AC Charger & Power Delivery", category: "Power & Battery", status: "pending", summary: "Adapter wattage rate, voltage & charging status", details: "", metrics: [], notes: "", checked_at: null },
  { id: "plugged_load_drain", name: "Plugged-In Load & Charger Hold Check", category: "Power & Battery", status: "pending", summary: "Detects weak/fake brick battery drain under AC load", details: "", metrics: [], notes: "", checked_at: null },
  { id: "idle_power_drain", name: "Idle Power Draw & Wake Blockers", category: "Power & Battery", status: "pending", summary: "Detects high idle drain from awake dGPU / C-state blockers", details: "", metrics: [], notes: "", checked_at: null },
  { id: "sleep_standby", name: "Sleep & Modern Standby Drain", category: "Power & Battery", status: "pending", summary: "Detects S0 Network-Connected sleep drain bug", details: "", metrics: [], notes: "", checked_at: null },
  // 6. Thermals & Cooling
  { id: "thermal", name: "Thermal & Cooling Headroom", category: "Thermals & Cooling", status: "pending", summary: "Pre/post-burst CPU sensor temperatures", details: "", metrics: [], notes: "", checked_at: null },
  { id: "thermal_throttle", name: "Sustained Thermal Throttle Check", category: "Thermals & Cooling", status: "pending", summary: "Detects dried paste or clogged fans under sustained load", details: "", metrics: [], notes: "", checked_at: null },
  { id: "sensor_sanity", name: "Motherboard Thermal Sensor Sanity", category: "Thermals & Cooling", status: "pending", summary: "Catches dead/shorted sensors reporting 0°C or 127°C", details: "", metrics: [], notes: "", checked_at: null },
  // 7. Network & Wireless
  { id: "wifi_net", name: "Wi-Fi, Ethernet & Internet", category: "Network & Wireless", status: "pending", summary: "Adapters, Wi-Fi status & live TCP latency", details: "", metrics: [], notes: "", checked_at: null },
  { id: "wifi_stability", name: "Wi-Fi Chipset, Jitter & Drop History", category: "Network & Wireless", status: "pending", summary: "Chipset vendor, 5-ping jitter/loss & 7d WLAN drops", details: "", metrics: [], notes: "", checked_at: null },
  { id: "bluetooth", name: "Bluetooth Controller", category: "Network & Wireless", status: "pending", summary: "Bluetooth radio & OS driver status", details: "", metrics: [], notes: "", checked_at: null },
  { id: "dns_proxy_hijack", name: "DNS Resolution, Proxy & HOSTS Hijack", category: "Network & Wireless", status: "pending", summary: "Checks malicious proxy/PAC, HOSTS redirects & DNS speed", details: "", metrics: [], notes: "", checked_at: null },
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
  // 10. Motherboard & Firmware
  { id: "firmware", name: "Motherboard, BIOS & TPM", category: "Motherboard & Firmware", status: "pending", summary: "Baseboard model, BIOS version & TPM status", details: "", metrics: [], notes: "", checked_at: null },
  { id: "acpi_ec_errors", name: "ACPI & Embedded Controller (EC) Audit", category: "Motherboard & Firmware", status: "pending", summary: "30d ACPI/EC timeout logs affecting fans, battery & sleep", details: "", metrics: [], notes: "", checked_at: null },
  { id: "bios_age_virt", name: "BIOS Age, Serial & Virtualization", category: "Motherboard & Firmware", status: "pending", summary: "BIOS release date, board-swap blank serial & VT-x/AMD-V", details: "", metrics: [], notes: "", checked_at: null },
  { id: "rtc_cmos", name: "RTC / CMOS Clock & Timer Sanity", category: "Motherboard & Firmware", status: "pending", summary: "Catches dead CMOS/RTC battery & clock drift", details: "", metrics: [], notes: "", checked_at: null },
  { id: "whea_bsod", name: "WHEA Hardware Errors & BSODs", category: "Motherboard & Firmware", status: "pending", summary: "30-day WHEA-Logger, BSOD, Kernel-Power 41 & minidumps", details: "", metrics: [], notes: "", checked_at: null },
  { id: "device_errors", name: "Device Manager & PCIe Bus Sweep", category: "Motherboard & Firmware", status: "pending", summary: "Catches Code 10 / Code 43 faults across all hardware", details: "", metrics: [], notes: "", checked_at: null },
  // 11. OS, Security & Software
  { id: "dpc_latency", name: "Scheduler / DPC Latency & Audio Jitter", category: "OS, Security & Software", status: "pending", summary: "Detects driver stalls causing audio crackle & stutter", details: "", metrics: [], notes: "", checked_at: null },
  { id: "biometrics", name: "Fingerprint & Biometrics Sensor", category: "OS, Security & Software", status: "pending", summary: "Checks fingerprint / IR biometric controller health", details: "", metrics: [], notes: "", checked_at: null },
  { id: "bitlocker_mdm", name: "MDM Corporate Lock & Encryption", category: "OS, Security & Software", status: "pending", summary: "Checks AzureAD/Domain/MDM enrollment & BitLocker/LUKS", details: "", metrics: [], notes: "", checked_at: null },
  { id: "secure_boot", name: "UEFI Secure Boot & OS Mode", category: "OS, Security & Software", status: "pending", summary: "UEFI Secure Boot state & OS edition check", details: "", metrics: [], notes: "", checked_at: null },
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
};

const MANUAL_TESTS = [
  { id: "display", name: "LCD Dead Pixels / Bleed (Visual)" },
  { id: "keyboard", name: "Physical Keycaps Test" },
  { id: "touchpad", name: "Trackpad Surface & Clicks" },
  { id: "audio", name: "Left/Right Speaker Balance" },
  { id: "microphone", name: "Mic Voice Playback" },
  { id: "webcam", name: "Camera Lens Clarity" },
  { id: "ports", name: "Physical Plug/Unplug Check" },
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
};

const LAB_STORAGE_KEY = "vitalengine_last_hardware_lab_v1";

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
    const raw = localStorage.getItem(LAB_STORAGE_KEY);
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

export default function LaptopTestLab({ onToast }: LaptopTestLabProps) {
  const initialLab = useMemo(() => loadSavedLab(), []);
  const [mode, setMode] = useState<"auto" | "manual">("auto");
  const [tests, setTests] = useState<AutoRowState[]>(initialLab.tests);
  const [runningAll, setRunningAll] = useState(false);
  const [completedCount, setCompletedCount] = useState(0);
  const [filter, setFilter] = useState<"all" | "fail" | "warning" | "pass">("all");
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [identity, setIdentity] = useState<SystemIdentity | null>(initialLab.identity);
  const [inspectorNote, setInspectorNote] = useState(initialLab.inspectorNote);
  const [showReport, setShowReport] = useState(false);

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

  const runSingle = async (id: string) => {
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
        checked_at: new Date().toISOString(),
      });
    } catch (e) {
      updateRow(id, {
        status: "fail",
        summary: `Probe error: ${String(e)}`,
        checked_at: new Date().toISOString(),
      });
    }
  };

  const runAllTests = async () => {
    setRunningAll(true);
    setTests(INITIAL_AUTO_TESTS);
    setSelectedCategory(null);
    setCompletedCount(0);
    setFilter("all");
    acousticCacheRef.current = null;
    collectSystemIdentity().then(setIdentity).catch(() => {});

    for (let i = 0; i < INITIAL_AUTO_TESTS.length; i++) {
      await runSingle(INITIAL_AUTO_TESTS[i].id);
      setCompletedCount(i + 1);
    }

    setRunningAll(false);
    onToast(`All ${INITIAL_AUTO_TESTS.length} automated hardware tests completed. Buyer & Repair Verdict ready.`);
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

    if (failedItems.length > 0) {
      return {
        tier: "WALK AWAY / HARDWARE FAULT",
        color: "var(--red)",
        bg: "rgba(220, 38, 38, 0.1)",
        border: "rgba(220, 38, 38, 0.35)",
        Icon: XOctagon,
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
      message: `${stats.passed} automated subsystem checks passed with 0 critical errors and 0 warnings.`,
      advice: [],
    };
  }, [tests, stats]);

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

  const visibleTests = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tests.filter((t) => {
      if (selectedCategory && t.category !== selectedCategory) return false;
      if (filter !== "all" && t.status !== filter) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q) ||
        t.summary.toLowerCase().includes(q)
      );
    });
  }, [tests, filter, selectedCategory, searchQuery]);

  const groupedVisibleTests = useMemo(() => {
    return COMPONENT_GROUPS.map((category) => {
      const items = visibleTests.filter((t) => t.category === category);
      const rollup = componentRollup.find((c) => c.category === category);
      return { category, items, rollup };
    }).filter((g) => g.items.length > 0);
  }, [visibleTests, componentRollup]);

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
        </div>
      )}

      {/* Mode & Progress Strip */}
      <div className="card p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              className={mode === "auto" ? "btn-primary" : "btn-secondary"}
              onClick={() => setMode("auto")}
            >
              <Cpu size={14} /> Automated Ledger ({tests.length})
            </button>
            <button
              className={mode === "manual" ? "btn-primary" : "btn-secondary"}
              onClick={() => setMode("manual")}
            >
              <Wrench size={14} /> Physical Eye/Key Check (Optional)
            </button>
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

      {/* Hardware Component Fault Map */}
      {mode === "auto" && (
        <div className="card p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span
              className="text-xs font-semibold uppercase tracking-wider"
              style={{ color: "var(--text-secondary)" }}
            >
              Hardware & Software Component Health Map ({COMPONENT_GROUPS.length} Groups)
            </span>
            {selectedCategory && (
              <button
                className="btn-secondary py-0.5 px-2.5 text-xs"
                onClick={() => setSelectedCategory(null)}
              >
                Show All Components ({tests.length})
              </button>
            )}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
            {componentRollup.map((c) => {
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
                    background: active ? "rgba(37, 99, 235, 0.14)" : "var(--bg-primary)",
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
      {mode === "auto" ? (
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
                            <td className="py-3 px-3 align-top">
                              <StatusBadge status={t.status} />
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
                                      className="font-semibold"
                                      style={{ color: isFail ? "var(--red)" : "var(--yellow)" }}
                                    >
                                      In Simple Terms: {guide.meaning}
                                    </div>
                                    <div style={{ color: "var(--text-primary)" }}>
                                      <strong>What to do:</strong> {guide.action}
                                    </div>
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
      ) : (
        <div className="card p-6 space-y-5">
          <div
            className="p-3 rounded-lg text-xs"
            style={{
              background: "var(--bg-primary)",
              border: "1px solid var(--border)",
              color: "var(--text-secondary)",
            }}
          >
            <strong>Why these 7 optional visual tools exist:</strong> Controllers, speakers, mic, webcam frames, and refresh rates are already tested automatically in the <strong>Automated Ledger ({tests.length})</strong> tab. Use these optional tools only if you want to visually inspect LCD glass dead pixels, physical keycap feel, or hinge/port wobble by hand.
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
        </div>
      )}

      {showReport && (
        <ReportModal
          report={reportObj}
          onClose={() => setShowReport(false)}
          onToast={onToast}
        />
      )}
    </div>
  );
}
