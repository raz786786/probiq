# Probiq v4.0.0 — Universal Laptop Toolkit

[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)
[![Release v4.0.0](https://img.shields.io/badge/Release-v4.0.0-blue.svg)](https://github.com/raz786786/probiq/releases/tag/v4.0.0)
[![Built with Tauri v2 + Rust](https://img.shields.io/badge/Built%20with-Tauri%20v2%20%2B%20Rust-orange.svg)](https://tauri.app/)

**Probiq** (*Probe + IQ*, formerly DekCheck / VitalEngine) is a cross-platform **Universal Laptop Toolkit** — component scanning, benchmarking, diagnostics, disk & partition management, privacy hardening, backup, rescue, and repair utilities — built with **Rust (Tauri v2)** and **React 19 + TypeScript + Tailwind CSS** for **Windows, Linux, and macOS**.

Probiq v4.0.0 ships a single-source catalog (`src/data/toolkit/catalog.json`, embedded in Rust via `include_str!` and shared by the frontend) organizing **288 total tools** (**210 new toolkit tools + 78 hardware/diagnostic/buyer tools**) into **19 dedicated workspace modules**, a searchable **Launcher Dashboard**, pinned modules, recent tools, global **`Ctrl+K` Quick Jump**, and a 3-tier fail-closed safety model.

---

## Download Standalone Windows Packages (No Dependencies Needed)

Download ready-to-run Windows binaries from **[GitHub Release v4.0.0](https://github.com/raz786786/probiq/releases/tag/v4.0.0)**:

| Package | Best For | Details |
| :--- | :--- | :--- |
| **`probiq.exe`** (8.55 MB) | Portable USB / zero-install use | Copy & double-click on Windows 10/11 — embeds compiled `dist/` UI, bundled SQLite, and `rustls-tls` (no Python, Node.js, or Rust required). |
| **`Probiq_4.0.0_x64-setup.exe`** (3.15 MB) | Sharing with end users (NSIS installer) | Standard Windows setup wizard; automatically downloads Microsoft Edge WebView2 only if missing on older Windows 10 machines. |
| **`Probiq_4.0.0_x64_en-US.msi`** (4.09 MB) | Enterprise / standard MSI deployment | Windows Installer package for clean install/uninstall. |

> **Why `localhost refused to connect` never happens in Release builds:** `target/debug/probiq.exe` (`tauri dev`) connects to a live Vite dev server on `http://localhost:1420` for hot reload. The release `probiq.exe` embeds the entire built frontend directly inside the binary (`custom-protocol` / `frontendDist: "../dist"`) and runs completely offline.

---

## Interface & Working Screenshots

### 1. Launcher Dashboard — 19 Workspace Modules & Interactive Parts Map
Find any tool via plain-English search, symptom chips, the clickable/keyboard-focusable SVG laptop diagram (`Webcam`, `Screen`, `Ports`, `CPU & Fans`, `SSD / Disk`, `Keyboard`, `Battery`, `Trackpad`, `Wi-Fi`), Pinned modules, Recent tools, or the **19 module tiles** (`288 wired tools`).

![Probiq v4.0.0 Launcher — 19 Modules](docs/screenshots/launcher.png)

### 2. Disk & Partition Manager — Section Tabs & Fail-Closed Safety
Dedicated workspace for **29 disk, SMART, resize, format, wipe, and MBR2GPT tools**, with a visual `DiskMap` layout (inside the desktop app), left vertical section tabs, and live administrator elevation banner.

![Probiq v4.0.0 Disk & Partition Manager](docs/screenshots/disks.png)

### 3. Privacy & Debloat — Restore-Point-Backed Tweaks & Undo Log
**28 reversible privacy, telemetry, AI/Start widget, Explorer behavior, and AppX removal tools**, backed by a persistent registry undo log in **Settings**.

![Probiq v4.0.0 Privacy & Debloat](docs/screenshots/privacy.png)

### 4. Three-Tier Safety Gate (`erases_data`)
Destructive actions never run in one click: Probiq displays an `ERASES DATA` badge, generates a safety-checked preview/plan (blocking OS/boot disks, EFI/MSR/Recovery partitions, BitLocker-locked volumes, and FAT32 > 32 GiB), requires checking the backup confirmation box, and requires typing the exact confirmation phrase before **Confirm & Execute** unlocks.

![Probiq v4.0.0 Destructive Action Safety Gate](docs/screenshots/safety-gate.png)

### 5. Global `Ctrl+K` Quick Jump
Keyboard-first command palette with focus trap, `role="combobox"`, live `aria-live="polite"` result counter (e.g., `26 results available` for `"disk"`), effect badges, and focus return on `Escape`.

![Probiq v4.0.0 Quick Jump](docs/screenshots/quick-jump.png)

---

## All 19 Modules — 288 Wired Tools

| # | Module | Tools | Focus Area |
| :---: | :--- | :---: | :--- |
| 1 | **Component Diagnosis & Fix** (`diagnose`) | 22 | 71 automated hardware/OS checks, 12 guided physical checks, symptom/part runs, CPU/RAM/GPU/VRAM/display/audio/input audits, and quick stack resets. |
| 2 | **Disk & Partition Manager** (`disks`) | 29 | Physical disk & partition layout, `DiskMap`, SMART & TBW endurance, SLC sustained-write cliff, counterfeit SSD/capacity verify, drive letters/labels/resize, NTFS/exFAT/FAT32 format, wipe, and MBR2GPT checks. |
| 3 | **Files & Space** (`files`) | 12 | Fast folder space map, large file hunt, SHA-256 duplicate finder, safe temp/cleanup target inspection and execution. |
| 4 | **Windows Repair** (`repair`) | 22 | SFC/DISM image repair, CHKDSK, Windows Update cache reset, event logs, 44-entry BSOD stop-code explainer, timer jitter probe, and offline Diagnostic Advisor. |
| 5 | **Privacy & Debloat** (`privacy`) | 28 | Privacy score, 23 reversible telemetry/AI/UI registry tweaks (with Restore Point & undo log), bloatware detection, and AppX removal. |
| 6 | **Startup & Services** (`startup`) | 9 | `StartupApproved` toggles with undo, scheduled tasks, safe service controls (19-service critical blocklist), and boot slowdown traces. |
| 7 | **Apps & Updates** (`apps`) | 10 | Installed software audit, `winget` upgrade table parser, and verified `winget` launcher-only installs (zero bundled GPL/freeware binaries). |
| 8 | **System Info & Specs** (`system_info`) | 13 | Hardware inventory, SMBIOS/motherboard/BIOS details, device manager error-code explainer, activation status, and spec exports. |
| 9 | **Benchmark & Stress** (`benchmark`) | 11 | Multi/single-core CPU score, RAM bandwidth & cache latency ladder, memory pattern test, sequential + 4K IOPS storage benchmark, WebGL2 GPU score, 20-min sustained stress with Rust 95 °C watchdog, and curated model baselines. |
| 10 | **Live Sensors** (`monitor`) | 8 | Real-time telemetry charts, CSV sensor logger, GPU engine usage, disk/net/process views, and AES-256 encrypted SQLite scan timeline. |
| 11 | **Battery & Power** (`battery`) | 16 | Battery report, energy report, sleep study, power plans, hibernate/lid/wake device toggles, USB selective suspend, 10s voltage sag probe, and USB-C PD wattage audit. |
| 12 | **Cooling & Thermals** (`thermals`) | 8 | Thermal zones, throttling checks, fan/acoustic comparison checks, and cooling diagnostics. |
| 13 | **Network & Wi-Fi** (`network`) | 19 | IP/DNS config & setter, live UDP DNS latency benchmark, traceroute, Wi-Fi BSSID scan & profiles, password/drop logs, LAN neighbors, public IP, TCP port scanner, and speed test. |
| 14 | **Security & Locks** (`security`) | 21 | BitLocker guard, TPM 2.0 + 3-state PCR7 + VBS/HVCI + DMA audit, Secure Boot 2023 cert check, MDM/Autopilot lock audit, `WinRing0` check, and proxy/security audits. |
| 15 | **Drivers & Firmware** (`drivers`) | 13 | Signed driver age audit, unsigned drivers, driver store duplicates/cleanup/export, OEM support URL builder (Dell, HP, Lenovo, ASUS, Acer, MSI, Samsung, Microsoft), device restart/rescan, and firmware checks. |
| 16 | **Backup & Recovery** (`backup`) | 10 | System restore points, `robocopy` + SHA-256 sample verification, VSS snapshots, Wi-Fi XML backup, masked OA3x key viewer, BitLocker check, and recovery launchers. |
| 17 | **Boot & Rescue** (`rescue`) | 13 | WinRE check/toggle with undo, reboot to BIOS/Safe Mode, cancel restart, RecoveryDrive, BCD inspection, removable drives, and verified Ventoy/Rufus/MemTest86+ launchers. |
| 18 | **Display, Audio & Input** (`media_input`) | 14 | Interactive gradient banding, motion ghosting, speaker sweep, mouse click/double-click, gamepad, and pen pressure testers alongside hardware checks. |
| 19 | **Buy, Sell & Trade** (`trade`) | 10 | 11-step Guided Buyer Mode, Chassis/BIOS/OEM serial triple-match, SHA-256 + Ed25519 signed QR reports, offline verifier, Advert Spec Verifier, Price Finder, warranty lookup, sell-prep checklist, and device age summary. |

> **Honest Cross-Platform & Launcher Policy:** Windows-only tools cleanly return `na` on Linux/macOS rather than faking results. Optional third-party tools (e.g., Ventoy, Rufus, MemTest86+, KeePassXC, UniGetUI, Windows File Recovery) are **never bundled** — Probiq launches them via verified `winget` IDs documented in [THIRD_PARTY.md](THIRD_PARTY.md). Future expansion plans live in [docs/ROADMAP.md](docs/ROADMAP.md).

---

## Safety Model, Elevation & Accessibility

- **3 Transparent Effect Levels on Every Tool:**
  - `○ Only looks` — strictly read-only; never changes settings or files.
  - `◐ Changes settings` — logs prior registry/setting state for one-click reversal in **Settings → Undo History**.
  - `⚠ Erases data` — enforces a fail-closed Rust safety plan token (blocks OS/boot physical disk, EFI/MSR/Recovery partitions, BitLocker-locked volumes, and FAT32 > 32 GiB), backup checkbox, and exact typed confirmation phrase.
- **On-Demand Administrator Elevation:** Runs safely as a standard user and displays a clear **Restart as administrator** banner whenever elevated privileges are needed.
- **Deliberately Excluded:** Probiq never ships registry cleaners, RAM boosters, third-party driver updaters, Disable Defender switches, or `WinRing0`.
- **Accessibility & i18n:** Skip link to `#main`, roving keyboard navigation in sidebar and vertical module section tablists, `Ctrl+K` Quick Jump focus trap & `aria-live="polite"` result counter, `16px`/`18px`/`20px` text sizes, Dark/Light/High-contrast themes, Simple vs. Expert wording, optional spoken progress, and **8 languages** (including Urdu and Arabic automatic RTL layout).

---

## Development & Building from Source

```bash
# 1. Install frontend dependencies
npm install

# 2. Run frontend unit tests (15 tests) & build production web assets
npm test
npm run build

# 3. Run Rust unit & integration tests (64 passed, 0 warnings)
cd src-tauri && cargo test

# 4. Run optional live Windows read-only toolkit smoke test
cd src-tauri && cargo test -- --ignored toolkit_smoke_readonly --nocapture

# 5. Build standalone executable + Windows NSIS/MSI installers
npx tauri build
```

---

## License

Licensed under the **[MIT License](LICENSE)** (`Copyright (c) 2026 raz786786 / Probiq`). Third-party policies and verified launcher IDs are documented in [THIRD_PARTY.md](THIRD_PARTY.md).
