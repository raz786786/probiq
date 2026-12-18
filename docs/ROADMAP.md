# Probiq 4.0 — Universal Laptop Toolkit Roadmap

Probiq 4.0 turns Probiq from a focused diagnostic suite into a modular **Universal Laptop Toolkit** designed so a laptop owner or repair technician rarely needs another utility installed.

---

## What Tech Communities Asked For

Research across **r/techsupport**, **r/sysadmin**, **r/computerrepair**, **r/buildapc**, and **r/windows** highlighted clear patterns:

1. **Tool fatigue:** Technicians and buyers constantly juggle a stack of single-purpose apps — **HWiNFO64** (sensors/throttling), **CrystalDiskInfo** (SMART), **OCCT** (CPU/GPU/RAM/VRAM stress), **WizTree** (space map), **Everything** (instant search), **Sysinternals Autoruns & Process Explorer** (startup/processes), **Revo Uninstaller** (clean removal), **UniGetUI / WinGet** (bulk install/updates), **O&O ShutUp10++ / Chris Titus Winutil** (privacy & debloat), **AOMEI / DiskGenius** (partitions & recovery), and **Ventoy + MemTest86+** (rescue USBs).
2. **Partition-tool pain points:** Users hate freeware partition tools that hide basic resize/convert actions behind paywalls ("preview trap"), bundle adware installers, or execute destructive queued changes without clear human confirmation. Probiq uses native OS storage tooling with an explicit **plan → preview → backup check → typed confirmation → apply** pipeline, and **always blocks the system/boot physical disk** plus EFI, MSR, and Recovery partitions.
3. **Why privacy & debloat tools earn trust:** Tools like O&O ShutUp10++ and Winutil are trusted because they create a Windows **System Restore point** first and make individual registry tweaks cleanly reversible. Every reversible change in Probiq records an entry in `probiq_undo_log.json`.
4. **What must stay banned (`Excluded on Purpose`):** Community consensus consistently rejects registry "cleaners", RAM "boosters", adware-bundled third-party driver updaters, Defender-disable switches, and vulnerable kernel drivers (`WinRing0`). Probiq continues to exclude these permanently.
5. **Accessibility for large toolsets:** When scaling from dozens to hundreds or thousands of tools, keyboard-first navigation (skip links, roving focus, tab-trapped `Ctrl+K` command palette with live counts, table alternatives for visualizations, and icon + text status badges that never rely on color alone) is essential.

---

## Modular Architecture

Probiq 4.0 uses a **single catalog (`src/data/toolkit/catalog.json`)** embedded into both the Rust backend (`include_str!`) and the React frontend:

- **Launcher Dashboard (`Home`)**: Health summary, plain-English search, symptom chips, clickable SVG laptop part map, **Pinned modules** bar, **Recent tools** bar, and the **19-module launcher grid**.
- **Self-Contained Module Workspaces**: Clicking any module opens a dedicated workspace with a left sub-menu of sections, optional module visualizers (like `DiskMap` in Disk & Partition Manager), and a unified `ToolRunner` enforcing effect badges (`Only looks`, `Changes settings`, `Erases data`), safety gates, structured tables, CSV export, and undo triggers.
- **Cross-Platform Honesty**: Windows is first-class; Linux and macOS receive real native implementations where an OS equivalent exists and transparently return `Not available on this OS` (`na`) where none exists — never simulated results.

---

## The 19 Modules (Wave 1)

| # | Module ID | Name | Focus |
| :-: | :--- | :--- | :--- |
| 1 | `diagnose` | Component Diagnosis & Fix | 71 automated hardware/OS probes, audio/Bluetooth/Wi-Fi reset, privacy gates |
| 2 | `disks` | Disk & Partition Manager | Visual `DiskMap`, SMART counters, MBR2GPT check, format, resize, create, delete, wipe (OS disk always blocked) |
| 3 | `files` | Files & Space | Fast Rayon folder space map, large files, SHA-256 duplicates, safe target cleanup |
| 4 | `repair` | Windows Repair | SFC, DISM, CHKDSK, Update reset, icon cache/spooler/time fixes, Event/Reliability/BugCheck stop-code explainer |
| 5 | `privacy` | Privacy & Debloat | Telemetry/AI/UI tweaks with System Restore + per-tweak undo, OEM bloatware audit & removal |
| 6 | `startup` | Startup & Services | Task-Manager-compatible StartupApproved toggles, non-MS tasks & services, critical service blocklist, boot slowdowns |
| 7 | `apps` | Apps Manager | WinGet upgrades, curated essential app installer, clean uninstall + leftover scan, VC++/.NET/WebView2 runtime audit |
| 8 | `system_info` | System Info | HWiNFO-style CPU/RAM/GPU/Disk/EDID Monitor/USB/PCI/Problem Device inventory & JSON export |
| 9 | `benchmark` | Benchmark & Stress | Rayon CPU/RAM/Storage/SLC/USB, WebGL2 GPU, 20-min stress, cache latency ladder, RAM pattern test |
| 10 | `monitor` | Live Sensors | Live telemetry graphs, AES-256 history, CSV logger, GPU engine, disk/network live counters, process signers |
| 11 | `battery` | Battery & Power | Battery Truth, Sleep Doctor, `powercfg` battery/energy/sleepstudy reports, lid actions, wake devices, OEM charge-limit guides |
| 12 | `thermals` | Thermals & Fans | Thermal zones, live performance throttle check, max CPU state, turbo boost mode, cooling policy |
| 13 | `network` | Network Toolkit | IP/DNS switcher & UDP DNS benchmark, Wi-Fi channel analyzer, drop logs, traceroute, LAN neighbor scan, network reset |
| 14 | `security` | Security | Defender scans & threats, UAC/SmartScreen/firewall/RDP audits, BitLocker Guard, TPM/PCR7, MDM locks, proxy/hosts hijack check |
| 15 | `drivers` | Drivers & Firmware | Secure Boot 2023 cert check, BIOS/Computrace, driver age/unsigned audit, DriverStore duplicates cleanup, OEM support links |
| 16 | `backup` | Data Recovery & Backup | Restore points, Robocopy + SHA-256 sample-verified backup, VSS shadows, Wi-Fi profile backup, masked OA3 key, recovery tools |
| 17 | `rescue` | Rescue & Boot | WinRE status/toggle, reboot to UEFI/Advanced Startup, recovery drive launcher, BCD inspect, Ventoy/Rufus/MemTest86+ launchers |
| 18 | `media_input` | Display, Audio & Input | Display gradient/motion ghosting, 20 Hz–20 kHz speaker sweep, mouse chatter, gamepad, pen pressure, keyboard/webcam/touch |
| 19 | `trade` | Buyer, Seller & Reports | Guided 11-step Buyer Mode, serial triple-match, SHA-256 + Ed25519 QR seals, advert verifier, price finder, sell checklist |

---

## Wave 2+ Roadmap (Future Releases)

- **Bootable Rescue Media Builder:** Integrated ISO verification + guided Ventoy/USB preparation workflow.
- **Direct NVMe / ATA IOCTL Telemetry:** Native in-process SMART attribute reading on Windows without external binaries.
- **OEM WMI Thermal & Fan Curves:** Vendor-signed safe read/control hooks where documented OEM WMI interfaces exist.
- **Expanded Linux & macOS Parity:** Native APFS/ZFS/Btrfs inspection, `smartctl` / `nvme-cli` integration, systemd/launchd unit managers.
- **External JSON Module Packs:** Community-auditable tool packs loaded cleanly into the catalog with signed manifests and sandboxed validators.
