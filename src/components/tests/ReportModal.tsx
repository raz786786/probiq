import { useState } from "react";
import { Download, ExternalLink, FileJson, FileSpreadsheet, FileText, X } from "lucide-react";
import {
  formatRepairCost,
  getPlainEnglishGuide,
  getRepairCostRange,
  type RepairCurrency,
} from "../../data/plainEnglishGuides";
import { exportLaptopReport } from "../../services/backend";
import type { LaptopReport } from "../../types/hardware";
import StatusBadge from "../StatusBadge";

interface ReportModalProps {
  report: LaptopReport;
  currency?: RepairCurrency;
  onClose: () => void;
  onToast: (msg: string) => void;
}

export default function ReportModal({
  report,
  currency: initialCurrency = "USD",
  onClose,
  onToast,
}: ReportModalProps) {
  const [exporting, setExporting] = useState(false);
  const [savedPath, setSavedPath] = useState<string | null>(null);
  const [currency, setCurrency] = useState<RepairCurrency>(initialCurrency);

  const passed = report.tests.filter((t) => t.status === "pass").length;
  const warnings = report.tests.filter((t) => t.status === "warning").length;
  const failed = report.tests.filter((t) => t.status === "fail").length;
  const pending = report.tests.length - passed - warnings - failed;

  const estRepair = report.tests
    .filter((t) => t.status === "fail")
    .reduce<[number, number]>(
      (acc, t) => {
        const c = getRepairCostRange(getPlainEnglishGuide(t.id), currency);
        if (c) {
          acc[0] += c[0];
          acc[1] += c[1];
        }
        return acc;
      },
      [0, 0]
    );

  const groupedComponents = (() => {
    const order = [
      "CPU & Processor",
      "Memory (RAM)",
      "Storage (SSD / HDD)",
      "Graphics (GPU)",
      "Power & Battery",
      "Thermals & Cooling",
      "Network & Wireless",
      "Display, Audio & Camera",
      "Input & External Ports",
      "Motherboard & Firmware",
      "OS, Security & Software",
    ];
    const cats = [
      ...order.filter((c) => report.tests.some((t) => t.category === c)),
      ...Array.from(new Set(report.tests.map((t) => t.category))).filter(
        (c) => !order.includes(c)
      ),
    ];
    return cats.map((category) => {
      const items = report.tests.filter((t) => t.category === category);
      const cFail = items.filter((t) => t.status === "fail").length;
      const cWarn = items.filter((t) => t.status === "warning").length;
      const cPass = items.filter((t) => t.status === "pass").length;
      const verdict =
        cFail > 0 ? "FAULTY" : cWarn > 0 ? "CAUTION" : cPass > 0 ? "HEALTHY" : "N/A";
      return { category, items, cFail, cWarn, cPass, verdict };
    });
  })();

  const handleExport = async (format: "html" | "json" | "csv") => {
    setExporting(true);
    try {
      const res = await exportLaptopReport(report, format, true);
      if (res) {
        setSavedPath(res.path);
        onToast(`Report exported (${res.format.toUpperCase()}): ${res.path}`);
      }
    } catch (e) {
      onToast(`Export error: ${String(e)}`);
    } finally {
      setExporting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: "rgba(0, 0, 0, 0.65)", backdropFilter: "blur(4px)" }}
    >
      <div
        className="card w-full max-w-4xl max-h-[88vh] flex flex-col overflow-hidden"
        style={{ background: "var(--bg-secondary)" }}
      >
        <div
          className="flex items-center justify-between px-6 py-4 border-b"
          style={{ borderColor: "var(--border)" }}
        >
          <div>
            <h2 className="text-lg font-bold">Probiq Laptop Inspection Report</h2>
            <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
              {report.identity.manufacturer} {report.identity.model} · Report #{report.report_id}
            </p>
          </div>
          <button className="btn-secondary" onClick={onClose}>
            <X size={15} /> Close
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-5">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="card p-3.5">
              <div className="text-2xl font-bold" style={{ color: "var(--green)" }}>
                {passed}
              </div>
              <div className="text-xs" style={{ color: "var(--text-secondary)" }}>
                Passed
              </div>
            </div>
            <div className="card p-3.5">
              <div className="text-2xl font-bold" style={{ color: "var(--yellow)" }}>
                {warnings}
              </div>
              <div className="text-xs" style={{ color: "var(--text-secondary)" }}>
                Warnings
              </div>
            </div>
            <div className="card p-3.5">
              <div className="text-2xl font-bold" style={{ color: "var(--red)" }}>
                {failed}
              </div>
              <div className="text-xs" style={{ color: "var(--text-secondary)" }}>
                Failed
              </div>
            </div>
            <div className="card p-3.5">
              <div className="text-2xl font-bold" style={{ color: "var(--text-muted)" }}>
                {pending}
              </div>
              <div className="text-xs" style={{ color: "var(--text-secondary)" }}>
                Pending / Skipped / N/A
              </div>
            </div>
          </div>

          <div
            className="p-4 rounded-xl grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs"
            style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}
          >
            <div>
              <strong>Device:</strong> {report.identity.manufacturer} {report.identity.model}
            </div>
            <div>
              <strong>OS:</strong> {report.identity.os_name} {report.identity.os_version} (
              {report.identity.arch})
            </div>
            <div>
              <strong>CPU:</strong> {report.identity.cpu_brand}
            </div>
            <div>
              <strong>Memory:</strong> {report.identity.total_memory_gb.toFixed(1)} GB
            </div>
          </div>

          {estRepair[1] > 0 && (
            <div
              className="p-3 rounded-xl text-xs flex flex-wrap items-center justify-between gap-2"
              style={{
                background: "rgba(220, 38, 38, 0.08)",
                border: "1px solid rgba(220, 38, 38, 0.35)",
              }}
            >
              <div>
                <strong style={{ color: "var(--red)" }}>
                  Price Deduction Sheet (Est. Repair Budget): {formatRepairCost(estRepair, currency)}
                </strong>{" "}
                <span style={{ color: "var(--text-secondary)" }}>
                  (catalogue range; varies by model &amp; city)
                </span>
              </div>
              <button
                type="button"
                className="btn-secondary py-0.5 px-2 text-[11px]"
                onClick={() => setCurrency((c) => (c === "USD" ? "PKR" : "USD"))}
              >
                Switch to {currency === "USD" ? "PKR" : "USD"}
              </button>
            </div>
          )}

          <div
            className="p-3 rounded-xl text-xs space-y-1.5"
            style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}
          >
            <div className="font-semibold">OEM Warranty &amp; Ownership Lookup (Manual Entry — Never Auto-Sent)</div>
            <div className="flex flex-wrap gap-3">
              {[
                { name: "Dell", url: "https://www.dell.com/support/home" },
                { name: "Lenovo", url: "https://pcsupport.lenovo.com/warrantylookup" },
                { name: "HP", url: "https://support.hp.com/us-en/check-warranty" },
                { name: "Apple Coverage", url: "https://checkcoverage.apple.com/" },
                { name: "ASUS", url: "https://www.asus.com/support/warranty-status-inquiry/" },
                { name: "Acer", url: "https://www.acer.com/us-en/support/warranty" },
              ].map((oem) => (
                <a
                  key={oem.name}
                  href={oem.url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 underline"
                  style={{ color: "var(--accent)" }}
                >
                  {oem.name} <ExternalLink size={11} />
                </a>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <div
              className="text-xs font-bold uppercase tracking-wider"
              style={{ color: "var(--text-secondary)" }}
            >
              Hardware Component Fault Summary
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {groupedComponents.map((g) => {
                const color =
                  g.verdict === "FAULTY"
                    ? "var(--red)"
                    : g.verdict === "CAUTION"
                      ? "var(--yellow)"
                      : g.verdict === "HEALTHY"
                        ? "var(--green)"
                        : "var(--text-muted)";
                return (
                  <div
                    key={g.category}
                    className="p-2.5 rounded-lg text-xs"
                    style={{
                      background: "var(--bg-card)",
                      border: `1px solid ${
                        g.cFail > 0
                          ? "rgba(220,38,38,0.45)"
                          : g.cWarn > 0
                            ? "rgba(217,119,6,0.4)"
                            : "var(--border)"
                      }`,
                    }}
                  >
                    <div className="flex items-center justify-between gap-2 font-semibold">
                      <span className="truncate">{g.category}</span>
                      <span className="font-mono-num text-[11px]" style={{ color }}>
                        {g.verdict}
                      </span>
                    </div>
                    <div
                      className="text-[11px] font-mono-num mt-0.5"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      {g.cPass} pass · {g.cWarn} warn · {g.cFail} fail
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="space-y-4">
            {groupedComponents.map((g) => (
              <div key={g.category} className="space-y-2">
                <div
                  className="text-xs font-bold uppercase tracking-wider px-1 pt-1"
                  style={{ color: "var(--text-secondary)" }}
                >
                  {g.category} ({g.verdict})
                </div>
                {g.items.map((t) => (
                  <div
                    key={t.id}
                    className="p-3.5 rounded-xl flex flex-wrap items-start justify-between gap-3"
                    style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}
                  >
                    <div className="space-y-0.5 flex-1 min-w-[220px]">
                      <div className="font-semibold text-sm">{t.name}</div>
                      <div className="text-xs" style={{ color: "var(--text-secondary)" }}>
                        {t.summary}
                      </div>
                      {(t.status === "fail" || t.status === "warning") && (() => {
                        const guide = getPlainEnglishGuide(t.id);
                        const simpleText =
                          t.plain_explanation?.trim() ||
                          `${guide.meaning} What to do: ${guide.action}`;
                        const isFail = t.status === "fail";
                        return (
                          <div
                            className="mt-1.5 p-2 rounded-lg text-xs"
                            style={{
                              background: isFail
                                ? "rgba(220, 38, 38, 0.08)"
                                : "rgba(217, 119, 6, 0.09)",
                              borderLeft: `3px solid ${isFail ? "var(--red)" : "var(--yellow)"}`,
                              color: "var(--text-primary)",
                            }}
                          >
                            <strong>In Simple Terms:</strong> {simpleText}
                          </div>
                        );
                      })()}
                      {t.notes && (
                        <div className="text-xs italic" style={{ color: "var(--yellow)" }}>
                          Note: {t.notes}
                        </div>
                      )}
                    </div>
                    <StatusBadge status={t.status} />
                  </div>
                ))}
              </div>
            ))}
          </div>

          {savedPath && (
            <div
              className="p-3 rounded-xl text-xs flex items-center gap-2"
              style={{ background: "rgba(34,197,94,0.12)", color: "var(--green)" }}
            >
              <Download size={14} /> Saved to: <code>{savedPath}</code>
            </div>
          )}
          <div className="text-[11px]" style={{ color: "var(--text-muted)" }}>
            Scope Disclaimer: A pass indicates no fault occurred during this inspection run; intermittent faults may require extended testing.
          </div>
        </div>

        <div
          className="flex flex-wrap items-center justify-end gap-3 px-6 py-4 border-t"
          style={{ borderColor: "var(--border)" }}
        >
          <button
            className="btn-secondary"
            disabled={exporting}
            onClick={() => handleExport("csv")}
          >
            <FileSpreadsheet size={15} /> Export CSV
          </button>
          <button
            className="btn-secondary"
            disabled={exporting}
            onClick={() => handleExport("json")}
          >
            <FileJson size={15} /> Export JSON
          </button>
          <button
            className="btn-primary"
            disabled={exporting}
            onClick={() => handleExport("html")}
          >
            <FileText size={15} /> Export HTML / Printable PDF
          </button>
        </div>
      </div>
    </div>
  );
}
