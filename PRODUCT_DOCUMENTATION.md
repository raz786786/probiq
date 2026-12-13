# Probiq v2.0 — Know What's Inside (Product Architecture, Tests & Benchmarking Reference)

Probiq (Probe + IQ — formerly DekCheck / VitalEngine) is a cross-platform desktop hardware diagnostics, benchmarking, OS telemetry, and **56-Subsystem Automated Pre-Purchase & Pre-Repair Laptop Test Lab** (plus **8 Guided Physical Checks**) built with **Rust (Tauri v2)** and **React 19 + TypeScript + Tailwind CSS v4** for **Windows, Linux, and macOS**.

- **Zero Localhost Runtime Dependency:** Release builds (`cargo build --release`) compile with `custom-protocol` enabled in `src-tauri/Cargo.toml` and `frontendDist: "../dist"` in `src-tauri/tauri.conf.json`, embedding the entire compiled Vite UI directly inside the single standalone executable (`~6.17 MB` on Windows).
- **Silent Windows Subprocess Execution:** Every Windows OS query (`powershell`, system utilities) spawns with `.creation_flags(0x08000000)` (`CREATE_NO_WINDOW`) and `-WindowStyle Hidden` so no PowerShell console windows flash on screen.

---

## 1. Product Architecture & Data Flow

```mermaid
flowchart LR
  UI["React 19 UI (Tailwind CSS + Recharts)"]
  Probes["Browser Probes (WebGL2, WebAudio, rAF, MediaDevices)"]
  Store["localStorage (Last Lab Run & Benchmarks)"]
  IPC["Tauri v2 IPC Bridge (src/services/backend.ts -> commands.rs)"]
  RustCore["Native Rust Modules (hardware_tests, benchmarks, platform, diagnostics, utilities, network, ai, report)"]
  OS["Host OS / Hardware (sysinfo, starship-battery, rayon, Win32 CIM/PnP/EventLog, sysfs/journalctl, system_profiler/ioreg)"]
  Out["Exports (Printable HTML/PDF Certificate, JSON, AppData History)"]

  UI --> Probes
  UI <--> Store
  UI <--> IPC
  IPC <--> RustCore
  RustCore <--> OS
  RustCore --> Out
```

---

## 2. Repository & Product Structure

