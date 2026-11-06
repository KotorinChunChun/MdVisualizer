import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useFileDrop } from "./useFileDrop";

const { onDragDropEvent } = vi.hoisted(() => ({ onDragDropEvent: vi.fn() }));
vi.mock("@tauri-apps/api/webview", () => ({
  getCurrentWebview: () => ({ onDragDropEvent }),
}));

describe("useFileDrop", () => {
  afterEach(() => { onDragDropEvent.mockReset(); vi.unstubAllGlobals(); });

  it("本文の添付位置では新規タブ処理を呼ばない", async () => {
    let listener!: (event: any) => void;
    onDragDropEvent.mockImplementation(callback => { listener = callback; return Promise.resolve(vi.fn()); });
    const editor = document.createElement("div"); editor.className = "cm-editor";
    Object.defineProperty(document, "elementFromPoint", { configurable: true, value: vi.fn(() => editor) });
    const onDrop = vi.fn(); renderHook(() => useFileDrop(onDrop)); await act(async () => {});
    act(() => listener({ payload: { type: "drop", paths: ["C:/test.csv"], position: { x: 10, y: 20 } } }));
    expect(onDrop).not.toHaveBeenCalled();
    delete (document as unknown as Record<string, unknown>).elementFromPoint;
  });

  it("opens Markdown, SVG, Mermaid, and draw.io files from a WebView drop and removes the listener", async () => {
    const unlisten = vi.fn();
    let listener!: (event: { payload: { type: "drop"; paths: string[] } }) => void;
    onDragDropEvent.mockImplementation((callback) => {
      listener = callback;
      return Promise.resolve(unlisten);
    });
    const onDrop = vi.fn();
    const { unmount } = renderHook(() => useFileDrop(onDrop));
    await act(async () => {});
    act(() => listener({ payload: { type: "drop", paths: ["C:\\a.md", "C:\\x.png", "C:\\b.markdown", "C:\\c.svg", "C:\\d.mmd", "C:\\e.mermaid", "C:\\f.drawio", "C:\\g.csv", "C:\\h.tsv", "C:\\i.txt"] } }));

    expect(onDrop).toHaveBeenCalledWith(["C:\\a.md", "C:\\b.markdown", "C:\\c.svg", "C:\\d.mmd", "C:\\e.mermaid", "C:\\f.drawio", "C:\\g.csv", "C:\\h.tsv", "C:\\i.txt"]);
    unmount();
    expect(unlisten).toHaveBeenCalledOnce();
  });
});
