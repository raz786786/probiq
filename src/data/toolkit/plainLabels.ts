import type { ModuleId } from "../modules";

export type SimpleGroupId = "check" | "fix" | "drives" | "safety";

export interface SimpleModuleMeta {
  simpleName: string;
  simpleDesc: string;
  group: SimpleGroupId;
}

export const SIMPLE_GROUPS: {
  id: SimpleGroupId;
  title: string;
  subtitle: string;
  color: string;
  softBg: string;
  ids: ModuleId[];
}[] = [
  {
    id: "check",
    title: "Check Health",
    subtitle: "Scan parts, battery, heat, screen & speed",
    color: "#3b82f6",
    softBg: "rgba(59, 130, 246, 0.14)",
    ids: ["diagnose", "battery", "thermals", "media_input", "benchmark", "monitor"],
  },
  {
    id: "fix",
    title: "Fix & Speed Up",
    subtitle: "Repair errors, junk, Wi-Fi, apps & privacy",
    color: "#8b5cf6",
    softBg: "rgba(139, 92, 246, 0.14)",
    ids: ["repair", "startup", "files", "apps", "privacy", "network"],
  },
  {
    id: "drives",
    title: "Drives & Backup",
    subtitle: "Format USB, partition, recover & drivers",
    color: "#06b6d4",
    softBg: "rgba(6, 182, 212, 0.14)",
    ids: ["disks", "backup", "rescue", "drivers"],
  },
  {
    id: "safety",
    title: "Safety & Buying",
    subtitle: "Security scan, PC specs & used laptop check",
    color: "#10b981",
    softBg: "rgba(16, 185, 129, 0.14)",
    ids: ["security", "system_info", "trade"],
  },
];

export const SIMPLE_MODULE_META: Record<ModuleId, SimpleModuleMeta> = {
  diagnose: {
    simpleName: "Check Laptop",
    simpleDesc: "Find hardware and speed problems in one click",
    group: "check",
  },
  battery: {
    simpleName: "Battery",
    simpleDesc: "Check battery health, wear, and overnight drain",
    group: "check",
  },
  thermals: {
    simpleName: "Heat & Fans",
    simpleDesc: "Check temperatures, cooling, and slowing from heat",
    group: "check",
  },
  media_input: {
    simpleName: "Screen & Sound",
    simpleDesc: "Test display, speakers, mic, keyboard, and mouse",
    group: "check",
  },
  benchmark: {
    simpleName: "Speed Test",
    simpleDesc: "Measure CPU, graphics, memory, and drive speed",
    group: "check",
  },
  monitor: {
    simpleName: "Live Usage",
    simpleDesc: "Watch CPU, memory, and temperature in real time",
    group: "check",
  },
  repair: {
    simpleName: "Fix Windows",
    simpleDesc: "Repair crashes, broken updates, and system errors",
    group: "fix",
  },
  startup: {
    simpleName: "Startup Apps",
    simpleDesc: "Turn off slow apps that open when Windows starts",
    group: "fix",
  },
  files: {
    simpleName: "Clean Files",
    simpleDesc: "Find big files, duplicates, and safe junk to remove",
    group: "fix",
  },
  apps: {
    simpleName: "Apps & Updates",
    simpleDesc: "Update programs and install trusted essentials",
    group: "fix",
  },
  privacy: {
    simpleName: "Privacy",
    simpleDesc: "Turn off ads, tracking, and unwanted extras",
    group: "fix",
  },
  network: {
    simpleName: "Wi-Fi & Internet",
    simpleDesc: "Fix slow internet, drops, and DNS settings",
    group: "fix",
  },
  disks: {
    simpleName: "Drives & Space",
    simpleDesc: "Check SSD health, partition, resize, or format drives",
    group: "drives",
  },
  backup: {
    simpleName: "Backup",
    simpleDesc: "Save restore points, important folders, and Wi-Fi keys",
    group: "drives",
  },
  rescue: {
    simpleName: "Recovery",
    simpleDesc: "Boot to BIOS, Safe Mode, or create a rescue USB",
    group: "drives",
  },
  drivers: {
    simpleName: "Drivers",
    simpleDesc: "Check old drivers, back them up, or restart devices",
    group: "drives",
  },
  security: {
    simpleName: "Security",
    simpleDesc: "Check antivirus, firewall, locks, and risky settings",
    group: "safety",
  },
  system_info: {
    simpleName: "My Specs",
    simpleDesc: "See your processor, memory, screen, and parts list",
    group: "safety",
  },
  trade: {
    simpleName: "Buy or Sell",
    simpleDesc: "Used laptop checklist, fair price, and shareable report",
    group: "safety",
  },
};

export function getSimpleModuleMeta(moduleId: ModuleId | string): SimpleModuleMeta {
  return (
    (SIMPLE_MODULE_META as Record<string, SimpleModuleMeta>)[moduleId] ?? {
      simpleName: moduleId,
      simpleDesc: "Tools and checks",
      group: "check",
    }
  );
}
