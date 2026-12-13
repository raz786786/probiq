import { getOemDiagnosticsGuide } from "../data/oemDiagnostics.ts";

export interface WarrantyApiKeys {
  dellClientId: string;
  dellClientSecret: string;
  hpApiKey: string;
  hpApiSecret: string;
}

export interface LiveWarrantyResult {
  status: "Active" | "Expired" | "Unverified";
  source: "live_api" | "oem_portal_fallback";
  expiryDate?: string;
  shipDate?: string;
  shipAgeMonths?: number;
  flaggedOldStock: boolean;
  message: string;
  portalUrl: string;
}

const KEYS_STORAGE_KEY = "probiq_warranty_keys_v1";

export function loadWarrantyApiKeys(): WarrantyApiKeys {
  try {
    const raw = typeof localStorage !== "undefined" ? localStorage.getItem(KEYS_STORAGE_KEY) : null;
    if (!raw) return { dellClientId: "", dellClientSecret: "", hpApiKey: "", hpApiSecret: "" };
    const parsed = JSON.parse(raw) as Partial<WarrantyApiKeys>;
    return {
      dellClientId: parsed.dellClientId ?? "",
      dellClientSecret: parsed.dellClientSecret ?? "",
      hpApiKey: parsed.hpApiKey ?? "",
      hpApiSecret: parsed.hpApiSecret ?? "",
    };
  } catch {
    return { dellClientId: "", dellClientSecret: "", hpApiKey: "", hpApiSecret: "" };
  }
}

export function saveWarrantyApiKeys(keys: WarrantyApiKeys): void {
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(KEYS_STORAGE_KEY, JSON.stringify(keys));
    }
  } catch {
    // Ignore
  }
}

export function computeShipAgeMonths(shipDateIso: string, nowMs = Date.now()): number | null {
  const t = Date.parse(shipDateIso);
  if (Number.isNaN(t)) return null;
  const diffDays = (nowMs - t) / (1000 * 60 * 60 * 24);
  if (diffDays < 0) return 0;
  return Math.round((diffDays / 30.4375) * 10) / 10;
}

interface HpItemShape {
  status?: string;
  warrantyStatus?: string;
  endDate?: string;
  warrantyEndDate?: string;
  expiryDate?: string;
  shipDate?: string;
  startDate?: string;
  warrantyStartDate?: string;
}

export function parseHpWarrantyResponse(
  payload: unknown,
  portalUrl = "https://support.hp.com/us-en/check-warranty",
  nowMs = Date.now()
): LiveWarrantyResult {
  const root = payload as
    | HpItemShape
    | HpItemShape[]
    | { offers?: HpItemShape[]; items?: HpItemShape[]; warranties?: HpItemShape[] };
  const list: HpItemShape[] = Array.isArray(root)
    ? root
    : Array.isArray((root as { offers?: HpItemShape[] })?.offers)
      ? (root as { offers: HpItemShape[] }).offers
      : Array.isArray((root as { items?: HpItemShape[] })?.items)
        ? (root as { items: HpItemShape[] }).items
        : Array.isArray((root as { warranties?: HpItemShape[] })?.warranties)
          ? (root as { warranties: HpItemShape[] }).warranties
          : root && typeof root === "object"
            ? [root as HpItemShape]
            : [];

  if (list.length === 0) {
    return {
      status: "Unverified",
      source: "oem_portal_fallback",
      flaggedOldStock: false,
      message: "HP API returned no warranty items for this serial.",
      portalUrl,
    };
  }

  const endDates = list
    .map((i) => i.endDate ?? i.warrantyEndDate ?? i.expiryDate)
    .filter((d): d is string => Boolean(d));
  const shipRaw = list
    .map((i) => i.shipDate ?? i.startDate ?? i.warrantyStartDate)
    .filter((d): d is string => Boolean(d))
    .sort()[0];
  const latestEnd = endDates.sort().pop();
  const explicitActive = list.some((i) => {
    const s = (i.status ?? i.warrantyStatus ?? "").toLowerCase();
    return s === "active" || s === "in warranty" || s === "valid";
  });
  const dateActive = latestEnd ? Date.parse(latestEnd) > nowMs : false;
  const active = explicitActive || dateActive;

  const shipAgeMonths = shipRaw ? computeShipAgeMonths(shipRaw, nowMs) ?? undefined : undefined;
  const flaggedOldStock = (shipAgeMonths ?? 0) >= 12;

  return {
    status: active ? "Active" : "Expired",
    source: "live_api",
    expiryDate: latestEnd?.slice(0, 10),
    shipDate: shipRaw?.slice(0, 10),
    shipAgeMonths,
    flaggedOldStock,
    message: `HP API verified: ${active ? "Active" : "Expired"}${
      latestEnd ? ` (ends ${latestEnd.slice(0, 10)})` : ""
    }${shipAgeMonths != null ? ` · Shipped ${shipAgeMonths} mo ago` : ""}${
      flaggedOldStock ? " — OLD STOCK (>=12 mo)" : ""
    }`,
    portalUrl,
  };
}

