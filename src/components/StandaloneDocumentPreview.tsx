import { lazy, Suspense, useState } from "react";
import type React from "react";
import type { MarkdownLoadResult } from "../types/app";
import type { MediaPreviewTarget } from "./MediaPreviewModal";
const TextEditor = lazy(() => import("./PlainTextEditor").then(module => ({ default: module.PlainTextEditor })));
const TableEditor = lazy(() => import("./StandaloneTableView").then(module => ({ default: module.StandaloneTableView })));
const Diagram = lazy(() => import("./StandaloneDiagramPreview").then(module => ({ default: module.StandaloneDiagramPreview })));

interface StandaloneDocumentPreviewProps {
  document: MarkdownLoadResult;
  imageVersions: Record<string, number>;
  contentRef?: React.Ref<HTMLDivElement>;
  theme: string;
  windowId: string;
  tabId: string;
  onMediaOpen?: (target: MediaPreviewTarget) => void;
  onDrawioSave?: (source: string) => boolean | void | Promise<boolean | void>;
  /** Direct CSV/TSV edits are reported before the host persists the document. */
  onTextChange?: (source: string) => boolean | void | Promise<boolean | void>;
  /** Optional explicit save route for direct CSV/TSV documents. */
  onTsvSave?: (source: string) => boolean | void | Promise<boolean | void>;
  enableCodex?: boolean;
  mode?: "preview" | "edit" | "split";
  onModeChange?: (mode: "preview" | "edit" | "split") => void;
}

export function StandaloneDocumentPreview({ document, contentRef, theme, windowId, tabId, onMediaOpen, onDrawioSave, onTextChange, onTsvSave, enableCodex, mode, onModeChange }: StandaloneDocumentPreviewProps) {
  const [localMode, setLocalMode] = useState<"preview" | "edit" | "split">("preview");
  const currentMode = mode ?? localMode;
  const changeMode = (next: "preview" | "edit" | "split") => { setLocalMode(next); onModeChange?.(next); };
  const sourceEditor = <TextEditor value={document.content} label={document.kind === "text" ? "テキスト本文" : "ファイルのテキスト"} onChange={onTextChange} />;
  return <div className={`standalone-document standalone-document--${document.kind}`} ref={contentRef}>
    {document.kind === "text" ? <Suspense fallback={null}>{sourceEditor}</Suspense> : <>
      <div className="standalone-file-toolbar" role="group" aria-label="ファイルの表示">
        <button type="button" aria-pressed={currentMode === "edit"} onClick={() => changeMode("edit")}>テキスト</button>
        <button type="button" aria-pressed={currentMode === "preview"} onClick={() => changeMode("preview")}>ビジュアル</button>
        <button type="button" aria-pressed={currentMode === "split"} onClick={() => changeMode("split")}>分割</button>
      </div>
      <div className={`standalone-file-panes standalone-file-panes--${currentMode}`}>
        {currentMode !== "preview" && <div className="standalone-file-pane standalone-file-source"><Suspense fallback={<div role="status">テキストを読み込んでいます…</div>}>{sourceEditor}</Suspense></div>}
        {currentMode !== "edit" && <div className="standalone-file-pane standalone-file-visual"><Suspense fallback={<div role="status">ファイルを表示しています…</div>}>
          {document.kind === "csv" || document.kind === "tsv"
            ? <TableEditor key={`${tabId}:${document.revision}`} source={document.content} language={document.kind} onChange={onTsvSave ?? onTextChange} enableCodex={enableCodex} />
            : <Diagram key={tabId} document={document} theme={theme} windowId={windowId} tabId={tabId} onChange={document.kind === "drawio" ? onDrawioSave : onTextChange} onMediaOpen={onMediaOpen} />}
        </Suspense></div>}
      </div>
    </>}
  </div>;
}
