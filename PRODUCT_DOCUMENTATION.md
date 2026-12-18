# Probiq v2.5.0 — Know What's Inside (Complete App Structure & Working Reference)

**Probiq** (*Probe + IQ*, formerly DekCheck / VitalEngine) is a cross-platform desktop **problem-identification, hardware diagnostic, trust-verification, and benchmarking application** built with **Rust (Tauri v2)** and **React 19 + TypeScript + Tailwind CSS v4** for **Windows, macOS, and Linux**.

- **Desktop-Only & Zero Localhost Dependency:** Release builds (`cargo build --release`) bundle the compiled Vite UI (`dist/`) inside the single native executable via Tauri v2 `custom-protocol`.
- **Silent Windows Subprocesses:** Windows PowerShell / `dsregcmd` / WMI commands run hidden (`CREATE_NO_WINDOW`) so no console windows flash on screen.
- **Privacy & Local-First Storage:** Scans, photos, API keys, and Ed25519 signing keys stay locally on the device (`keyring` OS credential store + AES-256-GCM encrypted SQLite + `localStorage`). Nothing uploads serial numbers or results without explicit user action.

---

## 1. High-Level Architecture & Data Flow

```mermaid
flowchart LR
  UI["React 19 Desktop UI (6 Menus · 8 Languages + RTL · Dark/Light Theme)"]
  Probes["Browser Hardware Probes (WebGL2/VRAM, WebAudio, rAF, MediaDevices)"]
  Store["localStorage (Prefs, Alerts, Last Run, Warranty Keys)"]
  IPC["Tauri v2 IPC Bridge (src/services/backend.ts -> commands.rs)"]
  RustCore["Native Rust Modules (hardware_tests, benchmarks, report_seal, lock_audit, capacity_verify, scan_history, diagnostics, utilities, network, ai, report)"]
  Keyring["OS Credential Store (Windows CredMgr / macOS Keychain / Linux Secret Service)"]
  EncDB["Encrypted Timeline (scan_history.sqlite.enc via rusqlite + AES-256-GCM)"]
  OS["Host OS & Sensors (sysinfo, starship-battery, rayon, dsregcmd/CIM/EventLog, sysfs, system_profiler)"]
  Out["Signed Offline Outputs (HTML/PDF w/ QR SVG, Signed JSON, CSV)"]

  UI --> Probes
  UI <--> Store
  UI <--> IPC
  IPC <--> RustCore
  RustCore <--> Keyring
  RustCore <--> EncDB
  RustCore <--> OS
  RustCore --> Out
```

---

## 2. Complete Repository File Structure (`v2.5.0`)

