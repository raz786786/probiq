import type { ModuleId } from "../modules";

export interface ModulePalette {
  color: string;
  softBg: string;
  gradient: string;
  label: string;
}

const PALETTES = {
  sapphire: {
    color: "#3b82f6",
    softBg: "rgba(59, 130, 246, 0.14)",
    gradient: "linear-gradient(135deg, #3b82f6, #6366f1)",
    label: "Sapphire",
  },
  cyan: {
    color: "#06b6d4",
    softBg: "rgba(6, 182, 212, 0.14)",
    gradient: "linear-gradient(135deg, #06b6d4, #0ea5e9)",
    label: "Cyan",
  },
  indigo: {
    color: "#8b5cf6",
    softBg: "rgba(139, 92, 246, 0.14)",
    gradient: "linear-gradient(135deg, #8b5cf6, #6366f1)",
    label: "Indigo",
  },
  amber: {
    color: "#f59e0b",
    softBg: "rgba(245, 158, 11, 0.14)",
    gradient: "linear-gradient(135deg, #f59e0b, #f97316)",
    label: "Amber",
  },
  emerald: {
    color: "#10b981",
    softBg: "rgba(16, 185, 129, 0.14)",
    gradient: "linear-gradient(135deg, #10b981, #14b8a6)",
    label: "Emerald",
  },
  rose: {
    color: "#ec4899",
    softBg: "rgba(236, 72, 153, 0.14)",
    gradient: "linear-gradient(135deg, #ec4899, #f43f5e)",
    label: "Rose",
  },
} as const satisfies Record<string, ModulePalette>;

const MODULE_COLOR_MAP: Record<ModuleId, ModulePalette> = {
  diagnose: PALETTES.sapphire,
  benchmark: PALETTES.sapphire,
  monitor: PALETTES.sapphire,
  disks: PALETTES.cyan,
  files: PALETTES.cyan,
  backup: PALETTES.cyan,
  rescue: PALETTES.cyan,
  repair: PALETTES.indigo,
  privacy: PALETTES.indigo,
  startup: PALETTES.indigo,
  apps: PALETTES.indigo,
  system_info: PALETTES.indigo,
  battery: PALETTES.amber,
  thermals: PALETTES.amber,
  network: PALETTES.emerald,
  security: PALETTES.emerald,
  drivers: PALETTES.emerald,
  media_input: PALETTES.rose,
  trade: PALETTES.rose,
};

export function getModuleColor(moduleId: ModuleId | string): ModulePalette {
  return (MODULE_COLOR_MAP as Record<string, ModulePalette>)[moduleId] ?? PALETTES.sapphire;
}
