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

  if (mfg.includes("dell") && keys.dellClientId.trim() && keys.dellClientSecret.trim()) {
    try {
      const tokenRes = await fetch("https://apigtwb2c.us.dell.com/auth/oauth/v2/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: `grant_type=client_credentials&client_id=${encodeURIComponent(
          keys.dellClientId.trim()
        )}&client_secret=${encodeURIComponent(keys.dellClientSecret.trim())}`,
      });
      if (tokenRes.ok) {
        const tok = (await tokenRes.json()) as { access_token?: string };
        if (tok.access_token) {
          const assetRes = await fetch(
            `https://apigtwb2c.us.dell.com/PROD/sbil/eapi/v5/asset-entitlements?servicetags=${encodeURIComponent(serial.trim())}`,
            { headers: { Authorization: `Bearer ${tok.access_token}` } }
          );
          if (assetRes.ok) {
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
        }
      }
    } catch {
      // Fall through to portal fallback cleanly
    }
  }

  return {
    status: "Unverified",
    source: "oem_portal_fallback",
    flaggedOldStock: false,
    message:
      "Add a shop-owned Dell TechDirect / HP Warranty API key in Settings for a live lookup (or use OEM Lookup link below — no shared key is ever shipped in Probiq).",
    portalUrl: oem.supportUrl,
  };
}
