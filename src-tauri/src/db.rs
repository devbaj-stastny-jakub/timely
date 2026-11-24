//! SQLite access for the Drizzle `sqlite-proxy` driver running in the webview.
//!
//! The frontend owns the schema and migrations (Drizzle); this module only executes
//! statements and returns rows as positional arrays, which is what the proxy driver expects.

use std::{fs, path::PathBuf, sync::Mutex};

use rusqlite::{
    Connection, OpenFlags, params_from_iter, types::Value as SqlValue, types::ValueRef,
};
use serde::{Deserialize, Serialize};
use serde_json::Value as JsonValue;
use tauri::{AppHandle, Manager, State};

/// `~/Library/Application Support/cz.timely.desktop/timely.db`
const DB_FILE: &str = "timely.db";

pub struct Db {
    conn: Mutex<Connection>,
    /// For the separate read-only connections of `db_query_readonly`.
    path: PathBuf,
}

pub fn open(app: &AppHandle) -> Result<Db, Box<dyn std::error::Error>> {
    let dir = app.path().app_data_dir()?;
    fs::create_dir_all(&dir)?;
    let path = dir.join(DB_FILE);
    let conn = Connection::open(&path)?;
    conn.execute_batch(
        "PRAGMA journal_mode = WAL;
         PRAGMA foreign_keys = ON;
         PRAGMA busy_timeout = 5000;",
    )?;
    Ok(Db {
        conn: Mutex::new(conn),
        path,
    })
}

#[derive(Deserialize, Clone, Copy)]
#[serde(rename_all = "lowercase")]
pub enum Method {
    Run,
    All,
    Get,
    Values,
}

#[derive(Deserialize)]
pub struct Query {
    sql: String,
    params: Vec<JsonValue>,
    method: Method,
}

/// `get` returns a single row (or `null`), `all`/`values` a list of rows, `run` an empty list.
#[derive(Serialize)]
pub struct QueryResult {
    rows: JsonValue,
}

fn to_sql_value(value: JsonValue) -> Result<SqlValue, String> {
    Ok(match value {
        JsonValue::Null => SqlValue::Null,
        JsonValue::Bool(b) => SqlValue::Integer(b.into()),
        JsonValue::Number(n) => match n.as_i64() {
            Some(i) => SqlValue::Integer(i),
            None => SqlValue::Real(n.as_f64().ok_or("unsupported number")?),
        },
        JsonValue::String(s) => SqlValue::Text(s),
        other => return Err(format!("unsupported SQL parameter: {other}")),
    })
}

fn to_json_value(value: ValueRef<'_>) -> JsonValue {
    match value {
        ValueRef::Null => JsonValue::Null,
        ValueRef::Integer(i) => i.into(),
        ValueRef::Real(f) => f.into(),
        ValueRef::Text(t) => String::from_utf8_lossy(t).into_owned().into(),
        ValueRef::Blob(b) => b.to_vec().into(),
    }
}

fn execute(conn: &Connection, query: Query) -> Result<QueryResult, String> {
    let params = query
        .params
        .into_iter()
        .map(to_sql_value)
        .collect::<Result<Vec<_>, _>>()?;
    let mut stmt = conn.prepare_cached(&query.sql).map_err(|e| e.to_string())?;
    let column_count = stmt.column_count();
    let mut rows = stmt
        .query(params_from_iter(params))
        .map_err(|e| e.to_string())?;

    let mut result = Vec::new();
    while let Some(row) = rows.next().map_err(|e| e.to_string())? {
        if matches!(query.method, Method::Run) {
            continue;
        }
        let values = (0..column_count)
            .map(|i| row.get_ref(i).map(to_json_value))
            .collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())?;
        result.push(JsonValue::Array(values));
        if matches!(query.method, Method::Get) {
            break;
        }
    }

    let rows = match query.method {
        Method::Get => result.into_iter().next().unwrap_or(JsonValue::Null),
        _ => JsonValue::Array(result),
    };
    Ok(QueryResult { rows })
}

#[tauri::command]
pub fn db_query(
    db: State<'_, Db>,
    sql: String,
    params: Vec<JsonValue>,
    method: Method,
) -> Result<QueryResult, String> {
    let conn = db.conn.lock().map_err(|e| e.to_string())?;
    execute(
        &conn,
        Query {
            sql,
            params,
            method,
        },
    )
}

/// Runs all queries in one transaction; used by Drizzle's `db.batch()` and the migrator.
#[tauri::command]
pub fn db_batch(db: State<'_, Db>, queries: Vec<Query>) -> Result<Vec<QueryResult>, String> {
    let mut conn = db.conn.lock().map_err(|e| e.to_string())?;
    let tx = conn.transaction().map_err(|e| e.to_string())?;
    let results = queries
        .into_iter()
        .map(|query| execute(&tx, query))
        .collect::<Result<Vec<_>, _>>()?;
    tx.commit().map_err(|e| e.to_string())?;
    Ok(results)
}