```text
Dekcheck HardwareDiagnostic Tool/
├── data/
│   └── reference_scores.json         # Embedded CPU/hardware benchmark reference scores
├── src/                              # React 19 + TypeScript Frontend
│   ├── App.tsx                       # App shell, sidebar navigation (8 tabs), Ctrl+K quick jump, theme/accent settings
│   ├── main.tsx                      # React entry point
│   ├── index.css                     # Tailwind CSS v4 & dark/light CSS variables
│   ├── vite-env.d.ts
│   ├── types/
│   │   └── hardware.ts               # Shared TypeScript interfaces matching Rust serde models
│   ├── data/
│   │   └── plainEnglishGuides.ts     # Non-technical "In Simple Terms", cost-ordered fixes & repair estimates (56 tests)
│   ├── services/
│   │   ├── backend.ts                # Typed Tauri invoke() IPC wrappers
│   │   └── autoMediaProbes.ts        # Automated WebGL, VRAM, rAF Hz, Webcam luma & Acoustic Loopback probes
│   └── components/
│       ├── Dashboard.tsx             # Live Overview: CPU/core load, RAM/Swap, GPUs, disks, thermals, battery, net
│       ├── LaptopTestLab.tsx         # 56-test Automated Hardware Lab, 11-Group Health Map, Price Deduction & History
│       ├── Benchmarks.tsx            # CPU, RAM, SSD & WebGL2 GPU benchmarks + Reference Compare + Combined 95°C Stress
│       ├── Diagnostics.tsx           # 0–100 Health Score (S–F), score deductions, issue cards & OS Event Logs
│       ├── Utilities.tsx             # OS-aware maintenance tools & guarded process viewer/killer
│       ├── NetworkSuite.tsx          # Live TCP ping graph, throughput speed test & concurrent port scanner
│       ├── AiAssistant.tsx           # Offline rule-based hardware advisor + HTTPS/localhost LLM integration
│       ├── Settings.tsx              # Theme (dark/light), accent color & live telemetry polling interval
│       ├── StatusBadge.tsx           # Consistent PASS / WARNING / FAIL / N/A / RUNNING badges
│       └── tests/                    # Modals & optional interactive visual/physical inspection checks
│           ├── ReportModal.tsx       # Component fault summary, Price Deduction, OEM Warranty links + JSON/CSV/HTML-PDF
│           ├── DisplayTest.tsx       # Fullscreen colors, 25/50/75% Grey & Magenta OLED burn-in/bleed check
│           ├── KeyboardTest.tsx      # Interactive key matrix with NKRO ghosting & <55ms key chatter check
│           ├── TouchpadTest.tsx      # Continuous pointer-trail dead-zone canvas, clicks, scroll & pinch zoom
│           ├── HingeBatteryCheck.tsx # Animated lid-cable flicker, 90° hinge play & swollen-battery STOP screen
│           ├── AudioTest.tsx         # Left/Right stereo speaker balance tone test
│           ├── MicrophoneTest.tsx    # 3-second microphone record & playback test
│           ├── WebcamTest.tsx        # Live camera video preview & mirror check
│           └── PortsTest.tsx         # Live AC charger & USB/audio hot-plug event monitor
├── src-tauri/                        # Rust Backend (Tauri v2)
│   ├── Cargo.toml                    # Stripped thin-LTO release profile, rlib-only crate, Tauri + sysinfo + rayon
│   ├── tauri.conf.json               # Window config, custom-protocol frontendDist, hardened CSP
│   └── src/
│       ├── main.rs                   # Binary entrypoint calling probiq_lib::run()
│       ├── lib.rs                    # Tauri builder, StressState management & invoke_handler registry
│       ├── commands.rs               # #[tauri::command] async/blocking IPC handlers (offloads heavy work to spawn_blocking)
│       ├── models.rs                 # Serde structs for telemetry, tests, benchmarks, diagnostics, reports & AI config
│       ├── hardware_tests.rs         # All 56 automated hardware & OS probes + unit tests
│       ├── benchmarks.rs             # Multi-core CPU, RAM, Storage I/O/IOPS benchmarks & CPU Stress engine
│       ├── platform.rs               # Cross-platform sysinfo, starship-battery, GPU/model detection & quick probes
│       ├── diagnostics.rs            # 0–100 system health scoring engine & OS event log collector
│       ├── report.rs                 # HTML/PDF certificate renderer (with Component Fault Map) & path-guarded file exporter
│       ├── utilities.rs              # Cross-platform utility launcher & protected process termination
│       ├── network.rs                # Safe host validator & live TCP ping probe
│       └── ai.rs                     # HTTPS-enforced AI endpoint validator, config persistence & offline advisor
├── DESIGN.md                         # UI/UX polish & anti-AI-slop architecture notes
├── SECURITY_AUDIT.md                 # Security hardening audit (CSP, path traversal, API key headers, PID/host guards)
├── README.md                         # Quickstart & build guide
├── package.json                      # Vite / TypeScript scripts & frontend deps
├── tsconfig.json
└── vite.config.ts
```

---

## 3. Core Product Features

| Navigation Tab | Shortcut | Purpose |
|---|---:|---|
| **Overview (`Dashboard`)** | `1` | Real-time CPU load (global + per-core), clock MHz, RAM & Swap usage, GPU(s), storage volumes, thermal sensors, battery health, and network RX/TX telemetry at configurable refresh intervals. |
| **Hardware Lab (56)** | `2` | 1-click automated pre-purchase & pre-repair laptop inspection organized into **11 Hardware & OS Component Groups**, with clickable Fault Map cards, **Buyer Verdict & Price-Deduction Sheet**, cost-ordered fix steps, **In Simple Terms** boxes, scan trend history, and persistent `localStorage` state across restarts until Reset/Re-run. |
| **Benchmarks & Stress** | `3` | Native Rust workloads for CPU, RAM, and SSD plus calibrated WebGL2 GPU shader benchmarking (`0–100,000` scale, Grade `S`–`F`, `iGPU` vs `dGPU` detection), Reference Hardware bar chart (`data/reference_scores.json`), **Combined CPU+GPU Power Stress** with **95°C automatic thermal shutoff**, local run history, and persistent last-run cards. |
| **Health & Logs** | `4` | Instant **0–100 System Health Score** (`S`–`F`) tracking deductions (high RAM/swap pressure, critical disk space, high battery wear, thermal alerts, elevated CPU load), commendations, actionable fix cards, and recent OS System Error/Warning event logs. |
| **OS Utilities** | `5` | One-click OS-filtered maintenance tools (temp cleanup audit, disk checks, network reset diagnostics, power/battery reports) and guarded process termination blocking PID `0`/`4`/self-PID. |
| **Network Suite** | `6` | Live TCP connect latency monitor & chart (validating host strings against injection characters), download throughput tester, and concurrent port scanner. |
| **AI Advisor** | `7` | Built-in offline diagnostic advisor plus optional Gemini/OpenAI-compatible cloud/local AI integration (enforcing HTTPS for remote endpoints and `x-goog-api-key` headers rather than URL query keys). |
| **Settings & Quick Jump** | `8` / `Ctrl+K` | Dark/Light theme switcher, accent color picker, polling interval selector, and `Ctrl+K` global command palette to jump to any tab immediately. |

