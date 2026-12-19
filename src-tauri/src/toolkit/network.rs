use crate::toolkit::ps::{run_cmd, run_ps_json, run_ps_text};
use crate::toolkit::{fail_result, make_result, na_result, undo, validate, ToolkitResult};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::net::UdpSocket;
use std::time::{Duration, Instant};

#[cfg(test)]
pub const KNOWN_IDS: &[&str] = &[
    "ip_config",
    "dns_servers",
    "set_dns",
    "dns_benchmark",
    "traceroute",
    "wifi_scan",
    "wifi_profiles",
    "wifi_forget",
    "wifi_password",
    "wifi_drop_log",
    "network_reset",
    "lan_devices",
    "public_ip",
];

fn s(v: &Value, key: &str) -> String {
    match v.get(key) {
        Some(Value::String(x)) => x.trim().to_string(),
        Some(Value::Number(n)) => n.to_string(),
        Some(Value::Bool(b)) => b.to_string(),
        _ => String::new(),
    }
}

pub fn build_dns_query_packet(tx_id: u16, domain: &str) -> Vec<u8> {
    let mut pkt = Vec::with_capacity(64);
    pkt.extend_from_slice(&tx_id.to_be_bytes());
    pkt.extend_from_slice(&0x0100u16.to_be_bytes()); // Recursion desired
    pkt.extend_from_slice(&1u16.to_be_bytes()); // QDCOUNT = 1
    pkt.extend_from_slice(&0u16.to_be_bytes()); // ANCOUNT
    pkt.extend_from_slice(&0u16.to_be_bytes()); // NSCOUNT
    pkt.extend_from_slice(&0u16.to_be_bytes()); // ARCOUNT
    for label in domain.split('.') {
        if !label.is_empty() && label.len() < 64 {
            pkt.push(label.len() as u8);
            pkt.extend_from_slice(label.as_bytes());
        }
    }
    pkt.push(0); // end of QNAME
    pkt.extend_from_slice(&1u16.to_be_bytes()); // QTYPE = A
    pkt.extend_from_slice(&1u16.to_be_bytes()); // QCLASS = IN
    pkt
}

pub fn parse_dns_response_ok(buf: &[u8], expected_tx_id: u16) -> bool {
    if buf.len() < 12 {
        return false;
    }
    let rx_id = u16::from_be_bytes([buf[0], buf[1]]);
    let flags = u16::from_be_bytes([buf[2], buf[3]]);
    let is_response = (flags & 0x8000) != 0;
    let rcode = flags & 0x000F;
    rx_id == expected_tx_id && is_response && rcode == 0
}

pub fn parse_netsh_wlan_networks(raw: &str) -> Vec<Vec<String>> {
    let mut rows = Vec::new();
    let mut ssid = String::new();
    let mut signal = String::new();
    let mut channel = String::new();
    let mut band = String::new();
    let mut auth = String::new();

    for line in raw.lines() {
        let t = line.trim();
        if let Some(rest) = t.strip_prefix("SSID ") {
            if let Some((_, val)) = rest.split_once(':') {
                if !ssid.is_empty() {
                    rows.push(vec![ssid.clone(), signal.clone(), channel.clone(), band.clone(), auth.clone()]);
                    signal.clear(); channel.clear(); band.clear(); auth.clear();
                }
                ssid = val.trim().to_string();
            }
        } else if let Some((_, val)) = t.split_once(':') {
            let key = t.split_once(':').map(|(k, _)| k.trim().to_lowercase()).unwrap_or_default();
            let v = val.trim().to_string();
            if key == "signal" { signal = v; }
            else if key == "channel" { channel = v; }
            else if key == "band" { band = v; }
            else if key == "authentication" { auth = v; }
        }
    }
    if !ssid.is_empty() {
        rows.push(vec![ssid, signal, channel, band, auth]);
    }
    rows
}

