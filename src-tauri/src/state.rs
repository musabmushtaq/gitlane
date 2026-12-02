// Reads and writes the small JSON state file (recent repositories, scan folders, settings).

use std::fs;
use std::io::{ErrorKind, Write};
use std::path::Path;

pub const FILE_NAME: &str = "state.json";

// Returns the contents of `state.json` in `dir`, or "" when it does not exist yet.
pub fn read(dir: &Path) -> Result<String, String> {
    match fs::read_to_string(dir.join(FILE_NAME)) {
        Ok(text) => Ok(text),
        Err(err) if err.kind() == ErrorKind::NotFound => Ok(String::new()),
        Err(err) => Err(format!("Could not read saved state: {err}")),
    }
}

// Validates `state` as JSON and writes it to `state.json` in `dir` through a temporary file.
pub fn write(dir: &Path, state: &str) -> Result<(), String> {
    serde_json::from_str::<serde_json::Value>(state)
        .map_err(|err| format!("State is not valid JSON: {err}"))?;
    let fail = |err: std::io::Error| format!("Could not save state: {err}");
    fs::create_dir_all(dir).map_err(fail)?;
    let tmp = dir.join(format!("{FILE_NAME}.tmp"));
    let mut file = fs::File::create(&tmp).map_err(fail)?;
    file.write_all(state.as_bytes()).map_err(fail)?;
    file.sync_all().map_err(fail)?;
    drop(file);
    fs::rename(&tmp, dir.join(FILE_NAME)).map_err(|err| {
        let _ = fs::remove_file(&tmp);
        fail(err)
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testutil::TempDir;

    #[test]
    fn round_trip() {
        let tmp = TempDir::new("state");
        let dir = tmp.path().join("config").join("gitlane");
        assert_eq!(read(&dir).unwrap(), "");
        write(&dir, r#"{"recent":["C:\\src\\a"]}"#).unwrap();
        assert_eq!(read(&dir).unwrap(), r#"{"recent":["C:\\src\\a"]}"#);
        write(&dir, r#"{"recent":[]}"#).unwrap();
        assert_eq!(read(&dir).unwrap(), r#"{"recent":[]}"#);
        assert!(!dir.join("state.json.tmp").exists());
    }

    #[test]
    fn rejects_invalid_json() {
        let tmp = TempDir::new("statebad");
        let dir = tmp.path();
        write(dir, "{}").unwrap();
        assert!(write(dir, "{not json").is_err());
        assert!(write(dir, "").is_err());
        assert_eq!(read(dir).unwrap(), "{}");
    }
}
