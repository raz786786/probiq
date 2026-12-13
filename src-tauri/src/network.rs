use crate::models::{PingResult, PortScanEntry, SpeedTestResult};
use chrono::Utc;
use std::net::{TcpStream, ToSocketAddrs};
use std::time::{Duration, Instant};

fn service_hint(port: u16) -> &'static str {
    match port {
        21 => "FTP",
        22 => "SSH",
        25 => "SMTP",
        53 => "DNS",
        80 => "HTTP",
        110 => "POP3",
        143 => "IMAP",
        443 => "HTTPS",
        445 => "SMB",
        3306 => "MySQL",
        3389 => "RDP",
        5432 => "PostgreSQL",
        5900 => "VNC",
        6379 => "Redis",
        8080 => "HTTP-Alt",
        _ => "TCP",
    }
}

pub fn validate_host(host: &str) -> Result<String, String> {
    let trimmed = host.trim();
    if trimmed.is_empty() || trimmed.len() > 253 {
        return Err("Host must be between 1 and 253 characters.".to_string());
    }
    if !trimmed
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || c == '.' || c == '-' || c == ':')
    {
        return Err("Host contains invalid characters.".to_string());
    }
    Ok(trimmed.to_string())
}

pub fn ping_host(host: &str, port: Option<u16>) -> PingResult {
    let target_port = port.unwrap_or(443);
    let clean_host = match validate_host(host) {
        Ok(h) => h,
        Err(e) => {
            return PingResult {
                host: host.to_string(),
                port: target_port,
                reachable: false,
                latency_ms: None,
                timestamp_ms: Utc::now().timestamp_millis(),
                error: Some(e),
            };
        }
    };
    let addr_str = format!("{}:{}", clean_host, target_port);
    let resolved = addr_str.to_socket_addrs().ok().and_then(|mut it| it.next());

    let Some(sock) = resolved else {
        return PingResult {
            host: host.to_string(),
            port: target_port,
            reachable: false,
            latency_ms: None,
            timestamp_ms: Utc::now().timestamp_millis(),
            error: Some("DNS resolution failed".to_string()),
        };
    };

    let start = Instant::now();
    match TcpStream::connect_timeout(&sock, Duration::from_millis(2000)) {
        Ok(_) => PingResult {
            host: host.to_string(),
            port: target_port,
            reachable: true,
            latency_ms: Some((start.elapsed().as_secs_f64() * 1000.0 * 10.0).round() / 10.0),
            timestamp_ms: Utc::now().timestamp_millis(),
            error: None,
        },
        Err(e) => PingResult {
            host: host.to_string(),
            port: target_port,
            reachable: false,
            latency_ms: None,
            timestamp_ms: Utc::now().timestamp_millis(),
            error: Some(e.to_string()),
        },
    }
}

pub async fn scan_ports(host: String, ports: Vec<u16>) -> Vec<PortScanEntry> {
    let Ok(clean_host) = validate_host(&host) else {
        return Vec::new();
    };
    let clean_ports: Vec<u16> = ports.into_iter().take(64).collect();
    let mut handles = Vec::with_capacity(clean_ports.len());

    for port in clean_ports {
        let h = clean_host.clone();
        handles.push(tokio::task::spawn_blocking(move || {
            let addr_str = format!("{}:{}", h, port);
            let sock = addr_str.to_socket_addrs().ok().and_then(|mut it| it.next());
            let start = Instant::now();
            let open = sock
                .map(|s| TcpStream::connect_timeout(&s, Duration::from_millis(350)).is_ok())
                .unwrap_or(false);
            let latency_ms = if open {
                Some((start.elapsed().as_secs_f64() * 1000.0 * 10.0).round() / 10.0)
            } else {
                None
            };
            PortScanEntry {
                port,
                service: service_hint(port).to_string(),
                open,
                latency_ms,
            }
        }));
    }

    let mut out = Vec::with_capacity(handles.len());
    for h in handles {
        if let Ok(entry) = h.await {
            out.push(entry);
        }
    }
    out.sort_by_key(|e| e.port);
    out
}

pub async fn run_speed_test() -> Result<SpeedTestResult, String> {
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(15))
        .build()
        .map_err(|e| e.to_string())?;

    let latency_res = tokio::task::spawn_blocking(|| ping_host("1.1.1.1", Some(443)))
        .await
        .map_err(|e| e.to_string())?;

    let start = Instant::now();
    let resp = client
        .get("https://speed.cloudflare.com/__down?bytes=5000000")
        .send()
        .await
        .map_err(|e| format!("Speed test request failed (check internet connection): {}", e))?;

    if !resp.status().is_success() {
        return Err(format!("Speed test endpoint returned HTTP {}", resp.status()));
    }

    let bytes = resp.bytes().await.map_err(|e| e.to_string())?;
    let elapsed_s = start.elapsed().as_secs_f64().max(0.01);
    let mbps = ((bytes.len() as f64) * 8.0 / 1_000_000.0) / elapsed_s;

    Ok(SpeedTestResult {
        download_mbps: (mbps * 100.0).round() / 100.0,
        bytes_downloaded: bytes.len(),
        duration_ms: start.elapsed().as_millis() as u64,
        latency_ms: latency_res.latency_ms,
        server: "Cloudflare Edge (speed.cloudflare.com)".to_string(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn host_validation_blocks_injection_chars() {
        assert!(validate_host("1.1.1.1").is_ok());
        assert!(validate_host("cloudflare.com").is_ok());
        assert!(validate_host("").is_err());
        assert!(validate_host("1.1.1.1; rm -rf /").is_err());
        assert!(validate_host("host/path").is_err());
    }
}