pub fn run(id: &str, params: &HashMap<String, String>, started: Instant) -> ToolkitResult {
    match id {
        "ip_config" => ip_config(id, started),
        "dns_servers" => dns_servers(id, started),
        "set_dns" => set_dns(id, params, started),
        "dns_benchmark" => dns_benchmark(id, started),
        "traceroute" => traceroute(id, params, started),
        "wifi_scan" => wifi_scan(id, started),
        "wifi_profiles" => wifi_profiles(id, started),
        "wifi_forget" => wifi_forget(id, params, started),
        "wifi_password" => wifi_password(id, params, started),
        "wifi_drop_log" => wifi_drop_log(id, started),
        "network_reset" => network_reset(id, started),
        "lan_devices" => lan_devices(id, started),
        "public_ip" => public_ip(id, started),
        _ => na_result(id, "Unknown network tool.", started),
    }
}

fn ip_config(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(target_os = "windows")]
    {
        let script = r#"Get-NetIPConfiguration | Select-Object InterfaceAlias, @{N='IPv4';E={($_.IPv4Address.IPAddress -join ', ')}}, @{N='Gateway';E={($_.IPv4DefaultGateway.NextHop -join ', ')}}, @{N='DNS';E={($_.DNSServer.ServerAddresses -join ', ')}}"#;
        match run_ps_json(script, &[], 10) {
            Ok(val) => {
                let rows: Vec<Vec<String>> = val.as_array().into_iter().flatten().map(|o| vec![s(o, "InterfaceAlias"), s(o, "IPv4"), s(o, "Gateway"), s(o, "DNS")]).collect();
                make_result(id, "info", format!("{} network interface(s)", rows.len()), "Active IPv4 addresses, default gateways, and DNS resolvers.", vec!["Adapter".into(), "IPv4".into(), "Gateway".into(), "DNS".into()], rows, val.to_string(), None, started)
            }
            Err(e) => fail_result(id, e, started),
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        match crate::toolkit::ps::run_sh("ip -br addr || ifconfig", &[], 8) {
            Ok((true, out)) => make_result(id, "info", "Network interfaces listed", "Read via OS command.", vec!["Output".into()], vec![vec![out.clone()]], out, None, started),
            _ => na_result(id, "ip/ifconfig unavailable.", started),
        }
    }
}

fn dns_servers(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(target_os = "windows")]
    {
        let script = r#"Get-DnsClientServerAddress -AddressFamily IPv4 | Select-Object InterfaceAlias, @{N='Servers';E={($_.ServerAddresses -join ', ')}}"#;
        match run_ps_json(script, &[], 8) {
            Ok(val) => {
                let rows: Vec<Vec<String>> = val.as_array().into_iter().flatten().map(|o| vec![s(o, "InterfaceAlias"), s(o, "Servers")]).collect();
                make_result(id, "info", format!("DNS configuration on {} adapter(s)", rows.len()), "Shows current IPv4 DNS servers.", vec!["Adapter".into(), "DNS Servers".into()], rows, val.to_string(), None, started)
            }
            Err(e) => fail_result(id, e, started),
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        match std::fs::read_to_string("/etc/resolv.conf") {
            Ok(raw) => make_result(id, "info", "Read /etc/resolv.conf", "Current DNS resolvers.", vec!["Entry".into()], raw.lines().filter(|l| l.starts_with("nameserver")).map(|l| vec![l.to_string()]).collect(), raw, None, started),
            Err(_) => na_result(id, "Could not read DNS configuration.", started),
        }
    }
}

