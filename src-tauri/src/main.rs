#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod field_store;
#[path = "../../licensing-manager/src-tauri/src/checkout_url.rs"]
mod checkout_url;
#[tauri::command]
async fn open_payment_checkout(url:String)->Result<(),String>{tauri::async_runtime::spawn_blocking(move||checkout_url::open_checkout(&url)).await.map_err(|_|"Não foi possível abrir o navegador.".to_string())?}

fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            open_payment_checkout,
            field_store::list_field_entries,
            field_store::put_field_entry,
            field_store::discard_field_entry
        ])
        .run(tauri::generate_context!())
        .expect("failed to start AgriGest");
}
