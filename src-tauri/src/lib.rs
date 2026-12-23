use tauri::{AppHandle, Manager};

#[derive(serde::Serialize)]
struct LinkMetadata {
    title:       String,
    favicon_url: String,
}

const MAX_HTML_BYTES: usize = 65_536;
const MAX_REDIRECTS: usize = 5;

/// Fetches the HTML title and favicon URL for an HTTP or HTTPS link.
#[tauri::command]
async fn fetch_link_metadata(url: String) -> Result<LinkMetadata, String> {
    let mut current_url = parse_and_validate_public_url(&url)?;

    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(10))
        .redirect(reqwest::redirect::Policy::none())
        .user_agent("Mozilla/5.0 (compatible; personal-os/1.0)")
        .build()
        .map_err(|e| e.to_string())?;

    let mut resp = {
        let mut hops = 0usize;
        loop {
            resolve_and_validate_host(&current_url).await?;

            let response = client
                .get(current_url.clone())
                .send()
                .await
                .map_err(|e| format!("Fetch failed: {e}"))?;

            if let Some(remote) = response.remote_addr() {
                if is_disallowed_ip(remote.ip()) {
                    return Err("Blocked request to private or local network address".to_string());
                }
            }

            if response.status().is_redirection() {
                if hops >= MAX_REDIRECTS {
                    return Err("Too many redirects".to_string());
                }
                let Some(location) = response
                    .headers()
                    .get(reqwest::header::LOCATION)
                    .and_then(|v| v.to_str().ok())
                else {
                    break response;
                };
                let next_url = current_url
                    .join(location)
                    .map_err(|_| "Invalid redirect URL".to_string())?;
                validate_public_url(&next_url)?;
                current_url = next_url;
                hops += 1;
                continue;
            }

            break response;
        }
    };

    let host = current_url
        .host_str()
        .ok_or_else(|| "URL must include a host".to_string())?
        .to_string();

    let is_html = resp
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .map(is_html_content_type)
        .unwrap_or(true);

    let title = if is_html {
        let mut buf = Vec::new();
        while buf.len() < MAX_HTML_BYTES {
            match resp.chunk().await.map_err(|e| e.to_string())? {
                Some(chunk) => {
                    let remaining = MAX_HTML_BYTES - buf.len();
                    let take = chunk.len().min(remaining);
                    buf.extend_from_slice(&chunk[..take]);
                }
                None => break,
            }
        }
        let html = String::from_utf8_lossy(&buf);
        extract_title(&html).unwrap_or_else(|| host.clone())
    } else {
        host.clone()
    };

    let favicon_url = build_favicon_url(&host)?;

    Ok(LinkMetadata { title, favicon_url })
}

fn is_html_content_type(content_type: &str) -> bool {
    let media_type = content_type.split(';').next().unwrap_or("").trim();
    media_type.eq_ignore_ascii_case("text/html")
        || media_type.eq_ignore_ascii_case("application/xhtml+xml")
}

fn is_disallowed_ipv4(ip: std::net::Ipv4Addr) -> bool {
    let octets = ip.octets();
    ip.is_loopback()
        || ip.is_private()
        || ip.is_link_local()
        || ip.is_broadcast()
        || ip.is_unspecified()
        || ip.is_multicast()
        || ip.is_documentation()
        || octets[0] == 0
        || (octets[0] == 100 && (octets[1] & 0b1100_0000) == 64) // CGNAT 100.64.0.0/10
        || (octets[0] == 198 && (octets[1] == 18 || octets[1] == 19)) // Benchmarking 198.18.0.0/15
        || octets[0] >= 240
}

fn is_disallowed_ip(ip: std::net::IpAddr) -> bool {
    match ip {
        std::net::IpAddr::V4(v4) => is_disallowed_ipv4(v4),
        std::net::IpAddr::V6(v6) => {
            if let Some(mapped) = v6.to_ipv4_mapped() {
                return is_disallowed_ipv4(mapped);
            }
            let seg0 = v6.segments()[0];
            v6.is_loopback()
                || v6.is_unspecified()
                || v6.is_multicast()
                || (seg0 & 0xfe00) == 0xfc00 // Unique local fc00::/7
                || (seg0 & 0xffc0) == 0xfe80 // Link-local fe80::/10
                || (seg0 & 0xffc0) == 0xfec0 // Deprecated site-local fec0::/10
        }
    }
}