fn set_dns(id: &str, params: &HashMap<String, String>, started: Instant) -> ToolkitResult {
    #[cfg(not(target_os = "windows"))]
    {
        let _ = params;
        return na_result(id, "Set-DnsClientServerAddress requires Windows.", started);
    }
    #[cfg(target_os = "windows")]
    {
        let provider = params.get("provider").map(|v| v.as_str()).unwrap_or("cloudflare");
        let active_val = run_ps_json(
            "Get-NetAdapter | Where-Object { $_.Status -eq 'Up' } | Select-Object -First 1 Name",
            &[],
            8,
        );
        let iface = active_val
            .ok()
            .and_then(|v| v.as_array().and_then(|a| a.first()).map(|o| s(o, "Name")))
            .unwrap_or_default();
        if iface.is_empty() {
            return fail_result(id, "No active Up network adapter found.", started);
        }
        let prev_servers: Vec<String> = run_ps_json(
            "(Get-DnsClientServerAddress -InterfaceAlias $env:PROBIQ_IF -AddressFamily IPv4).ServerAddresses | ForEach-Object { [pscustomobject]@{ S = $_ } }",
            &[("PROBIQ_IF", &iface)],
            8,
        )
        .ok()
        .map(|v| v.as_array().into_iter().flatten().map(|o| s(o, "S")).filter(|x| !x.is_empty()).collect())
        .unwrap_or_default();

        let (ok, out) = if provider == "automatic" {
            run_ps_text("Set-DnsClientServerAddress -InterfaceAlias $env:PROBIQ_IF -ResetServerAddresses", &[("PROBIQ_IF", &iface)], 10)
        } else {
            let addrs = match provider {
                "cloudflare" => "1.1.1.1,1.0.0.1",
                "google" => "8.8.8.8,8.8.4.4",
                "quad9" => "9.9.9.9,149.112.112.112",
                _ => return fail_result(id, "Unknown DNS provider.", started),
            };
            run_ps_text("Set-DnsClientServerAddress -InterfaceAlias $env:PROBIQ_IF -ServerAddresses ($env:PROBIQ_DNS -split ',')", &[("PROBIQ_IF", &iface), ("PROBIQ_DNS", addrs)], 10)
        }
        .unwrap_or((false, "PowerShell DNS update failed.".into()));

        if ok {
            let undo_id = undo::record(id, &format!("DNS on '{}' -> {}", iface, provider), "dns", json!({ "interface": iface, "previous_servers": prev_servers })).ok();
            make_result(id, "pass", format!("Set DNS on '{}' to {}", iface, provider), "Previous DNS servers saved in Undo history.", vec!["Adapter".into(), "Provider".into()], vec![vec![iface, provider.into()]], out, undo_id, started)
        } else {
            fail_result(id, out, started)
        }
    }
}

fn dns_benchmark(id: &str, started: Instant) -> ToolkitResult {
    let resolvers = [
        ("Cloudflare", "1.1.1.1:53"),
        ("Google", "8.8.8.8:53"),
        ("Quad9", "9.9.9.9:53"),
        ("OpenDNS", "208.67.222.222:53"),
    ];
    let domains = ["example.com", "cloudflare.com", "github.com", "wikipedia.org"];
    let mut rows = Vec::new();
    let mut tx: u16 = 0x4200;

    for (name, addr) in resolvers {
        let mut times = Vec::new();
        for dom in domains {
            tx = tx.wrapping_add(1);
            let pkt = build_dns_query_packet(tx, dom);
            if let Ok(sock) = UdpSocket::bind("0.0.0.0:0") {
                let _ = sock.set_read_timeout(Some(Duration::from_millis(800)));
                let t0 = Instant::now();
                if sock.send_to(&pkt, addr).is_ok() {
                    let mut buf = [0u8; 512];
                    if let Ok((n, _)) = sock.recv_from(&mut buf) {
                        if parse_dns_response_ok(&buf[..n], tx) {
                            times.push(t0.elapsed().as_secs_f64() * 1000.0);
                        }
                    }
                }
            }
        }
        if times.is_empty() {
            rows.push(vec![name.into(), addr.into(), "Timeout".into(), "0/4".into()]);
        } else {
            times.sort_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal));
            let med = times[times.len() / 2];
            rows.push(vec![name.into(), addr.into(), format!("{:.1} ms", med), format!("{}/4", times.len())]);
        }
    }
    make_result(id, "pass", "Completed live UDP DNS latency benchmark", "Sends direct UDP DNS A-queries to 4 resolvers.", vec!["Resolver".into(), "Endpoint".into(), "Median ms".into(), "Success".into()], rows, "", None, started)
}

