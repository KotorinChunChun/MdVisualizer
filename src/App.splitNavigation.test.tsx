import { clearMocks, mockIPC, mockWindows } from "@tauri-apps/api/mocks";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { forwardRef, useImperativeHandle, type Ref } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { App } from "./App";
import "./components/MarkdownEditor";
import "./components/DesktopMarkdownEditor";
import "./components/MarkdownPreview";
import "./components/DesktopHtmlExport";
import "./components/DocumentSidePanel";
import type { EditorCursorPosition } from "./lib/paneSync";
import type { MarkdownLoadResult } from "./types/app";

const editor = vi.hoisted(() => ({ scrollToLine: vi.fn(), focusLine: vi.fn() }));

vi.mock("./components/MarkdownEditor", () => ({
  MarkdownEditor: forwardRef(function EditorStub(props: {
    onScrollLine?: (line: number) => void;
    onActiveLineChange?: (line: number) => void;
    onCursorPositionChange?: (position: EditorCursorPosition) => void;
  }, ref) {
    useImperativeHandle(ref, () => ({
      scrollToLine: editor.scrollToLine,
      topLine: () => 3,
      focusLine: (line: number) => {
        editor.focusLine(line);
        props.onCursorPositionChange?.({ line, screenY: 50, remainingScroll: 400, viewportHeight: 200 });
      },
    }));
    return <div data-testid="code-pane" onScroll={() => props.onScrollLine?.(8)}>
      <button onClick={() => {
        props.onActiveLineChange?.(8);
        props.onCursorPositionChange?.({ line: 8, screenY: 50, remainingScroll: 400, viewportHeight: 200 });
      }}>
        コードのカーソルを移動
      </button>
    </div>;
  }),
}));

vi.mock("./components/MarkdownPreview", () => ({
  MarkdownPreview: ({ contentRef }: { contentRef: Ref<HTMLDivElement> }) => (
    <div ref={contentRef} className="markdown-body">
      <p data-source-line="1">先頭の本文</p>
      <p data-source-line="8">移動先の本文 <a href="#link" onClick={event => event.preventDefault()}>文書リンク</a></p>
    </div>
  ),
}));

afterEach(() => {
  window.getSelection()?.removeAllRanges();
  cleanup();
  clearMocks();
  vi.unstubAllGlobals();
});

async function openSplitDocument(width = 1200) {
  const path = "C:/fixture/split.md";
  const document: MarkdownLoadResult = {
    path, content: "先頭の本文\n\n\n\n\n\n\n移動先の本文\n", kind: "markdown", base_dir: "C:/fixture", image_paths: [],
    encoding: "UTF-8", modified_at: "", size_bytes: 15, revision: "r1",
  };
  mockWindows("main");
  mockIPC(command => {
    if (command === "load_markdown") return document;
    if (command === "diagnose_document") return [];
    if (command === "load_markdown_style") return { css: "", path: "", revision: "" };
    return undefined;
  }, { shouldMockEvents: true });
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query === "(max-width: 859px)" ? width <= 859 : query === "(min-width: 860px)" && width >= 860,
    addEventListener() {}, removeEventListener() {},
  }));

  render(<App startup={{
    launch: { paths: [path], liteMode: false },
    settingsStatus: { data: { settings: { defaultMarkdownDisplay: "split" }, recoveredFiles: [] } },
  }} />);

  const target = await screen.findByText("移動先の本文", undefined, { timeout: 8000 });
  const view = screen.getByRole("main");
  const code = screen.getByTestId("code-pane");
  Object.defineProperty(view, "clientHeight", { value: 200 });
  view.getBoundingClientRect = () => new DOMRect(0, 0, 200, 200);
  for (const [block, top] of [[screen.getByText("先頭の本文"), 0], [target, 580]] as const) {
    const bounds = () => new DOMRect(0, top - view.scrollTop, 100, 20);
    block.getBoundingClientRect = bounds;
    block.getClientRects = () => [bounds()] as unknown as DOMRectList;
  }

  return { view, code, target };
}

