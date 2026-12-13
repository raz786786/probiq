export interface OemDiagGuide {
  brandKey: string;
  brandLabel: string;
  suiteName: string;
  bootKey: string;
  steps: string[];
  supportUrl: string;
}

export const OEM_DIAG_GUIDES: OemDiagGuide[] = [
  {
    brandKey: "dell",
    brandLabel: "Dell",
    suiteName: "Dell Pre-Boot System Assessment (ePSA / SupportAssist)",
    bootKey: "F12",
    steps: [
      "Shut down the laptop completely (Hold Shift + Shut Down).",
      "Power it on and tap F12 repeatedly as soon as the Dell logo appears.",
      "Choose 'Diagnostics' from the One-Time Boot Menu.",
      "Let the Quick Test finish (check Thorough Test for full RAM/SSD scan).",
    ],
    supportUrl: "https://www.dell.com/support/home/en-us/products",
  },
  {
    brandKey: "lenovo",
    brandLabel: "Lenovo / ThinkPad",
    suiteName: "Lenovo UEFI Diagnostics (ThinkPad / IdeaPad)",
    bootKey: "F10 (or Enter then F10)",
    steps: [
      "Restart the laptop and tap F10 (or Enter -> F10) repeatedly at the Lenovo/ThinkPad logo.",
      "Older ThinkPads may also enter via F12 Boot Menu -> App Menu -> Lenovo Diagnostics.",
      "Run System Board, Memory (Quick), Storage SMART/Short Self-Test, and Display checks.",
    ],
    supportUrl: "https://pcsupport.lenovo.com/us/en/warranty-lookup",
  },
  {
    brandKey: "hp",
    brandLabel: "HP / EliteBook / Pavilion",
    suiteName: "HP PC Hardware Diagnostics UEFI",
    bootKey: "Esc then F2",
    steps: [
      "Power on and tap Esc repeatedly until the Startup Menu appears.",
      "Press F2 for System Diagnostics.",
      "Run System Tests -> Extensive Test or Component Tests -> Memory & Hard Drive/SSD.",
    ],
    supportUrl: "https://support.hp.com/us-en/check-warranty",
  },
  {
    brandKey: "apple",
    brandLabel: "Apple MacBook",
    suiteName: "Apple Diagnostics",
    bootKey: "Hold D (Intel) / Press & Hold Power Button (Apple Silicon)",
    steps: [
      "Intel Mac: Turn on and immediately press and hold D until Diagnostics starts.",
      "Apple Silicon (M1/M2/M3): Shut down, press & hold Power until 'Loading startup options', then press Cmd + D.",
      "Note any reference codes (ADP000 = No issues found).",
    ],
    supportUrl: "https://checkcoverage.apple.com/",
  },
  {
    brandKey: "asus",
    brandLabel: "ASUS / ROG",
    suiteName: "MyASUS in UEFI / Cloud Recovery Diagnostics",
    bootKey: "F2 or Esc",
    steps: [
      "Power on and hold F2 (or tap Esc) to enter UEFI BIOS.",
      "Look for 'MyASUS in UEFI' -> System Diagnosis (available on recent ZenBook/ROG/VivoBook models).",
      "Run SSD, Memory, Wi-Fi, and Fan component checks.",
    ],
    supportUrl: "https://www.asus.com/support/warranty-status-inquiry/",
  },
  {
    brandKey: "acer",
    brandLabel: "Acer",
    suiteName: "Acer Care Center / BIOS Self-Check",
    bootKey: "F2 (BIOS)",
    steps: [
      "Tap F2 during boot to inspect BIOS Information (check Serial, HDD0/NVMe, Memory size, Supervisor password).",
      "In Windows, run Acer Care Center System Checkup or Probiq Hardware Lab.",
    ],
    supportUrl: "https://www.acer.com/us-en/support/warranty",
  },
  {
    brandKey: "msi",
    brandLabel: "MSI",
    suiteName: "MSI UEFI BIOS / MSI Center Hardware Scan",
    bootKey: "Delete",
    steps: [
      "Tap Delete at the MSI logo to verify BIOS lock status, NVMe slot detection, and fan RPMs.",
      "Boot into Windows and run Probiq 68-test suite + 10-minute Stress Test.",
    ],
    supportUrl: "https://account.msi.com/services/warranty",
  },
  {
    brandKey: "other",
    brandLabel: "Unknown / Other Manufacturer",
    suiteName: "Generic OEM UEFI Diagnostics / System Info",
    bootKey: "F2 / Delete / Esc (check splash screen)",
    steps: [
      "Look at the bottom of the power-on logo screen for the manufacturer's Boot Menu / Diagnostics hotkey.",
      "Use msinfo32 and Windows Memory Diagnostic below if no built-in pre-boot diagnostics menu is listed.",
    ],
    supportUrl: "https://www.google.com/search?q=laptop+pre-boot+diagnostics+key",
  },
];

export function getOemDiagnosticsGuide(manufacturer: string): OemDiagGuide {
  const m = manufacturer.toLowerCase();
  for (const g of OEM_DIAG_GUIDES) {
    if (g.brandKey === "other") continue;
    if (m.includes(g.brandKey) || (g.brandKey === "hp" && m.includes("hewlett"))) {
      return g;
    }
  }
  return OEM_DIAG_GUIDES[OEM_DIAG_GUIDES.length - 1];
}