fn traceroute(id: &str, params: &HashMap<String, String>, started: Instant) -> ToolkitResult {
    let host = match params.get("host").map(|v| validate::validate_host(v)) {
        Some(Ok(h)) => h,
        Some(Err(e)) => return fail_result(id, e, started),
        None => "1.1.1.1".to_string(),
    };
    let (prog, args): (&str, Vec<&str>) = if cfg!(target_os = "windows") {
        ("tracert", vec!["-d", "-h", "16", "-w", "700", &host])
    } else {
        ("traceroute", vec!["-n", "-m", "16", &host])
    };
    match run_cmd(prog, &args, &[], 45) {
        Ok((_ok, _, out)) => make_result(id, "info", format!("Traceroute to {} finished", host), "Shows each hop and latency along the path.", vec!["Hop Output".into()], out.lines().filter(|l| !l.trim().is_empty()).map(|l| vec![l.to_string()]).collect(), out, None, started),
        Err(e) => fail_result(id, e, started),
    }
}

fn wifi_scan(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(not(target_os = "windows"))]
    {
        return na_result(id, "netsh wlan scan requires Windows.", started);
    }
    #[cfg(target_os = "windows")]
    {
        match run_cmd("netsh", &["wlan", "show", "networks", "mode=bssid"], &[], 12) {
            Ok((true, _, out)) => {
                let rows = parse_netsh_wlan_networks(&out);
                make_result(id, "info", format!("Detected {} nearby Wi-Fi network(s)", rows.len()), "Compare channels on 2.4 GHz (prefer 1, 6, 11) and 5/6 GHz to reduce interference.", vec!["SSID".into(), "Signal".into(), "Channel".into(), "Band".into(), "Auth".into()], rows, out, None, started)
            }
            Ok((false, _, err)) | Err(err) => na_result(id, format!("Wi-Fi scan unavailable: {}", err), started),
        }
    }
}

fn wifi_profiles(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(not(target_os = "windows"))]
    {
        return na_result(id, "netsh wlan profiles requires Windows.", started);
    }
    #[cfg(target_os = "windows")]
    {
        match run_cmd("netsh", &["wlan", "show", "profiles"], &[], 8) {
            Ok((true, _, out)) => {
                let rows: Vec<Vec<String>> = out.lines().filter_map(|l| l.split_once("All User Profile").and_then(|(_, r)| r.split_once(':')).map(|(_, v)| vec![v.trim().to_string()])).collect();
                make_result(id, "info", format!("{} saved Wi-Fi profile(s)", rows.len()), "Saved wireless networks remembered by Windows.", vec!["Profile Name".into()], rows, out, None, started)
            }
            Ok((false, _, err)) | Err(err) => na_result(id, err, started),
        }
    }
}

fn wifi_forget(id: &str, params: &HashMap<String, String>, started: Instant) -> ToolkitResult {
    #[cfg(not(target_os = "windows"))]
    {
        let _ = params;
        return na_result(id, "netsh wlan delete requires Windows.", started);
    }
    #[cfg(target_os = "windows")]
    {
        let prof = match params.get("profile").map(|v| validate::validate_safe_name(v, 80)) {
            Some(Ok(p)) => p,
            Some(Err(e)) => return fail_result(id, e, started),
            None => return fail_result(id, "Profile name is required.", started),
        };
        let arg = format!("name={}", prof);
        match run_cmd("netsh", &["wlan", "delete", "profile", &arg], &[], 10) {
            Ok((true, _, out)) => make_result(id, "pass", format!("Forgot Wi-Fi profile '{}'", prof), "Cannot be undone automatically — reconnect manually with password if needed.", vec!["Profile".into()], vec![vec![prof]], out, None, started),
            Ok((false, _, err)) | Err(err) => fail_result(id, err, started),
        }
    }
}