---

## 4. All 56 Automated Tests & How They Work

Results from `src-tauri/src/hardware_tests.rs` (plus browser enrichments from `src/services/autoMediaProbes.ts` for GPU, VRAM, Display, Webcam, Speakers, and Mic) are grouped into **11 canonical hardware & software component groups**. Any `fail` or `warning` automatically displays a plain-English **In Simple Terms** explanation (`meaning` + `action`) from `src/data/plainEnglishGuides.ts`.

### Group 1 — CPU & Processor (3 Tests)
| Test ID | Name | How It Works Under the Hood |
|---|---|---|
| `cpu` | **CPU & Multi-Core Compute** | Samples logical/physical core counts and frequency via `sysinfo`, then spawns all threads using `rayon::into_par_iter()` for a **900 ms parallel bitwise compute loop** calculating M ops/sec across every thread. |
| `cpu_simd_fpu` | **CPU Floating-Point & SIMD Integrity** | Detects runtime ISA extensions (`AVX2`, `FMA`, `SSE4.2` on x86_64; `NEON` on ARM64) and runs **250,000 double-precision trigonometric identity checks** (`sin²(x) + cos²(x) == 1.0`) verifying zero IEEE-754 drift (`< 1e-9`) and MFLOPS rate. |
| `bd_prochot_clock` | **BD PROCHOT & 0.4/0.8 GHz Clock Lock** | Applies a brief **350 ms parallel CPU load** while sampling real processor frequency telemetry (`Win32_Processor` / `sysinfo` / `/proc/cpuinfo` / `sysctl`) to detect defective motherboard EC/charger `BD PROCHOT` signals clamping CPU clocks below **850 MHz** under load. |

### Group 2 — Memory (RAM) (4 Tests)
| Test ID | Name | How It Works Under the Hood |
|---|---|---|
| `ram` | **RAM Integrity & Bandwidth** | Allocates a **32 MB aligned `Vec<u64>`** buffer in Rust, writes deterministic bit-patterns across every 64-bit word, verifies every value back (0 errors required), and measures Sequential Write + Read `GB/s`. |
| `ram_topology` | **RAM Slots, Speed & Channels** | Queries physical memory modules (`Win32_PhysicalMemory` / `dmidecode` / `system_profiler SPMemoryDataType`) to count populated DIMM/SODIMM slots, rated MHz, DDR type, and **Single-Channel vs Dual-Channel** operation. |
| `upgradeability` | **RAM Expandability & Soldered Trap** | Checks `Win32_PhysicalMemoryArray.MemoryDevices` total slot count vs occupied sticks to catch laptops with **≤ 8 GB soldered RAM and 0 free upgrade slots**. |
| `ram_leak_commit` | **RAM Commit Pressure & Memory Leak Audit** | Calls `sysinfo::System::refresh_memory()` and `refresh_processes(ProcessesToUpdate::All, true)` to measure physical RAM %, pagefile/swap saturation %, and lists the **top 3 RSS memory-consuming processes** to catch active memory leaks or OOM thrashing. |