```text
Dekcheck HardwareDiagnostic Tool/
├── .gitignore
├── DESIGN.md                             # UI design notes
├── SECURITY_AUDIT.md                     # Security audit report
├── PRODUCT_DOCUMENTATION.md              # This complete structure & working reference
├── README.md                             # Project overview
├── package.json / package-lock.json      # Node/Vite scripts & dependencies
├── tsconfig.json / vite.config.ts        # TypeScript & Vite build configuration
├── index.html                            # Vite HTML shell
├── LICENSE
│
├── tests/
│   └── probiq.test.ts                    # Frontend domain unit tests (12 passing tests)
│
├── src/                                  # React 19 + TypeScript Frontend
│   ├── App.tsx                           # 6-menu desktop shell, Dark/Light toggle, RTL dir, Ctrl+K Quick Jump
│   ├── index.css                         # Dark black (#050607) & Light white (#ffffff) CSS theme variables
│   ├── main.tsx                          # React bootstrap
│   ├── vite-env.d.ts
│   ├── types/
│   │   └── hardware.ts                   # Shared TypeScript IPC types & P0 Trust result contracts
│   ├── i18n/
│   │   └── translations.ts               # 8 languages (en, ur RTL, ar RTL, es, fr, de, tr, hi), °C/°F, date formats
│   ├── data/
│   │   ├── problemGroups.ts              # 10 symptom/problem groups & honest confidence classifier
│   │   ├── buyerModeSteps.ts             # 11 ordered Buyer Mode steps, skip reasons & Buy/Negotiate/Pass logic
│   │   ├── modelBaselines.ts             # 12 curated laptop reference baselines & known model traps
│   │   ├── oemDiagnostics.ts             # Dell/HP/Lenovo/Apple pre-boot diagnostic guides & portals
│   │   └── plainEnglishGuides.ts         # Non-technical explanations & 6-currency repair cost ranges
│   ├── services/
│   │   ├── backend.ts                    # Tauri IPC wrapper + browser preview fallbacks
│   │   ├── autoMediaProbes.ts            # Automated WebGL2/VRAM, display refresh, webcam & acoustic loopback probes
│   │   ├── priceFinder.ts                # Country/spec query builder & live marketplace link generator
│   │   └── warrantyApi.ts                # Dell live API, HP code-complete (not proven live), Lenovo link-only
│   ├── utils/
│   │   └── diagnosticsLogic.ts           # VRAM sampling math, fan acoustics, speaker & battery truth calculations
│   └── components/
│       ├── HomeHub.tsx                   # Menu 1 (Dashboard): health score, worst problem, live OS/TPM/SecureBoot chips
│       ├── Dashboard.tsx                 # Live CPU/RAM charts, storage, battery & thermal widget
│       ├── LaptopTestLab.tsx             # Menu 2 (Diagnose): 71 automated tests (10 symptoms / 11 components) & Shop Mode
│       ├── BatteryTruthPanel.tsx         # P0-8: Full÷Design mWh health, OS source, 30s log & swelling safety check
│       ├── LockHistoryPanel.tsx          # P0-3: MDM/Autopilot, Computrace, Win11 eligibility, cycles & Serial Triple-Match
│       ├── Benchmarks.tsx                # P0-5: CPU/RAM/SSD/GPU benchmarks + Sustained (20 min) 20-loop ≥97% stability
│       ├── Utilities.tsx                 # Diagnose -> System: OS drivers, firmware & maintenance tools
│       ├── NetworkSuite.tsx              # Diagnose -> Network: ping, port scan & throughput
│       ├── AiAssistant.tsx               # Diagnose -> Diagnostic Advisor (offline + local/custom LLM)
│       ├── MonitorHub.tsx                # Menu 3 (Monitor): session min/max/avg sensors, silent alert limits & timeline
│       ├── ScanHistory.tsx               # P0-6: AES-256 encrypted per-device timeline & cross-profile retest delta
│       ├── Diagnostics.tsx               # Backend OS diagnostic audit helper
│       ├── ProblemsHub.tsx               # Menu 4 (Problems): worst-first problem queue, evidence, repair cost & Retest->Fixed
│       ├── ReportsHub.tsx                # Menu 5 (Reports): SHA-256+Ed25519 QR seal, Verify screen & collapsed Buyer extra
│       ├── BuyerMode.tsx                 # P0-2: 11-step guided buying wizard with local photo capture & mandatory skip reasons
│       ├── BuyerHub.tsx                  # Price Finder UI + embedded BuyerToolkit
│       ├── BuyerToolkit.tsx              # Listing spec verifier, counterfeit SSD check, wipe checklist & lock confirmations
│       ├── Settings.tsx                  # Menu 6 (Settings): 8 languages (RTL), region/date, °C/°F, currency, theme, API keys
│       ├── StatusBadge.tsx               # Accessible PASS/WARNING/FAIL/N/A text + color status badge
│       ├── ComingSoon.tsx                # Feature placeholder helper
│       └── tests/                        # 12 guided physical checks + capacity & export tools
│           ├── AudioTest.tsx             # Speaker sweep (20 Hz–20 kHz) & distortion diagnosis
│           ├── BiometricsSensorsTest.tsx # Fingerprint / IR camera / sensor check
│           ├── CapacityVerifyTest.tsx    # P0-4: H2testw/F3-style full write+read check (blocks system drives)
│           ├── DisplayTest.tsx           # Dead pixels, 5% grey OLED uniformity, 3×3 grid & bleed check
│           ├── FanNoiseTest.tsx          # Side-by-side battery vs PD charger fan acoustic capture
│           ├── HingeBatteryCheck.tsx     # Hinge stability & physical chassis check
│           ├── KeyboardTest.tsx          # Full key matrix & chatter verification
│           ├── LiquidDamageCheck.tsx     # Guided spill/corrosion inspection checklist
│           ├── MicrophoneTest.tsx        # Microphone loopback clarity test
│           ├── PortsTest.tsx             # Port-by-port USB/PD/display verification
│           ├── TouchpadTest.tsx          # Multi-touch tracking, corners & click zones
│           ├── TouchscreenTest.tsx       # Touchscreen & stylus dead-zone grid test
│           ├── WebcamTest.tsx            # Live camera feed & frame check
│           └── ReportModal.tsx           # Printable report modal
│
└── src-tauri/src/                        # Native Rust Backend (Tauri v2)
    ├── main.rs / lib.rs                  # Tauri bootstrap & IPC command registry
    ├── commands.rs                       # Async/sync Tauri IPC endpoints
    ├── models.rs                         # Serde data models (including P0-7 confidence & seal metadata)
    ├── platform.rs                       # Cross-platform sysinfo, battery & silent OS queries
    ├── hardware_tests.rs                 # 71 automated probes + classify_confidence + extra stress/capacity IDs
    ├── report_seal.rs                    # P0-1: Canonical JSON, SHA-256, Keyring Ed25519 signing, QR SVG & verifier
    ├── report.rs                         # HTML/PDF/JSON/CSV renderer (strictly gates "certified" on full profile)
    ├── lock_audit.rs                     # P0-3: dsregcmd MDM, Computrace, Win11 eligibility, cycles & Serial Triple-Match
    ├── capacity_verify.rs                # P0-4: Non-system drive block, deterministic block write+read verification
    ├── scan_history.rs                   # P0-6: AES-256-GCM + SQLite keyring-encrypted timeline & legacy migration
    ├── benchmarks.rs                     # P0-5: CPU/RAM/SSD benchmarks, 95°C watchdog, Sustained 20-loop ≥97% stress
    ├── diagnostics.rs                    # OS health score & event log inspection
    ├── utilities.rs                      # Cross-platform OS maintenance utilities
    ├── network.rs                        # Validated host ping, port scan & speed test
    └── ai.rs                             # Local offline hardware advisor & endpoint validator
```

