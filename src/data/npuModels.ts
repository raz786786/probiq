export interface NpuModelEntry {
  matchTokens: string[];
  modelLabel: string;
  vendorTops: number;
  source: string;
}

export const NPU_MODELS: NpuModelEntry[] = [
  {
    matchTokens: ["core ultra", "lunar lake", "200v", "258v", "268v", "288v"],
    modelLabel: "Intel Core Ultra Series 2 (NPU 4)",
    vendorTops: 48,
    source: "Intel ARK Lunar Lake NPU 4 spec (48 TOPS INT8)",
  },
  {
    matchTokens: ["core ultra", "meteor lake", "125h", "155h", "165h", "185h", "ai boost"],
    modelLabel: "Intel Core Ultra Series 1 (AI Boost)",
    vendorTops: 11,
    source: "Intel Meteor Lake NPU 3 spec (~10-11 TOPS INT8, below Copilot+ 40 TOPS)",
  },
  {
    matchTokens: ["ryzen ai 9", "ryzen ai 7", "hx 370", "hx 365", "strix"],
    modelLabel: "AMD Ryzen AI 300 Series (XDNA 2)",
    vendorTops: 50,
    source: "AMD XDNA 2 NPU spec (50-55 TOPS INT8)",
  },
  {
    matchTokens: ["ryzen 7 8845", "ryzen 9 8945", "7840", "7940", "8840"],
    modelLabel: "AMD Ryzen 7040/8040 Series (XDNA 1)",
    vendorTops: 16,
    source: "AMD XDNA 1 NPU spec (10-16 TOPS INT8, below Copilot+ 40 TOPS)",
  },
  {
    matchTokens: ["snapdragon x", "hexagon", "x1e", "x1p"],
    modelLabel: "Qualcomm Snapdragon X Elite/Plus (Hexagon NPU)",
    vendorTops: 45,
    source: "Qualcomm Snapdragon X Hexagon NPU spec (45 TOPS)",
  },
  {
    matchTokens: ["apple m4"],
    modelLabel: "Apple M4 Neural Engine",
    vendorTops: 38,
    source: "Apple M4 Neural Engine spec (macOS Core ML — not comparable to Windows Copilot+)",
  },
];

export function lookupNpuTops(modelOrCpu: string): NpuModelEntry | null {
  const hay = modelOrCpu.toLowerCase();
  for (const item of NPU_MODELS) {
    if (item.matchTokens.some((tok) => hay.includes(tok))) {
      return item;
    }
  }
  return null;
}
