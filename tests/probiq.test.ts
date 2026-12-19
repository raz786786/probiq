import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { matchModelBaseline, MODEL_BASELINES } from "../src/data/modelBaselines.ts";
import { getOemDiagnosticsGuide } from "../src/data/oemDiagnostics.ts";
import {
  formatRepairCost,
  getPlainEnglishGuide,
  getRepairCostRange,
} from "../src/data/plainEnglishGuides.ts";
import { computeShipAgeMonths, parseHpWarrantyResponse } from "../src/services/warrantyApi.ts";
import { buildMarketplaceListings, buildPriceSearchQuery } from "../src/services/priceFinder.ts";
import { LANGUAGES, formatTemp, isRtlLanguage, t } from "../src/i18n/translations.ts";
import { PROBLEM_GROUPS, classifyHonestLabel, getProblemGroupForTest } from "../src/data/problemGroups.ts";
import { BUYER_MODE_STEPS, computeBuyerModeVerdict } from "../src/data/buyerModeSteps.ts";
import {
  EXCLUDED_ON_PURPOSE,
  PROBIQ_TOOLS,
  searchProbiqTools,
} from "../src/data/probiqTools.ts";
import { TOOLKIT_MODULES } from "../src/data/toolkit/catalog.ts";
import {
  classifyFanAcoustic,
  classifySpeakerDistortion,
  computeBatteryTruthHealth,
  getVramSampleRegions,
  summarizeBand,
} from "../src/utils/diagnosticsLogic.ts";

