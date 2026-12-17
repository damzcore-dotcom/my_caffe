use std::env;

#[derive(Clone, Debug)]
pub struct Config {
    pub host: String,
    pub port: u16,
    pub storage_mode: StorageMode,
    pub database_url: Option<String>,
    pub jwt_secret: String,
    pub qris_webhook_secret: String,
    pub allowed_origins: Vec<String>,
    pub using_default_secrets: bool,
    pub fresh_install: bool,
    pub setup_token: String,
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
        let env_jwt = env::var("JWT_SECRET").ok().filter(|v| v.len() >= 32);
        let env_webhook = env::var("QRIS_WEBHOOK_SECRET")
            .ok()
            .filter(|v| v.len() >= 16);
        let using_default_secrets = env_jwt.is_none() || env_webhook.is_none();

        let jwt_secret = env_jwt
            .unwrap_or_else(|| "dev-secret-change-in-production-min-32-chars".to_string());
        let qris_webhook_secret = env_webhook
            .unwrap_or_else(|| "dev-qris-webhook-hmac-secret".to_string());

        let allowed_origins = env::var("ALLOWED_ORIGINS")
            .ok()
            .map(|raw| {
                raw.split(',')
                    .map(|s| s.trim().to_string())
                    .filter(|s| !s.is_empty())
                    .collect::<Vec<_>>()
            })
            .filter(|v| !v.is_empty())
            .unwrap_or_else(|| {
                vec![
                    "http://127.0.0.1:3000".to_string(),
                    "http://localhost:3000".to_string(),
                ]
            });

        let fresh_install = env::var("FRESH_INSTALL")
            .map(|v| matches!(v.to_lowercase().as_str(), "1" | "true" | "yes"))
            .unwrap_or(false);
        let setup_token = env::var("INITIAL_SETUP_TOKEN")
            .ok()
            .filter(|v| v.trim().len() >= 8)
            .unwrap_or_else(|| {
                let raw = uuid::Uuid::new_v4().to_string().replace('-', "");
                format!("SETUP-{}", &raw[..12].to_uppercase())
            });

        Self {
            host,
            port,
            storage_mode,
            database_url,
            jwt_secret,
            qris_webhook_secret,
            allowed_origins,
            using_default_secrets,
            fresh_install,
            setup_token,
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
            allowed_origins: vec![
                "http://127.0.0.1:3000".to_string(),
                "http://localhost:3000".to_string(),
            ],
            using_default_secrets: false,
            fresh_install: false,
            setup_token: "SETUP-TESTTOKEN123".to_string(),
        }
    }
}
