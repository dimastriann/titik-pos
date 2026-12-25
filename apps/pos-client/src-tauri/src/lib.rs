mod api;
mod commands;
mod db;
mod error;
mod escpos;
mod models;
mod report_export;
mod secrets;
mod sync;
mod task;

use tauri::Manager;

use crate::db::Db;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default();
    #[cfg(debug_assertions)]
    let builder = builder
        .plugin(tauri_plugin_wdio::init())
        .plugin(tauri_plugin_wdio_webdriver::init());
    builder
        .setup(|app| {
            #[cfg(desktop)]
            {
                app.handle()
                    .plugin(tauri_plugin_updater::Builder::new().build())?;
                app.handle().plugin(tauri_plugin_process::init())?;
            }
            let dir = match std::env::var_os("TITIKPOS_DATA_DIR") {
                Some(dir) => std::path::PathBuf::from(dir),
                None => app.path().app_data_dir()?,
            };
            std::fs::create_dir_all(&dir)?;
            let db = Db::open(&dir.join("titikpos.db")).map_err(|err| {
                Box::new(std::io::Error::other(err.message)) as Box<dyn std::error::Error>
            })?;
            if let Ok(backups) = commands::backups_dir(app.handle()) {
                let _ = db.maybe_daily_backup(&backups);
            }
            app.manage(db);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_api_base_url,
            commands::set_api_base_url,
            commands::get_odoo_database,
            commands::set_odoo_database,
            commands::backend_health,
            commands::pair_device,
            commands::get_device_session,
            commands::clear_device_session,
            commands::load_config,
            commands::heartbeat,
            commands::sync_catalog,
            commands::list_products,
            commands::list_customers,
            commands::create_customer,
            commands::checkout_order,
            commands::hold_order,
            commands::resume_held_order,
            commands::discard_held_order,
            commands::sync_pending_orders,
            commands::get_order_status,
            commands::pending_order_count,
            commands::list_orders,
            commands::get_order_detail,
            commands::retry_order,
            commands::void_order,
            commands::request_refund,
            commands::sync_pending_returns,
            commands::retry_return,
            commands::print_receipt,
            commands::get_printer_profile,
            commands::set_printer_profile,
            commands::open_customer_display,
            commands::close_customer_display,
            commands::get_customer_display_state,
            commands::set_customer_display_state,
            commands::backup_database,
            commands::backup_before_update,
            commands::list_backups,
            commands::restore_backup,
            commands::daily_report,
            commands::export_daily_report,
            commands::export_diagnostics,
            commands::shift_status,
            commands::shift_history,
            commands::open_shift,
            commands::cash_in_out,
            commands::close_shift,
        ])
        .run(tauri::generate_context!())
        .expect("error while running TitikPOS");
}
