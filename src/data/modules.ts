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

const LEGACY_SECTION_OVERRIDES: Record<string, string> = {
  // media_input sections: display | audio | input
  display: "display",
  screen_flicker_check: "display",
  webcam: "display",
  audio_out: "audio",
  microphone: "audio",
  keyboard: "input",
  touchpad: "input",
  // thermals sections: sensors | throttling | power_limits | external
  thermal: "sensors",
  fan_rpm_ramp: "sensors",
  // files sections: space | duplicates | cleanup
  temp_audit: "cleanup",
  clean_temp: "cleanup",
  // security sections: defender | system_hardening | network_exposure | accounts
  os_activation: "system_hardening",
  bitlocker_guard: "system_hardening",
  vulnerable_driver_check: "system_hardening",
  tpm_attestation_audit: "system_hardening",
  bitlocker_mdm: "system_hardening",
  // repair sections: system_files | updates | services | logs
  win_sfc_verify: "system_files",
  os_core_services: "services",
  diagnostic_advisor: "services",
  dpc_latency: "logs",
  whea_bsod: "logs",
  os_app_crashes: "logs",
  // disks sections: overview | health | partitions | format_wipe | maintenance
  disk_usage_summary: "overview",
  ssd_capacity_full_write: "health",
  ssd_wear_smart: "health",
  ssd_tbw_endurance: "health",
  ssd_sustained_throttle: "health",
  counterfeit_ssd_check: "health",
  // benchmark sections: latency_memory | stability_boot
  processor_benchmark: "stability_boot",
  memory_benchmark: "latency_memory",
  storage_benchmark: "stability_boot",
  graphics_benchmark: "stability_boot",
  "20_minute_stability_test": "stability_boot",
  compare_with_the_same_model: "stability_boot",
  usb_port_speed_test: "stability_boot",
  // monitor sections: live | processes | logging
  live_sensors: "live",
  scan_timeline: "logging",
  top_processes: "processes",
  // battery sections: reports | plans | sleep_wake | limits
  battery_truth: "reports",
  battery_voltage_drop: "reports",
  usbc_pd_wattage: "limits",
  sleep_standby: "sleep_wake",
  sleep_doctor: "sleep_wake",
  // drivers sections: audit | driver_store | backup_recovery | devices
  secure_boot_certificate_check: "audit",
  bios_firmware_audit: "audit",
  win_drivers_list: "audit",
  firmware: "audit",
  // network sections: config_dns | wifi | diagnostics | lan
  wifi_net: "wifi",
  wifi_capabilities: "wifi",
  ping_a_site: "diagnostics",
  port_scan: "diagnostics",
  internet_speed_test: "diagnostics",
  flush_dns: "config_dns",
  // rescue sections: winre | reboot_options | rescue_media
  recovery_tools_check: "winre",
  // trade sections: sell_prep | reset
  guided_buying_check: "sell_prep",
  serial_number_match: "sell_prep",
  check_the_advert_is_true: "sell_prep",
  find_a_fair_price: "sell_prep",
  signed_report: "reset",
  verify_a_report: "reset",
  warranty_lookup: "reset",
};

const MODULE_DEFAULT_SECTION: Record<ModuleId, string> = {
  diagnose: "overview",
  disks: "overview",
  files: "space",
  repair: "system_files",
  privacy: "presets",
  startup: "startup_apps",
  apps: "installed",
  system_info: "overview",
  benchmark: "stability_boot",
  monitor: "live",
  battery: "reports",
  thermals: "sensors",
  network: "wifi",
  security: "system_hardening",
  drivers: "audit",
  backup: "restore",
  rescue: "winre",
  media_input: "display",
  trade: "sell_prep",
};

export function resolveLegacySectionId(toolId: string, targetModule: ModuleId): string {
  return LEGACY_SECTION_OVERRIDES[toolId] ?? MODULE_DEFAULT_SECTION[targetModule];
}
