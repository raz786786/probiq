export type ModuleId =
  | "diagnose"
  | "disks"
  | "files"
  | "repair"
  | "privacy"
  | "startup"
  | "apps"
  | "system_info"
  | "benchmark"
  | "monitor"
  | "battery"
  | "thermals"
  | "network"
  | "security"
  | "drivers"
  | "backup"
  | "rescue"
  | "media_input"
  | "trade";

export type LegacyModuleId =
  | "diagnose"
  | "repair"
  | "disks"
  | "rescue"
  | "benchmark"
  | "monitor"
  | "battery"
  | "care"
  | "drivers"
  | "network"
  | "security"
  | "trade";

export type ToolEffect = "read_only" | "changes_settings" | "erases_data";

export const EFFECT_META: Record<
  ToolEffect,
  { label: string; icon: string; rule: string }
> = {
  read_only: {
    label: "Only looks",
    icon: "○",
    rule: "Never changes files or settings — safe to run straight away.",
  },
  changes_settings: {
    label: "Changes settings",
    icon: "◐",
    rule: "Can be undone — shows planned change and records undo state.",
  },
  erases_data: {
    label: "Erases data",
    icon: "⚠",
    rule: "Cannot be undone — requires physical disk check, backup check, and typed confirmation.",
  },
};

export const LEGACY_MODULE_MAP: Record<LegacyModuleId, ModuleId> = {
  diagnose: "diagnose",
  repair: "repair",
  disks: "disks",
  rescue: "rescue",
  benchmark: "benchmark",
  monitor: "monitor",
  battery: "battery",
  care: "files",
  drivers: "drivers",
  network: "network",
  security: "security",
  trade: "trade",
};

const LEGACY_TOOL_OVERRIDES: Record<string, ModuleId> = {
  display: "media_input",
  audio_out: "media_input",
  microphone: "media_input",
  webcam: "media_input",
  keyboard: "media_input",
  touchpad: "media_input",
  screen_flicker_check: "media_input",
  thermal: "thermals",
  fan_rpm_ramp: "thermals",
  temp_audit: "files",
  clean_temp: "files",
  os_activation: "security",
};

export function resolveLegacyModuleId(toolId: string, legacyModule: LegacyModuleId): ModuleId {
  return LEGACY_TOOL_OVERRIDES[toolId] ?? LEGACY_MODULE_MAP[legacyModule] ?? "diagnose";
}