### Group 3 — Storage (SSD / HDD) (5 Tests)
| Test ID | Name | How It Works Under the Hood |
|---|---|---|
| `storage` | **Storage Speed & Integrity** | Runs `run_storage_quick_probe()`: writes a **16 MB** pseudo-random file to OS temp directory, calls `f.sync_all()` to force physical disk flush (bypassing OS RAM cache), reads it back byte-for-byte for integrity, deletes the temp file, and flags low disk space mounts (`>= 90%`). |
| `ssd_sustained_throttle` | **Sustained SSD Write & SLC Cache Check** | Writes **two consecutive 24 MB blocks (48 MB total)** with `sync_all()` (`Pass 1 MB/s` vs `Pass 2 MB/s`). A severe write-speed drop (`Pass 2` collapse) flags DRAM-less QLC SLC-cache exhaustion or SSD thermal throttling. |
| `ssd_wear_smart` | **SSD Wear, Hours & SMART Counters** | Queries physical storage health counters (`Get-PhysicalDisk` + `Get-StorageReliabilityCounter` / `smartctl` / `diskutil`) for `Wear %`, `Temperature °C`, `PowerOnHours`, and `Read/WriteErrorsUncorrected`. |
| `nvme_pcie_bus` | **NVMe/PCIe Bus & Storage I/O Resets** | Enumerates bus types (`NVMe`, `SATA`, spinning `HDD` red flag on modern laptops) and scans the last 30 days of OS kernel logs for **storage bus timeout/reset events (Event ID 129 / 153 on Windows)** or kernel I/O errors. |
| `ntfs_fs_health` | **NTFS File System & Dirty Volume Check** | Audits Windows 30-day **NTFS Event ID 55 / 98** filesystem corruption logs plus `fsutil dirty query C:` (or Linux root mount `ro`/ext4 errors & macOS APFS volume state). |
| `ssd_tbw_endurance` | **SSD Endurance (Wear %) & SMART Swap Check** | Queries NVMe/SSD `Wear %`, `PowerOnHours`, and media error counters, cross-checking SSD hours against battery cycles to catch reset/swapped drives. |

### Group 4 — Graphics (GPU) (3 Tests)
| Test ID | Name | How It Works Under the Hood |
|---|---|---|
| `gpu` | **GPU & WebGL Acceleration** | Combines OS GPU enumeration (`detect_gpus`) with `runAutoWebGlProbe()`, creating a `256×256` WebGL2/WebGL context, extracting `UNMASKED_RENDERER_WEBGL`, and timing 12 synced `gl.finish()` render clears. |
| `gpu_basic_driver` | **GPU Driver Binding & SUBSYS Check** | Inspects Windows `Win32_VideoController` PnP IDs and driver names to catch **Microsoft Basic Display Adapter** (broken/missing driver) or `SUBSYS_00000000` (a classic symptom of a dead/corrupted VBIOS on a discrete GPU), plus Linux `lspci` / macOS `SPDisplaysDataType`. |
| `gpu_vram_stress` | **GPU Driver Reset (TDR) & VRAM Check** | Backend scans 30 days of **Event ID 4101 (`Display driver stopped responding` / TDR)**; frontend `runAutoVramTextureProbe()` allocates a **`1024×1024` RGBA texture across 4 passes (16 MB)** in WebGL, flushes via `gl.finish()`, and verifies pixel readback (`gl.readPixels`) with `gl.getError() === 0`. |

### Group 5 — Power & Battery (6 Tests)
| Test ID | Name | How It Works Under the Hood |
|---|---|---|
| `battery` | **Battery & Power Controller** | Uses `starship-battery` + Windows battery registry/WMI to compute `Health % = (FullChargeCapacity / DesignCapacity) × 100` (`>=80%` pass, `70–79.9%` warn, `<70%` fail), `Wear %`, charge %, and AC presence. |
| `usbc_pd_wattage` | **USB-C PD & Charger Wattage Delivery** | Reads live AC charge wattage (`W`) and voltage to flag slow `<12W` charging under 80% battery (noting true cable eMarker proof needs an inline hardware meter). |
| `battery_voltage_drop` | **Battery Voltage Sag & Gauge Drift** | Measures voltage sag & sudden `%` drift across a 300 ms multi-core burst to expose failing cells or uncalibrated fuel gauges. |
| `battery_stability` | **Battery Cell & Cycle Stability** | Inspects battery `cycle_count`, cell temperature (`°C`), and pack voltage (`V`) to flag aged or degraded lithium cells. |
| `power_charger` | **AC Charger & Power Delivery** | Reads live AC plugged status, charge/discharge wattage (`energy_rate_w`), and charging rail voltage to confirm adapter power delivery. |
| `plugged_load_drain` | **Plugged-In Load & Charger Hold Check** | While plugged into AC (`ac_plugged`), applies a **180 ms multi-core CPU compute load** and re-samples `collect_battery_health()`. Flags `FAIL` if the battery actively **discharges (`> 2W`) while plugged in** (catching fake/under-wattage bricks or faulty DC jacks). |
| `idle_power_drain` | **Idle Power Draw & Wake Blockers** | Measures 120 ms idle CPU load alongside battery discharge wattage (`energy_rate_w`), flagging high battery drain (`>= 28W` when CPU `< 30%`) caused by an awake discrete GPU or broken CPU C-state sleep blockers. |
| `sleep_standby` | **Sleep & Modern Standby Drain** | Runs `powercfg /a` (Windows) / `cat /sys/power/mem_sleep` (Linux) / `pmset -g` (macOS) to detect **S0 Low Power Idle (Network Connected)** Modern Standby configurations notorious for draining laptops inside bags. |

