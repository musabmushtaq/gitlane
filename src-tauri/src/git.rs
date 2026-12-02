// Runs the user's git with fixed arguments and shapes its output for the frontend.

use std::io::ErrorKind;
use std::process::{Command, Stdio};

use serde::Serialize;

use crate::paths;

// Format for `git log`; must match LOG_FORMAT in src/parser.js (checked by a test).
pub const LOG_FORMAT: &str = "%x1e%H%x1f%P%x1f%an%x1f%ae%x1f%at%x1f%D%x1f%s";

const GIT_NOT_FOUND: &str = "git was not found. Install git and make sure it is on PATH.";

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

// Details of one commit shown in the side panel.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CommitDetails {
    pub hash: String,
    pub message: String,
    pub committer: String,
    pub committer_email: String,
    pub commit_timestamp: i64,
    pub files: Vec<ChangedFile>,
}

// One changed path in a commit, with git's name-status letter (and score for renames).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ChangedFile {
    pub status: String,
    pub path: String,
}

// Runs `git -C <repo> <args>` without a shell or console window and returns stdout.
pub fn run(repo: &str, args: &[&str]) -> Result<String, String> {
    let mut cmd = Command::new("git");
    cmd.arg("-C")
        .arg(repo)
        .args(["-c", "color.ui=false"])
        .args(args)
        .env("GIT_TERMINAL_PROMPT", "0")
        .env("GIT_OPTIONAL_LOCKS", "0")
        .stdin(Stdio::null());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    let output = cmd.output().map_err(|err| match err.kind() {
        ErrorKind::NotFound => GIT_NOT_FOUND.to_string(),
        _ => format!("Could not run git: {err}"),
    })?;
    if output.status.success() {
        return Ok(String::from_utf8_lossy(&output.stdout).into_owned());
    }
    let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
    if stderr.is_empty() {
        Err(format!("git failed ({})", output.status))
    } else {
        Err(stderr)
    }
}

// Resolves a folder to the top level of its repository, in native path form.
pub fn repo_open(path: &str) -> Result<String, String> {
    match run(path, &["rev-parse", "--show-toplevel"]) {
        Ok(out) if !out.trim().is_empty() => Ok(paths::native(out.trim_end_matches(['\r', '\n']))),
        Err(err) if err == GIT_NOT_FOUND => Err(err),
        _ => Err(format!("Not a git repository: {path}")),
    }
}

// Returns the raw `git log` text for every ref, or "" for a repository with no commits.
pub fn log(repo: &str) -> Result<String, String> {
    let format = format!("--format={LOG_FORMAT}");
    match run(repo, &["log", "--all", "--date-order", &format]) {
        Ok(out) => Ok(out),
        Err(_) if has_no_commits(repo) => Ok(String::new()),
        Err(err) => Err(err),
    }
}

// True when HEAD does not resolve and the repository has no refs at all.
fn has_no_commits(repo: &str) -> bool {
    let head = run(repo, &["rev-parse", "--verify", "-q", "HEAD"]);
    let refs = run(repo, &["for-each-ref", "--count=1", "--format=%(refname)"]);
    head.is_err() && matches!(refs, Ok(out) if out.trim().is_empty())
}

// Returns the repository's remote names, sorted.
pub fn remotes(repo: &str) -> Result<Vec<String>, String> {
    let out = run(repo, &["remote"])?;
    let mut names: Vec<String> = out
        .lines()
        .map(str::trim)
        .filter(|line| !line.is_empty())
        .map(str::to_string)
        .collect();
    names.sort();
    Ok(names)
}

// Checks that a hash is 4 to 64 hexadecimal characters.
pub fn validate_hash(hash: &str) -> Result<(), String> {
    if (4..=64).contains(&hash.len()) && hash.bytes().all(|b| b.is_ascii_hexdigit()) {
        Ok(())
    } else {
        Err(format!("Invalid commit hash: {hash}"))
    }
}

// Reads a commit's full message, committer and changed files (against its first parent).
pub fn commit_details(repo: &str, hash: &str) -> Result<CommitDetails, String> {
    validate_hash(hash)?;
    let rev = format!("{hash}^{{commit}}");
    let header = run(
        repo,
        &[
            "show",
            "-s",
            "--format=%H%x1f%P%x1f%cn%x1f%ce%x1f%ct%x1f%B",
            &rev,
        ],
    )?;
    let mut fields = header.splitn(6, '\u{1f}');
    let mut next = || fields.next().unwrap_or("").to_string();
    let (full_hash, parents, committer, committer_email, timestamp, message) =
        (next(), next(), next(), next(), next(), next());
    let full_hash = full_hash.trim().to_string();
    let mut args = vec![
        "-c",
        "core.quotepath=off",
        "diff-tree",
        "--no-commit-id",
        "--name-status",
        "-r",
        "--root",
        "-M",
        "-z",
    ];
    if let Some(first_parent) = parents.split_whitespace().next() {
        args.push(first_parent);
    }
    args.push(&full_hash);
    let tree = run(repo, &args)?;
    Ok(CommitDetails {
        hash: full_hash,
        message: message.trim_end().to_string(),
        committer,
        committer_email,
        commit_timestamp: timestamp.trim().parse().unwrap_or(0),
        files: parse_name_status(&tree),
    })
}