---

## 3. How the App Works (6-Menu Core + P0 Trust Layer)

### Desktop Navigation & Appearance (`src/App.tsx`, `src/index.css`)
Probiq centers every screen around **identifying and proving laptop health problems**, organized into **6 main menus**:

| Menu | Subtitle | Primary File | What It Does |
| :--- | :--- | :--- | :--- |
| **Dashboard** | `Start here` | `HomeHub.tsx` | Answers *"Is this Windows laptop healthy?"* with a 0–100 score, plain verdict, live OS/TPM/Secure Boot chips, worst problem + `"Show me"`, and 4 action cards (`Run full diagnosis`, symptom quick-checks, `Monitor`, `Last report`). |
| **Diagnose** | `Find the problem` | `LaptopTestLab.tsx` + sub-tabs | Runs 71 automated tests grouped by **10 symptoms** (`Won't turn on`, `Slow`, `Overheating`, `Battery dies fast`, `Screen`, `Sound`, `Keyboard & trackpad`, `Ports & USB`, `Network`, `Storage`) plus `Battery Truth`, `Locks & History`, `SSD Capacity Verify`, `Benchmarks & Sustained Stress`, `System`, `Network`, and `Diagnostic Advisor`. |
| **Monitor** | `Watch it over time` | `MonitorHub.tsx` + `ScanHistory.tsx` | Tracks live CPU/GPU/RAM/battery/thermal sensors with session Min/Max/Avg, user-adjustable silent alert thresholds, Alert Log, and encrypted per-device scan trends. |
| **Problems** | `What's wrong, in order` | `ProblemsHub.tsx` | Merges Hardware Lab failures/warnings and OS diagnostic events into one **Critical → Warning → Info** list with raw evidence, plain-English fixes, local-currency repair estimates, and **Retest this** (moving passing retests to **Fixed**). |
| **Reports** | `Proof you can share` | `ReportsHub.tsx` + `report_seal.rs` | Displays SHA-256 + Ed25519 **offline seal** + QR SVG, Before/After retest delta, Audit Log, **Verify Report Integrity**, Live Warranty Lookup, curated baseline reference, PDF/HTML/Signed JSON/CSV exports, and one collapsed extra at the bottom for **Optional Buyer Tools**. |
| **Settings** | `Language, region, theme` | `Settings.tsx` | Configures 8 languages (auto RTL for Urdu/Arabic), Region & Date format, Temperature unit (`°C`/`°F`), Repair currency (`USD`, `PKR`, `EUR`, `GBP`, `AED`, `INR`), Dark black (`#050607`) / Light white (`#ffffff`) theme, accent color, polling interval, and local Dell/HP warranty API keys. |

---

### How the 8 P0 Trust Systems Work

1. **P0-7 Honest Labelling (`hardware_tests.rs`, `models.rs`, `LaptopTestLab.tsx`)**
   - Every test result carries `confidence` (`verified`, `consistent`, `not_checked`, or `cannot_verify`) + `confidence_note`.
   - `na`, `skipped`, and `pending` results serialize as `not_checked` (never `verified` or `PASS`). Presence proxies (`tpm_attestation_audit`, `npu_ai_pc_audit`, `bios_firmware_audit`) render `consistent`. Firmware temperatures append `"±~2 °C, firmware-reported"` and healthy SMART counters render `"SMART: no warning signs detected"`.
