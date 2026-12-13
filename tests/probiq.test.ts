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
import {
  classifyFanAcoustic,
  classifySpeakerDistortion,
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
});