### Group 6 — Thermals & Cooling (3 Tests)
| Test ID | Name | How It Works Under the Hood |
|---|---|---|
| `thermal` | **Thermal & Cooling Headroom** | Calls `run_thermal_burst_probe()`: records baseline sensor temps (`sysinfo::Components`), runs a multi-core compute burst, and re-reads post-burst peak temperature °C. |
| `thermal_throttle` | **Sustained Thermal Throttle Check** | Runs a **1.5-second multi-core thermal soak**, comparing early vs late throughput drops (`> 22%` drop or sustained `>= 93°C`) to expose dried thermal paste or dust-clogged heatsinks. |
| `sensor_sanity` | **Motherboard Thermal Sensor Sanity** | Iterates all thermal zones (`sysinfo::Components` + ACPI/WMI) to catch broken or shorted thermistors reporting impossible values (`<= 0°C` or `>= 125°C` like stuck `127°C` readings). |
| `fan_rpm_ramp` | **Fan RPM & Cooling Ramp** | Polls fan tachometer (`Win32_Fan` / `hwmon`), degrading gracefully to `N/A` if OEM firmware hides RPM sensors and flagging `FAIL` if exposed sensors read `0 RPM` at `>=70°C`. |

### Group 7 — Network & Wireless (4 Tests)
| Test ID | Name | How It Works Under the Hood |
|---|---|---|
| `wifi_net` | **Wi-Fi, Ethernet & Internet** | Enumerates active network adapters (`sysinfo::Networks`), verifies Wi-Fi interface presence, and measures live TCP connect latency (`1.1.1.1:443` / `8.8.8.8:53`). |
| `wifi_stability` | **Wi-Fi Chipset, Jitter & Drop History** | Identifies wireless chipset vendor (flagging unstable/buggy chips or missing link), runs a **5-sample TCP latency jitter & packet loss burst**, and audits 7-day Windows `WLAN-AutoConfig` disconnect/drop events. |
| `bluetooth` | **Bluetooth Controller** | Probes Windows PnP `Class Bluetooth` (`Status == OK`), `/sys/class/bluetooth` (Linux), or `SPBluetoothDataType` (macOS) to verify radio presence and clean driver binding. |
| `dns_proxy_hijack` | **DNS Resolution, Proxy & HOSTS Hijack Check** | Checks live system DNS lookup latency (`cloudflare.com:443` / `example.com:80`), parses `C:\Windows\System32\drivers\etc\hosts` (or `/etc/hosts`) for non-localhost redirects, and inspects Windows `Internet Settings` (`ProxyEnable`, `ProxyServer`, `AutoConfigURL`) or Unix `HTTP_PROXY`/`HTTPS_PROXY` env vars. |
| `wifi_capabilities` | **Wi-Fi Standard (5/6/6E/7) & Link Rate** | Queries `netsh wlan show interfaces` (`iw`/`SPAirPortDataType`) to report negotiated `802.11be`/`ax`/`ac`/`n`, band, channel, and Mbps link rate. |

### Group 8 — Display, Audio & Camera (4 Tests)
| Test ID | Name | How It Works Under the Hood |
|---|---|---|
| `display` | **Display Panel & Real Refresh Rate** | Checks OS `Monitor` PnP devices + `runAutoDisplayRefreshProbe()`, measuring **36 `requestAnimationFrame` timestamps** (snapped cleanly to standard `60/75/90/120/144/165/240/300/360 Hz`), CSS resolution, DPR scaling, P3 wide color gamut, and HDR support. |
| `audio_out` | **Speakers & Acoustic Output** | Queries OS `AudioEndpoint`/`Win32_SoundDevice` (ALSA/CoreAudio on Linux/macOS) + shares `runAutoAcousticLoopbackProbe()` (`AudioContext` + `AnalyserNode` FFT comparing ambient noise vs a **0.45s 1200 Hz sine chirp**, verifying `>= +5.0 dB SNR`). |
| `microphone` | **Microphone & Acoustic Loopback** | Probes capture audio endpoints + `getUserMedia({ audio: { echoCancellation: false } })` FFT loopback response to confirm live microphone signal pickup. |
| `webcam` | **Webcam Live Frame & Variance** | Enumerates camera PnP/video nodes + `runAutoWebcamFrameProbe()`: opens a live `640×480` stream, captures a canvas frame, and computes pixel **luminance mean & variance** (`meanLuma < 2.5 && variance < 4.0` triggers a closed privacy-shutter warning). |