2. **P0-1 Tamper-Evident Signed Report (`report_seal.rs`, `report.rs`, `ReportsHub.tsx`)**
   - Canonicalizes report fields into deterministic JSON, hashes with SHA-256, signs with an Ed25519 device key stored in the OS credential store (`keyring`), and renders a scannable QR SVG (`PROBIQ|OFFLINE|...`).
   - Quick scans display `"Quick scan report"` and contain zero `"certified"` wording (`full_profile_certified` is required for `"Certificate"`).
   - **Verify a Report** recomputes the SHA-256 + Ed25519 signature locally and prints `"This report was changed after it was signed — do not trust it."` on even a 1-character edit.
3. **P0-2 Buyer Mode (`buyerModeSteps.ts`, `BuyerMode.tsx`)**
   - Lives inside the collapsed optional buyer section at the bottom of **Reports**. Guides buyers step-by-step through all **11 ordered checks** (Cold boot timer → Specs vs listing → Screen at 100% → Every key → Trackpad corners/click → Ports & charger → Webcam/mic/speakers/Wi-Fi/BT → Battery & swelling → SSD SMART → 5-min thermal stress & fans → Serial triple-match & locks), attaches local-only photos, requires a Skip reason, and computes `BUY` / `NEGOTIATE` / `PASS`.
4. **P0-3 Lock & History Audit (`lock_audit.rs`, `LockHistoryPanel.tsx`)**
   - Queries `dsregcmd /status` (Windows) or `profiles` (macOS) for MDM/Autopilot locks, reads Computrace status where exposed, evaluates Windows 11 eligibility (`Win10 support ended 14 Oct 2025`), checks BIOS release date & battery cycle count age (`0–5` new vs `80–400` refurbished-as-new), provides EC-chip BIOS password instructions (never PASS from a user answer), and performs 3-pair **Serial Triple-Match** (`Chassis Sticker = BIOS = OEM Portal`).
5. **P0-8 Battery Truth (`BatteryTruthPanel.tsx`, `diagnosticsLogic.ts`)**
   - Computes `Health % = Full ÷ Design` from design vs full-charge mWh, displays the host OS API source call next to each reading, logs 30 seconds of voltage/rate samples, carries the swelling disclaimer (*"Battery health % does not rule out swelling — a battery may report acceptable health while its pouch cells expand"*), triggers a red safety banner on any physical swelling sign (*"Stop use, do not charge, do not puncture — take it to a repair shop"*), and blocks a `BUY` verdict.
6. **P0-4 Full-Write Storage Capacity Verification (`capacity_verify.rs`, `CapacityVerifyTest.tsx`)**
   - Refuses system drives (`C:\`, `/`), requires explicit empty-drive confirmation, writes unique deterministic 64 KB blocks, reads every block back, flags `<90%` verified bytes as `"strong counterfeit indicator"`, and distinguishes `"Sampled check only — not proof of capacity."` from `"Capacity verified by full write+read on <date>"` (zero `"genuine"` claims).
7. **P0-6 Encrypted Scan History & Retest Delta (`scan_history.rs`, `ScanHistory.tsx`)**
   - Persists per-fingerprint scan timelines in `scan_history.sqlite.enc` encrypted via AES-256-GCM using a 32-byte key stored in OS `keyring`, migrates legacy `probiq_lab_history_v1` entries automatically without deleting them, and warns `"different profile from <date>"` if a retest uses a different test profile.
8. **P0-5 Sustained Stress & 20-Loop Stability (`benchmarks.rs`, `Benchmarks.tsx`)**
   - Adds `Sustained (20 min)`, `Quick (10 min)`, and `Overnight` profiles with per-core error counting (stopping and naming the failing core), a 95°C Rust safety watchdog, 20-loop FPS stability (`fpsLow / fpsHigh × 100 >= 97.0%`), Apple Silicon handling, and explicit disclosure that VRAM transfer errors are not detectable in software.

---

## 4. Verified Build & Test Status (`v2.5.0`)

- **Frontend (`npm test`):** **12/12** unit tests passing (`tests/probiq.test.ts`); `tsc --noEmit && vite build` passing.
- **Rust Backend (`cargo test`):** **45/45** unit tests passing with **0 warnings**; `cargo build --release` passing with **0 warnings**.
- **Repository (`raz786786/probiq`):** `master` at commit `e680d30`, tagged **`v2.5.0`**.
