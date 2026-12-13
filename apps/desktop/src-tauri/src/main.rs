#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
use harness_core::Harness;
use serde_json::{json, Value};
use std::sync::Arc;
use tauri::{ipc::Channel, Manager, State};

#[tauri::command]
async fn command(state: State<'_, Arc<Harness>>, request: Value) -> Result<Value, String> {
    state
        .inner()
        .command(request)
        .await
        .map_err(|e| format!("{e:#}"))
}
#[tauri::command]
async fn stream_turn(
    state: State<'_, Arc<Harness>>,
    session_id: String,
    input: String,
    images: Option<Vec<String>>,
    on_event: Channel<Value>,
) -> Result<Value, String> {
    let stream = on_event.clone();
    let result = state
        .inner()
        .turn_with_images(
            session_id,
            input,
            images.unwrap_or_default(),
            Arc::new(move |event| {
                let _ = stream.send(event);
            }),
        )
        .await;
    on_event
        .send(json!({"type": "stream_ended"}))
        .map_err(|error| format!("发送会话结束事件失败：{error}"))?;
    Ok(json!({
        "error": result.err().map(|error| format!("{error:#}")),
    }))
}
#[tauri::command]
async fn stream_tool(
    state: State<'_, Arc<Harness>>,
    request: Value,
    on_event: Channel<Value>,
) -> Result<Value, String> {
    let stream = on_event.clone();
    let result = state
        .inner()
        .manual_tool(
            request,
            Arc::new(move |event| {
                let _ = stream.send(event);
            }),
        )
        .await;
    on_event
        .send(json!({"type": "stream_ended"}))
        .map_err(|error| format!("发送终端结束事件失败：{error}"))?;
    Ok(match result {
        Ok(value) => json!({"result": value, "error": null}),
        Err(error) => json!({"error": format!("{error:#}")}),
    })
}
#[tauri::command]
async fn prepare_app_update(state: State<'_, Arc<Harness>>) -> Result<(), String> {
    state
        .inner()
        .prepare_app_update()
        .await
        .map_err(|e| format!("{e:#}"))
}
#[tauri::command]
async fn cancel_app_update(state: State<'_, Arc<Harness>>) -> Result<(), String> {
    state.inner().cancel_app_update().await;
    Ok(())
}
fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .setup(|app| {
            let dir = app.path().app_data_dir()?;
            if let Ok(resource) = app.path().resource_dir() {
                if resource.join("workers").exists() {
                    std::env::set_var("HARNESS_RESOURCE_DIR", resource);
                }
            }
            app.manage(Harness::open(dir)?);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            command,
            stream_turn,
            stream_tool,
            prepare_app_update,
            cancel_app_update
        ])
        .build(tauri::generate_context!())
        .expect("Cannot initialize Gemma Harness")
        .run(|app, event| {
            if matches!(event, tauri::RunEvent::Exit) {
                let state = app.state::<Arc<Harness>>().inner().clone();
                tauri::async_runtime::block_on(state.shutdown());
            }
        });
}
