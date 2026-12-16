# Probiq v2.3.0 — Know What's Inside (Product Structure & Working Reference)

**Probiq** (*Probe + IQ*, formerly DekCheck / VitalEngine) is a cross-platform desktop hardware diagnostics, benchmarking, OS telemetry, and **71-Subsystem Automated Pre-Purchase & Pre-Repair Laptop Test Lab** (plus **12 Guided Physical Checks**) built with **Rust (Tauri v2)** and **React 19 + TypeScript + Tailwind CSS v4** for **Windows, Linux, and macOS**.

- **Zero Localhost Runtime Dependency:** Release builds (`cargo build --release`) embed the compiled Vite frontend (`dist/`) directly inside the standalone desktop binary via Tauri v2 (`custom-protocol`).
- **Silent Windows Subprocess Execution:** Windows OS/WMI/PowerShell probes run with hidden window flags (`CREATE_NO_WINDOW`) in `src-tauri/src/platform.rs` so no console windows pop up during scans.
- **Persistent Last-Run State & Theme:** The last Hardware Lab run, Benchmark run, wipe checklist, warranty API keys, and Dark/Light theme preference (`probiq_theme`) persist locally on the user's device.

---

## 1. High-Level Architecture & Data Flow

```mermaid
flowchart LR
  UI["React 19 UI (5-Menu Shell + Dark/Light Theme)"]
  Probes["Browser Probes (WebGL2/VRAM, WebAudio, rAF, MediaDevices)"]
  Price["Price Finder (src/services/priceFinder.ts -> Live Marketplace URLs)"]
  Store["localStorage (probiq_theme, last run, wipe checklist, warranty keys)"]
  IPC["Tauri v2 IPC Bridge (src/services/backend.ts -> commands.rs)"]
  RustCore["Native Rust Modules (hardware_tests, benchmarks, platform, diagnostics, utilities, network, ai, report)"]
  OS["Host OS / Hardware (sysinfo, starship-battery, rayon, Win32 CIM/EventLog, sysfs, system_profiler)"]
  Out["Exports (HTML Certificate, JSON, CSV, AppData History)"]

  UI --> Probes
  UI --> Price
  UI <--> Store
  UI <--> IPC
  IPC <--> RustCore
  RustCore <--> OS
  RustCore --> Out
```

---

## 2. Project Structure (`v2.3.0`)

