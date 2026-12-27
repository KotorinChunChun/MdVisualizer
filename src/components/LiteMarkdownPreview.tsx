import { lazy, Suspense, useMemo } from "react";
import ReactMarkdown, { defaultUrlTransform } from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeRaw from "rehype-raw";
import rehypeSanitize from "rehype-sanitize";
import { markdownSanitizeSchema } from "../lib/sanitizeSchema";
import { resolveImageSrc, resolveLocalDocumentPath } from "../lib/path";
import { openExternalUrl } from "../lib/commands";
import type { MarkdownLoadResult } from "../types/app";

const Diagram = lazy(() => import("./StandaloneDiagramPreview").then(module => ({ default: module.StandaloneDiagramPreview })));
const Table = lazy(() => import("./DirectTableEditor").then(module => ({ default: module.DirectTableEditor })));

/** ライト表示は全文診断・画像解析・AI・ブロック編集を作成しない。 */
export function LiteMarkdownPreview({ document, content, theme, windowId, tabId, onOpenDocument, onError }: {
  document: MarkdownLoadResult; content: string; theme: string; windowId: string; tabId: string;
  onOpenDocument?: (path: string) => void; onError?: (error: string) => void;
}) {
  return useMemo(() => <div className="markdown-body lite-markdown"><ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeRaw, [rehypeSanitize, markdownSanitizeSchema]]} urlTransform={url => /^(?:asset:|https?:|data:image\/|blob:)/i.test(url) ? url : defaultUrlTransform(url)} components={{
    img: ({ src, alt }) => <img src={resolveImageSrc(src ?? "", document.base_dir)} alt={alt ?? ""} loading="lazy" />,
    a: ({ href, children }) => <a href={href} onClick={event => {
      if (!href || href.startsWith("#")) return;
      event.preventDefault();
      const local = resolveLocalDocumentPath(href, document.base_dir);
      if (local) onOpenDocument?.(local);
      else void openExternalUrl(href).catch(error => onError?.(String(error)));
    }}>{children}</a>,
    code: ({ className, children }) => {
      const language = className?.match(/language-(\S+)/)?.[1]?.toLowerCase();
      const source = String(children).replace(/\n$/, "");
      const kind = language === "mermaid" || language === "mmd" ? "mermaid" : language === "svg" ? "svg" : language === "drawio" ? "drawio" : undefined;
      if (kind) return <Suspense fallback={<code>{source}</code>}><Diagram document={{ ...document, kind, content: source }} theme={theme} windowId={windowId} tabId={tabId} /></Suspense>;
      if (language === "csv" || language === "tsv") return <Suspense fallback={<code>{source}</code>}><Table source={source} language={language} /></Suspense>;
      return <code className={className}>{children}</code>;
    },
    pre: ({ children }) => <div className="lite-code-block">{children}</div>,
  }}>{content}</ReactMarkdown></div>, [document, content, theme, windowId, tabId, onOpenDocument, onError]);
}
