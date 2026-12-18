import {
  Activity,
  ArchiveRestore,
  BatteryCharging,
  CircuitBoard,
  Cpu,
  FileCheck2,
  FolderSearch,
  Gauge,
  HardDrive,
  LifeBuoy,
  Lock,
  Monitor,
  Package,
  Rocket,
  ShieldCheck,
  Stethoscope,
  Thermometer,
  Wifi,
  Wrench,
} from "lucide-react";

const MODULE_ICONS: Record<string, typeof Wrench> = {
  Stethoscope,
  HardDrive,
  FolderSearch,
  Wrench,
  ShieldCheck,
  Rocket,
  Package,
  Cpu,
  Gauge,
  Activity,
  BatteryCharging,
  Thermometer,
  Wifi,
  Lock,
  CircuitBoard,
  ArchiveRestore,
  LifeBuoy,
  Monitor,
  FileCheck2,
};

export function getModuleIcon(iconName: string): typeof Wrench {
  return MODULE_ICONS[iconName] ?? Wrench;
}
