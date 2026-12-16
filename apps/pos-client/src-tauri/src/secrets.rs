#[cfg(desktop)]
mod platform {
    use keyring::Entry;

    use crate::error::CommandError;
    use crate::models::StoredSession;

    const SERVICE: &str = "id.titikpos.pos";
    const ACCOUNT: &str = "device_session";

    fn service() -> String {
        std::env::var("TITIKPOS_KEYRING_SERVICE").unwrap_or_else(|_| SERVICE.to_string())
    }

    fn entry() -> Result<Entry, CommandError> {
        Entry::new(&service(), ACCOUNT)
            .map_err(|err| CommandError::new("SECURE_STORAGE", err.to_string()))
    }

    pub fn save(session: &StoredSession) -> Result<(), CommandError> {
        let payload = serde_json::to_string(session)?;
        entry()?
            .set_password(&payload)
            .map_err(|err| CommandError::new("SECURE_STORAGE", err.to_string()))
    }

    pub fn load() -> Result<Option<StoredSession>, CommandError> {
        match entry()?.get_password() {
            Ok(payload) => serde_json::from_str::<StoredSession>(&payload)
                .map(Some)
                .map_err(CommandError::from),
            Err(keyring::Error::NoEntry) => Ok(None),
            Err(err) => Err(CommandError::new("SECURE_STORAGE", err.to_string())),
        }
    }

    pub fn clear() -> Result<(), CommandError> {
        match entry()?.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(err) => Err(CommandError::new("SECURE_STORAGE", err.to_string())),
        }
    }
}

#[cfg(mobile)]
mod platform {
    use crate::error::CommandError;
    use crate::models::StoredSession;

    pub fn save(_session: &StoredSession) -> Result<(), CommandError> {
        Err(CommandError::new(
            "SECURE_STORAGE_UNSUPPORTED",
            "Secure storage belum tersedia di mobile.",
        ))
    }

    pub fn load() -> Result<Option<StoredSession>, CommandError> {
        Err(CommandError::new(
            "SECURE_STORAGE_UNSUPPORTED",
            "Secure storage belum tersedia di mobile.",
        ))
    }

    pub fn clear() -> Result<(), CommandError> {
        Ok(())
    }
}

pub use platform::{clear, load, save};

#[cfg(all(test, desktop))]
mod tests {
    #[test]
    #[ignore = "requires the OS keyring"]
    fn keyring_roundtrip() {
        let entry =
            keyring::Entry::new("id.titikpos.app.test", "smoke").expect("create test entry");
        let _ = entry.delete_credential();
        assert!(matches!(entry.get_password(), Err(keyring::Error::NoEntry)));
        entry.set_password("token").expect("set test token");
        assert_eq!(entry.get_password().expect("get test token"), "token");
        entry.delete_credential().expect("delete test token");
    }
}