it("分割表示でスクロールは独立させ、本文クリックとコードのカーソル移動で対応箇所へ移動する", async () => {
  const { view, code, target } = await openSplitDocument();
  view.scrollTop = 250;
  fireEvent.scroll(view);
  expect(editor.scrollToLine).not.toHaveBeenCalled();
  expect(editor.focusLine).not.toHaveBeenCalled();
  fireEvent.scroll(code);
  expect(view.scrollTop).toBe(250);

  fireEvent.click(screen.getByRole("link", { name: "文書リンク" }));
  const selected = window.getSelection()!;
  const range = window.document.createRange();
  range.selectNodeContents(target);
  selected.addRange(range);
  fireEvent.click(target);
  expect(editor.scrollToLine).not.toHaveBeenCalled();
  expect(editor.focusLine).not.toHaveBeenCalled();
  selected.removeAllRanges();

  fireEvent.click(target);
  expect(editor.focusLine).toHaveBeenCalledExactlyOnceWith(8);
  expect(editor.scrollToLine).not.toHaveBeenCalled();
  expect(view.scrollTop).toBe(250);

  fireEvent.click(screen.getByRole("button", { name: "コードのカーソルを移動" }));
  expect(view.scrollTop).toBe(480);
  expect(target.classList.contains("is-editor-current-line")).toBe(true);
  view.scrollTop = 430;
  fireEvent.click(screen.getByRole("button", { name: "コードのカーソルを移動" }));
  expect(view.scrollTop).toBe(430);
  await vi.waitFor(() => expect(target.classList.contains("is-editor-current-line")).toBe(false), { timeout: 2500 });
  fireEvent.scroll(view);
  expect(editor.focusLine).toHaveBeenCalledTimes(1);
  expect(editor.scrollToLine).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole("button", { name: /^編集$/ }));
  fireEvent.click(target);
  expect(editor.scrollToLine).toHaveBeenCalledExactlyOnceWith(8);
  expect(editor.focusLine).toHaveBeenCalledTimes(1);
  fireEvent.keyDown(window, { altKey: true, key: "ArrowLeft" });
  await vi.waitFor(() => expect(editor.scrollToLine).toHaveBeenLastCalledWith(3), { timeout: 4000 });
  editor.scrollToLine.mockClear();
  fireEvent.keyDown(window, { altKey: true, key: "ArrowRight" });
  await vi.waitFor(() => expect(editor.scrollToLine).toHaveBeenCalledWith(3), { timeout: 4000 });

  // Ctrl+ホイールは操作したペインにかかわらず共通の倍率を更新する。
  const zoom = screen.getByLabelText<HTMLSelectElement>("Zoom");
  const codeWheel = new WheelEvent("wheel", { bubbles: true, cancelable: true, ctrlKey: true, deltaY: -120 });
  fireEvent(code, codeWheel);
  expect(codeWheel.defaultPrevented).toBe(true);
  expect(zoom.value).toBe("110");
  expect(view.style.zoom).toBe("1.1");
  expect(code.closest<HTMLElement>(".document-panes")?.style.getPropertyValue("--document-zoom")).toBe("1.1");

  fireEvent.wheel(view, { ctrlKey: true, deltaX: 120, deltaY: 0 });
  fireEvent.wheel(view, { deltaY: 120 });
  expect(zoom.value).toBe("110");

  const viewWheel = new WheelEvent("wheel", { bubbles: true, cancelable: true, ctrlKey: true, deltaY: 120 });
  fireEvent(view, viewWheel);
  expect(viewWheel.defaultPrevented).toBe(true);
  expect(zoom.value).toBe("100");
});

it.each([480, 728, 859, 860, 1200])("幅%dで検索を確定すると狭幅だけ本文に戻り、再検索で条件と選択を保つ", async width => {
  const { view } = await openSplitDocument(width);
  const open = () => fireEvent.keyDown(window, { ctrlKey: true, key: "f" });
  open();
  const query = await screen.findByRole("search");
  const input = query.querySelector<HTMLInputElement>(".search-bar__query")!;
  fireEvent.change(input, { target: { value: "本文" } });
  fireEvent.click(screen.getByRole("checkbox", { name: "正規表現を使う" }));
  const results = await screen.findAllByRole("option", { name: /行目/ }, { timeout: 5000 });
  fireEvent.keyDown(results[0], { key: "ArrowDown" });
  expect(screen.getByRole("search")).toBeTruthy();
  if (width === 859 || width === 860) fireEvent.keyDown(results[1], { key: "Enter" });
  else fireEvent.click(results[1]);
  if (width < 860) {
    expect(screen.queryByRole("search")).toBeNull();
    await vi.waitFor(() => expect(document.activeElement).toBe(view));
    open();
  }
  const search = screen.getByRole("search");
  expect(search.querySelector<HTMLInputElement>(".search-bar__query")?.value).toBe("本文");
  expect(screen.getByRole<HTMLInputElement>("checkbox", { name: "正規表現を使う" }).checked).toBe(true);
  expect(screen.getByRole("option", { name: /8行目/ }).getAttribute("aria-selected")).toBe("true");
});
