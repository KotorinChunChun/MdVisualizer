//! Encoding-preserving, conflict-safe Markdown and draw.io document saves.

#[cfg(test)]
mod direct_format_tests {
    use super::*;

    #[test]
    fn creates_and_reopens_all_new_document_formats() {
        let directory = tempfile::tempdir().unwrap();
        for extension in ["md", "txt", "csv", "tsv", "svg", "drawio", "mmd"] {
            let path = directory.path().join(format!("new.{extension}"));
            let created = create_markdown(CreateMarkdownRequest {
                path: path.to_string_lossy().into(), content: "test\n".into(),
            }).unwrap();
            assert_eq!(created.kind, document_kind(&path).unwrap());
            assert_eq!(load_markdown(&created.path).unwrap().content, "test\n");
        }
    }

    #[test]
    fn csv_and_text_keep_shift_jis_crlf_and_reject_stale_saves() {
        let directory = tempfile::tempdir().unwrap();
        for extension in ["csv", "txt"] {
            let path = directory.path().join(format!("日本語.{extension}"));
            let original = "名前,ID\r\n日本語,003\r\n";
            let (bytes, _, errors) = SHIFT_JIS.encode(original);
            assert!(!errors);
            fs::write(&path, bytes.as_ref()).unwrap();
            let loaded = load_markdown(&path.to_string_lossy()).unwrap();
            let content = "名前,ID\n追加,003\n";
            save_markdown(SaveMarkdownRequest { path: loaded.path.clone(), content: content.into(), expected_revision: loaded.revision.clone(), staged_asset_ids: vec![] }).unwrap();
            let saved_bytes = fs::read(&path).unwrap();
            assert_eq!(SHIFT_JIS.decode(&saved_bytes).0, "名前,ID\r\n追加,003\r\n");
            assert!(save_markdown(SaveMarkdownRequest { path: loaded.path, content: "stale".into(), expected_revision: loaded.revision, staged_asset_ids: vec![] }).is_err());
            assert_eq!(fs::read(&path).unwrap(), saved_bytes);
        }
    }
}