// Parses NUL-separated `diff-tree --name-status -z` output; renames and copies become "old -> new".
pub fn parse_name_status(text: &str) -> Vec<ChangedFile> {
    let mut files = Vec::new();
    let mut parts = text.split('\0').filter(|part| !part.is_empty());
    while let Some(status) = parts.next() {
        let status = status.trim().to_string();
        let Some(first) = parts.next() else { break };
        let path = if status.starts_with('R') || status.starts_with('C') {
            match parts.next() {
                Some(second) => format!("{first} -> {second}"),
                None => first.to_string(),
            }
        } else {
            first.to_string()
        };
        files.push(ChangedFile { status, path });
    }
    files
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testutil::TempDir;
    use std::fs;
    use std::path::Path;

    // Runs git in a test repository with an isolated config and a fixed identity.
    fn git(dir: &Path, args: &[&str]) -> String {
        let out = Command::new("git")
            .arg("-C")
            .arg(dir)
            .args([
                "-c",
                "user.name=Test User",
                "-c",
                "user.email=test@example.com",
                "-c",
                "commit.gpgsign=false",
                "-c",
                "init.defaultBranch=main",
            ])
            .args(args)
            .env("GIT_CONFIG_NOSYSTEM", "1")
            .env("GIT_CONFIG_GLOBAL", dir.join(".no-global-config"))
            .output()
            .expect("git runs");
        assert!(
            out.status.success(),
            "git {args:?} failed: {}",
            String::from_utf8_lossy(&out.stderr)
        );
        String::from_utf8_lossy(&out.stdout).trim().to_string()
    }

    // Writes a file and stages it.
    fn add(dir: &Path, name: &str, body: &str) {
        fs::write(dir.join(name), body).unwrap();
        git(dir, &["add", "--", name]);
    }

    // Borrows a test path as a string.
    fn s(path: &Path) -> &str {
        path.to_str().unwrap()
    }

    #[test]
    fn log_format_matches_parser() {
        let parser = Path::new(env!("CARGO_MANIFEST_DIR")).join("../src/parser.js");
        let source = fs::read_to_string(parser).expect("read src/parser.js");
        let line = source
            .lines()
            .find(|line| line.starts_with("export const LOG_FORMAT"))
            .expect("LOG_FORMAT in parser.js");
        let value = line.split('"').nth(1).expect("quoted LOG_FORMAT");
        assert_eq!(value, LOG_FORMAT);
        let args = source
            .lines()
            .find(|line| line.starts_with("export const LOG_ARGS"))
            .expect("LOG_ARGS in parser.js");
        assert!(args.contains(r#"["log", "--all", "--date-order", `--format=${LOG_FORMAT}`]"#));
    }

    #[test]
    fn hash_validation() {
        assert!(validate_hash("abcd").is_ok());
        assert!(validate_hash("0123456789ABCDEFabcdef").is_ok());
        assert!(validate_hash(&"a".repeat(40)).is_ok());
        assert!(validate_hash(&"a".repeat(64)).is_ok());
        assert!(validate_hash("abc").is_err());
        assert!(validate_hash(&"a".repeat(65)).is_err());
        assert!(validate_hash("").is_err());
        assert!(validate_hash("abcg").is_err());
        assert!(validate_hash("HEAD").is_err());
        assert!(validate_hash("--all").is_err());
        assert!(validate_hash("abcd^").is_err());
    }

    #[test]
    fn name_status_parsing() {
        let text = "M\0src/a.rs\0A\0new file.txt\0D\0gone.txt\0R100\0old.txt\0new.txt\0C075\0x\0y\0T\0link\0";
        let files = parse_name_status(text);
        let got: Vec<(&str, &str)> = files
            .iter()
            .map(|f| (f.status.as_str(), f.path.as_str()))
            .collect();
        assert_eq!(
            got,
            vec![
                ("M", "src/a.rs"),
                ("A", "new file.txt"),
                ("D", "gone.txt"),
                ("R100", "old.txt -> new.txt"),
                ("C075", "x -> y"),
                ("T", "link"),
            ]
        );
        assert!(parse_name_status("").is_empty());
    }

    #[test]
    fn details_serialize_camel_case() {
        let details = CommitDetails {
            hash: "ab".into(),
            message: "m".into(),
            committer: "c".into(),
            committer_email: "e".into(),
            commit_timestamp: 5,
            files: vec![ChangedFile {
                status: "M".into(),
                path: "p".into(),
            }],
        };
        let json = serde_json::to_string(&details).unwrap();
        assert_eq!(
            json,
            r#"{"hash":"ab","message":"m","committer":"c","committerEmail":"e","commitTimestamp":5,"files":[{"status":"M","path":"p"}]}"#
        );
    }

    #[test]
    fn empty_repository_has_empty_log() {
        let tmp = TempDir::new("empty");
        git(tmp.path(), &["init", "-q"]);
        assert_eq!(log(s(tmp.path())).unwrap(), "");
        assert!(remotes(s(tmp.path())).unwrap().is_empty());
    }

    #[test]
    fn errors_are_readable() {
        let tmp = TempDir::new("notrepo");
        let path = s(tmp.path());
        assert_eq!(
            repo_open(path).unwrap_err(),
            format!("Not a git repository: {path}")
        );
        assert!(!log(path).unwrap_err().is_empty());
        assert!(validate_hash("xyz!").is_err());
    }

    #[test]
    fn repository_commands() {
        let tmp = TempDir::new("repo");
        let dir = tmp.path();
        git(dir, &["init", "-q"]);
        add(dir, "a.txt", "a\n");
        add(dir, "naïve.txt", "n\n");
        git(dir, &["commit", "-q", "-m", "root commit"]);
        let root = git(dir, &["rev-parse", "HEAD"]);

        git(dir, &["switch", "-q", "-c", "feature"]);
        fs::create_dir(dir.join("sub")).unwrap();
        git(dir, &["mv", "a.txt", "sub/b.txt"]);
        add(dir, "c.txt", "c\n");
        git(dir, &["commit", "-q", "-m", "rename and add\n\nbody line"]);
        let feature = git(dir, &["rev-parse", "HEAD"]);

        git(dir, &["switch", "-q", "main"]);
        add(dir, "z.txt", "z\n");
        git(dir, &["commit", "-q", "-m", "main work"]);
        git(dir, &["merge", "-q", "--no-ff", "--no-edit", "feature"]);
        let merge = git(dir, &["rev-parse", "HEAD"]);
        git(
            dir,
            &["remote", "add", "upstream", "https://example.com/u.git"],
        );
        git(
            dir,
            &["remote", "add", "origin", "https://example.com/o.git"],
        );

        let repo = s(dir);
        let opened = repo_open(s(&dir.join("sub"))).unwrap();
        assert_eq!(
            fs::canonicalize(&opened).unwrap(),
            fs::canonicalize(dir).unwrap()
        );
        if cfg!(windows) {
            assert!(!opened.contains('/'));
        }

        let text = log(repo).unwrap();
        assert_eq!(text.matches('\u{1e}').count(), 4);
        assert!(text.starts_with(&format!("\u{1e}{merge}\u{1f}")));
        assert!(text.contains("HEAD -> main"));

        assert_eq!(remotes(repo).unwrap(), vec!["origin", "upstream"]);

        let root_details = commit_details(repo, &root[..7]).unwrap();
        assert_eq!(root_details.hash, root);
        assert_eq!(root_details.message, "root commit");
        assert_eq!(root_details.committer, "Test User");
        assert_eq!(root_details.committer_email, "test@example.com");
        assert!(root_details.commit_timestamp > 1_600_000_000);
        let paths: Vec<_> = root_details
            .files
            .iter()
            .map(|f| (f.status.as_str(), f.path.as_str()))
            .collect();
        assert_eq!(paths, vec![("A", "a.txt"), ("A", "naïve.txt")]);

        let feature_details = commit_details(repo, &feature).unwrap();
        assert_eq!(feature_details.message, "rename and add\n\nbody line");
        let paths: Vec<_> = feature_details
            .files
            .iter()
            .map(|f| (f.status.as_str(), f.path.as_str()))
            .collect();
        assert_eq!(paths, vec![("A", "c.txt"), ("R100", "a.txt -> sub/b.txt")]);

        let merge_details = commit_details(repo, &merge).unwrap();
        assert!(merge_details.message.starts_with("Merge branch 'feature'"));
        let paths: Vec<_> = merge_details
            .files
            .iter()
            .map(|f| (f.status.as_str(), f.path.as_str()))
            .collect();
        assert_eq!(paths, vec![("A", "c.txt"), ("R100", "a.txt -> sub/b.txt")]);

        assert!(commit_details(repo, "deadbeef").is_err());
        assert!(commit_details(repo, "HEAD").is_err());
    }
}