```text
Dekcheck HardwareDiagnostic Tool/
├── package.json                          # Frontend scripts & dependencies
├── tsconfig.json / vite.config.ts        # TypeScript & Vite build config
├── DESIGN.md / SECURITY_AUDIT.md         # Design & security documentation
├── PRODUCT_DOCUMENTATION.md              # This file
├── tests/
│   └── probiq.test.ts                    # Frontend unit test suite (9 passing tests)
├── src/                                  # React 19 + TypeScript Frontend
│   ├── App.tsx                           # 5-menu shell, Dark/Light theme toggle, Ctrl+K Quick Jump
│   ├── index.css                         # Dark black (#050607) & Light white (#ffffff) CSS tokens
│   ├── main.tsx                          # React entry point
│   ├── types/hardware.ts                 # Shared TypeScript interfaces for IPC & UI
│   ├── components/
│   │   ├── HomeHub.tsx                   # "Home" menu: detected laptop specs + live telemetry toggle
│   │   ├── Dashboard.tsx                 # Live CPU/RAM charts, storage, battery & thermal overview
│   │   ├── LaptopTestLab.tsx             # "Check" -> 71 automated tests, 12 guided checks, Shop Mode
│   │   ├── Benchmarks.tsx                # "Check" -> CPU/RAM/Storage/GPU stress + 95°C watchdog
│   │   ├── Diagnostics.tsx               # "Check" -> Health score, event logs & deductions
│   │   ├── Utilities.tsx                 # "Check" -> OS-filtered maintenance & cleanup tools
│   │   ├── NetworkSuite.tsx              # "Check" -> Speed, ping, DNS & port diagnostics
│   │   ├── AiAssistant.tsx               # "Check" -> Offline/local diagnostic advisor
│   │   ├── BuyerHub.tsx                  # "Buyer" menu: Price Finder + embedded BuyerToolkit
│   │   ├── BuyerToolkit.tsx              # Listing verifier, counterfeit SSD check, wipe & ownership audit
│   │   ├── CompareHub.tsx                # "Compare" menu: 12 curated model baselines & JSON copy
│   │   ├── ShopHub.tsx                   # "Shop" menu: Live Warranty Lookup + Shop Mode + Settings
│   │   ├── Settings.tsx                  # Theme, accent color, polling interval, Dell/HP warranty keys
│   │   ├── StatusBadge.tsx               # Pass / Warning / Fail / N/A badge
│   │   └── tests/                        # 12 guided physical checks + export modal
│   │       ├── AudioTest.tsx             # Speaker frequency sweep (20 Hz–20 kHz)
│   │       ├── BiometricsSensorsTest.tsx # Fingerprint / IR / ambient & motion sensors
│   │       ├── DisplayTest.tsx           # 5% grey OLED uniformity, 3x3 grid, dead pixels
│   │       ├── FanNoiseTest.tsx          # Side-by-side battery vs PD charger acoustic capture
│   │       ├── HingeBatteryCheck.tsx     # Hinge stability & battery swell physical check
│   │       ├── KeyboardTest.tsx          # Full key matrix & ghosting verification
│   │       ├── LiquidDamageCheck.tsx     # Guided spill/corrosion inspection checklist
│   │       ├── MicrophoneTest.tsx        # Mic recording & loopback clarity test
│   │       ├── PortsTest.tsx             # Port-by-port physical & USB speed check
│   │       ├── TouchpadTest.tsx          # Tracking, tap, multi-touch & click zones
│   │       ├── TouchscreenTest.tsx       # Touchscreen & stylus dead-zone grid test
│   │       ├── WebcamTest.tsx            # Live camera feed & resolution verification
│   │       └── ReportModal.tsx           # Printable HTML / JSON / CSV report modal
│   ├── services/
│   │   ├── backend.ts                    # Tauri IPC wrapper (with browser preview fallback)
│   │   ├── autoMediaProbes.ts            # Automated WebGL2/VRAM, display, mic & webcam probes
│   │   ├── priceFinder.ts                # Query builder & live marketplace link generator
│   │   └── warrantyApi.ts                # Dell live, HP code-complete (not proven live), Lenovo link-only
│   ├── data/
│   │   ├── modelBaselines.ts             # 12 curated laptop baselines & known buyer traps
│   │   ├── oemDiagnostics.ts             # OEM pre-boot diagnostics & support portal map
│   │   └── plainEnglishGuides.ts         # Plain-English explanations & USD/PKR repair cost ranges
│   └── utils/
│       └── diagnosticsLogic.ts           # VRAM zone math, fan acoustic & speaker distortion classifiers
└── src-tauri/src/                        # Native Rust Backend (Tauri v2)
    ├── main.rs / lib.rs                  # Tauri bootstrap & IPC command registration
    ├── commands.rs                       # IPC command handlers exposed to frontend
    ├── models.rs                         # Rust structs serialized across IPC
    ├── platform.rs                       # OS-neutral helpers & silent Windows subprocess execution
    ├── hardware_tests.rs                 # 71 automated hardware/firmware/security tests + Rust tests
    ├── benchmarks.rs                     # Multi/single-core, RAM, storage & GPU stress + 95°C watchdog
    ├── diagnostics.rs                    # System health scoring & event log inspection
    ├── network.rs                        # Host-validated network probes
    ├── utilities.rs                      # Cross-platform maintenance utilities
    ├── report.rs                         # JSON / HTML / CSV exports & path-traversal checks
    └── ai.rs                             # Local/offline diagnostic report generator
```

---

## 3. How the App Works (5-Menu Workflow)

### Navigation & Themes (`src/App.tsx`, `src/index.css`)
Probiq groups every diagnostic, buyer, and shop tool under **5 plain-English menus**:

| Menu | Subtitle | What It Contains |
| :--- | :--- | :--- |
| **Home** | `Start here` | Detected hardware summary (`HomeHub.tsx`) + `Live telemetry` view (`Dashboard.tsx`) |
| **Check** | `71 tests · 12 guided` | `71 Tests & 12 Guided` (`LaptopTestLab.tsx`), `Benchmarks & Stress`, `Health & Logs`, `OS Utilities`, `Network Suite`, `AI Advisor` |
| **Buyer** | `Verify + find prices` | Live marketplace `Price Finder` (`BuyerHub.tsx`) + seller listing verifier, counterfeit SSD & ownership audit (`BuyerToolkit.tsx`) |
| **Compare** | `Model baselines` | 12 curated model reference baselines, expected score/thermal/battery ranges & local JSON copy (`CompareHub.tsx`) |
| **Shop** | `Warranty + settings` | Live Warranty Lookup, Shop Mode jump (`ShopHub.tsx`), theme/accent/polling & API key settings (`Settings.tsx`) |

- **Dark black & Light white themes:** Defaults to Dark black (`#050607` / `#121518` with `#19d67c` Probiq Green). Switching to Light white (`#ffffff` / `#f4f6f5`) updates CSS variables immediately and persists via `localStorage` (`probiq_theme`).
- **Quick Jump (`Ctrl+K`):** Opens the command palette to jump straight to any menu or `Check` sub-tool.

