import { EditorView } from "@codemirror/view";
import { Transaction, type EditorSelection, type Text } from "@codemirror/state";
import { forwardRef, useImperativeHandle, useRef, type ComponentPropsWithoutRef } from "react";
import { MarkdownEditor, type MarkdownEditorHandle } from "./MarkdownEditor";

export interface EditorPosition {
  document: WeakSet<Text>;
  selection: EditorSelection;
  scrollTop: number;
  scrollLeft: number;
}

export interface DesktopEditorHandle extends MarkdownEditorHandle {
  highlightLine: (line: number) => void;
  capturePosition: () => EditorPosition | null;
  restorePosition: (position: EditorPosition) => number | null;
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
        capturePosition() {
          const view = getView();
          if (!view) return null;
          return {
            // 本文の複製を履歴に残さず、編集や再読込で古くなった位置を判別する。
            document: new WeakSet([view.state.doc]),
            selection: view.state.selection,
            scrollTop: view.scrollDOM.scrollTop,
            scrollLeft: view.scrollDOM.scrollLeft,
          };
        },
        restorePosition(position) {
          const view = getView();
          if (!view || !position.document.has(view.state.doc)) return null;
          highlight.current?.cancel();
          view.dispatch({ selection: position.selection, annotations: Transaction.addToHistory.of(false) });
          view.focus();
          view.scrollDOM.scrollTop = position.scrollTop;
          view.scrollDOM.scrollLeft = position.scrollLeft;
          return view.state.doc.lineAt(position.selection.main.head).number;
        },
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
