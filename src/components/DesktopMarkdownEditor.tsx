import { EditorView } from "@codemirror/view";
import { forwardRef, useImperativeHandle, useRef, type ComponentPropsWithoutRef } from "react";
import { MarkdownEditor, type MarkdownEditorHandle } from "./MarkdownEditor";

export interface DesktopEditorHandle extends MarkdownEditorHandle {
  highlightLine: (line: number) => void;
}

// CodeMirror はデスクトップのコード画面と一緒に遅延ロードする。
export default forwardRef<DesktopEditorHandle, ComponentPropsWithoutRef<typeof MarkdownEditor>>(
  function DesktopMarkdownEditor(props, ref) {
    const editor = useRef<MarkdownEditorHandle>(null);
    const highlight = useRef<Animation | null>(null);
    useImperativeHandle(ref, () => {
      const handle = editor.current!;
      const getView = () => {
        const content = document.querySelector<HTMLElement>(".document-panes .markdown-editor__surface .cm-content");
        return content && handle.contains(content) ? EditorView.findFromDOM(content) : null;
      };
      return {
        ...handle,
        highlightLine(line) {
          const view = getView();
          if (!view || line < 1 || line > view.state.doc.lines) return;
          // スクロールで仮想化された行が描画されてから対象を取得する。
          view.requestMeasure({
            key: highlight,
            read(current) {
              if (line > current.state.doc.lines) return null;
              const pos = current.state.doc.line(line).from;
              if (pos < current.viewport.from || pos > current.viewport.to) return null;
              const { node } = current.domAtPos(pos);
              return (node instanceof Element ? node : node.parentElement)?.closest(".cm-line");
            },
            write(target) {
              highlight.current?.cancel();
              highlight.current = target?.animate?.(
                { backgroundColor: "var(--selection-current-bg)", boxShadow: "inset 4px 0 var(--accent-color)" },
                { duration: 1200, easing: "step-start" },
              ) ?? null;
            },
          });
        },
      };
    }, [props.documentId, props.saving]);
    return <MarkdownEditor {...props} ref={editor} />;
  },
);