fn validate_public_url(parsed: &reqwest::Url) -> Result<(), String> {
    if !matches!(parsed.scheme(), "http" | "https") {
        return Err("Only http:// and https:// URLs are supported".to_string());
    }

    let Some(raw_host) = parsed.host_str() else {
        return Err("URL must include a valid host".to_string());
    };

    let host_unbracketed = raw_host
        .strip_prefix('[')
        .and_then(|s| s.strip_suffix(']'))
        .unwrap_or(raw_host);

    if let Ok(ip) = host_unbracketed.parse::<std::net::IpAddr>() {
        if is_disallowed_ip(ip) {
            return Err("Blocked request to private or local IP address".to_string());
        }
        return Ok(());
    }

    let lower = host_unbracketed.trim_end_matches('.').to_ascii_lowercase();
    if lower.is_empty()
        || lower == "localhost"
        || lower.ends_with(".localhost")
        || lower.ends_with(".local")
        || lower.ends_with(".internal")
    {
        return Err("Blocked request to local or internal host".to_string());
    }

    Ok(())
}

fn parse_and_validate_public_url(raw: &str) -> Result<reqwest::Url, String> {
    let parsed = reqwest::Url::parse(raw.trim())
        .map_err(|_| "Only valid http:// and https:// URLs are supported".to_string())?;
    validate_public_url(&parsed)?;
    Ok(parsed)
}

async fn resolve_and_validate_host(url: &reqwest::Url) -> Result<(), String> {
    use std::net::ToSocketAddrs;

    let Some(host) = url.host_str() else {
        return Err("URL must include a valid host".to_string());
    };
    let port = url.port_or_known_default().unwrap_or(80);
    let addr = format!("{host}:{port}");

    let ips = tauri::async_runtime::spawn_blocking(move || {
        addr.to_socket_addrs()
            .map(|iter| iter.map(|sa| sa.ip()).collect::<Vec<_>>())
    })
    .await
    .map_err(|e| format!("DNS lookup failed: {e}"))?
    .map_err(|e| format!("DNS lookup failed: {e}"))?;

    if ips.is_empty() {
        return Err("Host did not resolve to any IP address".to_string());
    }
    if ips.iter().any(|&ip| is_disallowed_ip(ip)) {
        return Err("Blocked request to private or local network address".to_string());
    }
    Ok(())
}

fn build_favicon_url(host: &str) -> Result<String, String> {
    let url = reqwest::Url::parse_with_params(
        "https://www.google.com/s2/favicons",
        &[("domain", host), ("sz", "32")],
    )
    .map_err(|e| e.to_string())?;
    Ok(url.into())
}

/// Finds the first byte offset of an ASCII needle in a haystack, ignoring ASCII case.
fn find_ascii_ignore_case(haystack: &[u8], needle: &[u8]) -> Option<usize> {
    if needle.is_empty() || needle.len() > haystack.len() {
        return None;
    }

    haystack
        .windows(needle.len())
        .position(|window| window.eq_ignore_ascii_case(needle))
}

/// Extracts and decodes the HTML `<title>` text using UTF-8-safe ASCII byte scanning.
fn extract_title(html: &str) -> Option<String> {
    let bytes = html.as_bytes();
    let mut search_from = 0;

    let content_start = loop {
        let rel = find_ascii_ignore_case(&bytes[search_from..], b"<title")?;
        let tag_start = search_from + rel;
        let after_name = tag_start + b"<title".len();
        let next_byte = *bytes.get(after_name)?;

        if next_byte == b'>' {
            break after_name + 1;
        }

        if next_byte.is_ascii_whitespace() {
            let close_rel = bytes[after_name..].iter().position(|&b| b == b'>')?;
            let close_pos = after_name + close_rel;
            if bytes[close_pos - 1] == b'/' {
                search_from = close_pos + 1;
                continue;
            }
            break close_pos + 1;
        }

        search_from = after_name;
    };

    let mut close_search = content_start;
    let content_end = loop {
        let rel = find_ascii_ignore_case(&bytes[close_search..], b"</title")?;
        let end_tag_start = close_search + rel;
        let after_name = end_tag_start + b"</title".len();
        let next_byte = *bytes.get(after_name)?;

        if next_byte == b'>' || next_byte.is_ascii_whitespace() {
            break end_tag_start;
        }

        close_search = after_name;
    };

    let raw = html[content_start..content_end].trim();
    if raw.is_empty() {
        return None;
    }

    Some(decode_html_entities(raw))
}

