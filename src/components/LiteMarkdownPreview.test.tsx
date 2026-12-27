import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { LiteMarkdownPreview } from "./LiteMarkdownPreview";
const calls = vi.hoisted(() => ({ diagrams: vi.fn(), external: vi.fn().mockResolvedValue(undefined) }));
vi.mock("../lib/commands", () => ({ openExternalUrl: calls.external }));
vi.mock("./StandaloneDiagramPreview", () => {
  calls.diagrams();
  return { StandaloneDiagramPreview: () => <div>必要な図だけ表示</div> };
});
const document = { path: "C:/docs/test.md", kind: "markdown" as const, base_dir: "C:/docs", content: "", image_paths: [], encoding: "UTF-8", size_bytes: 0, modified_at: "", revision: "r1" };
afterEach(cleanup);
it("普通のMarkdownでは図のモジュールを読み込まず、危険なHTMLを除去する", () => {
  const { container } = render(<LiteMarkdownPreview document={document} content={'# 軽量\n\n<script>alert(1)</script><img src="https://example.test/a.png" onerror="alert(1)">\n\n[危険](javascript:alert%281%29)'} theme="light" windowId="test" tabId="1" />);
  expect(screen.getByRole("heading", { name: "軽量" })).toBeTruthy();
  expect(calls.diagrams).not.toHaveBeenCalled();
  expect(container.querySelector("script, [onerror], a[href^='javascript:']")).toBeNull();
});
it("Mermaidを含む文書で初めて図のモジュールを読み込む", async () => {
  render(<LiteMarkdownPreview document={document} content={"```mermaid\nflowchart LR\nA --> B\n```"} theme="light" windowId="test" tabId="1" />);
  expect(await screen.findByText("必要な図だけ表示")).toBeTruthy();
  expect(calls.diagrams).toHaveBeenCalledOnce();
});
it("文書リンクはタブへ、外部リンクは既定ブラウザーへ渡して画面を離れない", () => {
  const open = vi.fn();
  render(<LiteMarkdownPreview document={document} content={"[表](next.csv) [外部](https://example.test/)"} theme="light" windowId="test" tabId="1" onOpenDocument={open} />);
  fireEvent.click(screen.getByRole("link", { name: "表" }));
  expect(open).toHaveBeenCalledWith("C:/docs/next.csv");
  fireEvent.click(screen.getByRole("link", { name: "外部" }));
  expect(calls.external).toHaveBeenCalledWith("https://example.test/");
});

it("親の再描画で表示中の図を作り直さず本文変更を反映する", async () => {
  const props = { document, content: "~~~mermaid\nflowchart LR\nA --> B\n~~~", theme: "light", windowId: "test", tabId: "1" };
  const { rerender } = render(<LiteMarkdownPreview {...props} />);
  const first = await screen.findByText("必要な図だけ表示");
  rerender(<LiteMarkdownPreview {...props} />);
  expect(screen.getByText("必要な図だけ表示")).toBe(first);
  rerender(<LiteMarkdownPreview {...props} content={"# 更新後\n\n<p>本文</p>\n\n|項目|値|\n|---|---|\n|月|12|"} />);
  expect(screen.queryByText("必要な図だけ表示")).toBeNull();
  expect(screen.getByText("本文")).toBeTruthy();
  expect(screen.getByRole("cell", { name: "12" })).toBeTruthy();
});
