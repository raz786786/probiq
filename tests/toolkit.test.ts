import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  ALL_UNIFIED_TOOLS,
  TOOLKIT_MODULES,
  TOOLKIT_TOOLS,
  getToolsForModule,
  searchAll,
} from "../src/data/toolkit/catalog.ts";

describe("Probiq 4.0 Universal Toolkit catalog", () => {
  it("exposes at least 19 modules and 280+ unique valid tools", () => {
    assert.ok(
      TOOLKIT_MODULES.length >= 19,
      `Expected >= 19 modules, got ${TOOLKIT_MODULES.length}`
    );
    assert.ok(
      ALL_UNIFIED_TOOLS.length >= 280,
      `Expected >= 280 total tools (toolkit + legacy), got ${ALL_UNIFIED_TOOLS.length}`
    );

    const moduleSectionMap = new Map<string, Set<string>>();
    for (const m of TOOLKIT_MODULES) {
      moduleSectionMap.set(m.id, new Set(m.sections.map((s) => s.id)));
      const modTools = getToolsForModule(m.id);
      assert.ok(
        modTools.length >= 3,
        `Module '${m.id}' expected >= 3 tools, got ${modTools.length}`
      );
    }

    const seenIds = new Set<string>();
    const validEffects = new Set(["read_only", "changes_settings", "erases_data"]);
    for (const item of ALL_UNIFIED_TOOLS) {
      assert.ok(!seenIds.has(item.id), `Duplicate tool id '${item.id}'`);
      seenIds.add(item.id);
      assert.ok(
        moduleSectionMap.has(item.module),
        `Tool '${item.id}' references unknown module '${item.module}'`
      );
      const secs = moduleSectionMap.get(item.module)!;
      assert.ok(
        secs.has(item.section),
        `Tool '${item.id}' (${item.source}) references unknown section '${item.section}' in module '${item.module}'`
      );
      assert.ok(validEffects.has(item.effect), `Invalid effect on '${item.id}'`);
    }

    for (const t of TOOLKIT_TOOLS) {
      const secs = moduleSectionMap.get(t.module)!;
      assert.ok(
        secs.has(t.section),
        `Toolkit tool '${t.id}' references unknown section '${t.section}' in module '${t.module}'`
      );
      if (t.effect === "erases_data") {
        assert.ok(
          t.confirm_template && t.confirm_template.trim().length > 0,
          `erases_data tool '${t.id}' must define confirm_template`
        );
      }
    }
  });

  it("finds core laptop problems and utilities via searchAll", () => {
    const queries = [
      "format",
      "partition",
      "debloat",
      "startup",
      "winget",
      "duplicate",
      "dns",
      "restore point",
      "bitlocker",
      "no sound",
    ];
    for (const q of queries) {
      const hits = searchAll(q);
      assert.ok(hits.length >= 1, `searchAll("${q}") returned 0 hits`);
    }
  });
});
