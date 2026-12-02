// Finds git repositories inside a scan folder without running git.

use std::fs;
use std::path::{Path, PathBuf};

use crate::paths;

const MAX_DEPTH: usize = 2;
const SKIPPED: [&str; 2] = ["node_modules", "target"];

// Returns the repositories in `root`, its children and grandchildren, sorted, in native form.
pub fn scan(root: &str) -> Result<Vec<String>, String> {
    let root_path = Path::new(root);
    if !root_path.is_dir() {
        return Err(format!("Not a folder: {root}"));
    }
    let root_path = std::path::absolute(root_path)
        .map_err(|err| format!("Could not read folder {root}: {err}"))?;
    let mut found = Vec::new();
    visit(&root_path, 0, &mut found);
    let mut repos: Vec<String> = found.iter().map(|path| paths::native_from(path)).collect();
    repos.sort_by_key(|path| path.to_lowercase());
    repos.dedup();
    Ok(repos)
}

// True when a directory holds a `.git` directory or file (worktrees and submodules use a file).
fn is_repo(dir: &Path) -> bool {
    fs::symlink_metadata(dir.join(".git")).is_ok()
}

// Records `dir` if it is a repository, otherwise looks one level deeper while within the limit.
fn visit(dir: &Path, depth: usize, found: &mut Vec<PathBuf>) {
    if is_repo(dir) {
        found.push(dir.to_path_buf());
        return;
    }
    if depth >= MAX_DEPTH {
        return;
    }
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let Ok(kind) = entry.file_type() else {
            continue;
        };
        if !kind.is_dir() || kind.is_symlink() {
            continue;
        }
        let name = entry.file_name();
        let name = name.to_string_lossy();
        if name.starts_with('.') || SKIPPED.contains(&name.as_ref()) {
            continue;
        }
        visit(&entry.path(), depth + 1, found);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testutil::TempDir;

    // Creates a directory (and parents) under the test root.
    fn mkdir(root: &Path, rel: &str) {
        fs::create_dir_all(root.join(rel)).unwrap();
    }

    // Returns scan results relative to the root, with forward slashes.
    fn scan_rel(root: &Path) -> Vec<String> {
        let base = paths::native_from(&std::path::absolute(root).unwrap());
        scan(root.to_str().unwrap())
            .unwrap()
            .into_iter()
            .map(|p| {
                let rel = p.strip_prefix(&base).expect("result under root");
                rel.trim_start_matches(['\\', '/']).replace('\\', "/")
            })
            .collect()
    }

    #[test]
    fn finds_repositories_two_levels_deep() {
        let tmp = TempDir::new("scan");
        let root = tmp.path();
        mkdir(root, "alpha/.git");
        mkdir(root, "group/beta/.git");
        mkdir(root, "group/gamma/.git");
        mkdir(root, "deep/one/two/.git");
        mkdir(root, "alpha/nested/.git");
        mkdir(root, "node_modules/pkg/.git");
        mkdir(root, "target/x/.git");
        mkdir(root, ".hidden/repo/.git");
        mkdir(root, "group/.cache/.git");
        mkdir(root, "plain/folder");
        mkdir(root, "worktree");
        fs::write(root.join("worktree/.git"), "gitdir: elsewhere\n").unwrap();
        fs::write(root.join("file.txt"), "x").unwrap();

        assert_eq!(
            scan_rel(root),
            vec!["alpha", "group/beta", "group/gamma", "worktree"]
        );
    }

    #[test]
    fn root_that_is_a_repository_is_returned_alone() {
        let tmp = TempDir::new("scanroot");
        let root = tmp.path();
        mkdir(root, ".git");
        mkdir(root, "child/.git");
        assert_eq!(scan_rel(root), vec![""]);
    }

    #[test]
    fn missing_root_is_an_error() {
        let tmp = TempDir::new("scanmissing");
        let missing = tmp.path().join("nope");
        assert!(scan(missing.to_str().unwrap()).is_err());
        fs::write(tmp.path().join("f"), "x").unwrap();
        assert!(scan(tmp.path().join("f").to_str().unwrap()).is_err());
    }
}
