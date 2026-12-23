use tauri::{AppHandle, Manager};

#[derive(serde::Serialize)]
struct LinkMetadata {
    title:       String,
    favicon_url: String,
}

/// Fetches the HTML title and favicon URL for an HTTP or HTTPS link.
#[tauri::command]
async fn fetch_link_metadata(url: String) -> Result<LinkMetadata, String> {
    if !is_http_url(&url) {
        return Err("Only http:// and https:// URLs are supported".to_string());
    }

    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(10))
        .user_agent("Mozilla/5.0 (compatible; personal-os/1.0)")
        .build()
        .map_err(|e| e.to_string())?;

    let resp = client
        .get(&url)
        .send()
        .await
        .map_err(|e| format!("Fetch failed: {e}"))?;

    let bytes = resp.bytes().await.map_err(|e| e.to_string())?;
    let slice = &bytes[..bytes.len().min(50_000)];
    let html  = String::from_utf8_lossy(slice);

    let title = extract_title(&html)
        .unwrap_or_else(|| extract_domain(&url));

    let domain      = extract_domain(&url);
    let favicon_url = format!("https://www.google.com/s2/favicons?domain={domain}&sz=32");

    Ok(LinkMetadata { title, favicon_url })
}

/// Returns true when the URL uses an HTTP or HTTPS scheme.
fn is_http_url(url: &str) -> bool {
    let trimmed = url.trim();
    trimmed.len() > 7
        && (trimmed[..7].eq_ignore_ascii_case("http://")
            || (trimmed.len() > 8 && trimmed[..8].eq_ignore_ascii_case("https://")))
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

fn decode_html_entities(s: &str) -> String {
    s.replace("&amp;",  "&")
     .replace("&lt;",   "<")
     .replace("&gt;",   ">")
     .replace("&quot;", "\"")
     .replace("&#39;",  "'")
     .replace("&apos;", "'")
}

fn extract_domain(url: &str) -> String {
    url.split("//")
       .nth(1)
       .and_then(|s| s.split('/').next())
       .unwrap_or(url)
       .to_string()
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

    tauri::Builder::default()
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
    fn is_http_url_accepts_only_http_and_https() {
        assert!(is_http_url("https://example.com"));
        assert!(is_http_url("HTTP://example.com/path"));
        assert!(!is_http_url("file:///etc/passwd"));
        assert!(!is_http_url("javascript:alert(1)"));
        assert!(!is_http_url("httpfoo://example.com"));
        assert!(!is_http_url("https://"));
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
