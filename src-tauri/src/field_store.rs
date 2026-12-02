use rusqlite::{params, Connection};
use serde::Deserialize;
use tauri::{AppHandle, Manager};

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FieldRow {
    scope: String,
    id: String,
    state: String,
    parent_id: Option<String>,
    payload: String,
}

fn open_store(app: &AppHandle) -> Result<Connection, String> {
    let path = app.path().app_data_dir().map_err(|err| err.to_string())?;
    std::fs::create_dir_all(&path).map_err(|err| err.to_string())?;
    open_path(path.join("agrigest-field-data.sqlite"))
}

fn open_path(path: std::path::PathBuf) -> Result<Connection, String> {
    let db = Connection::open(path).map_err(|err| err.to_string())?;
    db.execute_batch(
        "CREATE TABLE IF NOT EXISTS field_entries (
            scope TEXT NOT NULL, id TEXT NOT NULL, state TEXT NOT NULL,
            parent_id TEXT, payload TEXT NOT NULL, PRIMARY KEY(scope, id)
        )",
    ).map_err(|err| err.to_string())?;
    Ok(db)
}

#[tauri::command]
pub fn list_field_entries(app: AppHandle, scope: String) -> Result<Vec<String>, String> {
    list_rows(&open_store(&app)?, &scope)
}

fn list_rows(db: &Connection, scope: &str) -> Result<Vec<String>, String> {
    let mut query = db.prepare("SELECT payload FROM field_entries WHERE scope = ?")
        .map_err(|err| err.to_string())?;
    let rows = query.query_map([scope], |row| row.get(0)).map_err(|err| err.to_string())?;
    rows.collect::<Result<Vec<String>, _>>().map_err(|err| err.to_string())
}

#[tauri::command]
pub fn put_field_entry(app: AppHandle, row: FieldRow) -> Result<(), String> {
    put_row(&open_store(&app)?, row)
}

fn put_row(db: &Connection, row: FieldRow) -> Result<(), String> {
    db.execute(
        "INSERT OR REPLACE INTO field_entries (scope, id, state, parent_id, payload) VALUES (?, ?, ?, ?, ?)",
        params![row.scope, row.id, row.state, row.parent_id, row.payload],
    ).map_err(|err| err.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn discard_field_entry(app: AppHandle, scope: String, id: String) -> Result<(), String> {
    discard_row(&open_store(&app)?, &scope, &id)
}

fn discard_row(db: &Connection, scope: &str, id: &str) -> Result<(), String> {
    db.execute(
        "DELETE FROM field_entries
         WHERE scope = ?1 AND (id = ?2 OR (parent_id = ?2 AND state <> 'sent'))
         AND EXISTS (SELECT 1 FROM field_entries AS blocked
                     WHERE blocked.scope = ?1 AND blocked.id = ?2 AND blocked.state = 'blocked')",
        params![scope, id],
    ).map_err(|err| err.to_string())?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    fn row(scope: &str, id: &str, state: &str, parent: Option<&str>) -> FieldRow {
        FieldRow { scope: scope.into(), id: id.into(), state: state.into(), parent_id: parent.map(String::from), payload: format!("{scope}:{id}:{state}") }
    }

    #[test]
    fn pending_survives_reopen_and_scopes_remain_separate() {
        let unique = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos();
        let path = std::env::temp_dir().join(format!("agrigest-field-test-{}-{unique}.sqlite",std::process::id()));
        { let db = open_path(path.clone()).unwrap();
          put_row(&db,row("alice:farm-a","parent","pending",None)).unwrap();
          put_row(&db,row("alice:farm-a","child","pending",Some("parent"))).unwrap();
          put_row(&db,row("bob:farm-a","parent","pending",None)).unwrap();
          put_row(&db,row("alice:farm-b","parent","pending",None)).unwrap(); }
        { let db = open_path(path.clone()).unwrap();
          assert_eq!(list_rows(&db,"alice:farm-a").unwrap().len(),2);
          assert_eq!(list_rows(&db,"bob:farm-a").unwrap().len(),1);
          assert_eq!(list_rows(&db,"alice:farm-b").unwrap().len(),1);
          assert!(list_rows(&db,"unknown:farm-a").unwrap().is_empty());
          discard_row(&db,"alice:farm-a","parent").unwrap();
          assert_eq!(list_rows(&db,"alice:farm-a").unwrap().len(),2);
          put_row(&db,row("alice:farm-a","parent","blocked",None)).unwrap();
          assert_eq!(list_rows(&db,"alice:farm-a").unwrap().len(),2);
          put_row(&db,row("alice:farm-a","sent-child","sent",Some("parent"))).unwrap();
          discard_row(&db,"alice:farm-a","parent").unwrap();
          assert_eq!(list_rows(&db,"alice:farm-a").unwrap(),vec!["alice:farm-a:sent-child:sent"]);
          assert_eq!(list_rows(&db,"bob:farm-a").unwrap().len(),1);
          assert_eq!(list_rows(&db,"alice:farm-b").unwrap().len(),1); }
        std::fs::remove_file(path).unwrap();
    }
}
