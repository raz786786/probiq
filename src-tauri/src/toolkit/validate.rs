use crate::network::validate_host as network_validate_host;
use std::path::PathBuf;

pub fn validate_drive_letter(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim().trim_end_matches([':', '\\', '/']);
    let mut chars = trimmed.chars();
    match (chars.next(), chars.next()) {
        (Some(c), None) if c.is_ascii_alphabetic() => Ok(c.to_ascii_uppercase().to_string()),
        _ => Err("Drive letter must be a single letter A–Z.".to_string()),
    }
}

pub fn validate_disk_number(raw: &str) -> Result<u32, String> {
    let trimmed = raw.trim();
    let num: u32 = trimmed
        .parse()
        .map_err(|_| format!("Disk number '{}' must be a non-negative integer.", raw))?;
    if num > 64 {
        return Err("Disk number must be between 0 and 64.".to_string());
    }
    Ok(num)
}

pub fn validate_label(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim();
    if trimmed.len() > 32 {
        return Err("Volume label cannot exceed 32 characters.".to_string());
    }
    if !trimmed
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || c == ' ' || c == '_' || c == '-')
    {
        return Err("Volume label may contain only letters, digits, spaces, '-' and '_'.".to_string());
    }
    Ok(trimmed.to_string())
}

pub fn validate_winget_id(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim();
    if trimmed.len() < 2 || trimmed.len() > 100 {
        return Err("WinGet package ID must be 2–100 characters.".to_string());
    }
    let mut chars = trimmed.chars();
    let Some(first) = chars.next() else {
        return Err("WinGet package ID cannot be empty.".to_string());
    };
    if !first.is_ascii_alphanumeric() {
        return Err("WinGet package ID must start with a letter or digit.".to_string());
    }
    if !chars.all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '_' | '+')) {
        return Err("WinGet package ID contains invalid characters.".to_string());
    }
    Ok(trimmed.to_string())
}

pub fn validate_device_id(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim();
    if trimmed.len() < 3 || trimmed.len() > 200 {
        return Err("PnP Device ID must be 3–200 characters.".to_string());
    }
    if !trimmed.chars().all(|c| {
        c.is_ascii_alphanumeric() || matches!(c, '\\' | '&' | '_' | '.' | '-' | '{' | '}' | '#')
    }) {
        return Err("PnP Device ID contains disallowed characters.".to_string());
    }
    Ok(trimmed.to_string())
}

pub fn validate_inf_name(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim().to_ascii_lowercase();
    let Some(rest) = trimmed.strip_prefix("oem").and_then(|s| s.strip_suffix(".inf")) else {
        return Err("Driver INF must match oemNN.inf (for example oem42.inf).".to_string());
    };
    if rest.is_empty() || rest.len() > 4 || !rest.chars().all(|c| c.is_ascii_digit()) {
        return Err("Driver INF number must be 1–4 digits (oemNN.inf).".to_string());
    }
    Ok(trimmed)
}

pub fn validate_host(raw: &str) -> Result<String, String> {
    network_validate_host(raw)
}

pub fn validate_folder(raw: &str) -> Result<PathBuf, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err("Folder path is required.".to_string());
    }
    let path = PathBuf::from(trimmed);
    if !path.exists() {
        return Err(format!("Folder does not exist: {}", trimmed));
    }
    let canon = std::fs::canonicalize(&path)
        .map_err(|e| format!("Cannot resolve folder path '{}': {}", trimmed, e))?;
    if !canon.is_dir() {
        return Err(format!("Path is not a directory: {}", canon.display()));
    }
    Ok(canon)
}

pub fn validate_choice(raw: &str, allowed: &[String]) -> Result<String, String> {
    let trimmed = raw.trim();
    if allowed.iter().any(|c| c == trimmed) {
        Ok(trimmed.to_string())
    } else {
        Err(format!(
            "Invalid choice '{}'. Allowed: {}",
            trimmed,
            allowed.join(", ")
        ))
    }
}

pub fn validate_number(raw: &str, min: i64, max: i64) -> Result<i64, String> {
    let n: i64 = raw
        .trim()
        .parse()
        .map_err(|_| format!("Value '{}' must be an integer.", raw))?;
    if n < min || n > max {
        return Err(format!("Value {} must be between {} and {}.", n, min, max));
    }
    Ok(n)
}

pub fn validate_bool(raw: &str) -> Result<bool, String> {
    match raw.trim().to_ascii_lowercase().as_str() {
        "true" | "1" | "yes" | "on" => Ok(true),
        "false" | "0" | "no" | "off" | "" => Ok(false),
        _ => Err(format!("Invalid boolean value '{}'.", raw)),
    }
}

pub fn validate_safe_name(raw: &str, max_len: usize) -> Result<String, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed.len() > max_len {
        return Err(format!("Name must be 1–{} characters.", max_len));
    }
    if trimmed
        .chars()
        .any(|c| c.is_control() || matches!(c, '`' | '$' | '|' | ';' | '>' | '<' | '&'))
    {
        return Err("Input contains disallowed control or shell metacharacters.".to_string());
    }
    Ok(trimmed.to_string())
}
