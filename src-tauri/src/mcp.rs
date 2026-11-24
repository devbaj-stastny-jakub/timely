//! Local MCP server, so agents such as Claude Code can read and change Timely's data.
//!
//! Streamable HTTP transport with plain JSON responses (no SSE), on `127.0.0.1` only, behind a
//! bearer token kept in the Keychain. Rust is just the transport: `tools/list` and `tools/call`
//! are forwarded to the webview as `mcp://request` events and answered through `mcp_respond`, so
//! every tool runs through the same feature code as the UI (`src/app/mcp`). Turned on and off from
//! Settings; the webview starts the server on launch while it is enabled.

use std::{
    collections::HashMap,
    io::{Cursor, Read},
    sync::{
        Arc, Mutex,
        atomic::{AtomicU64, Ordering},
        mpsc,
    },
    thread,
    time::Duration,
};

use security_framework::random::SecRandom;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use tauri::{AppHandle, Emitter, Manager, State};
use tiny_http::{Header, Method, Request, Response, Server};

use crate::secrets::{secret_get, secret_set};

/// Separate ports so a dev build can run next to the installed app.
const PORT: u16 = if cfg!(debug_assertions) {
    47_822
} else {
    47_821
};
const PATH: &str = "/mcp";
/// Listened to by `src/app/mcp`.
const REQUEST_EVENT: &str = "mcp://request";
const TOKEN_KEY: &str = "mcp-token";
/// Pushing worklogs talks to Timetracker one entry at a time, so allow for slow calls.
const CALL_TIMEOUT: Duration = Duration::from_secs(120);
const MAX_BODY_BYTES: u64 = 1024 * 1024;
/// Newest first; the client's version is echoed when supported, otherwise the newest is offered.
const PROTOCOL_VERSIONS: [&str; 4] = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
const INSTRUCTIONS: &str = "Timely is the user's personal time tracker (macOS). Time entries are \
tracked locally and pushed to Jira as worklogs through Everit Timetracker. Times are ISO 8601; \
without an offset they are read as the user's local time. Entries already pushed to Jira cannot be \
edited. Changes show in the Timely window right away.";

#[derive(Default)]
pub struct Mcp {
    server: Mutex<Option<Arc<Server>>>,
    next_id: AtomicU64,
    /// Calls forwarded to the webview, waiting for `mcp_respond`.
    pending: Mutex<HashMap<u64, mpsc::Sender<Reply>>>,
}

#[derive(Deserialize, Serialize, Debug)]
pub struct RpcError {
    code: i64,
    message: String,
}

type Reply = Result<Value, RpcError>;

const INVALID_REQUEST: i64 = -32600;
const METHOD_NOT_FOUND: i64 = -32601;
const INTERNAL_ERROR: i64 = -32603;
const PARSE_ERROR: i64 = -32700;

fn rpc_error(code: i64, message: impl Into<String>) -> RpcError {
    RpcError {
        code,
        message: message.into(),
    }
}

/// What a client needs to connect, shown in Settings.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct McpConnection {
    url: String,
    token: String,
    is_running: bool,
}

/// The bearer token, created on first use.
fn token() -> Result<String, String> {
    if let Some(token) = secret_get(TOKEN_KEY.into())? {
        return Ok(token);
    }
    let mut bytes = [0u8; 32];
    SecRandom::default()
        .copy_bytes(&mut bytes)
        .map_err(|e| e.to_string())?;
    let token: String = bytes.iter().map(|b| format!("{b:02x}")).collect();
    secret_set(TOKEN_KEY.into(), token.clone())?;
    Ok(token)
}

fn connection(state: &Mcp) -> Result<McpConnection, String> {
    Ok(McpConnection {
        url: format!("http://127.0.0.1:{PORT}{PATH}"),
        token: token()?,
        is_running: state.server.lock().unwrap().is_some(),
    })
}

#[tauri::command]
pub fn mcp_connection(state: State<'_, Mcp>) -> Result<McpConnection, String> {
    connection(&state)
}

/// Starts the server unless it runs already. Fails when the port is taken.
#[tauri::command]
pub fn mcp_start(app: AppHandle, state: State<'_, Mcp>) -> Result<McpConnection, String> {
    let mut slot = state.server.lock().unwrap();
    if slot.is_none() {
        let token = token()?;
        let server = Arc::new(
            Server::http(("127.0.0.1", PORT))
                .map_err(|e| format!("Could not listen on port {PORT}: {e}"))?,
        );
        let listener = Arc::clone(&server);
        thread::spawn(move || {
            for request in listener.incoming_requests() {
                let app = app.clone();
                let token = token.clone();
                thread::spawn(move || handle(&app, &token, request));
            }
        });
        *slot = Some(server);
    }
    drop(slot);
    connection(&state)
}

#[tauri::command]
pub fn mcp_stop(state: State<'_, Mcp>) {
    if let Some(server) = state.server.lock().unwrap().take() {
        server.unblock();
    }
    // Dropping the senders fails the calls still waiting for the webview.
    state.pending.lock().unwrap().clear();
}

/// The webview's answer to a forwarded `mcp://request`.
#[tauri::command]
pub fn mcp_respond(state: State<'_, Mcp>, id: u64, result: Option<Value>, error: Option<RpcError>) {
    if let Some(sender) = state.pending.lock().unwrap().remove(&id) {
        let _ = sender.send(match error {
            Some(error) => Err(error),
            None => Ok(result.unwrap_or(Value::Null)),
        });
    }
}