### Group 9 — Input & External Ports (4 Tests)
| Test ID | Name | How It Works Under the Hood |
|---|---|---|
| `keyboard` | **Keyboard Controller & HID** | Queries `Win32_Keyboard` (Windows), `/proc/bus/input/devices` (Linux), or `IOHIDKeyboard` (macOS) to confirm HID controller status `OK`. |
| `touchpad` | **Touchpad & Pointing Device** | Queries `Win32_PointingDevice` (Windows), `/proc/bus/input/devices` (Linux), or `AppleMultitouchDevice` (macOS). |
| `usb_ports` | **USB Controllers & Ports** | Checks all present `Get-PnpDevice -Class USB` host controllers & root hubs for non-OK states (`lsusb` / `SPUSBDataType`). |
| `thunderbolt_usbc` | **USB-C PD & Thunderbolt Controller** | Inspects `Thunderbolt|USB4|UCM|Type-C|USB Connector` PnP controllers (`/sys/class/typec` / `SPThunderboltDataType`) for ConfigManager error codes (`N/A` if laptop lacks UCM/TB4 hardware). |

### Group 10 — Motherboard & Firmware (6 Tests)
| Test ID | Name | How It Works Under the Hood |
|---|---|---|
| `firmware` | **Motherboard, BIOS & TPM** | Reads baseboard manufacturer/product, BIOS version, and **TPM 2.0 `TpmReady` state** (`Get-Tpm` / `/dev/tpmrm0` / T2-Apple Silicon). |
| `acpi_ec_errors` | **ACPI & Embedded Controller (EC) Audit** | Scans 30-day Windows `System` event logs for **ACPI / Embedded Controller timeout errors** (often responsible for phantom battery, fan, and sleep bugs). |
| `bios_age_virt` | **BIOS Age, Serial & Virtualization** | Inspects `Win32_BIOS` release year, virtualization enabled state (`VT-x` / `AMD-V`), and flags **blank/`To be filled by O.E.M.` serial numbers** (red flag for unofficial motherboard swaps). |
| `rtc_cmos` | **RTC / CMOS Clock & Timer Sanity** | Verifies valid system year (`>= 2024` via `chrono::Utc::now()`) and monotonic clock progression to detect dead coin-cell CMOS/RTC batteries. |
| `whea_bsod` | **WHEA Hardware Errors & BSODs** | Counts 30-day Windows **WHEA-Logger** hardware faults, **BugCheck (BSOD)** events, **Kernel-Power ID 41** unexpected power drops, and `C:\Windows\Minidump` files (`journalctl -k` MCE / macOS `.panic` logs). |
| `device_errors` | **Device Manager & PCIe Bus Sweep** | Sweeps every present Windows PnP device for `Status != 'OK'` or `ConfigManagerErrorCode != 0` — immediately catching dead dGPUs or Wi-Fi cards throwing **Code 10 / Code 43**. |
| `bios_firmware_audit` | **BIOS/EC Version & Computrace Audit** | Audits BIOS vendor/version/release age, EC version, and active Computrace/Absolute tracking agents (read-only). |