describe("Probiq frontend domain logic", () => {
  it("matches curated laptop baselines without silent fallback when unknown", () => {
    const t480 = matchModelBaseline("20L5CTO1WW ThinkPad T480", "i5-8350U");
    assert.ok(t480);
    assert.equal(t480.id, "thinkpad-t480");
    assert.ok(t480.knownTraps.length >= 2);
    assert.equal(t480.solderedRam, false);
    assert.equal(t480.batteryWearP10P90.length, 2);

    const unknown = matchModelBaseline("Nonexistent Brand Model XYZ", "Generic CPU");
    assert.equal(unknown, null);
    assert.equal(MODEL_BASELINES.length, 12);
  });

  it("maps OEM diagnostics guides cleanly and uses 'other' for unknown vendors", () => {
    assert.equal(getOemDiagnosticsGuide("LENOVO").brandKey, "lenovo");
    assert.equal(getOemDiagnosticsGuide("Hewlett-Packard").brandKey, "hp");
    const unknown = getOemDiagnosticsGuide("Custom Whitebox PC");
    assert.equal(unknown.brandKey, "other");
  });

  it("formats PKR & USD repair cost estimates consistently", () => {
    const guide = getPlainEnglishGuide("battery_voltage_drop");
    const usd = getRepairCostRange(guide, "USD");
    const pkr = getRepairCostRange(guide, "PKR");
    assert.deepEqual(usd, [60, 140]);
    assert.deepEqual(pkr, [12000, 25000]);
    assert.ok(formatRepairCost(pkr!, "PKR").includes("PKR 12,000"));
    assert.ok(formatRepairCost(usd!, "USD").includes("$60–$140"));
  });

  it("computes 5 distinct VRAM sampling zones across corners and center", () => {
    const regions = getVramSampleRegions(2048, 64);
    assert.equal(regions.length, 5);
    assert.deepEqual(
      regions.map((r) => [r.ox, r.oy]),
      [
        [0, 0],
        [1984, 0],
        [992, 992],
        [0, 1984],
        [1984, 1984],
      ]
    );
  });

  it("distinguishes coil whine from tonal bearing rattle and broadband airflow", () => {
    const low = summarizeBand([-75, -72, -70], "Low", "80-250");
    const mid = summarizeBand([-70, -68, -66, -65], "Mid", "250-900");
    const highMid = summarizeBand([-72, -70, -68], "HighMid", "900-2000");
    const whineSpike = summarizeBand([-75, -74, -72, -40], "Whine", "2k-15k");
    assert.equal(classifyFanAcoustic(low, mid, highMid, whineSpike).kind, "coil_whine");

    const quietWhine = summarizeBand([-75, -74, -72], "Whine", "2k-15k");
    const rattleSpike = summarizeBand([-72, -70, -68, -42], "Mid", "250-900");
    assert.equal(classifyFanAcoustic(low, rattleSpike, highMid, quietWhine).kind, "bearing_rattle");

    const flatAirflow = summarizeBand([-54, -53, -52, -51], "Mid", "250-900");
    assert.equal(classifyFanAcoustic(low, flatAirflow, highMid, quietWhine).kind, "airflow");
  });

  it("classifies blown speaker cone vs loose grille vs DPC vs DSP clipping", () => {
    assert.equal(classifySpeakerDistortion(["hz100", "hz440"], false, false).kind, "blown_cone");
    assert.equal(classifySpeakerDistortion(["hz1000"], false, false).kind, "loose_grille");
    assert.equal(classifySpeakerDistortion([], true, false).kind, "dpc_driver");
    assert.equal(classifySpeakerDistortion([], false, true).kind, "dsp_clipping");
    assert.equal(classifySpeakerDistortion([], false, false).kind, "clean");
  });

  it("warranty_hp_call_parses_expiry_and_ship_date", () => {
    const now = Date.parse("2026-12-14T00:00:00Z");
    const activeOldStock = parseHpWarrantyResponse(
      {
        offers: [
          {
            warrantyStatus: "Active",
            shipDate: "2025-09-01T00:00:00Z",
            endDate: "2028-09-01T00:00:00Z",
          },
        ],
      },
      "https://support.hp.com/us-en/check-warranty",
      now
    );
    assert.equal(activeOldStock.status, "Active");
    assert.equal(activeOldStock.source, "live_api");
    assert.equal(activeOldStock.expiryDate, "2028-09-01");
    assert.equal(activeOldStock.shipDate, "2025-09-01");
    assert.equal(activeOldStock.flaggedOldStock, true);
    assert.ok((activeOldStock.shipAgeMonths ?? 0) >= 12);

    const expired = parseHpWarrantyResponse(
      [{ status: "Expired", startDate: "2022-01-01", endDate: "2024-01-01" }],
      "https://support.hp.com/us-en/check-warranty",
      now
    );
    assert.equal(expired.status, "Expired");
    assert.equal(computeShipAgeMonths("2025-10-14T00:00:00Z", now)! >= 13.5, true);
  });

  it("builds honest Price Finder search queries without guessing blank model names", () => {
    const cpuGpu = buildPriceSearchQuery({
      mode: "cpu-gpu",
      model: "",
      cpu: "i7-6500U",
      gpu: "R5 M335",
      ramGb: "12",
    });
    assert.equal(cpuGpu.error, undefined);
    assert.equal(cpuGpu.query, "i7-6500U R5 M335 laptop");
    assert.equal(cpuGpu.scoreBreakdown, "CPU 40 + GPU 30 + RAM 10");

    const cpuOnly = buildPriceSearchQuery({
      mode: "cpu",
      model: "",
      cpu: "i7-6500U",
      gpu: "R5 M335",
      ramGb: "12",
    });
    assert.equal(cpuOnly.query, "i7-6500U laptop 12GB RAM");
    assert.equal(cpuOnly.scoreBreakdown, "CPU 40 + RAM 10");

    const blankModel = buildPriceSearchQuery({
      mode: "model",
      model: "   ",
      cpu: "i7-6500U",
      gpu: "R5 M335",
      ramGb: "12",
    });
    assert.equal(blankModel.query, "");
    assert.ok(blankModel.error?.includes("will not guess a model"));

    const namedModel = buildPriceSearchQuery({
      mode: "model",
      model: "Dell Inspiron 5559",
      cpu: "i7-6500U",
      gpu: "R5 M335",
      ramGb: "12",
    });
    assert.equal(namedModel.error, undefined);
    assert.equal(namedModel.query, "Dell Inspiron 5559");
  });

  it("builds marketplace listing URLs for Pakistan and eBay sold listings", () => {
    const pk = buildMarketplaceListings("PK", "i7-6500U R5 M335 laptop");
    assert.equal(pk.length, 3);
    assert.equal(pk[0].domain, "daraz.pk");
    assert.ok(pk[0].url.includes("https://www.daraz.pk/catalog/?q=i7-6500U%20R5%20M335%20laptop"));
    assert.equal(pk[1].domain, "olx.com.pk");
    assert.ok(pk[1].url.includes("https://www.olx.com.pk/items/q-i7-6500U-R5-M335-laptop"));

    const us = buildMarketplaceListings("US", "i7-6500U laptop");
    assert.equal(us.length, 3);
    assert.ok(us[0].url.includes("LH_Sold=1&LH_Complete=1"));
    assert.ok(us[0].url.includes("_nkw=i7-6500U%20laptop"));
  });

  it("supports 8 languages with RTL for Urdu and Arabic and C/F conversion", () => {
    assert.equal(LANGUAGES.length, 8);
    assert.equal(isRtlLanguage("ur"), true);
    assert.equal(isRtlLanguage("ar"), true);
    assert.equal(isRtlLanguage("en"), false);
    assert.equal(t("en", "dash.question"), "Is this Windows laptop healthy?");
    assert.notEqual(t("ur", "menu.dashboard"), "Dashboard");
    assert.equal(formatTemp(50, "C"), "50.0°C");
    assert.equal(formatTemp(50, "F"), "122.0°F");
  });

  it("groups tests into 10 symptom categories with honest evidence labels", () => {
    assert.equal(PROBLEM_GROUPS.length, 10);
    assert.equal(getProblemGroupForTest("battery_voltage_drop", "Power & Battery"), "battery");
    assert.equal(getProblemGroupForTest("cpu", "CPU & Processor"), "slow");
    assert.equal(getProblemGroupForTest("ssd_tbw_endurance", "Storage (SSD / HDD)"), "storage");
    assert.equal(classifyHonestLabel("manual_hinge", "interactive", "pass"), "Cannot verify in software");
    assert.equal(classifyHonestLabel("npu_ai_readiness", "auto", "pass"), "Consistent");
    assert.equal(classifyHonestLabel("cpu", "auto", "pending"), "Not checked");
    assert.equal(classifyHonestLabel("cpu", "auto", "pass"), "Verified");

    const eur = formatRepairCost([100, 200], "EUR");
    assert.ok(eur.includes("€100–€200"));
  });

  it("enforces exact 11 Buyer Mode steps and blocks Buy on swelling or serial mismatch", () => {
    assert.equal(BUYER_MODE_STEPS.length, 11);
    assert.deepEqual(
      BUYER_MODE_STEPS.map((s) => s.id),
      [
        "cold_boot",
        "specs_vs_listing",
        "screen_full_brightness",
        "every_key",
        "trackpad_corners_click",
        "ports_usb_charger",
        "media_wireless",
        "battery_truth",
        "ssd_smart",
        "thermal_stress_fans",
        "serial_triple_match",
      ]
    );
    const swollen = computeBuyerModeVerdict({
      swellingDetected: true,
      serialMismatch: false,
      mdmOrComputraceLocked: false,
      criticalFails: 0,
      warnings: 0,
    });
    assert.equal(swollen.verdict, "PASS");
    assert.ok(swollen.reasons.some((r) => r.includes("swelling")));

    assert.equal(computeBatteryTruthHealth(40000, 50000), 80.0);
    assert.equal(computeBatteryTruthHealth(34200, 48000), 71.3);
  });

  it("exposes 19 Probiq 4.0 modules, symptom/problem search, and zero excluded bloatware", () => {
    assert.equal(TOOLKIT_MODULES.length, 19);
    assert.ok(PROBIQ_TOOLS.length >= 20);
    assert.ok(EXCLUDED_ON_PURPOSE.length >= 4);

    assert.ok(searchProbiqTools("no sound").length >= 1);
    assert.ok(searchProbiqTools("battery").some((item) => item.id === "battery_truth"));
    assert.ok(searchProbiqTools("BD PROCHOT").length >= 1);
    assert.ok(searchProbiqTools("BitLocker").some((item) => item.id === "bitlocker_guard"));
    assert.ok(
      searchProbiqTools("Secure Boot 2023").some((item) => item.id === "secure_boot_certificate_check")
    );

    const forbidden = ["registry cleaner", "ram booster", "driver updater", "disable defender"];
    for (const tool of PROBIQ_TOOLS) {
      const hay = `${tool.id} ${tool.name}`.toLowerCase();
      for (const word of forbidden) {
        assert.equal(
          hay.includes(word),
          false,
          `Tool ${tool.id} (${tool.name}) must not ship excluded tool pattern '${word}'`
        );
      }
    }

    // 5-menu + pinned + skip translations exist across RTL languages (Urdu & Arabic)
    for (const lang of ["ur", "ar"] as const) {
      assert.equal(isRtlLanguage(lang), true);
      assert.notEqual(t(lang, "menu.home"), "Home");
      assert.notEqual(t(lang, "menu.allTools"), "All tools");
      assert.notEqual(t(lang, "menu.problems"), "Problems");
      assert.notEqual(t(lang, "menu.reports"), "Reports");
      assert.notEqual(t(lang, "menu.settings"), "Settings");
      assert.notEqual(t(lang, "menu.pinned"), "Pinned modules");
      assert.notEqual(t(lang, "nav.skip"), "Skip to main content");
    }
  });
});
