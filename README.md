# VitalEngine (DekCheck) v2.0 — Rust + Tauri Cross-Platform Suite

VitalEngine is a cross-platform desktop hardware diagnostics, benchmarking, utilities, and **50-Subsystem 1-Click Automated Pre-Purchase & Pre-Repair Hardware Test Lab** (grouped into **11 Hardware & OS Component Groups**) built with **Rust (Tauri v2)** and **React 19 + TypeScript + Tailwind CSS**.

> **Note:** The original Windows-only Python/PySide6 codebase remains preserved on the `master` branch. This `rust-v2` branch contains the OS-neutral Rust rewrite for **Windows, Linux, and macOS**.

## Why `localhost refused to connect` happened (and how Standalone EXE fixes it)

- **Debug `target/debug/vitalengine.exe` (`npm run tauri dev`)** expects a live Vite dev server on `http://localhost:1420` for hot-reload during development. Opening `target/debug/vitalengine.exe` alone without Vite running shows `localhost refused to connect`.
- **Standalone Release `src-tauri/target/release/vitalengine.exe`** embeds the entire compiled `dist/` UI directly inside the Rust binary (`frontendDist: "../dist"`). It starts instantly with **zero `localhost`, zero Node.js, and zero Python** required!

## Features Implemented

- **50-Subsystem 100% Automated Hardware Lab (11 Component Groups):** One click tests and groups results by hardware/software component (**CPU & Processor**, **Memory (RAM)**, **Storage (SSD / HDD)**, **Graphics (GPU)**, **Power & Battery**, **Thermals & Cooling**, **Network & Wireless**, **Display, Audio & Camera**, **Input & External Ports**, **Motherboard & Firmware**, **OS, Security & Software**) — covering CPU SIMD/FPU precision, BD PROCHOT 0.4/0.8 GHz clock locks, RAM integrity/channels/expandability/memory-leak pressure, Storage speed/SLC cache throttle/SMART wear/NVMe bus resets/NTFS dirty-bit corruption, GPU & 16 MB WebGL VRAM readback + TDR 4101 + SUBSYS_00000000/Basic Display check, Battery wear/stability/idle drain/plugged-load drain, AC Charger delivery, Modern Standby sleep drain, Thermal headroom/sustained throttling/ghost sensors, Wi-Fi stability/jitter + DNS/Proxy/HOSTS hijack check, Bluetooth, Speakers+Mic acoustic loopback, Webcam frame variance, Keyboard/Touchpad HID, USB & Thunderbolt/USB-C controllers, Display real Hz/gamut, Biometrics, RTC/CMOS clock, BIOS age/ACPI-EC timeouts, WHEA/BSOD crash logs, DPC latency, Device Manager Code 10/43 sweep, OS Activation/KMS, TestSigning tamper, Core OS services/firewall health & 14-day app crashes — generating a **Buyer & Repair Verdict**, clickable **Hardware Component Health Map**, and categorized HTML/PDF or JSON certificates.
- **Cross-Platform Live Dashboard:** Real-time CPU load (global + per-core), RAM/Swap usage, GPU(s), storage volumes, thermal sensors, network interfaces, and battery health.
- **Rust Benchmark & Stress Suite:** Multi-core Rust CPU, RAM bandwidth/latency, 64 MB Storage + 4K IOPS, WebGL GPU shader benchmark, reference hardware comparisons (`data/reference_scores.json`), run history, and configurable multi-core CPU stress test.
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
# Standalone executable: src-tauri/target/release/vitalengine.exe

# Or run full installer bundler:
npm run tauri build

# Run Rust unit tests:
cd src-tauri && cargo test
```