### Group 11 — OS, Security & Software (8 Tests)
| Test ID | Name | How It Works Under the Hood |
|---|---|---|
| `dpc_latency` | **Scheduler / DPC Latency & Audio Jitter** | Runs **80 precision 2 ms scheduler sleep samples**, sorting median, 95th percentile (`P95`), and peak overshoot spikes (`>= 65 ms` fail, `>= 35 ms` warning) to catch driver DPC stalls. |
| `biometrics` | **Fingerprint & Biometrics Sensor** | Probes `Class Biometric` (Windows), fingerprint `lsusb` vendors (Linux), or `TouchID`/`AppleBiometric` (`ioreg` on macOS). |
| `bitlocker_mdm` | **MDM Corporate Lock & Encryption** | Runs `dsregcmd /status` + `Win32_ComputerSystem.PartOfDomain` + `manage-bde` / FileVault / LUKS checks so buyers don't purchase an **Autopilot/Intune/Domain-locked** corporate laptop. |
| `secure_boot` | **UEFI Secure Boot & OS Mode** | Calls `Confirm-SecureBootUEFI` (or `mokutil --sb-state` / `csrutil status`) and checks OS edition. |
| `os_activation` | **OS License & KMS Scam Check** | Inspects `SoftwareLicensingProduct` status and `LicenseFamily`/`Description` to verify **genuine OEM/Retail activation** vs illegal/expiring **KMS volume cracks**. |
| `boot_security_tamper` | **OS Security & TestSigning Tamper Check** | Audits Windows Defender `RealTimeProtectionEnabled`, `bcdedit` `testsigning` unsigned kernel mode, and custom `hosts` tampering (`AppArmor`/SELinux/`Gatekeeper` on Linux/macOS). |
| `os_core_services` | **OS Update Stack, Firewall & Core Services** | Verifies `EventLog`, `PlugPlay`, `mpssvc` (Firewall), `wuauserv` (Windows Update), `WinDefend`, active Firewall profiles, and `RebootRequired` registry flags (or `systemctl --failed` / `socketfilterfw`). |
| `os_app_crashes` | **14-Day App Crashes, Hangs & GPU TDR Log** | Counts 14-day **Application Error (ID 1000)**, **Application Hang (ID 1002)**, and **Display TDR reset (ID 4101)** events (`coredumpctl`/`/var/crash` on Linux, `DiagnosticReports` on macOS). |

### Optional Physical Eye/Key Verification Checks (8 Tools)
Available in the **Physical Eye/Key Check** sub-tab (`src/components/tests/`) and merged into exported reports:
1. `DisplayTest.tsx` — Fullscreen solid colors (`Red`, `Green`, `Blue`, `White`, `Black`), `25/50/75% Gray`, `Magenta` OLED burn-in & backlight bleed/IPS glow guide.
2. `KeyboardTest.tsx` — Interactive visual key matrix with live `Max NKRO` simultaneous count, `WASD + Shift + Space` combo check & `<55ms` key chatter detection.
3. `TouchpadTest.tsx` — Continuous pointer-trail dead-zone canvas, corner clicks, two-finger scroll & pinch-to-zoom verification.
4. `HingeBatteryCheck.tsx` — Animated lid-cable (eDP) tilt flicker bar, 90° hinge play guide & swollen battery / liquid / smoke physical STOP check.
5. `AudioTest.tsx` — Left (`L`) / Right (`R`) / Stereo channel WebAudio speaker separation check.
6. `MicrophoneTest.tsx` — 3-second mic capture and instant audio playback.
7. `WebcamTest.tsx` — Live mirrored camera feed inspection.
8. `PortsTest.tsx` — Real-time polling monitor displaying AC plug/unplug and USB/audio hot-plug events.

---

## 5. Benchmarking & Stress Suite — Formulas & Internals

All benchmarks normalize performance onto a **0 – 100,000** point scale, assigning a **Grade** and hardware **Tier**:

- **Grades (`grade_from_score`):** `S` (`85,000+`), `A` (`70,000–84,999`), `B` (`55,000–69,999`), `C` (`40,000–54,999`), `D` (`25,000–39,999`), `F` (`< 25,000`).
- **Tiers (`tier_from_score`):** `Flagship` (`75,000+`), `High` (`55,000–74,999`), `Mid` (`30,000–54,999`), `Entry` (`15,000–29,999`), `Legacy` (`< 15,000`).

### 5.1 CPU Benchmark (`benchmarks::run_cpu_benchmark`)
1. **Single-Core Integer & Primes (35% weight):** Sieve of Eratosthenes up to `2,500,000` followed by `8,000,000` 64-bit LCG integer multiply-shift iterations (`sc_norm = (sc_ops_m / 450.0) * 75,000`).
2. **Multi-Core Mandelbrot (45% weight):** Spawns all logical CPU threads via `rayon::into_par_iter()`, evaluating `420×420` complex Mandelbrot grid (`max 80 iters`) per thread (`mc_norm = (mc_m_iters / 1,200.0) * 80,000`).
3. **SHA-256 Cryptographic Hashing (20% weight):** Hashes `64 × 1 MB` buffers (`64 MB` total) using `sha2::Sha256` (`sha_norm = (sha_mb_s / 2,200.0) * 75,000`).
- **Final Score:** `(sc_norm * 0.35 + mc_norm * 0.45 + sha_norm * 0.20).clamp(1000, 100_000)`

