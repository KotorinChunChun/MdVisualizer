#![cfg(debug_assertions)]

use serde_json::Value;
use std::fs;
use std::process::{Command, Output};

fn invoke(args: &[&str]) -> Output {
    Command::new(env!("CARGO_BIN_EXE_mdvisualizer"))
        .arg("--document-cli")
        .args(args)
        .output()
        .unwrap()
}

fn document(output: Output) -> Value {
    assert!(
        output.status.success(),
        "{}",
        String::from_utf8_lossy(&output.stderr)
    );
    serde_json::from_slice(&output.stdout).unwrap()
}

#[test]
fn reads_saves_and_reloads_markdown_without_losing_bom_or_crlf() {
    let directory = tempfile::tempdir().unwrap();
    let path = directory.path().join("確認 用.md");
    let draft = directory.path().join("下書き.txt");
    fs::write(&path, "\u{feff}# 元の見出し\r\n").unwrap();
    fs::write(&draft, "\u{feff}# 編集後\n\n本文003\n").unwrap();
    let path_arg = path.to_str().unwrap();
    let draft_arg = draft.to_str().unwrap();

    let before = document(invoke(&["read", path_arg]));
    assert_eq!(before["content"], "# 元の見出し\r\n");
    let revision = before["revision"].as_str().unwrap();
    let saved = document(invoke(&["save", path_arg, revision, draft_arg]));
    assert_ne!(saved["revision"], before["revision"]);
    let expected = "\u{feff}# 編集後\r\n\r\n本文003\r\n";
    assert_eq!(fs::read(&path).unwrap(), expected.as_bytes());
    assert_eq!(document(invoke(&["read", path_arg])), saved);

    fs::write(&draft, "競合で失われてはいけない本文").unwrap();
    let stale = invoke(&["save", path_arg, revision, draft_arg]);
    assert_eq!(stale.status.code(), Some(3));
    assert!(stale.stdout.is_empty());
    assert_eq!(fs::read(&path).unwrap(), expected.as_bytes());

    fs::write(&draft, [0xff]).unwrap();
    let invalid = invoke(&["save", path_arg, saved["revision"].as_str().unwrap(), draft_arg]);
    assert_eq!(invalid.status.code(), Some(1));
    assert_eq!(fs::read(&path).unwrap(), expected.as_bytes());
}
