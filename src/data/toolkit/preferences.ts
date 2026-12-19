import type { ModuleId } from "../modules";

const PINNED_KEY = "probiq_pinned_modules_v1";
const RECENT_KEY = "probiq_recent_tools_v1";

export const DEFAULT_PINNED_MODULES: ModuleId[] = [
  "diagnose",
  "disks",
  "benchmark",
  "privacy",
];

export function loadPinnedModules(): ModuleId[] {
  try {
    const raw = typeof localStorage !== "undefined" ? localStorage.getItem(PINNED_KEY) : null;
    if (!raw) return DEFAULT_PINNED_MODULES;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return DEFAULT_PINNED_MODULES;
    return parsed.filter((x): x is ModuleId => typeof x === "string") as ModuleId[];
  } catch {
    return DEFAULT_PINNED_MODULES;
  }
}

export function savePinnedModules(mods: ModuleId[]): void {
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(PINNED_KEY, JSON.stringify(mods));
    }
  } catch {
    // Ignore storage errors
  }
}

export function togglePinnedModule(current: ModuleId[], id: ModuleId): ModuleId[] {
  const next = current.includes(id)
    ? current.filter((item) => item !== id)
    : [...current, id];
  savePinnedModules(next);
  return next;
}

export function loadRecentTools(): string[] {
  try {
    const raw = typeof localStorage !== "undefined" ? localStorage.getItem(RECENT_KEY) : null;
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((x): x is string => typeof x === "string").slice(0, 8);
  } catch {
    return [];
  }
}

export function recordRecentTool(toolId: string): string[] {
  const current = loadRecentTools().filter((id) => id !== toolId);
  const next = [toolId, ...current].slice(0, 8);
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(RECENT_KEY, JSON.stringify(next));
    }
  } catch {
    // Ignore storage errors
  }
  return next;
}
