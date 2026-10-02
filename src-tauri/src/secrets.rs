//! Secrets live in the macOS login Keychain, never in the SQLite DB or the settings store.

use security_framework::passwords::{
    delete_generic_password, get_generic_password, set_generic_password,
};

/// Keychain "service" under which all app secrets are stored.
const SERVICE: &str = "cz.timely.desktop";
/// `errSecItemNotFound` from Security.framework.
const ERR_SEC_ITEM_NOT_FOUND: i32 = -25300;

#[tauri::command]
pub fn secret_get(key: String) -> Result<Option<String>, String> {
    match get_generic_password(SERVICE, &key) {
        Ok(bytes) => String::from_utf8(bytes)
            .map(Some)
            .map_err(|e| e.to_string()),
        Err(e) if e.code() == ERR_SEC_ITEM_NOT_FOUND => Ok(None),
        Err(e) => Err(e.to_string()),
    }
}

#[tauri::command]
pub fn secret_set(key: String, value: String) -> Result<(), String> {
    set_generic_password(SERVICE, &key, value.as_bytes()).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn secret_delete(key: String) -> Result<(), String> {
    match delete_generic_password(SERVICE, &key) {
        Ok(()) => Ok(()),
        Err(e) if e.code() == ERR_SEC_ITEM_NOT_FOUND => Ok(()),
        Err(e) => Err(e.to_string()),
    }
}