fn wifi_password(id: &str, params: &HashMap<String, String>, started: Instant) -> ToolkitResult {
    #[cfg(not(target_os = "windows"))]
    {
        let _ = params;
        return na_result(id, "netsh wlan key query requires Windows.", started);
    }
    #[cfg(target_os = "windows")]
    {
        let prof = match params.get("profile").map(|v| validate::validate_safe_name(v, 80)) {
            Some(Ok(p)) => p,
            Some(Err(e)) => return fail_result(id, e, started),
            None => return fail_result(id, "Profile name is required.", started),
        };
        let reveal = params.get("reveal").map(|v| v == "true").unwrap_or(false);
        let arg = format!("name={}", prof);
        match run_cmd("netsh", &["wlan", "show", "profile", &arg, "key=clear"], &[], 8) {
            Ok((true, _, out)) => {
                let key = out.lines().find(|l| l.trim().starts_with("Key Content")).and_then(|l| l.split_once(':')).map(|(_, v)| v.trim().to_string()).unwrap_or_else(|| "(no stored key)".into());
                let display = if reveal { key } else { "•••••••• (tick Reveal password to show)".into() };
                make_result(id, "info", format!("Wi-Fi profile '{}'", prof), "Read locally from Windows WLAN profile store.", vec!["Profile".into(), "Password".into()], vec![vec![prof, display]], if reveal { out } else { "Hidden until Reveal checked.".into() }, None, started)
            }
            Ok((false, _, err)) | Err(err) => fail_result(id, err, started),
        }
    }
}

fn wifi_drop_log(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(not(target_os = "windows"))]
    {
        return na_result(id, "WLAN-AutoConfig event log requires Windows.", started);
    }
    #[cfg(target_os = "windows")]
    {
        let script = r#"
$since = (Get-Date).AddDays(-7)
Get-WinEvent -FilterHashtable @{ LogName='Microsoft-Windows-WLAN-AutoConfig/Operational'; Id=@(8003,11004,11005); StartTime=$since } -MaxEvents 25 -ErrorAction SilentlyContinue |
  Select-Object TimeCreated, Id, Message
"#;
        match run_ps_json(script, &[], 12) {
            Ok(val) => {
                let rows: Vec<Vec<String>> = val.as_array().into_iter().flatten().map(|o| vec![s(o, "TimeCreated"), format!("Event {}", s(o, "Id")), s(o, "Message").replace(['\r', '\n'], " ")]).collect();
                make_result(id, if rows.is_empty() { "pass" } else { "info" }, format!("{} Wi-Fi disconnect event(s) in last 7 days", rows.len()), "Events 8003/11004/11005 capture unexpected drops and roaming failures.", vec!["Time".into(), "Event".into(), "Details".into()], rows, val.to_string(), None, started)
            }
            Err(e) => fail_result(id, e, started),
        }
    }
}

fn network_reset(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(not(target_os = "windows"))]
    {
        return na_result(id, "Winsock / IP stack reset requires Windows.", started);
    }
    #[cfg(target_os = "windows")]
    {
        let script = "netsh winsock reset; netsh int ip reset; ipconfig /flushdns";
        match run_ps_text(script, &[], 30) {
            Ok((ok, out)) => make_result(id, if ok { "pass" } else { "warn" }, "Reset Winsock, TCP/IP stack & DNS cache", "Restart Windows for the full stack reset to complete.", vec!["Output".into()], vec![vec![out.clone()]], out, None, started),
            Err(e) => fail_result(id, e, started),
        }
    }
}