---

### Menu Details

#### 1. Home (`HomeHub.tsx` + `Dashboard.tsx`)
- Calls `getSystemOverview` and `collectSystemIdentity` over Tauri IPC to display CPU, RAM, total storage, GPUs, OS version, and BIOS serial number.
- Provides 4 direct-action cards (**Check this laptop**, **Buying a used laptop?**, **Compare models**, **Shop & settings**) and a **Live telemetry** toggle for real-time CPU/RAM charts and thermal sensors.

#### 2. Check (`LaptopTestLab.tsx` + Rust modules)
- **71 Automated Tests (`src-tauri/src/hardware_tests.rs`):** Audits CPU, RAM, SMART/TBW endurance, SLC sustained-write cliff, counterfeit SSD bus/size mismatch, battery health & 10-second voltage sag, USB-C PD wattage, Wi-Fi 7/6E bands, Thunderbolt/USB4, BIOS/Computrace, and TPM attestation (3-state PCR7 `Bound` / `Not Bound` / `Unknown (N/A)`, Secure Boot, VBS, HVCI, Kernel DMA, and inferred Device Health Attestation).
- **Plain-English Explanations & Repair Estimates (`src/data/plainEnglishGuides.ts`):** Every warning or failure shows what it means in plain English and an estimated repair cost range in **USD** or **PKR**.
- **12 Guided Physical Checks (`src/components/tests/`):** Interactive display uniformity (5% grey + 3×3 grid), keyboard matrix, touchpad, touchscreen/stylus, speaker sweep (20 Hz–20 kHz), microphone loopback, webcam, per-port USB speed, fan noise (battery vs PD charger side by side), hinge & battery, liquid damage, and biometrics.
- **Benchmarks & Stress (`src-tauri/src/benchmarks.rs`):** Multi-core, single-core, RAM, storage, and GPU stress tests protected by a Rust background thermal watchdog that auto-stops at 95°C (CPU or GPU).

#### 3. Buyer (`BuyerHub.tsx` + `src/services/priceFinder.ts` + `BuyerToolkit.tsx`)
- **Price Finder:** Prefills Model, CPU, GPU, and RAM from detected hardware (all editable), lets you choose a country (`Pakistan`, `US`, `UK`, `UAE`, `India`, `Canada`, `Germany`) and match mode (`Same CPU + GPU`, `Same model name`, or `Same CPU only`), and opens real marketplace search links (Daraz / OLX / Google for Pakistan; eBay sold listings & Google Shopping elsewhere) with no invented prices. Refuses to guess a model name if left blank.
- **Listing Verifier & Audits:** Compares seller-advertised CPU, RAM, storage capacity/type, and GPU against real hardware; runs counterfeit SSD bus/capacity checks, clean-install wipe checklists, OEM pre-boot diagnostics launchers, and MDM/BitLocker/BIOS lock audits.

#### 4. Compare (`CompareHub.tsx` + `src/data/modelBaselines.ts`)
- Matches the laptop against **12 curated reference models** (`ThinkPad T480`, `T14`, `EliteBook`, `XPS`, etc.) showing expected CPU score bands, battery wear P10–P90, load temp P10–P90, OEM charger wattage, RAM/M.2/Wi-Fi upgradeability, known traps, and OEM service manuals.
- Explicitly labelled as curated baselines (not measured crowd percentiles), with a local **Copy anonymised baseline JSON** button that never uploads data.

#### 5. Shop (`ShopHub.tsx` + `src/services/warrantyApi.ts` + `Settings.tsx`)
- **Live Warranty Lookup:** Uses BIOS serial + locally stored shop API keys (**Dell live**, **HP code complete — not yet proven live**, **Lenovo link-only**).
- **Counter Shop Mode:** Links directly into `LaptopTestLab` Shop Mode for the 15 deal-breaker rapid checks, USD/PKR price deduction math, WhatsApp counter-offer summary copy, and CSV/HTML/JSON exports.
- **Settings:** Theme toggle, accent color selector, telemetry polling interval, and local Dell/HP warranty key management + `Test HP connection`.

---

## 4. Verified Test & Release Status (`v2.3.0`)
- **Frontend (`npm test`):** 9/9 unit tests passing (`tests/probiq.test.ts`), `tsc --noEmit && vite build` passing.
- **Rust Backend (`cargo test`):** 32/32 unit tests passing with 0 warnings; `cargo build --release` passing with 0 warnings.
- **Repository (`raz786786/probiq`):** `master` at commit `7a09690`, tagged `v2.3.0`.
