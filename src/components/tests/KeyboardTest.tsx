import { useEffect, useMemo, useRef, useState } from "react";
import { Check, RotateCcw, X } from "lucide-react";
import type { TestStatus } from "../../types/hardware";

interface KeyboardTestProps {
  onComplete: (status: TestStatus, summary: string, details: string) => void;
}

interface KeyDef {
  code: string;
  label: string;
  w?: number;
}

const ROWS: KeyDef[][] = [
  [
    { code: "Escape", label: "Esc" },
    { code: "F1", label: "F1" },
    { code: "F2", label: "F2" },
    { code: "F3", label: "F3" },
    { code: "F4", label: "F4" },
    { code: "F5", label: "F5" },
    { code: "F6", label: "F6" },
    { code: "F7", label: "F7" },
    { code: "F8", label: "F8" },
    { code: "F9", label: "F9" },
    { code: "F10", label: "F10" },
    { code: "F11", label: "F11" },
    { code: "F12", label: "F12" },
    { code: "Delete", label: "Del" },
  ],
  [
    { code: "Backquote", label: "`" },
    { code: "Digit1", label: "1" },
    { code: "Digit2", label: "2" },
    { code: "Digit3", label: "3" },
    { code: "Digit4", label: "4" },
    { code: "Digit5", label: "5" },
    { code: "Digit6", label: "6" },
    { code: "Digit7", label: "7" },
    { code: "Digit8", label: "8" },
    { code: "Digit9", label: "9" },
    { code: "Digit0", label: "0" },
    { code: "Minus", label: "-" },
    { code: "Equal", label: "=" },
    { code: "Backspace", label: "Backspace", w: 2 },
  ],
  [
    { code: "Tab", label: "Tab", w: 1.5 },
    { code: "KeyQ", label: "Q" },
    { code: "KeyW", label: "W" },
    { code: "KeyE", label: "E" },
    { code: "KeyR", label: "R" },
    { code: "KeyT", label: "T" },
    { code: "KeyY", label: "Y" },
    { code: "KeyU", label: "U" },
    { code: "KeyI", label: "I" },
    { code: "KeyO", label: "O" },
    { code: "KeyP", label: "P" },
    { code: "BracketLeft", label: "[" },
    { code: "BracketRight", label: "]" },
    { code: "Backslash", label: "\\", w: 1.5 },
  ],
  [
    { code: "CapsLock", label: "Caps", w: 1.8 },
    { code: "KeyA", label: "A" },
    { code: "KeyS", label: "S" },
    { code: "KeyD", label: "D" },
    { code: "KeyF", label: "F" },
    { code: "KeyG", label: "G" },
    { code: "KeyH", label: "H" },
    { code: "KeyJ", label: "J" },
    { code: "KeyK", label: "K" },
    { code: "KeyL", label: "L" },
    { code: "Semicolon", label: ";" },
    { code: "Quote", label: "'" },
    { code: "Enter", label: "Enter", w: 2.2 },
  ],
  [
    { code: "ShiftLeft", label: "Shift", w: 2.2 },
    { code: "KeyZ", label: "Z" },
    { code: "KeyX", label: "X" },
    { code: "KeyC", label: "C" },
    { code: "KeyV", label: "V" },
    { code: "KeyB", label: "B" },
    { code: "KeyN", label: "N" },
    { code: "KeyM", label: "M" },
    { code: "Comma", label: "," },
    { code: "Period", label: "." },
    { code: "Slash", label: "/" },
    { code: "ShiftRight", label: "Shift", w: 2.2 },
  ],
  [
    { code: "ControlLeft", label: "Ctrl", w: 1.4 },
    { code: "MetaLeft", label: "Win/Cmd", w: 1.3 },
    { code: "AltLeft", label: "Alt", w: 1.3 },
    { code: "Space", label: "Space", w: 5.5 },
    { code: "AltRight", label: "Alt", w: 1.3 },
    { code: "ControlRight", label: "Ctrl", w: 1.4 },
    { code: "ArrowLeft", label: "←" },
    { code: "ArrowUp", label: "↑" },
    { code: "ArrowDown", label: "↓" },
    { code: "ArrowRight", label: "→" },
  ],
];

