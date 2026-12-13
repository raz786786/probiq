# Probiq v2.0 — Security Audit Report

**Methodology:** Multi-phase security audit modeled on `cloudflare/security-audit-skill` (Reconnaissance & Trust Boundaries → Coverage-Led Hunting → Adversarial Candidate Validation → Structured Findings & Remediation → Independent Verification).

---

## 1. Architecture & Trust Boundaries
- **WebView (`src/`) → Tauri IPC (`commands.rs`)**: Untrusted UI boundary crossing into privileged Rust system/filesystem/network APIs. Controlled by `src-tauri/capabilities/default.json` and `tauri.conf.json` CSP.
- **Rust Backend → OS Subprocesses (`platform.rs`, `diagnostics.rs`, `utilities.rs`, `hardware_tests.rs`)**: Fixed, hardcoded command invocations (`powershell`, `ipconfig`, `systemctl`, `diskutil`, etc.) with zero user-supplied shell interpolation.
- **Rust Backend → External Network (`network.rs`, `ai.rs`)**: Outbound TLS (`rustls`) requests to Cloudflare edge, user-specified ping/port-scan hosts, and configured LLM APIs.
- **Local Filesystem (`report.rs`, `benchmarks.rs`, `ai.rs`)**: Reads/writes reports and JSON configuration in user Documents / AppData / temp directories.

---

## 2. Confirmed Findings & Remediations

| ID | Severity | Component | Finding | Status & Fix |
| :--- | :--- | :--- | :--- | :--- |
| **SEC-01** | High | `src-tauri/tauri.conf.json` | `"csp": null` disabled Content Security Policy inside the WebView, widening impact of any future DOM/markdown XSS. | **Fixed.** Enforced strict CSP (`default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self' ipc: http://ipc.localhost`). |
| **SEC-02** | Medium | `src-tauri/src/ai.rs` | Gemini API key was appended as `?key=` in the request URL, exposing credentials in proxy/telemetry logs and error strings. | **Fixed.** Moved key to `x-goog-api-key` HTTP header (`ai.rs`) and enforced `validate_ai_endpoint()` requiring `https://` (or `http://localhost` / `http://127.0.0.1` for local models). |
| **SEC-03** | Medium | `src-tauri/src/utilities.rs` | `kill_process(pid)` accepted any `u32` PID, including critical OS kernel/system PIDs (`0..=4`) or the app's own PID. | **Fixed.** Added explicit guard rejecting `pid <= 4` and `pid == std::process::id()`, covered by unit test `kill_process_blocks_system_and_self_pids`. |
| **SEC-04** | Medium | `src-tauri/src/report.rs` | `export_report()` accepted raw `output_path` without rejecting `..` parent traversal or enforcing `.html`/`.json` extensions. | **Fixed.** Added component traversal rejection (`Component::ParentDir`) and strict extension check matching the requested format, covered by `export_rejects_traversal_and_wrong_extension`. |
| **SEC-05** | Low | `src-tauri/src/network.rs` | `ping_host` and `scan_ports` passed unvalidated host strings directly to socket resolution. | **Fixed.** Added `validate_host()` enforcing length `1..=253` and `[A-Za-z0-9.-:]`, covered by `host_validation_blocks_injection_chars`. |

---

## 3. Hardening Notes (Defense-in-Depth)
- **OS Subprocess Surface:** All OS queries in `hardware_tests.rs`, `diagnostics.rs`, and `utilities.rs` use hardcoded argument arrays with zero user input concatenation (`Command::new(...).args([...])`), preventing command injection.
- **HTML Report XSS Mitigation:** `report.rs::render_html_report()` escapes `& < > " '` via `escape_html()` on all system identity fields, test summaries, details, and technician notes (verified by `html_report_escapes_and_summarizes`).
- **API Key Storage (`needs_validation` for OS keyring upgrade):** `ai_config` currently persists keys in `%APPDATA%/Probiq/probiq_ai_settings.json` (or `$XDG_CONFIG_HOME`, automatically migrating legacy `VitalEngine` settings on first load). Future hardening can move `api_key` into OS Keychain / Credential Manager.

---

## 4. Verification Verdict
- All 5 confirmed findings were remediated in source and covered by unit tests (`cargo test`) and strict TypeScript/Vite production builds (`npm run build`).