type HttpResponse = Response<Cursor<Vec<u8>>>;

fn handle(app: &AppHandle, token: &str, mut request: Request) {
    let response = route(app, token, &mut request);
    let _ = request.respond(response);
}

fn route(app: &AppHandle, token: &str, request: &mut Request) -> HttpResponse {
    let header = |name: &'static str| {
        request
            .headers()
            .iter()
            .find(|h| h.field.equiv(name))
            .map(|h| h.value.as_str().to_owned())
    };
    if request.url().split('?').next() != Some(PATH) {
        return status(404);
    }
    // Browsers always send an Origin; agents don't. Blocks web pages (and DNS rebinding).
    if header("Origin").is_some() {
        return status(403);
    }
    if !authorized(header("Authorization").as_deref(), token) {
        return status(401);
    }
    if *request.method() != Method::Post {
        // No server-initiated messages, so no SSE stream (GET) and no sessions (DELETE).
        return status(405);
    }

    let mut body = String::new();
    if request
        .as_reader()
        .take(MAX_BODY_BYTES)
        .read_to_string(&mut body)
        .is_err()
    {
        return rpc_response(Value::Null, Err(rpc_error(PARSE_ERROR, "Unreadable body")));
    }
    let message: Value = match serde_json::from_str(&body) {
        Ok(message) => message,
        Err(e) => return rpc_response(Value::Null, Err(rpc_error(PARSE_ERROR, e.to_string()))),
    };
    if !message.is_object() {
        return rpc_response(
            Value::Null,
            Err(rpc_error(
                INVALID_REQUEST,
                "Expected a single JSON-RPC message",
            )),
        );
    }
    // Notifications and responses need no answer.
    let Some(id) = message.get("id").cloned() else {
        return status(202);
    };
    let Some(method) = message.get("method").and_then(Value::as_str) else {
        return status(202);
    };
    let params = message.get("params").cloned().unwrap_or(Value::Null);

    let reply = match method {
        "initialize" => Ok(initialize(&params)),
        "ping" => Ok(json!({})),
        "tools/list" | "tools/call" => forward(app, method, params),
        _ => Err(rpc_error(
            METHOD_NOT_FOUND,
            format!("Unknown method {method}"),
        )),
    };
    rpc_response(id, reply)
}

fn initialize(params: &Value) -> Value {
    let requested = params.get("protocolVersion").and_then(Value::as_str);
    let version = requested
        .filter(|v| PROTOCOL_VERSIONS.contains(v))
        .unwrap_or(PROTOCOL_VERSIONS[0]);
    json!({
        "protocolVersion": version,
        "capabilities": { "tools": { "listChanged": false } },
        "serverInfo": { "name": "timely", "title": "Timely", "version": env!("CARGO_PKG_VERSION") },
        "instructions": INSTRUCTIONS,
    })
}

/// Hands the call to the webview and waits for its `mcp_respond`.
fn forward(app: &AppHandle, method: &str, params: Value) -> Reply {
    let state = app.state::<Mcp>();
    let id = state.next_id.fetch_add(1, Ordering::Relaxed);
    let (sender, receiver) = mpsc::channel();
    state.pending.lock().unwrap().insert(id, sender);
    let event = json!({ "id": id, "method": method, "params": params });
    if let Err(e) = app.emit_to("main", REQUEST_EVENT, event) {
        state.pending.lock().unwrap().remove(&id);
        return Err(rpc_error(INTERNAL_ERROR, e.to_string()));
    }
    let reply = receiver.recv_timeout(CALL_TIMEOUT);
    state.pending.lock().unwrap().remove(&id);
    reply.unwrap_or_else(|_| Err(rpc_error(INTERNAL_ERROR, "Timely did not answer")))
}

/// Constant-time comparison of the `Authorization` header with `Bearer <token>`.
fn authorized(header: Option<&str>, token: &str) -> bool {
    let Some(given) = header.and_then(|h| h.strip_prefix("Bearer ")) else {
        return false;
    };
    given.len() == token.len()
        && given
            .bytes()
            .zip(token.bytes())
            .fold(0u8, |diff, (a, b)| diff | (a ^ b))
            == 0
}

fn status(code: u16) -> HttpResponse {
    Response::from_data(Vec::new()).with_status_code(code)
}

fn rpc_response(id: Value, reply: Reply) -> HttpResponse {
    let body = match reply {
        Ok(result) => json!({ "jsonrpc": "2.0", "id": id, "result": result }),
        Err(error) => json!({ "jsonrpc": "2.0", "id": id, "error": error }),
    };
    Response::from_data(body.to_string().into_bytes())
        .with_header(Header::from_bytes("Content-Type", "application/json").expect("valid header"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn checks_the_bearer_token() {
        assert!(authorized(Some("Bearer abc"), "abc"));
        assert!(!authorized(Some("Bearer abd"), "abc"));
        assert!(!authorized(Some("Bearer ab"), "abc"));
        assert!(!authorized(Some("abc"), "abc"));
        assert!(!authorized(None, "abc"));
    }

    #[test]
    fn negotiates_the_protocol_version() {
        let version = |requested: Value| {
            initialize(&json!({ "protocolVersion": requested }))["protocolVersion"].clone()
        };
        assert_eq!(version(json!("2025-03-26")), json!("2025-03-26"));
        assert_eq!(version(json!("1999-01-01")), json!(PROTOCOL_VERSIONS[0]));
    }
}
