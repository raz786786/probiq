export type BuyerStepState = "pending" | "done" | "skipped" | "cannot_verify";

export interface BuyerModeStepDef {
  id: string;
  order: number;
  title: string;
  whatToDo: string;
  autoProbeIds: string[];
  photoTarget: string;
  requiresMandatorySwelling?: boolean;
}

export const SKIP_REASONS = [
  "Seller did not permit test",
  "No external USB stick / charger available",
  "Dark / quiet room not available",
  "Already checked physically beforehand",
  "Hardware feature not present on this model",
] as const;

export const BUYER_MODE_STEPS: BuyerModeStepDef[] = [
  {
    id: "cold_boot",
    order: 1,
    title: "Cold boot timer",
    whatToDo: "Power on from shut down and verify clean BIOS -> OS boot timing without BSOD or BitLocker lock prompts.",
    autoProbeIds: ["boot_power_behavior", "rtc_cmos"],
    photoTarget: "BIOS / boot screen",
  },
  {
    id: "specs_vs_listing",
    order: 2,
    title: "Specs vs listing",
    whatToDo: "Compare detected CPU, RAM, storage size, and GPU against the seller's advertised specs.",
    autoProbeIds: ["cpu", "ram", "gpu", "counterfeit_ssd_check"],
    photoTarget: "Listing screenshot or spec tag",
  },
  {
    id: "screen_full_brightness",
    order: 3,
    title: "Screen white/black at full brightness",
    whatToDo: "Inspect pure white and black/5% grey frames at 100% brightness for dead pixels, bleed, burn-in, and hinges.",
    autoProbeIds: ["display"],
    photoTarget: "Screen at 100% brightness",
  },
  {
    id: "every_key",
    order: 4,
    title: "Every key",
    whatToDo: "Press every key in the keyboard matrix including Fn, Ctrl, Spacebar, and Escape to rule out chatter or spills.",
    autoProbeIds: ["keyboard"],
    photoTarget: "Keyboard surface & keycaps",
  },
  {
    id: "trackpad_corners_click",
    order: 5,
    title: "Trackpad corners / click",
    whatToDo: "Test tracking, all 4 corners, physical click, and check for raised trackpad surface (battery swell sign).",
    autoProbeIds: ["touchpad"],
    photoTarget: "Trackpad & palmrest seams",
  },
  {
    id: "ports_usb_charger",
    order: 6,
    title: "Every port with a USB stick + charger",
    whatToDo: "Plug a USB drive into every USB-A/C port and test AC / USB-C PD charging wattage + charger label.",
    autoProbeIds: ["usb_ports", "usbc_pd_wattage", "thunderbolt_tunneling"],
    photoTarget: "Charger label & USB-C ports",
  },
  {
    id: "media_wireless",
    order: 7,
    title: "Webcam / mic / speakers / Wi-Fi / Bluetooth",
    whatToDo: "Verify camera feed, microphone input, stereo speaker sweep without rattle, Wi-Fi signal/band, and Bluetooth.",
    autoProbeIds: ["webcam", "microphone", "audio_out", "wifi_bt_deep_audit", "bluetooth"],
    photoTarget: "Webcam preview frame",
  },
  {
    id: "battery_truth",
    order: 8,
    title: "Battery & swelling check",
    whatToDo: "Read design vs full-charge mWh, cycle count, 10s voltage sag, and complete the mandatory flat-surface rock/swell check.",
    autoProbeIds: ["battery", "battery_voltage_drop"],
    photoTarget: "Bottom cover seams on flat desk",
    requiresMandatorySwelling: true,
  },
  {
    id: "ssd_smart",
    order: 9,
    title: "SSD SMART & endurance",
    whatToDo: "Check SMART counters ('no warning signs detected'), power-on hours, TBW wear %, and media errors.",
    autoProbeIds: ["ssd_wear_smart", "ssd_tbw_endurance", "ssd_surface_media_deep"],
    photoTarget: "Optional M.2 / drive Bay label",
  },
  {
    id: "thermal_stress_fans",
    order: 10,
    title: "5-minute thermal stress listening to fans",
    whatToDo: "Run sustained load for thermal paste delta, clock stability, and listen closely for fan bearing rattle or coil whine.",
    autoProbeIds: ["thermal", "thermal_throttle", "fan_rpm_ramp"],
    photoTarget: "Exhaust vents & underside",
  },
  {
    id: "serial_triple_match",
    order: 11,
    title: "Serial triple-match & locks",
    whatToDo: "Match chassis sticker = BIOS serial = OEM portal serial; check Computrace, MDM/Autopilot, and BIOS password.",
    autoProbeIds: ["deep_ownership_lock", "bitlocker_mdm", "tpm_attestation_audit"],
    photoTarget: "Chassis bottom serial sticker",
  },
];

export type BuyerVerdict = "BUY" | "NEGOTIATE" | "PASS";

export function computeBuyerModeVerdict(input: {
  swellingDetected: boolean;
  serialMismatch: boolean;
  mdmOrComputraceLocked: boolean;
  criticalFails: number;
  warnings: number;
}): { verdict: BuyerVerdict; reasons: string[] } {
  const reasons: string[] = [];
  if (input.swellingDetected) {
    reasons.push("Battery swelling signs reported — safety hazard (blocks Buy).");
  }
  if (input.serialMismatch) {
    reasons.push("Serial mismatch between chassis sticker, BIOS, or OEM portal (blocks Buy).");
  }
  if (input.mdmOrComputraceLocked) {
    reasons.push("MDM / Autopilot or Activated Computrace lock detected — walk away.");
  }
  if (input.criticalFails > 0) {
    reasons.push(`${input.criticalFails} critical hardware failure(s) detected.`);
  }
  if (reasons.length > 0) {
    return { verdict: "PASS", reasons };
  }
  if (input.warnings > 0) {
    return {
      verdict: "NEGOTIATE",
      reasons: [`${input.warnings} warning(s) found — negotiate repair deduction before paying.`],
    };
  }
  return {
    verdict: "BUY",
    reasons: ["All completed checks showed no deal-breaker faults or lock mismatches."],
  };
}
