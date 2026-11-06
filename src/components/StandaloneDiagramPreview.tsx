import type { MarkdownLoadResult } from "../types/app";
import type { MediaPreviewTarget } from "./MediaPreviewModal";
import { lazy, Suspense } from "react";
const MermaidBlock = lazy(() => import("./MermaidBlock").then(module => ({ default: module.MermaidBlock })));
const DrawioBlock = lazy(() => import("./DrawioBlock").then(module => ({ default: module.DrawioBlock })));

export function StandaloneDiagramPreview({ document, theme, windowId, tabId, onMediaOpen, onChange }: {
  document: MarkdownLoadResult; theme: string; windowId: string; tabId: string;
  onMediaOpen?: (target: MediaPreviewTarget) => void; onChange?: (content: string) => boolean | void | Promise<boolean | void>;
}) {
  const title = document.path.split(/[\\/]/).pop();
  return <Suspense fallback={<div role="status">図を読み込んでいます…</div>}>
    {document.kind === "mermaid" ? <MermaidBlock source={document.content} theme={theme} mode="on" windowId={windowId} tabId={tabId} blockId="standalone-document" diagramIndex={0} diagramCount={1} headingTitle={title} editable={Boolean(onChange)} onSourceChange={onChange} onMediaOpen={onMediaOpen} />
      : <DrawioBlock source={document.content} theme={theme} blockId="standalone-document" headingTitle={title} onSave={onChange} onMediaOpen={onMediaOpen} />}
  </Suspense>;
}
