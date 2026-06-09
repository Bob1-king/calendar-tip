use std::fs;
use std::path::PathBuf;
use tauri::Manager;

#[cfg(target_os = "macos")]
use window_vibrancy::{apply_vibrancy, clear_vibrancy, NSVisualEffectMaterial, NSVisualEffectState};

#[tauri::command]
fn set_vibrancy(app: tauri::AppHandle, level: u8) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        if let Some(win) = app.get_webview_window("widget") {
            let _ = clear_vibrancy(&win);
            let material = match level {
                1 => Some(NSVisualEffectMaterial::Selection),
                2 => Some(NSVisualEffectMaterial::Sidebar),
                _ => None,
            };
            if let Some(m) = material {
                apply_vibrancy(&win, m, Some(NSVisualEffectState::Active), Some(14.0))
                    .map_err(|e| e.to_string())?;
            }
        }
    }
    #[cfg(not(target_os = "macos"))]
    let _ = (app, level);
    Ok(())
}

fn tips_path(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    if !dir.exists() {
        fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    }
    Ok(dir.join("tips.json"))
}

#[tauri::command]
fn load_tips(app: tauri::AppHandle) -> Result<String, String> {
    let path = tips_path(&app)?;
    if !path.exists() {
        return Ok("[]".to_string());
    }
    fs::read_to_string(&path).map_err(|e| e.to_string())
}

#[tauri::command]
fn save_tips(app: tauri::AppHandle, content: String) -> Result<(), String> {
    let path = tips_path(&app)?;
    let bak = path.with_extension("json.bak");
    fs::write(&bak, &content).map_err(|e| e.to_string())?;
    fs::rename(&bak, &path).map_err(|e| e.to_string())?;
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            // Initial vibrancy will be applied by the widget JS on mount
            // based on saved opacity preference. Skip default setup here.
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![load_tips, save_tips, set_vibrancy])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
