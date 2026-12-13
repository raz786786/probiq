use crate::diagnostics::run_full_diagnostics;
use crate::models::{AiConfig, AiMessage, AiReply};
use crate::platform::collect_system_overview;
use serde_json::json;
use std::fs;
use std::path::PathBuf;
use std::time::Duration;

fn ai_config_path() -> PathBuf {
    let base = std::env::var_os("APPDATA")
        .or_else(|| std::env::var_os("XDG_CONFIG_HOME"))
        .or_else(|| std::env::var_os("HOME"))
        .map(PathBuf::from)
        .unwrap_or_else(std::env::temp_dir);
    let dir = base.join("Probiq");
    let _ = fs::create_dir_all(&dir);
    let target = dir.join("probiq_ai_settings.json");
    if !target.exists() {
        let legacy = base.join("VitalEngine").join("vitalengine_ai_settings.json");
        if legacy.exists() {
            let _ = fs::copy(&legacy, &target);
        }
    }
    target
}

pub fn get_ai_config() -> AiConfig {
    let path = ai_config_path();
    if let Ok(raw) = fs::read_to_string(path) {
        if let Ok(cfg) = serde_json::from_str::<AiConfig>(&raw) {
            return cfg;
        }
    }
    AiConfig {
        provider: "offline".to_string(),
        model: "local-diagnostic-advisor".to_string(),
        api_key: String::new(),
        base_url: String::new(),
    }
}

pub fn save_ai_config(cfg: AiConfig) -> Result<AiConfig, String> {
    let path = ai_config_path();
    let raw = serde_json::to_string_pretty(&cfg).map_err(|e| e.to_string())?;
    fs::write(path, raw).map_err(|e| e.to_string())?;
    Ok(cfg)
}

fn build_hardware_context_summary() -> String {
    let ov = collect_system_overview();
    let diag = run_full_diagnostics();
    let disks: Vec<String> = ov
        .disks
        .iter()
        .map(|d| format!("{} ({:.1}% used)", d.mount_point, d.used_percent))
        .collect();
    let gpus: Vec<String> = ov.gpus.iter().map(|g| g.name.clone()).collect();
    let issues: Vec<String> = diag
        .issues
        .iter()
        .map(|i| format!("[{}] {}", i.severity.to_uppercase(), i.title))
        .collect();

    format!(
        "Live System Snapshot:\n- OS: {} {} ({})\n- CPU: {} ({}C/{}T, {:.1}% load)\n- RAM: {:.1}% used ({:.1} GB total)\n- GPU: {}\n- Disks: {}\n- Battery: {}\n- Health Score: {}/100 (Grade {})\n- Active Issues: {}",
        ov.os_name,
        ov.os_version,
        ov.cpu.arch,
        ov.cpu.brand,
        ov.cpu.physical_cores,
        ov.cpu.logical_cores,
        ov.cpu.global_usage_percent,
        ov.memory.usage_percent,
        ov.memory.total_bytes as f64 / (1024.0 * 1024.0 * 1024.0),
        gpus.join(", "),
        disks.join(", "),
        ov.battery.summary,
        diag.health_score,
        diag.grade,
        if issues.is_empty() { "None".to_string() } else { issues.join("; ") }
    )
}

pub fn offline_diagnostic_reply(prompt: &str) -> String {
    let ov = collect_system_overview();
    let diag = run_full_diagnostics();
    let q = prompt.to_lowercase();

    let mut sections = vec![format!(
        "**Probiq Local Advisor** (Health Score: **{}/100 · Grade {}**)",
        diag.health_score, diag.grade
    )];

    if q.contains("battery") || q.contains("power") || q.contains("laptop") {
        sections.push(format!("**Power & Battery:** {}", ov.battery.summary));
    }
    if q.contains("ram") || q.contains("memory") || q.contains("bottleneck") {
        sections.push(format!(
            "**Memory:** {:.1}% used ({:.1} GB total, {:.1} GB available).",
            ov.memory.usage_percent,
            ov.memory.total_bytes as f64 / (1024.0 * 1024.0 * 1024.0),
            ov.memory.available_bytes as f64 / (1024.0 * 1024.0 * 1024.0)
        ));
    }
    if q.contains("disk") || q.contains("storage") || q.contains("ssd") {
        let d_list: Vec<String> = ov
            .disks
            .iter()
            .map(|d| format!("• `{}` ({}) — {:.1}% used", d.mount_point, d.kind, d.used_percent))
            .collect();
        sections.push(format!("**Storage Volumes:**\n{}", d_list.join("\n")));
    }

    if diag.issues.is_empty() {
        sections.push(format!(
            "**Status:** No critical or warning anomalies detected on **{}** (`{}`, {}C/{}T). All monitored subsystems look healthy.",
            ov.host_name, ov.cpu.brand, ov.cpu.physical_cores, ov.cpu.logical_cores
        ));
    } else {
        let list: Vec<String> = diag
            .issues
            .iter()
            .map(|i| format!("• **[{}]** {} — {}", i.severity.to_uppercase(), i.title, i.recommendation))
            .collect();
        sections.push(format!("**Detected Findings & Recommendations:**\n{}", list.join("\n")));
    }

    sections.push("_Tip: Switch Provider in the AI config bar (Gemini / Groq / OpenRouter / NVIDIA) and enter an API key for cloud LLM analysis._".to_string());
    sections.join("\n\n")
}

pub fn validate_ai_endpoint(url: &str) -> Result<String, String> {
    let trimmed = url.trim();
    if trimmed.starts_with("https://")
        || trimmed.starts_with("http://localhost")
        || trimmed.starts_with("http://127.0.0.1")
    {
        Ok(trimmed.to_string())
    } else {
        Err("Custom AI endpoint must use HTTPS (or http://localhost / http://127.0.0.1 for local LLMs).".to_string())
    }
}

