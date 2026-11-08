use crate::document_edit::{save_markdown, SaveMarkdownRequest};
use crate::errors::{AppError, AppResult};
use crate::markdown::{document_kind, load_markdown, DocumentKind, MarkdownLoadResult};
use std::io::{self, Write};
use std::path::Path;

pub const HELP: &str = "デバッグ版のローカルMarkdown操作\n  --document-cli read <Markdown>\n  --document-cli save <Markdown> <revision> <UTF-8下書きファイル>";

pub fn run(args: &[String]) -> i32 {
    let result = match args {
        [help] if help == "--help" => {
            println!("{HELP}");
            return 0;
        }
        [command, path] if command == "read" => read(path),
        [command, path, revision, draft] if command == "save" => {
            if revision.len() != 64 || !revision.bytes().all(|byte| byte.is_ascii_hexdigit()) {
                eprintln!("readで取得したrevisionを指定してください。");
                return 2;
            }
            save(path, revision, draft)
        }
        _ => {
            eprintln!("{HELP}");
            return 2;
        }
    };

    match result {
        Ok(document) => {
            let mut output = io::stdout().lock();
            if let Err(error) = serde_json::to_writer(&mut output, &document) {
                eprintln!("文書情報の出力に失敗しました: {error}");
                return 1;
            }
            if let Err(error) = writeln!(output) {
                eprintln!("文書情報の出力に失敗しました: {error}");
                return 1;
            }
            0
        }
        Err(error) => {
            eprintln!("{error}");
            if matches!(error, AppError::Conflict(_)) {
                3
            } else {
                1
            }
        }
    }
}

fn check_markdown(path: &str) -> AppResult<()> {
    if path.contains("://") || document_kind(Path::new(path)) != Some(DocumentKind::Markdown) {
        return Err(AppError::UnsupportedDocument(path.into()));
    }
    Ok(())
}

fn read(path: &str) -> AppResult<MarkdownLoadResult> {
    check_markdown(path)?;
    load_markdown(path)
}

fn save(path: &str, revision: &str, draft: &str) -> AppResult<MarkdownLoadResult> {
    check_markdown(path)?;
    let content = std::fs::read_to_string(draft)
        .map_err(|error| AppError::IoError(format!("UTF-8下書きを読み込めません: {error}")))?;
    let content = content.strip_prefix('\u{feff}').unwrap_or(&content);
    save_markdown(SaveMarkdownRequest {
        path: path.into(),
        content: content.into(),
        expected_revision: revision.to_ascii_lowercase(),
        staged_asset_ids: vec![],
    })
}