fn lan_devices(id: &str, started: Instant) -> ToolkitResult {
    #[cfg(target_os = "windows")]
    {
        let script = r#"Get-NetNeighbor -AddressFamily IPv4 | Where-Object { $_.State -in @('Reachable','Stale','Permanent') -and $_.IPAddress -notlike '224.*' -and $_.IPAddress -notlike '239.*' } | Select-Object -First 60 IPAddress, LinkLayerAddress, State, InterfaceAlias"#;
        match run_ps_json(script, &[], 12) {
            Ok(val) => {
                let rows: Vec<Vec<String>> = val.as_array().into_iter().flatten().map(|o| vec![s(o, "IPAddress"), s(o, "LinkLayerAddress"), s(o, "State"), s(o, "InterfaceAlias")]).collect();
                make_result(id, "info", format!("{} reachable LAN neighbor(s)", rows.len()), "Active IPv4 ARP cache entries discovered on local subnets.", vec!["IP".into(), "MAC".into(), "State".into(), "Adapter".into()], rows, val.to_string(), None, started)
            }
            Err(e) => fail_result(id, e, started),
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        match crate::toolkit::ps::run_sh("arp -a || ip neigh", &[], 8) {
            Ok((true, out)) => make_result(id, "info", "Listed LAN neighbors", "Read from ARP cache.", vec!["Entry".into()], out.lines().map(|l| vec![l.to_string()]).collect(), out, None, started),
            _ => na_result(id, "arp/ip neigh unavailable.", started),
        }
    }
}

fn public_ip(id: &str, started: Instant) -> ToolkitResult {
    let Ok(rt) = tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()
    else {
        return fail_result(id, "Could not initialize async runtime.", started);
    };
    let res = rt.block_on(async {
        let client = reqwest::Client::builder()
            .timeout(Duration::from_secs(6))
            .build()
            .map_err(|e| format!("Could not initialize HTTPS client: {}", e))?;
        let resp = client
            .get("https://api.ipify.org")
            .send()
            .await
            .map_err(|e| format!("Could not fetch public IP: {}", e))?;
        resp.text()
            .await
            .map_err(|e| format!("Could not read public IP response: {}", e))
    });
    match res {
        Ok(ip) => {
            let trimmed = ip.trim().to_string();
            make_result(id, "info", format!("Public IP: {}", trimmed), "Queried https://api.ipify.org over HTTPS.", vec!["Public IP".into()], vec![vec![trimmed]], "", None, started)
        }
        Err(e) => fail_result(id, e, started),
    }
}

#[cfg(test)]
mod tests {
    use super::{build_dns_query_packet, parse_dns_response_ok, parse_netsh_wlan_networks};

    #[test]
    fn dns_packet_builder_and_response_parser_roundtrip() {
        let q = build_dns_query_packet(0x1234, "example.com");
        assert_eq!(q[0], 0x12);
        assert_eq!(q[1], 0x34);
        assert!(q.windows(7).any(|w| w == b"example"));

        let mut resp = vec![0x12, 0x34, 0x81, 0x80, 0, 1, 0, 1, 0, 0, 0, 0];
        assert!(parse_dns_response_ok(&resp, 0x1234));
        resp[3] = 0x83; // NXDOMAIN rcode 3
        assert!(!parse_dns_response_ok(&resp, 0x1234));
    }

    #[test]
    fn netsh_wlan_parser_extracts_ssids_and_channels() {
        let fixture = "\
SSID 1 : HomeFiber5G
    Authentication          : WPA2-Personal
    BSSID 1                 : aa:bb:cc:dd:ee:ff
         Signal             : 92%
         Band               : 5 GHz
         Channel            : 36
";
        let rows = parse_netsh_wlan_networks(fixture);
        assert_eq!(rows.len(), 1);
        assert_eq!(rows[0][0], "HomeFiber5G");
        assert_eq!(rows[0][1], "92%");
        assert_eq!(rows[0][2], "36");
    }
}