/// Decodes common named and numeric HTML entities in a single pass (no double-decoding).
fn decode_html_entities(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let mut rest = s;

    while let Some(amp_idx) = rest.find('&') {
        out.push_str(&rest[..amp_idx]);
        let after_amp = &rest[amp_idx + 1..];

        let max_scan = after_amp.len().min(16);
        let decoded = after_amp.as_bytes()[..max_scan]
            .iter()
            .position(|&b| b == b';')
            .and_then(|semi_idx| {
                let entity = &after_amp[..semi_idx];
                decode_single_entity(entity).map(|val| (val, semi_idx))
            });

        if let Some((val, semi_idx)) = decoded {
            out.push_str(&val);
            rest = &after_amp[semi_idx + 1..];
        } else {
            out.push('&');
            rest = after_amp;
        }
    }

    out.push_str(rest);
    out
}

fn decode_single_entity(entity: &str) -> Option<String> {
    if let Some(num) = entity.strip_prefix('#') {
        let code = if let Some(hex) = num.strip_prefix('x').or_else(|| num.strip_prefix('X')) {
            u32::from_str_radix(hex, 16).ok()?
        } else {
            num.parse::<u32>().ok()?
        };
        if code == 0 {
            return None;
        }
        return char::from_u32(code).map(|c| c.to_string());
    }

    let replacement = match entity {
        "amp" => "&",
        "lt" => "<",
        "gt" => ">",
        "quot" => "\"",
        "apos" => "'",
        "nbsp" => "\u{00A0}",
        "ndash" => "–",
        "mdash" => "—",
        "lsquo" => "‘",
        "rsquo" => "’",
        "ldquo" => "“",
        "rdquo" => "”",
        "hellip" => "…",
        "bull" => "•",
        "middot" => "·",
        "copy" => "©",
        "reg" => "®",
        "trade" => "™",
        "laquo" => "«",
        "raquo" => "»",
        "times" => "×",
        "divide" => "÷",
        _ => return None,
    };

    Some(replacement.to_string())
}

#[tauri::command]
async fn export_db(app: AppHandle, dest: String) -> Result<(), String> {
    let src = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("personal-os-local.db");

    std::fs::copy(&src, &dest).map_err(|e| format!("Export failed: {e}"))?;
    Ok(())
}

#[tauri::command]
async fn import_db(app: AppHandle, src: String) -> Result<(), String> {
    use std::io::Read;

    let app_data_dir = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?;

    let dest = app_data_dir.join("personal-os-local.db");
    let src_path = std::path::Path::new(&src);

    if dest.exists() {
        if let (Ok(canon_src), Ok(canon_dest)) = (std::fs::canonicalize(src_path), std::fs::canonicalize(&dest)) {
            if canon_src == canon_dest {
                return Err("Cannot import the active database file onto itself".to_string());
            }
        }
    }

    let mut file = std::fs::File::open(src_path)
        .map_err(|e| format!("Failed to open import file: {e}"))?;
    let mut header = [0u8; 16];
    file.read_exact(&mut header)
        .map_err(|_| "Invalid SQLite database file (file too small)".to_string())?;
    if &header != b"SQLite format 3\0" {
        return Err("Invalid SQLite database file (bad header)".to_string());
    }
    drop(file);

    let tmp = app_data_dir.join("personal-os-local.db.import.tmp");
    std::fs::copy(src_path, &tmp).map_err(|e| {
        let _ = std::fs::remove_file(&tmp);
        format!("Import copy failed: {e}")
    })?;

    // Remove stale WAL files only after the staged copy succeeds
    let _ = std::fs::remove_file(app_data_dir.join("personal-os-local.db-shm"));
    let _ = std::fs::remove_file(app_data_dir.join("personal-os-local.db-wal"));

    if let Err(e) = std::fs::rename(&tmp, &dest) {
        let _ = std::fs::remove_file(&tmp);
        return Err(format!("Import failed: {e}"));
    }

    Ok(())
}

