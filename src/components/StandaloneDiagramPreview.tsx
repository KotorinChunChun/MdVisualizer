import type { MarkdownLoadResult } from "../types/app";
import type { MediaPreviewTarget } from "./MediaPreviewModal";
import { lazy, Suspense, useState } from "react";
const MermaidBlock = lazy(() => import("./MermaidBlock").then(module => ({ default: module.MermaidBlock })));
const DrawioBlock = lazy(() => import("./DrawioBlock").then(module => ({ default: module.DrawioBlock })));
const SvgSourceEditor = lazy(() => import("./SvgSourceEditor").then(module => ({ default: module.SvgSourceEditor })));

export function StandaloneDiagramPreview({ document, theme, windowId, tabId, onMediaOpen, onChange }: {
  document: MarkdownLoadResult; theme: string; windowId: string; tabId: string;
  onMediaOpen?: (target: MediaPreviewTarget) => void; onChange?: (content: string) => boolean | void | Promise<boolean | void>;
}) {
  const title = document.path.split(/[\\/]/).pop();
  const [svgEditing, setSvgEditing] = useState(false);
  return <Suspense fallback={<div role="status">図を読み込んでいます…</div>}>
    <div className="standalone-diagram">
    {document.kind === "mermaid" ? <MermaidBlock source={document.content} theme={theme} mode="on" windowId={windowId} tabId={tabId} blockId="standalone-document" diagramIndex={0} diagramCount={1} headingTitle={title} showViewControls={false} editable={Boolean(onChange)} onSourceChange={onChange} onMediaOpen={onMediaOpen} />
      : <DrawioBlock source={document.content} theme={theme} blockId="standalone-document" headingTitle={title} showViewControls={false} onSave={onChange} onEdit={document.kind === "svg" && onChange ? () => setSvgEditing(true) : undefined} onMediaOpen={onMediaOpen} />}
    </div>
    {svgEditing && onChange && <SvgSourceEditor target={{ filename: title ?? "diagram.svg", svg: document.content }} saveLabel="反映" onCancel={() => setSvgEditing(false)} onSave={async svg => {
      if (await onChange(svg) === false) throw new Error("対象の文書が変更されたため反映できませんでした。");
      setSvgEditing(false);
    }} />}
  </Suspense>;
}
