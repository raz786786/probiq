# Probiq v2.0 — Know What's Inside (Rust + Tauri Cross-Platform Suite)

Probiq (Probe + IQ — formerly DekCheck / VitalEngine) is a cross-platform desktop hardware diagnostics, benchmarking, utilities, and **71-Subsystem 1-Click Automated Pre-Purchase & Pre-Repair Hardware Test Lab** (grouped into **11 Hardware & OS Component Groups**, plus **12 Guided Physical Inspections**) built with **Rust (Tauri v2)** and **React 19 + TypeScript + Tailwind CSS**.

> **Repository:** `https://github.com/raz786786/probiq.git`  
> **Note:** Built cross-platform in Rust + Tauri v2 for **Windows, Linux, and macOS**.

## Why `localhost refused to connect` happened (and how Standalone EXE fixes it)

- **Debug `target/debug/probiq.exe` (`npm run tauri dev`)** expects a live Vite dev server on `http://localhost:1420` for hot-reload during development. Opening `target/debug/probiq.exe` alone without Vite running shows `localhost refused to connect`.
- **Standalone Release `src-tauri/target/release/probiq.exe`** embeds the entire compiled `dist/` UI directly inside the Rust binary (`frontendDist: "../dist"`). It starts instantly with **zero `localhost`, zero Node.js, and zero Python** required!

## Features Implemented

- **71-Subsystem 100% Automated Hardware Lab + 12 Guided Checks (11 Component Groups):** One click tests and groups results by hardware/software component (**CPU & Processor**, **Memory (RAM)**, **Storage (SSD / HDD)**, **Graphics (GPU)**, **Power & Battery**, **Thermals & Cooling**, **Network & Wireless**, **Display, Audio & Camera**, **Input & External Ports**, **Motherboard & Firmware**, **OS, Security & Software**) — including Fan RPM & ramp (with graceful OEM fallback), SSD TBW endurance & swapped-drive check, USB-C PD wattage delivery, battery voltage sag/drift & consensus thresholds (<70% fail / 70–80% warn / >=80% pass), Wi-Fi 5/6/6E/7 PHY capability audit, BIOS/EC & Computrace check, **OLED burn-in / uniformity + 24h re-check**, **NKRO / key chatter**, **trackpad & touchscreen dead-zone grid**, **hinge/lid-cable flicker & swelling safety check**, **liquid damage & biometrics checks**, cost-ordered fix guides, **Buy/Negotiate/Walk Away Price-Deduction Sheet**, **Shop Mode + Buyer Toolkit**, scan trend history, and printable HTML/PDF, JSON & CSV certificates.
- **Cross-Platform Live Dashboard:** Real-time CPU load (global + per-core), RAM/Swap usage, GPU(s), storage volumes, thermal sensors, network interfaces, and battery health.
- **Rust Benchmark & Combined Power Stress Suite:** Multi-core Rust CPU, RAM bandwidth/latency, 64 MB Storage + 4K IOPS, calibrated WebGL2 GPU shader benchmark (`iGPU` vs `dGPU` adapter detection), reference comparisons (`data/reference_scores.json`), and **Combined CPU+GPU Power Stress** with a **95°C automatic thermal safety shutoff**.
- **System Diagnostics & Health Score:** 0–100 Health Score (S–F), score deductions & commendations, actionable issue cards, and OS event log scout (`Get-WinEvent` / `journalctl` / `log show`).
- **OS-Aware Utilities Hub, Network Suite & AI Advisor:** Cross-platform tools, live TCP ping graph, Cloudflare speed test, concurrent port scanner, and local/cloud AI advisor (`Ctrl+K` quick jump anywhere).
- **Security Hardened:** Audited against `cloudflare/security-audit-skill` (see [`SECURITY_AUDIT.md`](SECURITY_AUDIT.md)).

## Development & Release Build

```bash
# 1. Install frontend dependencies
npm install

# 2. Build standalone release EXE (NO localhost required!)
npm run build
cd src-tauri && cargo build --release
# Standalone executable: src-tauri/target/release/probiq.exe

# Or run full installer bundler:
npm run tauri build

# Run Rust unit tests:
cd src-tauri && cargo test
```
