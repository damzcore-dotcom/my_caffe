use axum::{
    extract::{
        ws::{Message, WebSocket, WebSocketUpgrade},
        Path, State,
    },
    response::IntoResponse,
};
use futures_util::{SinkExt, StreamExt};
use uuid::Uuid;

use crate::state::AppState;

/// GET /ws/branches/{branch_id} — Real-time updates for KDS, POS, and Customer Table QR pages
pub async fn branch_ws_handler(
    ws: WebSocketUpgrade,
    Path(branch_id): Path<Uuid>,
    State(state): State<AppState>,
) -> impl IntoResponse {
    ws.on_upgrade(move |socket| handle_socket(socket, branch_id, state))
}

async fn handle_socket(socket: WebSocket, branch_id: Uuid, state: AppState) {
    let mut rx = state.subscribe_branch(branch_id).await;
    let (mut sender, mut receiver) = socket.split();

    // Send initial connection confirmation event
    let welcome = serde_json::json!({
        "event": "connected",
        "data": { "branch_id": branch_id }
    });
    let _ = sender.send(Message::Text(welcome.to_string().into())).await;

    let send_task = tokio::spawn(async move {
        while let Ok(event) = rx.recv().await {
            if let Ok(json_text) = serde_json::to_string(&event) {
                if sender.send(Message::Text(json_text.into())).await.is_err() {
                    break;
                }
            }
        }
    });

    // Keep draining incoming pings/messages until client disconnects
    while let Some(Ok(msg)) = receiver.next().await {
        if matches!(msg, Message::Close(_)) {
            break;
        }
    }

    send_task.abort();
}
