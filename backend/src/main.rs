use std::net::SocketAddr;

use dotenvy::dotenv;
use mycaffe_backend::{
    build_router,
    config::{Config, StorageMode},
    state::AppState,
};
use sqlx::postgres::PgPoolOptions;
use tracing::{info, warn};
use tracing_subscriber::{layer::SubscriberExt, util::SubscriberInitExt};

#[tokio::main]
async fn main() {
    let _ = dotenv();

    tracing_subscriber::registry()
        .with(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| "info,mycaffe_backend=debug".into()),
        )
        .with(tracing_subscriber::fmt::layer())
        .init();

    let config = Config::from_env();
    if config.using_default_secrets {
        warn!("SECURITY NOTICE: JWT_SECRET atau QRIS_WEBHOOK_SECRET belum diatur di file .env — wajib ganti dengan kunci acak >=32 karakter sebelum online/produksi!");
    }
    if config.fresh_install {
        info!("=================================================================");
        info!("MODE INSTALASI KAFE BARU (FRESH_INSTALL=true) AKTIF!");
        info!("Buka http://127.0.0.1:3000/setup untuk membuat akun Owner Admin pertama.");
        info!("One-Time Setup Token: {}", config.setup_token);
        info!("=================================================================");
    }

    let pg_pool = if config.storage_mode == StorageMode::Postgres {
        if let Some(ref url) = config.database_url {
            match PgPoolOptions::new().max_connections(10).connect(url).await {
                Ok(pool) => {
                    info!("Connected to PostgreSQL — running SQLx migrations...");
                    if let Err(err) = sqlx::migrate!("./migrations").run(&pool).await {
                        warn!("Migration warning: {}", err);
                    }
                    Some(pool)
                }
                Err(err) => {
                    warn!(
                        "Could not connect to PostgreSQL ({}). Falling back to seeded in-memory mode.",
                        err
                    );
                    None
                }
            }
        } else {
            warn!("STORAGE_MODE=postgres set without DATABASE_URL; using seeded in-memory mode.");
            None
        }
    } else {
        info!("Running in zero-setup seeded memory mode (set STORAGE_MODE=postgres for PostgreSQL + RLS).");
        None
    };

    let addr: SocketAddr = format!("{}:{}", config.host, config.port)
        .parse()
        .expect("Valid bind address");

    let state = AppState::new(config, pg_pool);
    let app = build_router(state);

    info!("MyCaffe Rust backend listening on http://{}", addr);
    let listener = tokio::net::TcpListener::bind(addr)
        .await
        .expect("Failed to bind TCP listener");
    axum::serve(
        listener,
        app.into_make_service_with_connect_info::<SocketAddr>(),
    )
    .await
    .expect("Server terminated with error");
}
