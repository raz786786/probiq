export type PriceCountryCode = "PK" | "US" | "UK" | "AE" | "IN" | "CA" | "DE";

export type PriceMatchMode = "cpu-gpu" | "model" | "cpu";

export interface PriceCountryOption {
  code: PriceCountryCode;
  label: string;
}

export const PRICE_COUNTRIES: PriceCountryOption[] = [
  { code: "PK", label: "Pakistan" },
  { code: "US", label: "United States" },
  { code: "UK", label: "United Kingdom" },
  { code: "AE", label: "UAE" },
  { code: "IN", label: "India" },
  { code: "CA", label: "Canada" },
  { code: "DE", label: "Germany" },
];

export interface MarketplaceLink {
  name: string;
  domain: string;
  url: string;
  note: string;
}

export interface PriceSearchQueryResult {
  query: string;
  error?: string;
  scoreBreakdown: string;
}

export function buildPriceSearchQuery(input: {
  mode: PriceMatchMode;
  model: string;
  cpu: string;
  gpu: string;
  ramGb: string;
}): PriceSearchQueryResult {
  const model = input.model.trim();
  const cpu = input.cpu.trim();
  const gpu = input.gpu.trim();
  const ramGb = input.ramGb.trim();

  if (input.mode === "model") {
    if (!model) {
      return {
        query: "",
        error:
          'Type the model name first, or switch Match by to "Same CPU + GPU" — Probiq will not guess a model.',
        scoreBreakdown: "Model 20 + CPU 40 + GPU 30",
      };
    }
    return {
      query: model,
      scoreBreakdown: "Model 20 + CPU 40 + GPU 30",
    };
  }

  if (input.mode === "cpu") {
    const query = `${cpu} laptop ${ramGb ? `${ramGb}GB RAM` : ""}`.replace(/\s+/g, " ").trim();
    return {
      query,
      scoreBreakdown: "CPU 40 + RAM 10",
    };
  }

  const query = `${cpu} ${gpu} laptop`.replace(/\s+/g, " ").trim();
  return {
    query,
    scoreBreakdown: "CPU 40 + GPU 30 + RAM 10",
  };
}

export function buildMarketplaceListings(
  country: PriceCountryCode,
  query: string
): MarketplaceLink[] {
  const q = query.trim();
  const enc = encodeURIComponent(q);

  switch (country) {
    case "PK":
      return [
        {
          name: "Daraz Pakistan",
          domain: "daraz.pk",
          url: `https://www.daraz.pk/catalog/?q=${enc}`,
          note: "daraz.pk · live listings and prices open in your browser",
        },
        {
          name: "OLX Pakistan",
          domain: "olx.com.pk",
          url: `https://www.olx.com.pk/items/q-${encodeURIComponent(q.replace(/\s+/g, "-"))}`,
          note: "olx.com.pk · live used listings open in your browser",
        },
        {
          name: "Google — Pakistan listings",
          domain: "google.com",
          url: `https://www.google.com/search?q=${encodeURIComponent(`${q} price in Pakistan buy`)}`,
          note: "google.com · local Pakistan shop results",
        },
      ];
    case "US":
      return [
        {
          name: "eBay — sold listings (real prices)",
          domain: "ebay.com",
          url: `https://www.ebay.com/sch/i.html?_nkw=${enc}&LH_Sold=1&LH_Complete=1`,
          note: "ebay.com · completed/sold listings show what buyers actually paid",
        },
        {
          name: "eBay — for sale now",
          domain: "ebay.com",
          url: `https://www.ebay.com/sch/i.html?_nkw=${enc}`,
          note: "ebay.com · current active listings",
        },
        {
          name: "Google Shopping",
          domain: "google.com",
          url: `https://www.google.com/search?tbm=shop&q=${enc}`,
          note: "google.com · live retailer prices",
        },
      ];
    case "UK":
      return [
        {
          name: "eBay UK — sold listings",
          domain: "ebay.co.uk",
          url: `https://www.ebay.co.uk/sch/i.html?_nkw=${enc}&LH_Sold=1&LH_Complete=1`,
          note: "ebay.co.uk · completed/sold prices",
        },
        {
          name: "Google Shopping UK",
          domain: "google.co.uk",
          url: `https://www.google.co.uk/search?tbm=shop&q=${enc}`,
          note: "google.co.uk · UK listings",
        },
      ];
    case "AE":
      return [
        {
          name: "Amazon UAE",
          domain: "amazon.ae",
          url: `https://www.amazon.ae/s?k=${enc}`,
          note: "amazon.ae · live UAE listings",
        },
        {
          name: "Google — UAE listings",
          domain: "google.com",
          url: `https://www.google.com/search?q=${encodeURIComponent(`${q} price UAE buy`)}`,
          note: "google.com · UAE shop results",
        },
      ];
    case "IN":
      return [
        {
          name: "Amazon India",
          domain: "amazon.in",
          url: `https://www.amazon.in/s?k=${enc}`,
          note: "amazon.in · live India listings",
        },
        {
          name: "Google — India listings",
          domain: "google.com",
          url: `https://www.google.com/search?q=${encodeURIComponent(`${q} price in India buy`)}`,
          note: "google.com · India shop results",
        },
      ];
    case "CA":
      return [
        {
          name: "eBay Canada — sold listings",
          domain: "ebay.ca",
          url: `https://www.ebay.ca/sch/i.html?_nkw=${enc}&LH_Sold=1&LH_Complete=1`,
          note: "ebay.ca · completed/sold prices",
        },
        {
          name: "Google Shopping Canada",
          domain: "google.ca",
          url: `https://www.google.ca/search?tbm=shop&q=${enc}`,
          note: "google.ca · Canada listings",
        },
      ];
    case "DE":
      return [
        {
          name: "eBay Germany — sold listings",
          domain: "ebay.de",
          url: `https://www.ebay.de/sch/i.html?_nkw=${enc}&LH_Sold=1&LH_Complete=1`,
          note: "ebay.de · completed/sold prices",
        },
        {
          name: "Google Shopping Germany",
          domain: "google.de",
          url: `https://www.google.de/search?tbm=shop&q=${enc}`,
          note: "google.de · Germany listings",
        },
      ];
  }
}
