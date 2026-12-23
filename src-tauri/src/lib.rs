use tauri::{AppHandle, Manager};

#[derive(serde::Serialize)]
struct LinkMetadata {
    title:       String,
    favicon_url: String,
}

#[tauri::command]
async fn fetch_link_metadata(url: String) -> Result<LinkMetadata, String> {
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

fn extract_title(html: &str) -> Option<String> {
    let lower = html.to_lowercase();
    let start = lower.find("<title>")? + 7;
    let end   = lower[start..].find("</title>")? + start;
    let raw   = html[start..end].trim().to_string();
    if raw.is_empty() { return None; }
    Some(decode_html_entities(&raw))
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

#[tauri::command]
async fn write_file(dest: String, contents: Vec<u8>) -> Result<(), String> {
    std::fs::write(&dest, contents).map_err(|e| format!("Save failed: {e}"))?;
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
