import { EditorView } from "@codemirror/view";
import { act, cleanup, render, waitFor } from "@testing-library/react";
import { createRef } from "react";
import { afterEach, beforeAll, expect, it, vi } from "vitest";
import DesktopMarkdownEditor, { type DesktopEditorHandle } from "./DesktopMarkdownEditor";

beforeAll(() => {
  Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
  Range.prototype.getBoundingClientRect = () => new DOMRect();
});
afterEach(cleanup);

function mountEditor() {
  const ref = createRef<DesktopEditorHandle>();
  const mounted = render(<div className="document-panes">
    <DesktopMarkdownEditor ref={ref} documentId="test" value={"最初の行\n二行目の本文"} dirty={false}
      saving={false} onChange={vi.fn()} onSave={vi.fn()} onSearch={vi.fn()} />
  </div>);
  const view = EditorView.findFromDOM(mounted.container.querySelector<HTMLElement>(".cm-content")!)!;
  return { editor: ref.current!, view };
}

it("プレビューから指定したコード行だけを一時強調し、選択や本文を変更しない", async () => {
  const { editor, view } = mountEditor();
  const lines = view.contentDOM.querySelectorAll<HTMLElement>(".cm-line");
  const animate = vi.fn();
  lines[1].animate = animate;
  act(() => editor.highlightLine(2));
  await waitFor(() => expect(animate).toHaveBeenCalledOnce());
  expect(animate.mock.calls[0][1].duration).toBe(1200);
  expect(view.state.selection.main.head).toBe(0);
  expect(view.state.sliceDoc()).toBe("最初の行\n二行目の本文");
});
