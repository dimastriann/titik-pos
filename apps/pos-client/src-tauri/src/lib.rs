use serde_json::Value;

const BACKEND_HEALTH_URL: &str = "http://127.0.0.1:8069/api/v1/health";

#[tauri::command]
async fn backend_health() -> Result<Value, String> {
    let response = reqwest::get(BACKEND_HEALTH_URL)
        .await
        .map_err(|err| err.to_string())?;

    if !response.status().is_success() {
        return Err(format!("Backend returned {}", response.status()));
    }

    response
        .json::<Value>()
        .await
        .map_err(|err| err.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![backend_health])
        .run(tauri::generate_context!())
        .expect("error while running TitikPOS");
}
