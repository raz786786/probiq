import type { TestStatus } from "../types/hardware";

export type ProblemGroupId =
  | "wont_boot"
  | "slow"
  | "overheating"
  | "battery"
  | "screen"
  | "sound"
  | "input"
  | "ports"
  | "network"
  | "storage";

export interface ProblemGroupDef {
  id: ProblemGroupId;
  label: string;
  hint: string;
}

export const PROBLEM_GROUPS: ProblemGroupDef[] = [
  { id: "wont_boot", label: "Won't turn on / won't boot", hint: "Power, BIOS, TPM, Secure Boot & boot drive" },
  { id: "slow", label: "Slow", hint: "CPU clocks, RAM, background load, GPU & sustained speed" },
  { id: "overheating", label: "Overheating / loud fan", hint: "Temperatures under load, fan RPM, acoustic & paste delta" },
  { id: "battery", label: "Battery dies fast", hint: "Wear %, cycle count, 10s voltage sag & charger wattage" },
  { id: "screen", label: "Screen problems", hint: "Dead pixels, uniformity, flicker, GPU VRAM & touch" },
  { id: "sound", label: "No sound / bad sound", hint: "Speakers, microphone loopback & codec stability" },
  { id: "input", label: "Keyboard & trackpad", hint: "Key matrix, touchpad gestures, hinge & biometrics" },
  { id: "ports", label: "Ports & USB don't work", hint: "Per-port USB speed, USB4/Thunderbolt & Ethernet" },
  { id: "network", label: "Network problems", hint: "Wi-Fi signal & bands, Wi-Fi 7 & Bluetooth" },
  { id: "storage", label: "Storage problems", hint: "SMART health, TBW, SLC cliff & counterfeit SSD check" },
];

export type HonestEvidenceLabel =
  | "Verified"
  | "Consistent"
  | "Not checked"
  | "Cannot verify in software";

const SOFTWARE_UNVERIFIABLE_IDS = new Set([
  "manual_display",
  "manual_keyboard",
  "manual_touchpad",
  "manual_touchscreen",
  "manual_hinge",
  "manual_liquid",
  "manual_ports",
  "manual_webcam",
  "manual_biometrics",
  "charger_counterfeit_audit",
  "deep_ownership_lock",
  "pwm_flicker_visual",
]);

const HEURISTIC_OR_INFERRED_IDS = new Set([
  "npu_ai_readiness",
  "copilot_plus_readiness",
  "tpm_attestation_audit",
  "bios_firmware_audit",
  "oled_burnin_check",
  "upgradability_audit",
]);

export function classifyHonestLabel(
  testId: string,
  kind: "auto" | "interactive",
  status: TestStatus
): HonestEvidenceLabel {
  if (SOFTWARE_UNVERIFIABLE_IDS.has(testId) || kind === "interactive") {
    return "Cannot verify in software";
  }
  if (status === "pending" || status === "skipped" || status === "na") {
    return "Not checked";
  }
  if (HEURISTIC_OR_INFERRED_IDS.has(testId)) {
    return "Consistent";
  }
  return "Verified";
}

export function getProblemGroupForTest(testId: string, category: string): ProblemGroupId {
  const id = testId.toLowerCase();
  const cat = category.toLowerCase();

  if (
    id.includes("boot") ||
    id.includes("bios") ||
    id.includes("tpm") ||
    id.includes("secure") ||
    id.includes("bitlocker") ||
    id.includes("ownership") ||
    id.includes("activation") ||
    id.includes("whea") ||
    id.includes("bsod") ||
    cat.includes("security") ||
    cat.includes("firmware")
  ) {
    return "wont_boot";
  }

  if (
    id.includes("ssd") ||
    id.includes("nvme") ||
    id.includes("smart") ||
    id.includes("tbw") ||
    id.includes("slc") ||
    id.includes("ntfs") ||
    id.includes("disk") ||
    id.includes("storage") ||
    cat.includes("storage")
  ) {
    return "storage";
  }

  if (
    id.includes("thermal") ||
    id.includes("temp") ||
    id.includes("fan") ||
    id.includes("paste") ||
    id.includes("coil") ||
    cat.includes("thermal")
  ) {
    return "overheating";
  }

  if (
    id.includes("battery") ||
    id.includes("charger") ||
    id.includes("usbc_pd") ||
    id.includes("power") ||
    id.includes("ac_") ||
    id.includes("bd_prochot") ||
    cat.includes("battery")
  ) {
    return "battery";
  }

  if (
    id.includes("wifi") ||
    id.includes("bluetooth") ||
    id.includes("bt_") ||
    id.includes("dns") ||
    id.includes("wlan") ||
    cat.includes("network")
  ) {
    return "network";
  }

  if (
    id.includes("usb") ||
    id.includes("thunderbolt") ||
    id.includes("ethernet") ||
    id.includes("port") ||
    id.includes("pcie") ||
    id.includes("sd_card")
  ) {
    return "ports";
  }

  if (
    id.includes("display") ||
    id.includes("oled") ||
    id.includes("vram") ||
    id.includes("panel") ||
    id.includes("refresh") ||
    id.includes("touchscreen") ||
    id.includes("pwm") ||
    id.includes("webcam") ||
    id.includes("camera")
  ) {
    return "screen";
  }

  if (
    id.includes("audio") ||
    id.includes("speaker") ||
    id.includes("mic") ||
    id.includes("dpc") ||
    cat.includes("display, audio")
  ) {
    return "sound";
  }

  if (
    id.includes("keyboard") ||
    id.includes("touchpad") ||
    id.includes("trackpad") ||
    id.includes("hinge") ||
    id.includes("liquid") ||
    id.includes("biometric") ||
    id.includes("fingerprint") ||
    id.includes("lid") ||
    cat.includes("input")
  ) {
    return "input";
  }

  return "slow";
}
