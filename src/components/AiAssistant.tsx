import { useEffect, useState } from "react";
import { Bot, Save, Send, Settings2, Sparkles } from "lucide-react";
import { getAiConfig, saveAiConfig, sendAiMessage } from "../services/backend";
import type { AiConfig, AiMessage } from "../types/hardware";

interface AiAssistantProps {
  onToast: (msg: string) => void;
}

const QUICK_PROMPTS = [
  "Analyze my PC health and bottlenecks",
  "Check my battery and storage condition",
  "What thermal or memory improvements do you recommend?",
];

export default function AiAssistant({ onToast }: AiAssistantProps) {
  const [config, setConfig] = useState<AiConfig>({
    provider: "offline",
    model: "local-diagnostic-advisor",
    api_key: "",
    base_url: "",
  });
  const [showConfig, setShowConfig] = useState(false);
  const [attachHw, setAttachHw] = useState(true);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [messages, setMessages] = useState<AiMessage[]>([
    {
      role: "assistant",
      content:
        "Hello! I am **VitalEngine AI**. Out of the box I run locally using your live Rust hardware & diagnostic sensors, or you can configure **Gemini / Groq / OpenRouter / NVIDIA** in Provider Settings.",
    },
  ]);

  useEffect(() => {
    getAiConfig().then(setConfig).catch(() => {});
  }, []);

  const handleSaveConfig = async () => {
    try {
      const saved = await saveAiConfig(config);
      setConfig(saved);
      setShowConfig(false);
      onToast(`AI Provider saved (${saved.provider})`);
    } catch (e) {
      onToast(`Failed to save AI config: ${String(e)}`);
    }
  };

  const send = async (textOverride?: string) => {
    const text = (textOverride ?? input).trim();
    if (!text || sending) return;
    const nextHistory: AiMessage[] = [...messages, { role: "user", content: text }];
    setMessages(nextHistory);
    if (!textOverride) setInput("");
    setSending(true);
    try {
      const reply = await sendAiMessage(nextHistory, attachHw);
      setMessages((prev) => [...prev, { role: "assistant", content: reply.content }]);
    } catch (e) {
      setMessages((prev) => [
        ...prev,
        { role: "assistant", content: `Error: ${String(e)}` },
      ]);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="p-6 max-w-5xl mx-auto h-full flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">AI Diagnostic Assistant</h1>
          <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
            Active Provider: <strong style={{ color: "var(--accent)" }}>{config.provider.toUpperCase()}</strong> ({config.model || "default"})
          </p>
        </div>

        <div className="flex items-center gap-2">
          <label className="flex items-center gap-2 text-xs cursor-pointer px-3 py-2 rounded-xl" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
            <input
              type="checkbox"
              checked={attachHw}
              onChange={(e) => setAttachHw(e.target.checked)}
            />
            Attach Live Hardware Context
          </label>
          <button className="btn-secondary" onClick={() => setShowConfig((s) => !s)}>
            <Settings2 size={14} /> Provider Settings
          </button>
        </div>
      </div>

      {showConfig && (
        <div className="card p-4 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
          <div>
            <label className="text-xs block mb-1" style={{ color: "var(--text-secondary)" }}>
              Provider
            </label>
            <select
              value={config.provider}
              onChange={(e) =>
                setConfig({ ...config, provider: e.target.value as AiConfig["provider"] })
              }
              className="w-full px-3 py-2 rounded-lg text-xs"
              style={{
                background: "var(--bg-primary)",
                border: "1px solid var(--border)",
                color: "var(--text-primary)",
              }}
            >
              <option value="offline">Offline Local Advisor</option>
              <option value="gemini">Google Gemini</option>
              <option value="groq">Groq</option>
              <option value="openrouter">OpenRouter</option>
              <option value="nvidia">NVIDIA NIM</option>
              <option value="custom">Custom OpenAI-Compatible</option>
            </select>
          </div>

          <div>
            <label className="text-xs block mb-1" style={{ color: "var(--text-secondary)" }}>
              Model
            </label>
            <input
              type="text"
              value={config.model}
              onChange={(e) => setConfig({ ...config, model: e.target.value })}
              placeholder="e.g. gemini-2.0-flash"
              className="w-full px-3 py-2 rounded-lg text-xs"
              style={{
                background: "var(--bg-primary)",
                border: "1px solid var(--border)",
                color: "var(--text-primary)",
              }}
            />
          </div>

          <div>
            <label className="text-xs block mb-1" style={{ color: "var(--text-secondary)" }}>
              API Key
            </label>
            <input
              type="password"
              value={config.api_key}
              onChange={(e) => setConfig({ ...config, api_key: e.target.value })}
              placeholder="Stored locally"
              className="w-full px-3 py-2 rounded-lg text-xs"
              style={{
                background: "var(--bg-primary)",
                border: "1px solid var(--border)",
                color: "var(--text-primary)",
              }}
            />
          </div>

          <button className="btn-primary" onClick={handleSaveConfig}>
            <Save size={14} /> Save Config
          </button>
        </div>
      )}

      {/* Quick Prompt Chips */}
      <div className="flex flex-wrap gap-2">
        {QUICK_PROMPTS.map((qp) => (
          <button
            key={qp}
            className="btn-secondary text-xs"
            onClick={() => send(qp)}
          >
            <Sparkles size={12} color="var(--accent)" /> {qp}
          </button>
        ))}
      </div>

      {/* Chat Messages */}
      <div className="card flex-1 p-4 overflow-y-auto space-y-3 min-h-[280px]">
        {messages.map((m, idx) => (
          <div
            key={idx}
            className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}
          >
            <div
              className="max-w-[82%] p-3.5 rounded-2xl text-sm whitespace-pre-wrap"
              style={{
                background: m.role === "user" ? "var(--accent)" : "var(--bg-hover)",
                color: m.role === "user" ? "#ffffff" : "var(--text-primary)",
              }}
            >
              {m.role === "assistant" && (
                <div className="flex items-center gap-1.5 text-[11px] font-bold mb-1" style={{ color: "var(--accent)" }}>
                  <Bot size={13} /> VitalEngine AI
                </div>
              )}
              {m.content}
            </div>
          </div>
        ))}
        {sending && (
          <div className="text-xs" style={{ color: "var(--text-muted)" }}>
            Analyzing hardware telemetry and composing response...
          </div>
        )}
      </div>

      {/* Input Bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
        className="flex gap-2"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask about thermals, battery health, bottlenecks, or laptop diagnostics..."
          className="flex-1 px-4 py-3 rounded-xl text-sm outline-none"
          style={{
            background: "var(--bg-card)",
            border: "1px solid var(--border)",
            color: "var(--text-primary)",
          }}
        />
        <button className="btn-primary px-5" disabled={sending || !input.trim()} type="submit">
          <Send size={15} /> Send
        </button>
      </form>
    </div>
  );
}
