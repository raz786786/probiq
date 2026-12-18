# Probiq v3.0.0 — Know What's Inside

[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)
[![Release v3.0.0](https://img.shields.io/badge/Release-v3.0.0-blue.svg)](https://github.com/raz786786/probiq/releases/tag/v3.0.0)
[![Built with Tauri v2 + Rust](https://img.shields.io/badge/Built%20with-Tauri%20v2%20%2B%20Rust-orange.svg)](https://tauri.app/)

**Probiq** (*Probe + IQ*, formerly DekCheck / VitalEngine) is a cross-platform hardware diagnostics, benchmarking, pre-purchase buyer inspection, and system health suite built with **Rust (Tauri v2)** and **React 19 + TypeScript + Tailwind CSS** for **Windows, Linux, and macOS**.

Probiq v3.0.0 organizes **78 wired tools** (including **71 automated hardware/OS subsystem checks**, **12 guided physical checks**, benchmarks, live sensors, lock/ownership audits, and cryptographic report sealing) into **5 simple sidebar menus** and **12 unified modules**.

---

## Download Standalone Windows Packages (No Dependencies Needed)

Download ready-to-run Windows binaries from **[GitHub Release v3.0.0](https://github.com/raz786786/probiq/releases/tag/v3.0.0)**:

| Package | Best For | Details |
| :--- | :--- | :--- |
| **`probiq.exe`** (7.80 MB) | Portable USB / zero-install use | Copy & double-click on Windows 10/11 — embeds compiled `dist/` UI, bundled SQLite, and `rustls-tls` (no Python, Node.js, or Rust required). |
| **`Probiq_3.0.0_x64-setup.exe`** (2.92 MB) | Sharing with end users (NSIS installer) | Standard Windows setup wizard; automatically downloads Microsoft Edge WebView2 only if missing on older Windows 10 machines. |
| **`Probiq_3.0.0_x64_en-US.msi`** (3.80 MB) | Enterprise / standard MSI deployment | Windows Installer package for clean install/uninstall. |
| **`probiq-portable-windows-x64.zip`** | Portable archive | Zipped portable Windows build. |

> **Why `localhost refused to connect` never happens in Release builds:** `target/debug/probiq.exe` (`tauri dev`) connects to a live Vite dev server on `http://localhost:1420` for hot reload. The release `probiq.exe` embeds the entire built frontend directly inside the binary (`custom-protocol` / `frontendDist: "../dist"`) and runs completely offline.

---

## Interface & Working Screenshots

### 1. Home Launcher — 4 Ways to Find Any Tool (Dark Theme)
Find problems immediately via plain-English symptom search, 8 symptom chips, an interactive SVG laptop part map (`Webcam`, `Screen`, `Ports`, `CPU & Fans`, `SSD / Disk`, `Keyboard`, `Battery`, `Trackpad`, `Wi-Fi`), or the 12 unified modules.

![Probiq Home Launcher (Dark Theme)](docs/screenshots/01-home-dark.png)

### 2. All Tools — 12 Modules & Safety Effect Badges
Every tool across all **12 modules** shares one searchable card grid with clear effect labels (`○ Only looks`, `◐ Changes settings`, `⚠ Erases data`), supported OS tags, and module filters.

![Probiq All Tools — 12 Modules](docs/screenshots/02-all-tools-modules.png)

### 3. Live Working Diagnostics — 71-Subsystem Automated Test Lab
One click runs all **71 automated subsystem checks**, shows live progress (`71 / 71`), groups findings by **10 buyer/repair symptoms** or **11 hardware components**, computes an honest `Buy / Negotiate / Walk Away` verdict, and displays repair estimates and plain-English explanations.

![Probiq Working Diagnostics — 71 Automated Checks](docs/screenshots/03-working-diagnostics.png)

### 4. Reports — SHA-256 + Ed25519 Sealed Proof & Offline Verifier
Exports tamper-evident **PDF, signed HTML + QR, JSON, and CSV** reports with SHA-256 canonical digest, hardware fingerprint, audit log of checked vs. skipped items, offline signature verification, warranty lookup, and curated model baselines.

![Probiq Signed & Sealed Reports](docs/screenshots/04-reports-sealed.png)

### 5. Settings — Light White Theme, Languages (RTL) & Accessibility
Switch instantly between **Dark black**, **Light white**, and **High contrast** themes, adjust body text size (`16px` / `18px` / `20px`), toggle **Simple** vs. **Expert** detail, enable **Spoken progress**, pick repair currencies (`USD`, `PKR`, `EUR`, `GBP`, `AED`, `INR`), or choose from **8 languages** (including Urdu and Arabic automatic RTL layout).

![Probiq Settings (Light Theme)](docs/screenshots/05-settings-light.png)

---

## Navigation: 5 Menus & 4 Discovery Paths

Probiq v3.0.0 keeps the entire application behind **5 permanent sidebar entries** plus global **`Ctrl+K` Quick Jump**:

1. **Home** — Symptom search bar, 8 symptom chips, clickable SVG laptop diagram, overall health card (reports `"Not checked yet"` until actually scanned — never fakes a 100 score), and 12 module tiles.
2. **All tools** — Unified browser for all **78 wired tools** across **12 modules**, filterable by module or safety effect (`Only looks`, `Changes settings`, `Erases data`), opening each tool inside a consistent detail layout.
3. **Problems** — Prioritizes failures and warnings worst-first with one-click retest and repair-cost ranges.
4. **Reports** — Generates, exports, signs, and verifies SHA-256 + Ed25519 proof certificates, hardware fingerprints, OEM warranty lookups, and same-model comparisons.
5. **Settings** — Languages, RTL layout, region/date/temperature/currency units, themes, text size, detail level, spoken progress, accent colors, sensor polling interval, and optional shop warranty API keys.

---

## All 12 Modules — What Each Module Does

| # | Module | Tools | What It Does |
| :---: | :--- | :---: | :--- |
| 1 | **Diagnose** | 24 | **Full laptop check** (71 automated + 12 guided checks), check by symptom or clicked laptop part, CPU compute/SIMD integrity, **BD PROCHOT & 0.4/0.8 GHz clock-lock detection**, Copilot+ **NPU audit**, RAM integrity/topology/channels/leak pressure, upgradability vs. soldered slot audit, GPU/WebGL & **64 MB VRAM pattern stress** + TDR Display 4101 crash check, display panel & real Hz, PWM/5% grey screen check, speaker & mic acoustic checks, webcam live variance, keyboard NKRO/chatter, touchpad/touchscreen dead zones, USB/Thunderbolt/USB4 check, biometrics, and boot-time deep memory diagnostic (`mdsched`). |
| 2 | **Repair** | 6 | **Timer delay check** (80-sample OS timer jitter probe without false driver attribution), **WHEA & 30-day BSOD bugcheck audit**, core Windows Update & Defender service checks, 14-day app crash/hang log, non-destructive `sfc /verifyonly`, and local offline **Diagnostic Advisor**. |
| 3 | **Disks** | 6 | **H2testw / F3-style full-capacity write+read verification** (blocks OS physical disk partitions so you cannot wipe Windows), SSD SMART wear/hours/errors, **TBW endurance** via `smartctl` / NVMe log (returns `N/A` on empty replies, never false `PASS`), **SLC sustained-write cliff** probe, counterfeit SSD bus/model/serial audit, and physical volume layout summary. |
| 4 | **Backup & rescue** | 1 | **WinRE / Recovery partition verification** (`reagentc`) before BIOS updates or partition edits. |
| 5 | **Benchmark** | 7 | Rayon **multi/single-core CPU score** (`0–100,000`), **64 MB RAM bandwidth & stride latency**, synced sequential + **4K random IOPS** storage benchmark, **WebGL2 GPU render score** (`iGPU` vs `dGPU` identified), **20-minute sustained error-counting stability stress** (with Rust-enforced 95 °C safety watchdog and ≥97% frame consistency target), **12 Curated Model Baselines**, and **per-port USB throughput test**. |
| 6 | **Monitor** | 3 | Live CPU/GPU/RAM/Battery/Thermal telemetry charts with min/max/avg and alert thresholds, **AES-256 encrypted SQLite scan timeline** with before/after delta tracking, and busiest top processes view. |
| 7 | **Battery & cooling** | 7 | **Battery Truth** (`Full ÷ Design mWh` + mandatory swelling check + 30s live log), **Sleep state audit** (parses only *available* `powercfg /a` sleep states), **Sleep Doctor** (`powercfg /lastwake` & `/waketimers`), **10s load voltage sag probe**, **USB-C PD & charger wattage audit**, firmware thermal burst check, and fan RPM / acoustic comparison check. |
| 8 | **System care** | 3 | Cross-platform temp folder size audit, **stale temp file cleanup** (strictly >24h old with explicit typed confirmation gate), and **OS Activation & KMS check** (spots volume/KMS cracks vs. OEM retail licensing). |
| 9 | **Drivers & firmware** | 4 | **Secure Boot 2023 certificate check** (`Get-SecureBootUEFI db` for `Windows UEFI CA 2023` ahead of 2011 cert expiration), BIOS age (warns 7+ yrs) & Computrace `rpcnet` check, signed Windows drivers inventory (no bloatware updater), and **SMBIOS / TPM motherboard audit**. |
| 10 | **Network** | 6 | Active Wi-Fi/Ethernet & internet reachability, **Wi-Fi 5/6/6E/7 PHY, channel width & 6 GHz audit**, ICMP/TCP latency ping graph, concurrent host TCP port scanner, HTTPS download throughput speed test, and safe DNS cache flush. |
| 11 | **Security & privacy** | 4 | **BitLocker Guard** (`manage-bde -protectors -get C:` verifies 48-digit recovery key exists before BIOS/disk work), **Vulnerable driver check (`WinRing0`)** with PawnIO guidance (Probiq never ships `WinRing0`), **TPM 2.0 + 3-state PCR7 (`Bound` / `Not Bound` / `Unknown`) + VBS/HVCI + Kernel DMA audit**, and **MDM / Entra Autopilot ownership lock audit** (`dsregcmd /status`). |
| 12 | **Buy, sell & workshop** | 7 | **11-step Guided Buyer Mode** (ordered inspection with local photos, required skip reasons, and `Buy / Negotiate / Pass` verdict), **Chassis = BIOS = OEM Serial Triple-Match**, SHA-256 + Ed25519 **Signed QR Report**, **Offline Report Integrity Verifier**, **Advert Spec Verifier**, **Price Finder** (real marketplace search links across 7 countries — no invented prices), and **OEM Warranty Lookup** (Dell live, HP client code-complete, Lenovo link-only). |

---

## Safety, Trust & Accessibility

- **3 Transparent Effect Levels on Every Tool:**
  - `○ Only looks` — strictly read-only; never changes settings or files.
  - `◐ Changes settings` — shows the exact planned change and keeps undo guidance.
  - `⚠ Erases data` — requires physical disk check, backup check, and typing the exact confirmation phrase.
- **Left Out on Purpose (Zero Scams or System Risk):** Probiq deliberately refuses to ship **Registry cleaners**, **Third-party driver updaters**, **RAM boosters**, **Disable Defender switches**, or **`WinRing0` drivers**.
- **Accessibility & Internationalization:**
  - Minimum `16px` base body font (`16px` / `18px` / `20px` selector in Settings), visible keyboard focus outlines (`:focus-visible`), full keyboard navigation in `Ctrl+K` Quick Jump (`ArrowUp` / `ArrowDown` / `Enter` / `Esc`), ARIA live regions, **Dark / Light / High-contrast** themes, **Simple vs. Expert** wording toggle, optional Web Speech **Spoken progress**, and **8 languages** (`English`, `Urdu — اردو` RTL, `Arabic — العربية` RTL, `Spanish`, `French`, `German`, `Turkish`, `Hindi`).

---

## Development & Building from Source

```bash
# 1. Install frontend dependencies
npm install

# 2. Run frontend unit tests & build production web assets
npm test
npm run build

# 3. Run Rust unit & integration tests (48 tests)
cd src-tauri && cargo test

# 4. Build standalone portable release executable (src-tauri/target/release/probiq.exe)
cd src-tauri && cargo build --release

# 5. Build standalone executable + Windows NSIS/MSI installers
npx tauri build
```

---

## License

Licensed under the **[MIT License](LICENSE)** (`Copyright (c) 2026 raz786786 / Probiq`).