pub async fn send_ai_message(
    messages: Vec<AiMessage>,
    include_hardware_context: bool,
) -> Result<AiReply, String> {
    let cfg = get_ai_config();
    let last_user = messages
        .iter()
        .rev()
        .find(|m| m.role == "user")
        .map(|m| m.content.clone())
        .unwrap_or_default();

    if cfg.provider == "offline" || cfg.api_key.trim().is_empty() {
        let content = tokio::task::spawn_blocking(move || offline_diagnostic_reply(&last_user))
            .await
            .map_err(|e| e.to_string())?;
        return Ok(AiReply {
            provider: "offline".to_string(),
            model: "local-diagnostic-advisor".to_string(),
            content,
        });
    }

    let hw_context = if include_hardware_context {
        tokio::task::spawn_blocking(build_hardware_context_summary)
            .await
            .map_err(|e| e.to_string())?
    } else {
        String::new()
    };

    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(30))
        .build()
        .map_err(|e| e.to_string())?;

    if cfg.provider == "gemini" {
        let model = if cfg.model.trim().is_empty() {
            "gemini-2.0-flash"
        } else {
            cfg.model.trim()
        };
        let url = format!(
            "https://generativelanguage.googleapis.com/v1beta/models/{}:generateContent",
            model
        );

        let system_prefix = if hw_context.is_empty() {
            "You are Probiq AI, an expert cross-platform hardware diagnostic engineer.".to_string()
        } else {
            format!(
                "You are Probiq AI, an expert cross-platform hardware diagnostic engineer.\n\n{}",
                hw_context
            )
        };

        let mut contents = vec![json!({
            "role": "user",
            "parts": [{ "text": system_prefix }]
        })];

        for m in &messages {
            let role = if m.role == "assistant" { "model" } else { "user" };
            contents.push(json!({
                "role": role,
                "parts": [{ "text": m.content }]
            }));
        }

        let resp = client
            .post(&url)
            .header("x-goog-api-key", cfg.api_key.trim())
            .json(&json!({ "contents": contents }))
            .send()
            .await
            .map_err(|e| format!("Gemini request failed: {}", e))?;

        let status = resp.status();
        let body: serde_json::Value = resp.json().await.map_err(|e| e.to_string())?;
        if !status.is_success() {
            return Err(format!("Gemini API error ({}): {}", status, body));
        }

        let text = body["candidates"][0]["content"]["parts"][0]["text"]
            .as_str()
            .unwrap_or("No response text returned from Gemini.")
            .to_string();

        return Ok(AiReply {
            provider: "gemini".to_string(),
            model: model.to_string(),
            content: text,
        });
    }

    // OpenAI-compatible providers (Groq, OpenRouter, NVIDIA, Custom)
    let (default_url, default_model) = match cfg.provider.as_str() {
        "groq" => (
            "https://api.groq.com/openai/v1/chat/completions",
            "llama-3.3-70b-versatile",
        ),
        "openrouter" => (
            "https://openrouter.ai/api/v1/chat/completions",
            "meta-llama/llama-3.3-70b-instruct",
        ),
        "nvidia" => (
            "https://integrate.api.nvidia.com/v1/chat/completions",
            "meta/llama-3.1-70b-instruct",
        ),
        _ => (cfg.base_url.trim(), "gpt-4o-mini"),
    };

    let endpoint = if cfg.base_url.trim().is_empty() {
        default_url.to_string()
    } else {
        validate_ai_endpoint(cfg.base_url.trim())?
    };
    if endpoint.is_empty() {
        return Err("Custom provider requires a Base URL.".to_string());
    }
    let model = if cfg.model.trim().is_empty() {
        default_model.to_string()
    } else {
        cfg.model.trim().to_string()
    };

    let mut api_messages = vec![json!({
        "role": "system",
        "content": if hw_context.is_empty() {
            "You are Probiq AI, an expert cross-platform hardware diagnostic engineer.".to_string()
        } else {
            format!("You are Probiq AI, an expert cross-platform hardware diagnostic engineer.\n\n{}", hw_context)
        }
    })];

    for m in messages {
        api_messages.push(json!({
            "role": m.role,
            "content": m.content
        }));
    }

    let resp = client
        .post(&endpoint)
        .bearer_auth(cfg.api_key.trim())
        .json(&json!({
            "model": model,
            "messages": api_messages
        }))
        .send()
        .await
        .map_err(|e| format!("AI API request failed: {}", e))?;

    let status = resp.status();
    let body: serde_json::Value = resp.json().await.map_err(|e| e.to_string())?;
    if !status.is_success() {
        return Err(format!("AI API error ({}): {}", status, body));
    }

    let text = body["choices"][0]["message"]["content"]
        .as_str()
        .unwrap_or("No response text returned from provider.")
        .to_string();

    Ok(AiReply {
        provider: cfg.provider,
        model,
        content: text,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn offline_advisor_produces_diagnostic_report() {
        let reply = offline_diagnostic_reply("Check my battery and storage health");
        assert!(reply.contains("Probiq Local Advisor"));
        assert!(reply.contains("Power & Battery"));
        assert!(reply.contains("Storage Volumes"));
    }

    #[test]
    fn ai_endpoint_rejects_remote_cleartext_http() {
        assert!(validate_ai_endpoint("https://api.openai.com/v1/chat/completions").is_ok());
        assert!(validate_ai_endpoint("http://localhost:11434/v1/chat/completions").is_ok());
        assert!(validate_ai_endpoint("http://127.0.0.1:8080/v1/chat/completions").is_ok());
        assert!(validate_ai_endpoint("http://example.com/v1/chat/completions").is_err());
    }
}