use crate::errors::{AppError, AppResult};
use crate::file_lock::{atomic_move_existing, atomic_write, with_lock};
use crate::markdown::{
    content_revision, document_kind, load_markdown, DocumentKind, MarkdownLoadResult,
};
use chardetng::{EncodingDetector, Iso2022JpDetection, Utf8Detection};
use encoding_rs::{Encoding, SHIFT_JIS, UTF_16BE, UTF_16LE, UTF_8};
use serde::Deserialize;
use std::fs;
use std::path::{Path, PathBuf};

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveMarkdownRequest {
    pub path: String,
    pub content: String,
    pub expected_revision: String,
    #[serde(default)]
    pub staged_asset_ids: Vec<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateMarkdownRequest {
    pub path: String,
    pub content: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RenameDocumentRequest {
    pub source_path: String,
    pub target_path: String,
    #[serde(default)]
    pub overwrite: bool,
}

/// Renames an opened local document and returns its newly canonicalized metadata.
pub fn rename_document(request: RenameDocumentRequest) -> AppResult<MarkdownLoadResult> {
    let source = PathBuf::from(&request.source_path);
    let target = PathBuf::from(&request.target_path);
    if !source.is_absolute() || !target.is_absolute() {
        return Err(AppError::IoError(
            "ファイル名変更には絶対パスが必要です。".into(),
        ));
    }
    if document_kind(&source).is_none() || document_kind(&target).is_none() {
        return Err(AppError::UnsupportedDocument(request.target_path));
    }
    if !source.exists() {
        return Err(AppError::FileNotFound(request.source_path));
    }
    if source == target {
        return load_markdown(&source.to_string_lossy());
    }
    if target.exists() {
        if target.is_dir()
            || fs::symlink_metadata(&target)
                .map(|m| m.file_type().is_symlink())
                .unwrap_or(true)
        {
            return Err(AppError::PermissionDenied(
                "変更先が通常のファイルではありません。".into(),
            ));
        }
        if !request.overwrite {
            return Err(AppError::Conflict(format!(
                "ファイルがすでに存在します: {}",
                target.display()
            )));
        }
    }
    with_lock(&target, || {
        atomic_move_existing(&source, &target)
            .map_err(|error| AppError::IoError(format!("ファイル名を変更できません: {error}")))
    })?;
    load_markdown(&target.to_string_lossy())
}

struct OriginalDocument {
    text: String,
    encoding: &'static Encoding,
    bom: &'static [u8],
}

pub fn save_markdown(request: SaveMarkdownRequest) -> AppResult<MarkdownLoadResult> {
    let requested = PathBuf::from(&request.path);
    if !matches!(
        document_kind(&requested),
        Some(
            DocumentKind::Markdown
                | DocumentKind::Text
                | DocumentKind::Csv
                | DocumentKind::Drawio
                | DocumentKind::Tsv
                | DocumentKind::Svg
                | DocumentKind::Mermaid
        )
    ) {
        return Err(AppError::UnsupportedDocument(request.path));
    }
    if !requested.exists() {
        return Err(AppError::FileNotFound(request.path));
    }
    let path = requested.canonicalize().map_err(|error| {
        AppError::IoError(format!("canonicalize {}: {error}", requested.display()))
    })?;
    let loaded = with_lock(&path, || save_locked(&path, &request))?;
    Ok(loaded)
}

pub fn create_markdown(request: CreateMarkdownRequest) -> AppResult<MarkdownLoadResult> {
    let requested = PathBuf::from(&request.path);
    if document_kind(&requested).is_none() {
        return Err(AppError::UnsupportedDocument(request.path));
    }
    if !requested.is_absolute() {
        return Err(AppError::IoError(
            "A new Markdown document requires an absolute save path.".into(),
        ));
    }
    with_lock(&requested, || {
        if requested.exists()
            && (requested.is_dir()
                || fs::symlink_metadata(&requested)
                    .map(|m| m.file_type().is_symlink())
                    .unwrap_or(true))
        {
            return Err(AppError::PermissionDenied(
                "保存先が通常のファイルではありません。".into(),
            ));
        }
        atomic_write(&requested, request.content.as_bytes())?;
        load_markdown(&requested.to_string_lossy())
    })
}

pub fn save_markdown_with_assets(
    request: SaveMarkdownRequest,
    staging: &crate::asset_staging::AssetStagingManager,
) -> AppResult<MarkdownLoadResult> {
    let requested = PathBuf::from(&request.path);
    let kind = document_kind(&requested);
    if !matches!(
        kind,
        Some(
            DocumentKind::Markdown
                | DocumentKind::Text
                | DocumentKind::Csv
                | DocumentKind::Drawio
                | DocumentKind::Tsv
                | DocumentKind::Svg
                | DocumentKind::Mermaid
        )
    ) {
        return Err(AppError::UnsupportedDocument(request.path));
    }
    if kind != Some(DocumentKind::Markdown) && !request.staged_asset_ids.is_empty() {
        return Err(AppError::PermissionDenied(
            "Diagram documents cannot commit Markdown assets.".into(),
        ));
    }
    if !requested.exists() {
        return Err(AppError::FileNotFound(request.path));
    }
    let path = requested.canonicalize().map_err(|error| {
        AppError::IoError(format!("canonicalize {}: {error}", requested.display()))
    })?;
    with_lock(&path, || {
        if kind == Some(DocumentKind::Markdown) {
            staging.commit_with(&path, &request.staged_asset_ids, || {
                save_locked(&path, &request)
            })
        } else {
            save_locked(&path, &request)
        }
    })
}

fn save_locked(path: &Path, request: &SaveMarkdownRequest) -> AppResult<MarkdownLoadResult> {
    let bytes = fs::read(path)
        .map_err(|error| AppError::IoError(format!("read {}: {error}", path.display())))?;
    let current_revision = content_revision(&bytes);
    if current_revision != request.expected_revision {
        return Err(AppError::Conflict(
            "Markdown document changed after it was opened; reload it before saving.".into(),
        ));
    }

    let output = encode_markdown_like_original(&bytes, &request.content)?;
    atomic_write(path, &output)?;
    load_markdown(&path.to_string_lossy())
}

pub(crate) fn encode_markdown_like_original(
    original_bytes: &[u8],
    edited_content: &str,
) -> AppResult<Vec<u8>> {
    let original = decode_original(original_bytes);
    let content = preserve_line_endings(&original.text, edited_content);
    let payload = encode_payload(original.encoding, &content)?;
    let mut output = Vec::with_capacity(original.bom.len() + payload.len());
    output.extend_from_slice(original.bom);
    output.extend_from_slice(&payload);
    Ok(output)
}

fn decode_original(bytes: &[u8]) -> OriginalDocument {
    let (encoding, bom, payload): (&'static Encoding, &'static [u8], &[u8]) =
        if bytes.starts_with(&[0xef, 0xbb, 0xbf]) {
            (UTF_8, &[0xef, 0xbb, 0xbf], &bytes[3..])
        } else if bytes.starts_with(&[0xff, 0xfe]) {
            (UTF_16LE, &[0xff, 0xfe], &bytes[2..])
        } else if bytes.starts_with(&[0xfe, 0xff]) {
            (UTF_16BE, &[0xfe, 0xff], &bytes[2..])
        } else if std::str::from_utf8(bytes).is_ok() {
            (UTF_8, &[], bytes)
        } else {
            let mut detector = EncodingDetector::new(Iso2022JpDetection::Deny);
            detector.feed(bytes, true);
            let detected = detector.guess(None, Utf8Detection::Allow);
            let (detected_text, _, _) = detected.decode(bytes);
            let (shift_jis_text, _, shift_jis_had_errors) = SHIFT_JIS.decode(bytes);
            if !shift_jis_had_errors
                && contains_japanese(&shift_jis_text)
                && !contains_japanese(&detected_text)
            {
                (SHIFT_JIS, &[], bytes)
            } else {
                (detected, &[], bytes)
            }
        };
    let text = if std::ptr::eq(encoding, UTF_16LE) {
        decode_utf16(payload, u16::from_le_bytes)
    } else if std::ptr::eq(encoding, UTF_16BE) {
        decode_utf16(payload, u16::from_be_bytes)
    } else {
        encoding.decode(payload).0.into_owned()
    };
    OriginalDocument {
        text,
        encoding,
        bom,
    }
}

fn decode_utf16(payload: &[u8], decode: fn([u8; 2]) -> u16) -> String {
    let units = payload
        .chunks_exact(2)
        .map(|chunk| decode([chunk[0], chunk[1]]))
        .collect::<Vec<_>>();
    String::from_utf16_lossy(&units)
}

fn encode_payload(encoding: &'static Encoding, content: &str) -> AppResult<Vec<u8>> {
    if std::ptr::eq(encoding, UTF_16LE) {
        return Ok(content.encode_utf16().flat_map(u16::to_le_bytes).collect());
    }
    if std::ptr::eq(encoding, UTF_16BE) {
        return Ok(content.encode_utf16().flat_map(u16::to_be_bytes).collect());
    }
    let (encoded, _, had_errors) = encoding.encode(content);
    if had_errors {
        return Err(AppError::IoError(format!(
            "Cannot preserve {} while writing Markdown: the edited text contains unsupported characters.",
            encoding.name()
        )));
    }
    Ok(encoded.into_owned())
}

fn preserve_line_endings(original: &str, edited: &str) -> String {
    let original_without_crlf = original.replace("\r\n", "");
    let uses_crlf = original.contains("\r\n") && !original_without_crlf.contains('\n');
    let uses_cr = original.contains('\r') && !original.contains('\n');
    if uses_crlf {
        edited.replace("\r\n", "\n").replace('\n', "\r\n")
    } else if uses_cr {
        edited.replace("\r\n", "\n").replace('\n', "\r")
    } else {
        edited.to_string()
    }
}

fn contains_japanese(value: &str) -> bool {
    value.chars().any(|character| matches!(character,
        '\u{3040}'..='\u{30ff}' | '\u{3400}'..='\u{4dbf}' | '\u{4e00}'..='\u{9fff}' | '\u{ff66}'..='\u{ff9f}'
    ))
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn creates_a_new_utf8_markdown_document_and_returns_its_revision() {
        let dir = tempdir().unwrap();
        let path = dir.path().join("new.md");
        let loaded = create_markdown(CreateMarkdownRequest {
            path: path.to_string_lossy().into_owned(),
            content: "# 新規\n本文".into(),
        })
        .unwrap();

        assert_eq!(fs::read_to_string(&path).unwrap(), "# 新規\n本文");
        assert_eq!(loaded.content, "# 新規\n本文");
        assert!(!loaded.revision.is_empty());
        assert_eq!(loaded.encoding, "UTF-8");
    }

    #[test]
    fn rejects_an_unsupported_create_target_without_writing() {
        let dir = tempdir().unwrap();
        let path = dir.path().join("new.exe");
        let result = create_markdown(CreateMarkdownRequest {
            path: path.to_string_lossy().into_owned(),
            content: "text".into(),
        });

        assert!(matches!(result, Err(AppError::UnsupportedDocument(_))));
        assert!(!path.exists());
    }

    #[test]
    fn renames_a_supported_document_and_returns_new_metadata() {
        let dir = tempdir().unwrap();
        let source = dir.path().join("before.md");
        let target = dir.path().join("after.md");
        fs::write(&source, "# 内容\n").unwrap();

        let loaded = rename_document(RenameDocumentRequest {
            source_path: source.to_string_lossy().into_owned(),
            target_path: target.to_string_lossy().into_owned(),
            overwrite: false,
        })
        .unwrap();

        assert!(!source.exists());
        assert_eq!(
            loaded.path,
            target.canonicalize().unwrap().to_string_lossy()
        );
        assert_eq!(loaded.content, "# 内容\n");
    }

    #[test]
    fn refuses_existing_target_without_explicit_overwrite() {
        let dir = tempdir().unwrap();
        let source = dir.path().join("before.md");
        let target = dir.path().join("after.md");
        fs::write(&source, "source").unwrap();
        fs::write(&target, "target").unwrap();

        let result = rename_document(RenameDocumentRequest {
            source_path: source.to_string_lossy().into_owned(),
            target_path: target.to_string_lossy().into_owned(),
            overwrite: false,
        });

        assert!(matches!(result, Err(AppError::Conflict(_))));
        assert!(source.exists());
        assert_eq!(fs::read_to_string(&target).unwrap(), "target");
    }

    fn request(path: &Path, content: &str) -> SaveMarkdownRequest {
        let bytes = fs::read(path).unwrap();
        SaveMarkdownRequest {
            path: path.to_string_lossy().into_owned(),
            content: content.into(),
            expected_revision: content_revision(&bytes),
            staged_asset_ids: vec![],
        }
    }

    #[test]
    fn saves_utf8_markdown_and_returns_the_new_revision() {
        let dir = tempdir().unwrap();
        let path = dir.path().join("note.md");
        fs::write(&path, "# old\n").unwrap();
        let original_revision = content_revision(&fs::read(&path).unwrap());

        let result = save_markdown(request(&path, "# new\n")).unwrap();

        assert_eq!(fs::read_to_string(&path).unwrap(), "# new\n");
        assert_ne!(result.revision, original_revision);
        assert_eq!(result.content, "# new\n");
    }

    #[test]
    fn saves_a_drawio_document_with_revision_protection() {
        let dir = tempdir().unwrap();
        let path = dir.path().join("system.drawio");
        fs::write(&path, "<mxfile><diagram name=\"old\"/></mxfile>").unwrap();
        let original_revision = content_revision(&fs::read(&path).unwrap());

        let result =
            save_markdown(request(&path, "<mxfile><diagram name=\"new\"/></mxfile>")).unwrap();

        assert_eq!(result.kind, DocumentKind::Drawio);
        assert!(result.content.contains("name=\"new\""));
        assert_ne!(result.revision, original_revision);
    }

    #[test]
    fn saves_svg_with_bom_crlf_and_rejects_stale_revision() {
        let dir = tempdir().unwrap();
        let path = dir.path().join("diagram.svg");
        fs::write(&path, "\u{feff}<svg>\r\n<rect/>\r\n</svg>\r\n").unwrap();
        let staging = crate::asset_staging::AssetStagingManager::new().unwrap();
        let stale = request(&path, "<svg/>\n");
        let saved =
            save_markdown_with_assets(request(&path, "<svg>\n<circle/>\n</svg>\n"), &staging)
                .unwrap();
        assert_eq!(saved.kind, DocumentKind::Svg);
        assert_eq!(
            fs::read_to_string(&path).unwrap(),
            "\u{feff}<svg>\r\n<circle/>\r\n</svg>\r\n"
        );
        assert!(matches!(save_markdown(stale), Err(AppError::Conflict(_))));
        let before = fs::read(&path).unwrap();
        let mut with_assets = request(&path, "<svg/>\n");
        with_assets.staged_asset_ids.push("unexpected".into());
        assert!(save_markdown_with_assets(with_assets, &staging).is_err());
        assert_eq!(fs::read(&path).unwrap(), before);
    }

    #[test]
    fn saves_mermaid_without_losing_encoding_and_rejects_stale_revision() {
        let dir = tempdir().unwrap();
        let path = dir.path().join("diagram.mmd");
        fs::write(&path, "\u{feff}flowchart TD\r\nA-->B\r\n").unwrap();
        let staging = crate::asset_staging::AssetStagingManager::new().unwrap();
        let stale = request(&path, "flowchart TD\nA-->C\n");
        let saved =
            save_markdown_with_assets(request(&path, "flowchart TD\nA-->D\n"), &staging).unwrap();
        assert_eq!(saved.kind, DocumentKind::Mermaid);
        assert_eq!(
            fs::read_to_string(&path).unwrap(),
            "\u{feff}flowchart TD\r\nA-->D\r\n"
        );
        let before = fs::read(&path).unwrap();
        assert!(matches!(save_markdown(stale), Err(AppError::Conflict(_))));
        assert_eq!(fs::read(&path).unwrap(), before);
        let mut with_assets = request(&path, "flowchart TD\n");
        with_assets.staged_asset_ids.push("unexpected".into());
        assert!(save_markdown_with_assets(with_assets, &staging).is_err());
        assert_eq!(fs::read(&path).unwrap(), before);
    }

    #[test]
    fn saves_shift_jis_crlf_tsv_and_rejects_stale_revisions_from_both_save_paths() {
        let dir = tempdir().unwrap();
        let path = dir.path().join("table.tsv");
        let (bytes, _, had_errors) = SHIFT_JIS.encode("名前\t数量\r\nりんご\t2\r\n");
        assert!(!had_errors);
        fs::write(&path, bytes.as_ref()).unwrap();
        let stale_for_plain = request(&path, "名前\t数量\nみかん\t3\n");
        let staging = crate::asset_staging::AssetStagingManager::new().unwrap();
        let saved = save_markdown_with_assets(
            request(&path, "名前\t数量\nりんご\t4\n"),
            &staging,
        )
        .unwrap();
        assert_eq!(saved.kind, DocumentKind::Tsv);
        let written = fs::read(&path).unwrap();
        let (decoded, _, decode_errors) = SHIFT_JIS.decode(&written);
        assert!(!decode_errors);
        assert_eq!(decoded, "名前\t数量\r\nりんご\t4\r\n");
        assert!(matches!(save_markdown(stale_for_plain), Err(AppError::Conflict(_))));
        let stale_for_assets = SaveMarkdownRequest {
            path: path.to_string_lossy().into_owned(),
            content: "名前\t数量\nぶどう\t5\n".into(),
            expected_revision: content_revision(bytes.as_ref()),
            staged_asset_ids: vec![],
        };
        assert!(matches!(save_markdown_with_assets(stale_for_assets, &staging), Err(AppError::Conflict(_))));
        assert_eq!(fs::read(&path).unwrap(), written);
    }

    #[test]
    fn rejects_a_stale_revision_without_overwriting() {
        let dir = tempdir().unwrap();
        let path = dir.path().join("note.md");
        fs::write(&path, "original").unwrap();
        let stale = request(&path, "edited");
        fs::write(&path, "external").unwrap();

        let result = save_markdown(stale);

        assert!(matches!(result, Err(AppError::Conflict(_))));
        assert_eq!(fs::read_to_string(&path).unwrap(), "external");
    }

    #[test]
    fn preserves_utf16_bom_and_crlf() {
        let dir = tempdir().unwrap();
        let path = dir.path().join("note.md");
        let mut bytes = vec![0xff, 0xfe];
        bytes.extend(
            "一行目\r\n二行目\r\n"
                .encode_utf16()
                .flat_map(u16::to_le_bytes),
        );
        fs::write(&path, bytes).unwrap();

        save_markdown(request(&path, "更新\n内容\n")).unwrap();

        let saved = fs::read(&path).unwrap();
        assert!(saved.starts_with(&[0xff, 0xfe]));
        let decoded = decode_utf16(&saved[2..], u16::from_le_bytes);
        assert_eq!(decoded, "更新\r\n内容\r\n");
    }

    #[test]
    fn rejects_characters_that_the_original_encoding_cannot_represent() {
        let dir = tempdir().unwrap();
        let path = dir.path().join("note.md");
        let (encoded, _, _) = SHIFT_JIS.encode("日本語\r\n");
        fs::write(&path, &encoded).unwrap();

        let result = save_markdown(request(&path, "日本語😀\n"));

        assert!(
            matches!(result, Err(AppError::IoError(message)) if message.contains("unsupported characters"))
        );
        assert_eq!(fs::read(&path).unwrap(), encoded.as_ref());
    }

    #[test]
    fn commits_staged_assets_together_with_the_markdown_save() {
        let dir = tempdir().unwrap();
        let path = dir.path().join("note.md");
        fs::write(&path, "old").unwrap();
        let staging = crate::asset_staging::AssetStagingManager::new().unwrap();
        let staged = staging
            .stage(&path.to_string_lossy(), "image.png", b"png-data")
            .unwrap();
        let mut save = request(&path, "![image](image.png)");
        save.staged_asset_ids = vec![staged.id];

        save_markdown_with_assets(save, &staging).unwrap();

        assert_eq!(fs::read_to_string(&path).unwrap(), "![image](image.png)");
        assert_eq!(fs::read(dir.path().join("image.png")).unwrap(), b"png-data");
    }

    #[test]
    fn rolls_back_staged_assets_when_the_document_revision_is_stale() {
        let dir = tempdir().unwrap();
        let path = dir.path().join("note.md");
        fs::write(&path, "old").unwrap();
        let staging = crate::asset_staging::AssetStagingManager::new().unwrap();
        let staged = staging
            .stage(&path.to_string_lossy(), "image.png", b"png-data")
            .unwrap();
        let mut save = request(&path, "![image](image.png)");
        save.staged_asset_ids = vec![staged.id];
        fs::write(&path, "external").unwrap();

        assert!(save_markdown_with_assets(save, &staging).is_err());
        assert_eq!(fs::read_to_string(&path).unwrap(), "external");
        assert!(!dir.path().join("image.png").exists());
    }
}
