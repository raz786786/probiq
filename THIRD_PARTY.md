# Third-Party & Open-Source Tool Policy

Probiq is licensed under the **[MIT License](LICENSE)**. To keep Probiq legally clean, auditable, and free of adware or license conflicts:

1. **In-Process Code & Rust Dependencies:** Probiq only statically compiles **MIT, Apache-2.0, or BSD-licensed** Rust crates and npm packages into the application binary.
2. **No Redistribution of External Binaries:** Probiq **never bundles or redistributes** GPL, proprietary freeware, or ad-supported third-party executables inside its repository, release `.exe`, or installers.
3. **Separate-Process "Get Official Tool" Launchers:** For respected community tools covered by GPL, MPL-2.0, or proprietary freeware licenses, Probiq runs them only if the user installs them separately from their **official upstream source** (typically via Windows Package Manager `winget` or by opening the official download page). Launching an independent user-installed executable in its own OS process preserves strict license separation.
4. **Excluded on Purpose:** Probiq never installs, launches, or bundles registry cleaners, RAM boosters, unauthorized third-party driver updaters, Defender-disabling scripts, or vulnerable kernel drivers (`WinRing0`).

---

## Launcher-Only Tools Referenced by Probiq

| Tool | Role | License | How Probiq Integrates |
| :--- | :--- | :--- | :--- |
| **WinGet (`winget.exe`)** | Windows Package Manager | MIT | Native Windows CLI invoked by Apps Manager (`winget upgrade` / `winget install --exact`). |
| **smartmontools (`smartctl`)** | Extended NVMe/SATA SMART diagnostics | GPL-2.0-or-later | Detected if user-installed; otherwise available via official `winget` launcher. |
| **TestDisk & PhotoRec** | Partition & deleted file recovery | GPL-2.0-or-later | Official launcher / project link in Backup & Data Recovery. |
| **Ventoy** | Multi-boot rescue USB builder | GPL-3.0 | Official `winget` launcher (`Ventoy.Ventoy`) in Rescue & Boot. |
| **Rufus** | Bootable USB imaging utility | GPL-3.0 | Official `winget` launcher (`Rufus.Rufus`) in Rescue & Boot. |
| **MemTest86+** | Boot-time deep RAM tester | GPL-2.0 | Opens official homepage (`memtest.org`) in Rescue & Boot. |
| **LibreHardwareMonitor** | Detailed board/fan sensor monitor | MPL-2.0 | Official `winget` launcher (`LibreHardwareMonitor.LibreHardwareMonitor`) in Thermals & Fans. |
| **HWiNFO** | Deep SMBIOS/sensor inspector | Freeware (proprietary) | Official `winget` launcher (`REALiX.HWiNFO`) — never bundled. |
| **CrystalDiskInfo / CrystalDiskMark** | Storage SMART & sequential benchmarks | Freeware (CrystalMark) | Official `winget` launchers (`CrystalDewWorld.*`) — never bundled. |
| **Sysinternals Autoruns & Process Explorer** | Deep Windows startup/process forensics | Microsoft Software License | Official `winget` launchers (`Microsoft.Sysinternals.*`) — never bundled. |
| **UniGetUI / WizTree / Everything / 7-Zip / VLC / Firefox / PowerToys / Notepad++ / SumatraPDF / ShareX / KeePassXC / OBS / Audacity / GIMP / LibreOffice / qBittorrent / Git / VS Code** | Curated optional essentials | Respective open-source / freeware licenses | Installed directly from verified official `winget` IDs only on explicit user click. |
