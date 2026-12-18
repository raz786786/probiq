use serde_json::Value;
use std::io::Read;
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

fn run_with_timeout(
    mut cmd: Command,
    timeout_secs: u64,
) -> Result<(bool, i32, String, String), String> {
    cmd.stdout(Stdio::piped()).stderr(Stdio::piped());
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }

    let mut child = cmd
        .spawn()
        .map_err(|e| format!("Failed to spawn process: {}", e))?;

    let mut stdout_pipe = child.stdout.take();
    let mut stderr_pipe = child.stderr.take();

    let out_handle = std::thread::spawn(move || {
        let mut buf = Vec::new();
        if let Some(ref mut p) = stdout_pipe {
            let _ = p.read_to_end(&mut buf);
        }
        buf
    });

    let err_handle = std::thread::spawn(move || {
        let mut buf = Vec::new();
        if let Some(ref mut p) = stderr_pipe {
            let _ = p.read_to_end(&mut buf);
        }
        buf
    });

    let deadline = Instant::now() + Duration::from_secs(timeout_secs.max(1));
    let status = loop {
        match child.try_wait() {
            Ok(Some(st)) => break Some(st),
            Ok(None) => {
                if Instant::now() >= deadline {
                    let _ = child.kill();
                    let _ = child.wait();
                    break None;
                }
                std::thread::sleep(Duration::from_millis(50));
            }
            Err(e) => return Err(format!("Process wait error: {}", e)),
        }
    };

    let stdout_bytes = out_handle.join().unwrap_or_default();
    let stderr_bytes = err_handle.join().unwrap_or_default();
    let stdout = String::from_utf8_lossy(&stdout_bytes)
        .trim_start_matches('\u{feff}')
        .trim()
        .to_string();
    let stderr = String::from_utf8_lossy(&stderr_bytes)
        .trim_start_matches('\u{feff}')
        .trim()
        .to_string();

    match status {
        Some(st) => Ok((st.success(), st.code().unwrap_or(-1), stdout, stderr)),
        None => Err(format!(
            "Command timed out after {} seconds (killed cleanly).",
            timeout_secs
        )),
    }
}

pub fn run_cmd(
    program: &str,
    args: &[&str],
    envs: &[(&str, &str)],
    timeout_secs: u64,
) -> Result<(bool, i32, String), String> {
    let mut cmd = Command::new(program);
    cmd.args(args);
    for (k, v) in envs {
        cmd.env(k, v);
    }
    let (ok, code, stdout, stderr) = run_with_timeout(cmd, timeout_secs)?;
    let combined = match (stdout.is_empty(), stderr.is_empty()) {
        (false, true) => stdout,
        (true, false) => stderr,
        (false, false) => format!("{}\n{}", stdout, stderr),
        (true, true) => String::new(),
    };
    Ok((ok, code, combined))
}

pub fn run_ps_text(
    script: &str,
    envs: &[(&str, &str)],
    timeout_secs: u64,
) -> Result<(bool, String), String> {
    #[cfg(target_os = "windows")]
    {
        let mut cmd = Command::new("powershell");
        cmd.args([
            "-NoProfile",
            "-NonInteractive",
            "-WindowStyle",
            "Hidden",
            "-Command",
            script,
        ]);
        for (k, v) in envs {
            cmd.env(k, v);
        }
        let (ok, _code, stdout, stderr) = run_with_timeout(cmd, timeout_secs)?;
        let out = if stdout.is_empty() { stderr } else { stdout };
        Ok((ok, out))
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (script, envs, timeout_secs);
        Err("PowerShell is only supported on Windows hosts.".to_string())
    }
}

pub fn run_ps_json(
    script: &str,
    envs: &[(&str, &str)],
    timeout_secs: u64,
) -> Result<Value, String> {
    let wrapped = format!("$ErrorActionPreference = 'Stop'; @(\n{}\n) | ConvertTo-Json -Depth 4 -Compress", script);
    let (ok, raw) = run_ps_text(&wrapped, envs, timeout_secs)?;
    if !ok && raw.is_empty() {
        return Err("PowerShell command failed without output.".to_string());
    }
    if raw.trim().is_empty() {
        return Ok(Value::Array(Vec::new()));
    }
    let trimmed = raw.trim();
    match serde_json::from_str::<Value>(trimmed) {
        Ok(Value::Null) => Ok(Value::Array(Vec::new())),
        Ok(Value::Array(arr)) => Ok(Value::Array(arr)),
        Ok(obj @ Value::Object(_)) => Ok(Value::Array(vec![obj])),
        Ok(other) => Ok(other),
        Err(e) => {
            if !ok {
                Err(trimmed.to_string())
            } else {
                Err(format!("Invalid JSON from PowerShell: {} (raw: {})", e, trimmed))
            }
        }
    }
}

#[cfg(not(target_os = "windows"))]
pub fn run_sh(
    script: &str,
    envs: &[(&str, &str)],
    timeout_secs: u64,
) -> Result<(bool, String), String> {
    let mut cmd = Command::new("sh");
    cmd.args(["-c", script]);
    for (k, v) in envs {
        cmd.env(k, v);
    }
    let (ok, _code, stdout, stderr) = run_with_timeout(cmd, timeout_secs)?;
    let out = if stdout.is_empty() { stderr } else { stdout };
    Ok((ok, out))
}
