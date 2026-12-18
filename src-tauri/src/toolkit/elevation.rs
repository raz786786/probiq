use crate::toolkit::ps::run_ps_text;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ElevationStatus {
    pub elevated: bool,
    pub os: String,
    pub note: String,
}

pub fn is_elevated() -> bool {
    #[cfg(target_os = "windows")]
    {
        let script = "([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)";
        match run_ps_text(script, &[], 5) {
            Ok((true, out)) => out.trim().eq_ignore_ascii_case("true"),
            _ => false,
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        match crate::toolkit::ps::run_cmd("id", &["-u"], &[], 5) {
            Ok((true, 0, out)) => out.trim() == "0",
            _ => false,
        }
    }
}

pub fn get_elevation_status() -> ElevationStatus {
    let elevated = is_elevated();
    let note = if elevated {
        "Running with Administrator privileges.".to_string()
    } else {
        "Running as standard user. Tools marked Admin need elevation.".to_string()
    };
    ElevationStatus {
        elevated,
        os: std::env::consts::OS.to_string(),
        note,
    }
}

pub fn relaunch_as_admin() -> Result<String, String> {
    #[cfg(target_os = "windows")]
    {
        let exe = std::env::current_exe()
            .map_err(|e| format!("Could not resolve current executable path: {}", e))?;
        let exe_str = exe.to_string_lossy().to_string();
        let script = "Start-Process -FilePath $env:PROBIQ_SELF_EXE -Verb RunAs";
        let (ok, out) = run_ps_text(script, &[("PROBIQ_SELF_EXE", &exe_str)], 15)?;
        if !ok {
            return Err(if out.is_empty() {
                "UAC elevation cancelled or failed.".to_string()
            } else {
                out
            });
        }
        std::thread::spawn(|| {
            std::thread::sleep(std::time::Duration::from_millis(250));
            std::process::exit(0);
        });
        Ok("Launched elevated Probiq instance; closing standard window.".to_string())
    }
    #[cfg(not(target_os = "windows"))]
    {
        Err("In-app elevation relaunch is only supported on Windows.".to_string())
    }
}
