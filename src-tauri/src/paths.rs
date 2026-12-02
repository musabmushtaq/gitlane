// Path helpers shared by the backend commands.

use std::path::Path;

// Returns a path string in the operating system's native form (backslashes on Windows).
pub fn native(path: &str) -> String {
    if cfg!(windows) {
        path.replace('/', "\\")
    } else {
        path.to_string()
    }
}

// Converts a path to a native-form string, replacing any invalid Unicode.
pub fn native_from(path: &Path) -> String {
    native(&path.to_string_lossy())
}
