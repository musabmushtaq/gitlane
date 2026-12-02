// Builds the Tauri application and exposes the backend commands to the frontend.

mod git;
mod paths;
mod repos;
mod state;
#[cfg(test)]
mod testutil;

use tauri::{AppHandle, Manager};

use git::CommitDetails;

// Runs blocking work on a worker thread so the window stays responsive.
async fn blocking<T, F>(work: F) -> Result<T, String>
where
    T: Send + 'static,
    F: FnOnce() -> Result<T, String> + Send + 'static,
{
    tauri::async_runtime::spawn_blocking(work)
        .await
        .map_err(|err| format!("Background task failed: {err}"))?
}

// Resolves a folder to the top level of its repository.
#[tauri::command]
async fn repo_open(path: String) -> Result<String, String> {
    blocking(move || git::repo_open(&path)).await
}

// Returns raw `git log` text for all refs (see LOG_FORMAT).
#[tauri::command]
async fn git_log(repo_path: String) -> Result<String, String> {
    blocking(move || git::log(&repo_path)).await
}

// Returns the repository's remote names, sorted.
#[tauri::command]
async fn git_remotes(repo_path: String) -> Result<Vec<String>, String> {
    blocking(move || git::remotes(&repo_path)).await
}

// Returns the message, committer and changed files of one commit.
#[tauri::command]
async fn commit_details(repo_path: String, hash: String) -> Result<CommitDetails, String> {
    blocking(move || git::commit_details(&repo_path, &hash)).await
}

// Finds repositories up to two levels below a folder.
#[tauri::command]
async fn scan_repos(root: String) -> Result<Vec<String>, String> {
    blocking(move || repos::scan(&root)).await
}

// Returns the saved state JSON, or "" if nothing has been saved.
#[tauri::command]
async fn load_state(app: AppHandle) -> Result<String, String> {
    let dir = config_dir(&app)?;
    blocking(move || state::read(&dir)).await
}

// Saves the state JSON to the app config folder.
#[tauri::command]
async fn save_state(app: AppHandle, state: String) -> Result<(), String> {
    let dir = config_dir(&app)?;
    blocking(move || state::write(&dir, &state)).await
}

// Returns the application's config folder.
fn config_dir(app: &AppHandle) -> Result<std::path::PathBuf, String> {
    app.path()
        .app_config_dir()
        .map_err(|err| format!("Could not find the config folder: {err}"))
}

// Builds and runs the Tauri application.
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            repo_open,
            git_log,
            git_remotes,
            commit_details,
            scan_repos,
            load_state,
            save_state
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