export async function testHpWarrantyConnection(
  apiKey: string,
  apiSecret: string
): Promise<{ ok: boolean; message: string }> {
  if (!apiKey.trim() || !apiSecret.trim()) {
    return { ok: false, message: "Enter both HP API Key and HP API Secret first." };
  }
  try {
    const basic = btoa(`${apiKey.trim()}:${apiSecret.trim()}`);
    const tokenRes = await fetch("https://warranty.api.hp.com/oauth/v1/token", {
      method: "POST",
      headers: {
        Authorization: `Basic ${basic}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: "grant_type=client_credentials",
    });
    if (!tokenRes.ok) {
      return { ok: false, message: `HP OAuth returned HTTP ${tokenRes.status}` };
    }
    const json = (await tokenRes.json()) as { access_token?: string };
    return json.access_token
      ? { ok: true, message: "Connected — HP OAuth token issued." }
      : { ok: false, message: "HP OAuth succeeded but returned no access_token." };
  } catch (e) {
    return { ok: false, message: `HP connection error: ${String(e)}` };
  }
}

export async function lookupHpWarranty(
  serial: string,
  apiKey: string,
  apiSecret: string
): Promise<LiveWarrantyResult> {
  const portalUrl = getOemDiagnosticsGuide("HP").supportUrl;
  try {
    const basic = btoa(`${apiKey.trim()}:${apiSecret.trim()}`);
    const tokenRes = await fetch("https://warranty.api.hp.com/oauth/v1/token", {
      method: "POST",
      headers: {
        Authorization: `Basic ${basic}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: "grant_type=client_credentials",
    });
    if (!tokenRes.ok) {
      return {
        status: "Unverified",
        source: "oem_portal_fallback",
        flaggedOldStock: false,
        message: `HP API returned ${tokenRes.status} — check your HP key/secret in Settings.`,
        portalUrl,
      };
    }
    const tok = (await tokenRes.json()) as { access_token?: string };
    if (!tok.access_token) {
      return {
        status: "Unverified",
        source: "oem_portal_fallback",
        flaggedOldStock: false,
        message: "HP OAuth did not issue an access token — check Settings.",
        portalUrl,
      };
    }
    const queryRes = await fetch("https://warranty.api.hp.com/productwarranty/v2/queries", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${tok.access_token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify([{ sn: serial.trim() }]),
    });
    if (!queryRes.ok) {
      return {
        status: "Unverified",
        source: "oem_portal_fallback",
        flaggedOldStock: false,
        message: `HP API returned ${queryRes.status} — check your key in Settings.`,
        portalUrl,
      };
    }
    const payload = await queryRes.json();
    return parseHpWarrantyResponse(payload, portalUrl);
  } catch (e) {
    return {
      status: "Unverified",
      source: "oem_portal_fallback",
      flaggedOldStock: false,
      message: `HP API network error (${String(e)}) — use HP portal link below.`,
      portalUrl,
    };
  }
}

export async function lookupLiveWarranty(
  manufacturer: string,
  serial: string
): Promise<LiveWarrantyResult> {
  const oem = getOemDiagnosticsGuide(manufacturer);
  const mfg = manufacturer.toLowerCase();
  const keys = loadWarrantyApiKeys();

  if (!serial || serial.trim().length < 4) {
    return {
      status: "Unverified",
      source: "oem_portal_fallback",
      flaggedOldStock: false,
      message: "No BIOS serial detected — check bottom-case label manually.",
      portalUrl: oem.supportUrl,
    };
  }

  if (mfg.includes("hp") || mfg.includes("hewlett")) {
    if (keys.hpApiKey.trim() && keys.hpApiSecret.trim()) {
      return lookupHpWarranty(serial, keys.hpApiKey, keys.hpApiSecret);
    }
    return {
      status: "Unverified",
      source: "oem_portal_fallback",
      flaggedOldStock: false,
      message: "HP live lookup is built but has not been proven with a real key yet — tap Test HP connection in Settings to prove it.",
      portalUrl: oem.supportUrl,
    };
  }

  if (mfg.includes("dell")) {
    if (!keys.dellClientId.trim() || !keys.dellClientSecret.trim()) {
      return {
        status: "Unverified",
        source: "oem_portal_fallback",
        flaggedOldStock: false,
        message: "Add a Dell TechDirect key in Settings for a live lookup (or use Dell Support link below).",
        portalUrl: oem.supportUrl,
      };
    }
    try {
      const tokenRes = await fetch("https://apigtwb2c.us.dell.com/auth/oauth/v2/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: `grant_type=client_credentials&client_id=${encodeURIComponent(
          keys.dellClientId.trim()
        )}&client_secret=${encodeURIComponent(keys.dellClientSecret.trim())}`,
      });
      if (!tokenRes.ok) {
        return {
          status: "Unverified",
          source: "oem_portal_fallback",
          flaggedOldStock: false,
          message: `Dell API returned ${tokenRes.status} — check your key in Settings.`,
          portalUrl: oem.supportUrl,
        };
      }
      const tok = (await tokenRes.json()) as { access_token?: string };
      if (tok.access_token) {
        const assetRes = await fetch(
          `https://apigtwb2c.us.dell.com/PROD/sbil/eapi/v5/asset-entitlements?servicetags=${encodeURIComponent(serial.trim())}`,
          { headers: { Authorization: `Bearer ${tok.access_token}` } }
        );
        if (!assetRes.ok) {
          return {
            status: "Unverified",
            source: "oem_portal_fallback",
            flaggedOldStock: false,
            message: `Dell Asset API returned ${assetRes.status} — check your key in Settings.`,
            portalUrl: oem.supportUrl,
          };
        }
        const data = (await assetRes.json()) as Array<{
          shipDate?: string;
          entitlements?: Array<{ endDate?: string }>;
        }>;
        const first = data[0];
        const shipDate = first?.shipDate;
        const endDates = (first?.entitlements ?? [])
          .map((e) => e.endDate)
          .filter((d): d is string => Boolean(d));
        const latestEnd = endDates.sort().pop();
        const active = latestEnd ? Date.parse(latestEnd) > Date.now() : false;
        const shipAgeMonths = shipDate ? computeShipAgeMonths(shipDate) ?? undefined : undefined;
        const flaggedOldStock = (shipAgeMonths ?? 0) >= 12;
        return {
          status: active ? "Active" : "Expired",
          source: "live_api",
          expiryDate: latestEnd?.slice(0, 10),
          shipDate: shipDate?.slice(0, 10),
          shipAgeMonths,
          flaggedOldStock,
          message: `Dell API verified: ${active ? "Active" : "Expired"}${
            latestEnd ? ` (ends ${latestEnd.slice(0, 10)})` : ""
          }${shipAgeMonths != null ? ` · Shipped ${shipAgeMonths} mo ago` : ""}${
            flaggedOldStock ? " — OLD STOCK (>=12 mo)" : ""
          }`,
          portalUrl: oem.supportUrl,
        };
      }
    } catch (e) {
      return {
        status: "Unverified",
        source: "oem_portal_fallback",
        flaggedOldStock: false,
        message: `Dell API error (${String(e)}) — use Dell Support link below.`,
        portalUrl: oem.supportUrl,
      };
    }
  }

  return {
    status: "Unverified",
    source: "oem_portal_fallback",
    flaggedOldStock: false,
    message:
      mfg.includes("lenovo")
        ? "Lenovo has no public warranty API — use Lenovo Warranty Lookup link below."
        : "Use OEM Support Lookup link below (Dell live API supported; HP code complete, not yet proven live in Settings).",
    portalUrl: oem.supportUrl,
  };
}
