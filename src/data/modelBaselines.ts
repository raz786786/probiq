export interface ModelBaseline {
  id: string;
  matchTokens: string[];
  label: string;
  expectedCpuScore: [number, number];
  maxSafeLoadTempC: number;
  oemChargerWattage: number;
  typicalUsedPricePkr: string;
  ramSlots: string;
  solderedRam: boolean;
  m2Slots: number;
  wifiReplaceable: boolean;
  serviceManualUrl: string;
  knownTraps: string[];
}

export const MODEL_BASELINES: ModelBaseline[] = [
  {
    id: "thinkpad-t480",
    matchTokens: ["t480", "20l5", "20l6"],
    label: "Lenovo ThinkPad T480 (8th Gen Intel)",
    expectedCpuScore: [22000, 38000],
    maxSafeLoadTempC: 88,
    oemChargerWattage: 65,
    typicalUsedPricePkr: "PKR 52,000 – 72,000",
    ramSlots: "2× DDR4 SODIMM (up to 64 GB)",
    solderedRam: false,
    m2Slots: 1,
    wifiReplaceable: true,
    serviceManualUrl: "https://pcsupport.lenovo.com/us/en/products/laptops-and-netbooks/thinkpad-t-series-laptops/thinkpad-t480-type-20l5-20l6",
    knownTraps: [
      "Thunderbolt NVM firmware bug kills Type-C charging if unpatched — check Thunderbolt Router & USB-C charging both ports!",
      "Many refurbished units have external 24Wh battery missing or dead internal bridge battery.",
      "i5-8350U / i7-8550U uses 2x SODIMM slots (up to 64GB DDR4).",
    ],
  },
  {
    id: "thinkpad-t14-gen1-2",
    matchTokens: ["t14 gen 1", "t14 gen 2", "20s0", "20s1", "20w0", "20ud", "20xk"],
    label: "Lenovo ThinkPad T14 Gen 1 / Gen 2",
    expectedCpuScore: [34000, 62000],
    maxSafeLoadTempC: 92,
    oemChargerWattage: 65,
    typicalUsedPricePkr: "PKR 78,000 – 125,000",
    ramSlots: "1× Soldered (8/16GB) + 1× Free SODIMM",
    solderedRam: true,
    m2Slots: 1,
    wifiReplaceable: false,
    serviceManualUrl: "https://pcsupport.lenovo.com/us/en/products/laptops-and-netbooks/thinkpad-t-series-laptops/thinkpad-t14-type-20s0-20s1",
    knownTraps: [
      "One RAM stick is soldered (8GB or 16GB) + 1 open SODIMM slot — check Upgradeability test before assuming dual slots.",
      "Intel models often have Computrace/Absolute or corporate MDM left active — run Stolen/Lock Audit.",
    ],
  },
  {
    id: "thinkpad-x1-carbon",
    matchTokens: ["x1 carbon", "20kh", "20qd", "20u9", "20xw"],
    label: "Lenovo ThinkPad X1 Carbon (G6–G9)",
    expectedCpuScore: [26000, 60000],
    maxSafeLoadTempC: 90,
    oemChargerWattage: 65,
    typicalUsedPricePkr: "PKR 80,000 – 155,000",
    ramSlots: "0× Slots (100% Soldered LPDDR3/4x)",
    solderedRam: true,
    m2Slots: 1,
    wifiReplaceable: false,
    serviceManualUrl: "https://pcsupport.lenovo.com/us/en/products/laptops-and-netbooks/thinkpad-x-series-laptops/thinkpad-x1-carbon",
    knownTraps: [
      "RAM is 100% soldered (LPDDR3/LPDDR4x) — never buy 8GB expecting an upgrade.",
      "High corporate lease rate: strictly verify Clean Ownership & BIOS Supervisor Lock.",
    ],
  },
  {
    id: "latitude-5420-7420",
    matchTokens: ["latitude 5420", "latitude 7420", "latitude 5410", "latitude 7410"],
    label: "Dell Latitude 5420 / 7420 (11th Gen Intel)",
    expectedCpuScore: [36000, 56000],
    maxSafeLoadTempC: 92,
    oemChargerWattage: 65,
    typicalUsedPricePkr: "PKR 75,000 – 115,000",
    ramSlots: "5420: 2× SODIMM · 7420: 100% Soldered",
    solderedRam: false,
    m2Slots: 1,
    wifiReplaceable: true,
    serviceManualUrl: "https://www.dell.com/support/home/en-us/products",
    knownTraps: [
      "11th Gen i5/i7 runs hot on dried factory paste — watch 10-min core delta (>=12°C = repaste).",
      "Check Dell SupportAssist/BIOS Computrace & verify both USB-C Thunderbolt ports charge cleanly.",
    ],
  },
  {
    id: "elitebook-840-g7-g8",
    matchTokens: ["840 g7", "840 g8", "845 g7", "845 g8", "elitebook 840"],
    label: "HP EliteBook 840 / 845 G7–G8",
    expectedCpuScore: [35000, 64000],
    maxSafeLoadTempC: 90,
    oemChargerWattage: 65,
    typicalUsedPricePkr: "PKR 78,000 – 120,000",
    ramSlots: "2× DDR4 SODIMM (up to 64 GB)",
    solderedRam: false,
    m2Slots: 1,
    wifiReplaceable: true,
    serviceManualUrl: "https://support.hp.com/us-en/products",
    knownTraps: [
      "HP Sure Start / BIOS Admin Lock is very common on imported corporate pulls.",
      "Dual SODIMM slots up to 64GB — check RAM channels for single-stick downgrades.",
    ],
  },
  {
    id: "xps-15",
    matchTokens: ["xps 15", "xps 95", "9500", "9510", "9520", "9530"],
    label: "Dell XPS 15 Series",
    expectedCpuScore: [48000, 82000],
    maxSafeLoadTempC: 95,
    oemChargerWattage: 130,
    typicalUsedPricePkr: "PKR 165,000 – 320,000",
    ramSlots: "2× DDR4/DDR5 SODIMM",
    solderedRam: false,
    m2Slots: 2,
    wifiReplaceable: false,
    serviceManualUrl: "https://www.dell.com/support/home/en-us/products",
    knownTraps: [
      "Requires full 130W Dell Type-C/OEM brick — 65W/100W third-party chargers throttle GPU & drain battery under load.",
      "OLED configurations prone to taskbar burn-in (check 5% Dark Gray test!) and hinge chassis looseness.",
    ],
  },
  {
    id: "legion-5",
    matchTokens: ["legion 5", "legion pro", "15ach6", "15arh05", "16iah7"],
    label: "Lenovo Legion 5 / 5 Pro Gaming",
    expectedCpuScore: [52000, 88000],
    maxSafeLoadTempC: 94,
    oemChargerWattage: 230,
    typicalUsedPricePkr: "PKR 165,000 – 295,000",
    ramSlots: "2× DDR4/DDR5 SODIMM",
    solderedRam: false,
    m2Slots: 2,
    wifiReplaceable: true,
    serviceManualUrl: "https://pcsupport.lenovo.com/us/en",
    knownTraps: [
      "Needs OEM 230W/300W slim-tip charger; copy 135W bricks fail Combined Stress power hold.",
      "Check RTX dGPU for Event 4101 TDR resets & Code 43 faults.",
    ],
  },
  {
    id: "zephyrus-g14",
    matchTokens: ["zephyrus g14", "ga401", "ga402", "ga403"],
    label: "ASUS ROG Zephyrus G14",
    expectedCpuScore: [54000, 88000],
    maxSafeLoadTempC: 95,
    oemChargerWattage: 180,
    typicalUsedPricePkr: "PKR 175,000 – 310,000",
    ramSlots: "1× Soldered + 1× SODIMM (GA403 soldered)",
    solderedRam: true,
    m2Slots: 1,
    wifiReplaceable: true,
    serviceManualUrl: "https://rog.asus.com/support/",
    knownTraps: [
      "Liquid-metal models show high Core Delta (>=12°C) if liquid metal pooled — run Thermal-Paste Test!",
      "MediaTek Wi-Fi cards often swapped/unstable (check Wi-Fi Jitter & PHY Standard).",
    ],
  },
  {
    id: "macbook-m1-m3",
    matchTokens: ["macbook", "mac14", "mac15", "apple m1", "apple m2", "apple m3"],
    label: "Apple MacBook Air / Pro (M1–M3)",
    expectedCpuScore: [50000, 92000],
    maxSafeLoadTempC: 94,
    oemChargerWattage: 67,
    typicalUsedPricePkr: "PKR 175,000 – 420,000",
    ramSlots: "0× (Unified Soldered Memory)",
    solderedRam: true,
    m2Slots: 0,
    wifiReplaceable: false,
    serviceManualUrl: "https://support.apple.com/manuals",
    knownTraps: [
      "Check Apple MDM / Activation Lock carefully before paying.",
      "Zero post-purchase RAM or SSD upgrades — verify exact capacity & TBW.",
    ],
  },
];

export function matchModelBaseline(modelString: string, cpuString = ""): ModelBaseline | null {
  const hay = `${modelString} ${cpuString}`.toLowerCase();
  for (const item of MODEL_BASELINES) {
    if (item.matchTokens.some((tok) => hay.includes(tok))) {
      return item;
    }
  }
  return null;
}