/// Validates that an export destination path is safe and uses an allowed export extension.
fn validate_export_path(dest: &std::path::Path, app_data_dir: Option<&std::path::Path>) -> Result<(), String> {
    if !dest.is_absolute() {
        return Err("Export destination must be an absolute path".to_string());
    }

    if dest.components().any(|c| matches!(c, std::path::Component::ParentDir)) {
        return Err("Export destination must not contain parent directory traversal".to_string());
    }

    let ext = dest
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| e.to_ascii_lowercase());

    if !matches!(ext.as_deref(), Some("md" | "txt" | "pdf")) {
        return Err("Export destination must use a .md, .txt, or .pdf extension".to_string());
    }

    if let Some(data_dir) = app_data_dir {
        let canon_data = std::fs::canonicalize(data_dir).unwrap_or_else(|_| data_dir.to_path_buf());
        let parent = dest.parent().ok_or_else(|| "Invalid export destination".to_string())?;
        let canon_parent = std::fs::canonicalize(parent).unwrap_or_else(|_| parent.to_path_buf());
        if canon_parent.starts_with(&canon_data) {
            return Err("Cannot write exported files into the application data directory".to_string());
        }
    }

    Ok(())
}

/// Writes exported note bytes to a validated destination path.
#[tauri::command]
async fn write_file(app: AppHandle, dest: String, contents: Vec<u8>) -> Result<(), String> {
    let dest_path = std::path::Path::new(&dest);
    let app_data_dir = app.path().app_data_dir().ok();
    validate_export_path(dest_path, app_data_dir.as_deref())?;

    std::fs::write(dest_path, contents).map_err(|e| format!("Save failed: {e}"))?;
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let migration = |version: i64, description: &'static str, sql: &'static str| tauri_plugin_sql::Migration {
        version,
        description,
        sql,
        kind: tauri_plugin_sql::MigrationKind::Up,
    };

    let migrations = || vec![
        migration(1, "create_todos_table",        include_str!("../migrations/001_todos.sql")),
        migration(2, "create_app_settings_table", include_str!("../migrations/002_app_settings.sql")),
        migration(3, "create_notes_tables",        include_str!("../migrations/003_notes.sql")),
        migration(4, "create_links_tables",        include_str!("../migrations/004_links.sql")),
        migration(5, "create_work_logs_tables",     include_str!("../migrations/005_work_logs.sql")),
        migration(6, "create_projects_tables",       include_str!("../migrations/006_projects.sql")),
        migration(7, "add_jira_ticket",               include_str!("../migrations/007_add_jira_ticket.sql")),
        migration(8, "add_todo_archived",              include_str!("../migrations/008_add_todo_archived.sql")),
        migration(9, "add_note_pinned",                include_str!("../migrations/009_add_note_pinned.sql")),
        migration(10, "add_project_position",                  include_str!("../migrations/010_add_project_position.sql")),
        migration(11, "sync_tombstones_and_phase_updated_at",  include_str!("../migrations/011_sync_tombstones_and_phase_updated_at.sql")),
    ];

    let builder = tauri::Builder::default();

    #[cfg(desktop)]
    let builder = builder.plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
        if let Some(window) = app.get_webview_window("main") {
            let _ = window.unminimize();
            let _ = window.show();
            let _ = window.set_focus();
        }
    }));

    builder
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(
            tauri_plugin_sql::Builder::new()
                .add_migrations("sqlite:personal-os-local.db", migrations())
                .add_migrations("sqlite:personal-os-cloud.db", migrations())
                .build(),
        )
        .invoke_handler(tauri::generate_handler![export_db, import_db, fetch_link_metadata, write_file])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::Path;

    #[test]
    fn extract_title_handles_basic_and_mixed_case_tags() {
        let html = "<html><head><TITLE>Hello &amp; Welcome</TiTlE></head></html>";
        assert_eq!(extract_title(html).as_deref(), Some("Hello & Welcome"));
    }

    #[test]
    fn extract_title_handles_attributes_and_ignores_similar_tag_names() {
        let html = r#"<titlebar>Ignored</titlebar><title lang="en" data-x="1"> Real Title </title >"#;
        assert_eq!(extract_title(html).as_deref(), Some("Real Title"));
    }

    #[test]
    fn extract_title_does_not_panic_on_byte_length_changing_unicode() {
        // Turkish capital dotted I (İ) and German capital sharp S (ẞ) change UTF-8 byte length on to_lowercase().
        let html = "<html><head><meta content=\"İİİİİİİ ẞẞẞẞẞẞ\"><title>İstanbul &amp; Straße</title></head></html>";
        assert_eq!(extract_title(html).as_deref(), Some("İstanbul & Straße"));
    }

    #[test]
    fn extract_title_handles_empty_missing_and_self_closing_tags() {
        assert_eq!(extract_title("<title>   </title>"), None);
        assert_eq!(extract_title("<title>Unclosed"), None);
        assert_eq!(extract_title("<title lang=\"en\"/><title>Second</title>").as_deref(), Some("Second"));
    }

    #[test]
    fn decode_html_entities_single_pass_and_extended_entities() {
        assert_eq!(decode_html_entities("&amp;lt;script&amp;gt;"), "&lt;script&gt;");
        assert_eq!(decode_html_entities("A &ndash; B &mdash; C&rsquo;s &#x27;ok&#39;"), "A – B — C’s 'ok'");
        assert_eq!(decode_html_entities("İstanbul &unknown; &amp;"), "İstanbul &unknown; &");
    }

    #[test]
    fn parse_and_validate_public_url_blocks_schemes_and_private_hosts() {
        assert!(parse_and_validate_public_url("https://example.com").is_ok());
        assert!(parse_and_validate_public_url("HTTP://example.com/path").is_ok());
        assert!(parse_and_validate_public_url("file:///etc/passwd").is_err());
        assert!(parse_and_validate_public_url("javascript:alert(1)").is_err());
        assert!(parse_and_validate_public_url("httpfoo://example.com").is_err());
        assert!(parse_and_validate_public_url("https://").is_err());
        assert!(parse_and_validate_public_url("http://127.0.0.1/admin").is_err());
        assert!(parse_and_validate_public_url("http://169.254.169.254/latest/meta-data").is_err());
        assert!(parse_and_validate_public_url("http://10.0.0.1/").is_err());
        assert!(parse_and_validate_public_url("http://192.168.1.1/").is_err());
        assert!(parse_and_validate_public_url("http://[::1]/").is_err());
        assert!(parse_and_validate_public_url("http://localhost:8080/").is_err());
    }

    #[test]
    fn build_favicon_url_uses_only_host() {
        let parsed = parse_and_validate_public_url("https://user:secret@example.com:8443/path?token=abc#frag").unwrap();
        let host = parsed.host_str().unwrap();
        assert_eq!(host, "example.com");
        assert_eq!(
            build_favicon_url(host).unwrap(),
            "https://www.google.com/s2/favicons?domain=example.com&sz=32"
        );
    }

    #[test]
    fn validate_export_path_allows_valid_extensions_and_blocks_unsafe_paths() {
        let data_dir = Path::new("/tmp/personal-os-data");
        assert!(validate_export_path(Path::new("/tmp/exports/note.pdf"), Some(data_dir)).is_ok());
        assert!(validate_export_path(Path::new("/tmp/exports/note.MD"), Some(data_dir)).is_ok());
        assert!(validate_export_path(Path::new("/tmp/exports/note.txt"), Some(data_dir)).is_ok());
        assert!(validate_export_path(Path::new("relative/note.pdf"), Some(data_dir)).is_err());
        assert!(validate_export_path(Path::new("/tmp/exports/../note.pdf"), Some(data_dir)).is_err());
        assert!(validate_export_path(Path::new("/tmp/exports/run.sh"), Some(data_dir)).is_err());
        assert!(validate_export_path(Path::new("/tmp/personal-os-data/note.pdf"), Some(data_dir)).is_err());
    }
}
