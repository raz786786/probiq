import { Layers } from "lucide-react";

interface ComingSoonProps {
  title: string;
  description: string;
  items: string[];
  onGoToLaptopLab: () => void;
}

export default function ComingSoon({
  title,
  description,
  items,
  onGoToLaptopLab,
}: ComingSoonProps) {
  return (
    <div className="p-6 max-w-4xl mx-auto space-y-6">
      <div className="card p-8 space-y-5">
        <div className="flex items-center gap-3">
          <div
            className="w-11 h-11 rounded-xl flex items-center justify-center"
            style={{ background: "var(--accent-glow)", color: "var(--accent)" }}
          >
            <Layers size={22} />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-bold">{title}</h1>
              <span
                className="badge"
                style={{
                  background: "var(--accent-glow)",
                  color: "var(--accent)",
                  border: "1px solid var(--accent)",
                }}
              >
                Phase 2 Roadmap
              </span>
            </div>
            <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
              {description}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
          {items.map((item) => (
            <div
              key={item}
              className="p-3.5 rounded-xl text-sm"
              style={{
                background: "var(--bg-hover)",
                border: "1px solid var(--border)",
              }}
            >
              {item}
            </div>
          ))}
        </div>

        <div className="pt-2">
          <button className="btn-primary" onClick={onGoToLaptopLab}>
            Open Laptop Test Lab (Ready Now)
          </button>
        </div>
      </div>
    </div>
  );
}