### 5.2 RAM Benchmark (`benchmarks::run_ram_benchmark`)
Allocates two **`64 MB` (`u64`)** buffers:
1. **Sequential Throughput (70% weight):** Measures Sequential Write (`GB/s`), Sequential Copy (`copy_from_slice` `GB/s`), and unrolled 8-word Sequential Read (`GB/s`); `bw_score = ((read_gbs + write_gbs) / 2.0 / 65.0) * 75,000`.
2. **Random Strided Latency (30% weight):** Runs `250,000` pseudo-random LCG memory jumps across the `64 MB` array to defeat CPU prefetchers and measure average access latency in nanoseconds (`lat_score = (85.0 / latency_ns.max(10.0)) * 55,000`).

### 5.3 Storage Benchmark (`benchmarks::run_storage_benchmark`)
Creates a temporary **`64 MB`** file in `std::env::temp_dir()` (always deleted in cleanup):
1. **Sequential Throughput (65% weight):** Measures `sync_all()` flushed **`64 MB` Write (`MB/s`)** and **`64 MB` Read (`MB/s`)**; `seq_score = ((write_mbs + read_mbs) / 2.0 / 4500.0) * 75,000`.
2. **Random 4K Read IOPS (35% weight):** Performs **`600` 4 KB aligned random `seek` + `read` operations** across the `64 MB` file; `iops_score = (iops / 80,000.0) * 75,000`.

### 5.4 GPU Shader Benchmark (`Benchmarks.tsx -> runGpuWebBenchmark`)
- Requests a **`1024×1024` WebGL2/WebGL context** with `{ powerPreference: "high-performance" }` (falling back to 2D Canvas only if WebGL is unavailable).
- Queries `WEBGL_debug_renderer_info` (`UNMASKED_RENDERER_WEBGL`) to classify and display whether the score came from a **`Dedicated GPU (dGPU)`** (NVIDIA RTX/GTX/GeForce/Quadro, Radeon RX, Intel Arc) or **`Integrated GPU (iGPU)`** (Intel UHD/Iris, Radeon Graphics/Vega, Apple). *(On Windows hybrid laptops, WebView2 honors Windows Display Graphics Settings if assigned to Power Saving/iGPU).*
- Executes a **96-iteration trig fragment shader** loop per frame (`gl.finish()` synced) for `1,100 ms`.
- **Calibrated Score:** `Math.min(100000, Math.max(4000, Math.round((fps / 120) * 75000)))`.

### 5.5 Multi-Core CPU Stress Test (`benchmarks::start_cpu_stress`)
- Runs a configurable **5 – 300 second** non-blocking background stress loop across `rayon::current_num_threads().max(2)` threads performing continuous 64-bit integer arithmetic (`100,000` ops per check).
- The frontend polls `is_stress_running` + `get_live_telemetry` every **1 second** to plot a live CPU Load (`%`) and Thermal (`°C`) AreaChart until completion or manual stop.

---

## 6. Build, Size Optimization & Persistence

- **Standalone Binary Optimization (`src-tauri/Cargo.toml`):**
  - `[lib] crate-type = ["rlib"]` drops unused mobile `.lib`/`.dll` build outputs.
  - `[profile.release]` uses `opt-level = "s"`, `lto = "thin"`, `codegen-units = 1`, `panic = "abort"`, and `strip = true`, shrinking `probiq.exe` to **~6.2 MB**.
  - `[profile.dev]` sets `debug = "line-tables-only"`, `incremental = false`, and disables debuginfo for `[profile.dev.package."*"]` to keep dev/test caches compact.
- **State & Report Persistence:**
  - **UI Last-Run & Trend Cache:** `localStorage` keys `probiq_last_hardware_lab_v1`, `probiq_lab_history_v1`, and `probiq_last_benchmarks_v1`.
  - **Benchmark History & AI Config:** Stored in `%APPDATA%\Probiq\` (`probiq_benchmarks.json` up to 100 runs, and `probiq_ai_settings.json`).
  - **Certificates:** Exported as self-contained `.html` (with **Hardware Component Fault Map**, component-grouped rows, **In Simple Terms** callout boxes, and Print-to-PDF styling), `.csv`, or `.json` via `report::export_report` (with path-traversal & extension allowlist validation).

### Build & Test Commands
```powershell
# 1. Install frontend packages
npm install

# 2. Compile frontend bundle into dist/ (embedded into Release EXE)
npm run build

# 3. Run Rust unit tests (17 tests)
cd src-tauri
cargo test

# 4. Build standalone Release EXE (zero localhost)
cargo build --release
# Output: src-tauri/target/release/probiq.exe
```