/// Rows of a read-only query, with column names, for agents exploring the data (MCP `run_sql`).
#[derive(Serialize, Debug)]
pub struct ReadonlyResult {
    columns: Vec<String>,
    rows: Vec<JsonValue>,
    /// More rows matched than `limit`.
    truncated: bool,
}

fn query_readonly(
    conn: &Connection,
    sql: &str,
    params: Vec<JsonValue>,
    limit: usize,
) -> Result<ReadonlyResult, String> {
    let params = params
        .into_iter()
        .map(to_sql_value)
        .collect::<Result<Vec<_>, _>>()?;
    // `prepare` rejects more than one statement.
    let mut stmt = conn.prepare(sql).map_err(|e| e.to_string())?;
    if !stmt.readonly() {
        return Err("Only read-only statements are allowed (SELECT, WITH …, EXPLAIN)".into());
    }
    let columns = stmt
        .column_names()
        .into_iter()
        .map(String::from)
        .collect::<Vec<_>>();
    let mut rows = stmt
        .query(params_from_iter(params))
        .map_err(|e| e.to_string())?;
    let mut result = Vec::new();
    while let Some(row) = rows.next().map_err(|e| e.to_string())? {
        if result.len() == limit {
            return Ok(ReadonlyResult {
                columns,
                rows: result,
                truncated: true,
            });
        }
        let values = (0..columns.len())
            .map(|i| row.get_ref(i).map(to_json_value))
            .collect::<Result<Vec<_>, _>>()
            .map_err(|e| e.to_string())?;
        result.push(JsonValue::Array(values));
    }
    Ok(ReadonlyResult {
        columns,
        rows: result,
        truncated: false,
    })
}

/// Runs one read-only statement on its own read-only connection, so not even `BEGIN` or `ATTACH`
/// (which SQLite counts as read-only) can touch the app's connection or write anything.
#[tauri::command]
pub fn db_query_readonly(
    db: State<'_, Db>,
    sql: String,
    params: Vec<JsonValue>,
    limit: usize,
) -> Result<ReadonlyResult, String> {
    let conn = Connection::open_with_flags(
        &db.path,
        OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX,
    )
    .map_err(|e| e.to_string())?;
    conn.execute_batch("PRAGMA query_only = ON; PRAGMA busy_timeout = 5000;")
        .map_err(|e| e.to_string())?;
    query_readonly(&conn, &sql, params, limit)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn query(sql: &str, params: Vec<JsonValue>, method: Method) -> Query {
        Query {
            sql: sql.into(),
            params,
            method,
        }
    }

    fn setup() -> Connection {
        let conn = Connection::open_in_memory().unwrap();
        conn.execute_batch("CREATE TABLE t (id INTEGER PRIMARY KEY, name TEXT, score REAL)")
            .unwrap();
        conn
    }

    #[test]
    fn returns_rows_as_positional_arrays() {
        let conn = setup();
        let insert = "INSERT INTO t (name, score) VALUES (?, ?)";
        execute(
            &conn,
            query(insert, vec![json!("a"), json!(1.5)], Method::Run),
        )
        .unwrap();
        execute(
            &conn,
            query(insert, vec![json!("b"), JsonValue::Null], Method::Run),
        )
        .unwrap();

        let all = execute(
            &conn,
            query("SELECT id, name, score FROM t", vec![], Method::All),
        )
        .unwrap();
        assert_eq!(all.rows, json!([[1, "a", 1.5], [2, "b", null]]));

        let get = execute(
            &conn,
            query(
                "SELECT name FROM t WHERE id = ?",
                vec![json!(2)],
                Method::Get,
            ),
        )
        .unwrap();
        assert_eq!(get.rows, json!(["b"]));

        let missing = execute(
            &conn,
            query("SELECT name FROM t WHERE id = 99", vec![], Method::Get),
        )
        .unwrap();
        assert_eq!(missing.rows, JsonValue::Null);
    }

    #[test]
    fn run_supports_returning_statements() {
        let conn = setup();
        let result = execute(
            &conn,
            query(
                "INSERT INTO t (name) VALUES ('x') RETURNING id",
                vec![],
                Method::Run,
            ),
        )
        .unwrap();
        assert_eq!(result.rows, json!([]));
    }

    #[test]
    fn readonly_query_returns_columns_and_rejects_writes() {
        let conn = setup();
        conn.execute_batch("INSERT INTO t (name) VALUES ('a'), ('b'), ('c')")
            .unwrap();

        let result =
            query_readonly(&conn, "SELECT id, name FROM t ORDER BY id", vec![], 2).unwrap();
        assert_eq!(result.columns, vec!["id", "name"]);
        assert_eq!(
            result.rows,
            json!([[1, "a"], [2, "b"]]).as_array().unwrap().clone()
        );
        assert!(result.truncated);

        assert!(query_readonly(&conn, "DELETE FROM t", vec![], 10).is_err());
        assert!(query_readonly(&conn, "SELECT 1; DELETE FROM t", vec![], 10).is_err());
    }

    #[test]
    fn rejects_unsupported_params() {
        let conn = setup();
        let error = execute(&conn, query("SELECT ?", vec![json!({"a": 1})], Method::All));
        assert!(error.is_err());
    }
}
