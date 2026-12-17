use std::env;

#[derive(Clone, Debug)]
pub struct Config {
    pub host: String,
    pub port: u16,
    pub storage_mode: StorageMode,
    pub database_url: Option<String>,
    pub jwt_secret: String,
    pub qris_webhook_secret: String,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum StorageMode {
    Memory,
    Postgres,
}

impl Config {
    pub fn from_env() -> Self {
        let host = env::var("APP_HOST").unwrap_or_else(|_| "127.0.0.1".to_string());
        let port = env::var("APP_PORT")
            .ok()
            .and_then(|v| v.parse::<u16>().ok())
            .unwrap_or(8080);

        let storage_mode = match env::var("STORAGE_MODE")
            .unwrap_or_else(|_| "memory".to_string())
            .to_lowercase()
            .as_str()
        {
            "postgres" | "pg" => StorageMode::Postgres,
            _ => StorageMode::Memory,
        };

        let database_url = env::var("DATABASE_URL").ok().filter(|v| !v.is_empty());
        let jwt_secret = env::var("JWT_SECRET")
            .unwrap_or_else(|_| "dev-secret-change-in-production-min-32-chars".to_string());
        let qris_webhook_secret = env::var("QRIS_WEBHOOK_SECRET")
            .unwrap_or_else(|_| "dev-qris-webhook-hmac-secret".to_string());

        Self {
            host,
            port,
            storage_mode,
            database_url,
            jwt_secret,
            qris_webhook_secret,
        }
    }

    pub fn for_tests() -> Self {
        Self {
            host: "127.0.0.1".to_string(),
            port: 0,
            storage_mode: StorageMode::Memory,
            database_url: None,
            jwt_secret: "test-jwt-secret-key-for-mycaffe-2026".to_string(),
            qris_webhook_secret: "test-qris-webhook-hmac-secret".to_string(),
        }
    }
}