export default function KeyboardTest({ onComplete }: KeyboardTestProps) {
  const [testedKeys, setTestedKeys] = useState<Set<string>>(new Set());
  const [activeKeys, setActiveKeys] = useState<Set<string>>(new Set());
  const [maxSimultaneous, setMaxSimultaneous] = useState(0);
  const [wasdComboPassed, setWasdComboPassed] = useState(false);
  const [chatterKeys, setChatterKeys] = useState<string[]>([]);
  const [extras, setExtras] = useState<Record<string, boolean>>({});
  const [lastKey, setLastKey] = useState<string>("Press any keys on your laptop...");

  const lastUpAtRef = useRef<Record<string, number>>({});
  const totalKeys = useMemo(() => ROWS.flat().length, []);

  useEffect(() => {
    const handleDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }
      e.preventDefault();
      const code = e.code || e.key;
      const now = performance.now();
      const lastUp = lastUpAtRef.current[code];
      if (!e.repeat && lastUp && now - lastUp < 55) {
        setChatterKeys((prev) => (prev.includes(code) ? prev : [...prev, code]));
      }
      setLastKey(`${e.key === " " ? "Space" : e.key} (${code})`);
      setActiveKeys((prev) => {
        const next = new Set(prev).add(code);
        setMaxSimultaneous((m) => Math.max(m, next.size));
        if (
          next.has("KeyW") &&
          next.has("KeyA") &&
          next.has("KeyS") &&
          next.has("KeyD") &&
          (next.has("ShiftLeft") || next.has("ShiftRight")) &&
          next.has("Space")
        ) {
          setWasdComboPassed(true);
        }
        return next;
      });
      setTestedKeys((prev) => new Set(prev).add(code));
    };

    const handleUp = (e: KeyboardEvent) => {
      const code = e.code || e.key;
      lastUpAtRef.current[code] = performance.now();
      setActiveKeys((prev) => {
        const next = new Set(prev);
        next.delete(code);
        return next;
      });
    };

    window.addEventListener("keydown", handleDown);
    window.addEventListener("keyup", handleUp);
    return () => {
      window.removeEventListener("keydown", handleDown);
      window.removeEventListener("keyup", handleUp);
    };
  }, []);

  const matchedCount = useMemo(() => {
    const allCodes = new Set(ROWS.flat().map((k) => k.code));
    let count = 0;
    testedKeys.forEach((c) => {
      if (allCodes.has(c)) count++;
    });
    return count;
  }, [testedKeys]);

  const reset = () => {
    setTestedKeys(new Set());
    setActiveKeys(new Set());
    setMaxSimultaneous(0);
    setWasdComboPassed(false);
    setChatterKeys([]);
    lastUpAtRef.current = {};
    setLastKey("Reset — press keys to test");
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs flex flex-wrap items-center gap-x-3 gap-y-1" style={{ color: "var(--text-secondary)" }}>
          <span>
            Last Key: <strong style={{ color: "var(--text-primary)" }}>{lastKey}</strong>
          </span>
          <span>
            Verified Keys:{" "}
            <strong style={{ color: "var(--green)" }}>
              {matchedCount} / {totalKeys}
            </strong>
          </span>
          <span>
            Max NKRO: <strong style={{ color: "var(--accent)" }}>{maxSimultaneous} simultaneous</strong>
          </span>
          <span>
            WASD+Shift+Space:{" "}
            <strong style={{ color: wasdComboPassed ? "var(--green)" : "var(--text-muted)" }}>
              {wasdComboPassed ? "Verified" : "Hold together to test"}
            </strong>
          </span>
          {chatterKeys.length > 0 && (
            <span style={{ color: "var(--red)" }}>
              <strong>Chatter (&lt;55ms) detected:</strong> {chatterKeys.join(", ")}
            </span>
          )}
        </div>
        <button className="btn-secondary" onClick={reset}>
          <RotateCcw size={14} /> Reset Matrix
        </button>
      </div>

      <div
        className="p-3 rounded-xl space-y-1.5 select-none overflow-x-auto"
        style={{ background: "var(--bg-primary)", border: "1px solid var(--border)" }}
      >
        {ROWS.map((row, rIdx) => (
          <div key={rIdx} className="flex gap-1.5 min-w-[660px]">
            {row.map((k) => {
              const isActive = activeKeys.has(k.code);
              const isTested = testedKeys.has(k.code);
              return (
                <div
                  key={k.code}
                  style={{
                    flex: k.w ?? 1,
                    background: isActive
                      ? "var(--accent)"
                      : isTested
                      ? "rgba(34, 197, 94, 0.22)"
                      : "var(--bg-card)",
                    color: isActive
                      ? "#ffffff"
                      : isTested
                      ? "var(--green)"
                      : "var(--text-secondary)",
                    border: `1px solid ${
                      isActive
                        ? "var(--accent)"
                        : isTested
                        ? "rgba(34, 197, 94, 0.45)"
                        : "var(--border)"
                    }`,
                  }}
                  className="h-9 rounded-md flex items-center justify-center text-xs font-semibold transition-colors"
                >
                  {k.label}
                </div>
              );
            })}
          </div>
        ))}
      </div>

      <div className="p-3 rounded-xl space-y-1.5 text-xs" style={{ background: "var(--bg-primary)", border: "1px solid var(--border)" }}>
        <div className="font-semibold">Fn Keys, Backlight &amp; TrackPoint Checks (Non-HID Matrix Items):</div>
        {[
          { id: "fn_keys", label: "Fn hotkeys work (Brightness +/-, Volume +/-, Mute, Mic Mute)" },
          { id: "backlight", label: "Keyboard backlight cycles evenly across Off / Low / High levels" },
          { id: "trackpoint", label: "TrackPoint nub + all 3 TrackPoint mouse buttons click cleanly (if ThinkPad/business model)" },
        ].map((item) => (
          <label key={item.id} className="flex items-start gap-2 cursor-pointer" style={{ color: "var(--text-secondary)" }}>
            <input
              type="checkbox"
              checked={Boolean(extras[item.id])}
              onChange={(e) => setExtras((p) => ({ ...p, [item.id]: e.target.checked }))}
              className="mt-0.5"
            />
            <span>{item.label}</span>
          </label>
        ))}
      </div>

      <div className="flex flex-wrap gap-2 pt-2 border-t" style={{ borderColor: "var(--border)" }}>
        <button
          className="btn-primary"
          style={{ background: "var(--green)" }}
          onClick={() =>
            onComplete(
              "pass",
              `Keyboard verified (${matchedCount}/${totalKeys} matrix keys)`,
              `Unique key codes captured: ${testedKeys.size}`
            )
          }
        >
          <Check size={14} /> Mark Keyboard Passed
        </button>
        <button
          className="btn-secondary"
          style={{ color: "var(--red)" }}
          onClick={() =>
            onComplete(
              "fail",
              `Keyboard issue (${matchedCount}/${totalKeys} tested)`,
              "One or more keys unresponsive or double-registering"
            )
          }
        >
          <X size={14} /> Mark Keyboard Failed
        </button>
      </div>
    </div>
  );
}
