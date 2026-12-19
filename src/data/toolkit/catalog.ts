import rawCatalog from "./catalog.json" with { type: "json" };
import { resolveLegacyModuleId, resolveLegacySectionId, type ModuleId, type ToolEffect } from "../modules.ts";
import { PROBIQ_TOOLS, type ToolDef as LegacyToolDef } from "../probiqTools.ts";

export type ParamType =
  | "disk_number"
  | "drive_letter"
  | "text"
  | "choice"
  | "number"
  | "folder"
  | "boolean"
  | "host"
  | "winget_id"
  | "device_id";

export interface CatalogParamDef {
  key: string;
  label: string;
  type: ParamType;
  required: boolean;
  choices?: string[];
  default?: string;
}

export interface CatalogSectionDef {
  id: string;
  title: string;
}

export interface CatalogModuleDef {
  id: ModuleId;
  name: string;
  icon: string;
  summary: string;
  sections: CatalogSectionDef[];
}

export interface CatalogToolDef {
  id: string;
  module: ModuleId;
  section: string;
  name: string;
  plain: string;
  technical: string;
  effect: ToolEffect;
  os: ("windows" | "linux" | "macos")[];
  admin: boolean;
  est_seconds: number;
  keywords: string[];
  params: CatalogParamDef[];
  confirm_template?: string;
}

export interface UnifiedToolItem {
  source: "toolkit" | "legacy";
  id: string;
  module: ModuleId;
  section: string;
  name: string;
  plain: string;
  technical: string | null;
  effect: ToolEffect;
  os: ("windows" | "linux" | "macos")[];
  admin: boolean;
  est_seconds: number;
  keywords: string[];
  toolkitTool?: CatalogToolDef;
  legacyTool?: LegacyToolDef;
}

interface RawCatalog {
  version: number;
  modules: CatalogModuleDef[];
  tools: CatalogToolDef[];
}

const typedCatalog = rawCatalog as RawCatalog;

export const TOOLKIT_CATALOG_VERSION: number = typedCatalog.version;
export const TOOLKIT_MODULES: CatalogModuleDef[] = typedCatalog.modules;
export const TOOLKIT_TOOLS: CatalogToolDef[] = typedCatalog.tools;

export function getToolkitModule(id: string): CatalogModuleDef | undefined {
  return TOOLKIT_MODULES.find((m) => m.id === id);
}

export function getToolkitTool(id: string): CatalogToolDef | undefined {
  return TOOLKIT_TOOLS.find((t) => t.id === id);
}

export const ALL_UNIFIED_TOOLS: UnifiedToolItem[] = [
  ...PROBIQ_TOOLS.map<UnifiedToolItem>((legacy) => {
    const resolvedModule = resolveLegacyModuleId(legacy.id, legacy.module);
    return {
      source: "legacy",
      id: legacy.id,
      module: resolvedModule,
      section: resolveLegacySectionId(legacy.id, resolvedModule),
      name: legacy.name,
      plain: legacy.description,
      technical: legacy.technical_name,
      effect: legacy.effect,
      os: legacy.os,
      admin: false,
      est_seconds: 5,
      keywords: legacy.symptoms ?? [],
      legacyTool: legacy,
    };
  }),
  ...TOOLKIT_TOOLS.map<UnifiedToolItem>((tool) => ({
    source: "toolkit",
    id: tool.id,
    module: tool.module,
    section: tool.section,
    name: tool.name,
    plain: tool.plain,
    technical: tool.technical,
    effect: tool.effect,
    os: tool.os,
    admin: tool.admin,
    est_seconds: tool.est_seconds,
    keywords: tool.keywords,
    toolkitTool: tool,
  })),
];

export function getToolsForModule(moduleId: ModuleId): UnifiedToolItem[] {
  return ALL_UNIFIED_TOOLS.filter((item) => item.module === moduleId);
}

export function searchAll(
  query: string,
  opts?: { moduleId?: ModuleId | "all"; effect?: ToolEffect | "all" }
): UnifiedToolItem[] {
  const q = query.trim().toLowerCase();
  return ALL_UNIFIED_TOOLS.filter((item) => {
    if (opts?.moduleId && opts.moduleId !== "all" && item.module !== opts.moduleId) {
      return false;
    }
    if (opts?.effect && opts.effect !== "all" && item.effect !== opts.effect) {
      return false;
    }
    if (!q) return true;
    const mod = getToolkitModule(item.module);
    const haystack = [
      item.id,
      item.name,
      item.plain,
      item.technical ?? "",
      mod?.name ?? "",
      ...item.keywords,
    ]
      .join(" ")
      .toLowerCase();
    return haystack.includes(q);
  });
}
