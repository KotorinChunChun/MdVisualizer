import { clearMocks, mockIPC, mockWindows } from "@tauri-apps/api/mocks";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { App } from "./App";
import { LiteMarkdownPreview } from "./components/LiteMarkdownPreview";
import type { MarkdownLoadResult } from "./types/app";

const first = "C:/fixture/first.md";
const second = "C:/fixture/second.md";

afterEach(() => {
  cleanup();
  clearMocks();
  vi.unstubAllGlobals();
});

it("既定のコード表示でMarkdownを開き、タブごとの本文と表示切替を同期する", async () => {
  const headings = new Map([[first, "最初の文書"], [second, "次の文書"]]);
  mockWindows("main");
  mockIPC((command, args) => {
    if (command === "load_markdown") {
      const path = (args as { path: string }).path;
      const content = `# ${headings.get(path)}\n`;
      return {
        path, content, kind: "markdown", base_dir: "C:/fixture", image_paths: [],
        encoding: "UTF-8", modified_at: "", size_bytes: content.length, revision: "r1",
      } satisfies MarkdownLoadResult;
    }
    if (command === "plugin:dialog|open") return [second];
    if (command === "load_markdown_style") return { css: "", path: "", revision: "" };
    return undefined;
  }, { shouldMockEvents: true });
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));

  render(<App startup={{
    launch: { paths: [first], liteMode: true },
    litePreview: LiteMarkdownPreview,
    settingsStatus: { data: { settings: { defaultMarkdownDisplay: "edit" }, recoveredFiles: [] } },
  }} />);

  const displayButton = (name: string) => screen.getByRole("button", { name });
  const code = () => screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Markdown本文" });
  expect((await screen.findByRole<HTMLTextAreaElement>("textbox", { name: "Markdown本文" })).value).toBe("# 最初の文書\n");
  expect(displayButton("コード").getAttribute("aria-pressed")).toBe("true");

  fireEvent.click(displayButton("ビジュアル"));
  expect(await screen.findByRole("heading", { name: "最初の文書" })).toBeTruthy();

  fireEvent.click(screen.getByRole("button", { name: "開く" }));
  await waitFor(() => expect(code().value).toBe("# 次の文書\n"));
  expect(displayButton("コード").getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(displayButton("コード｜ビジュアル"));
  expect(await screen.findByRole("heading", { name: "次の文書" })).toBeTruthy();
  expect(code().value).toBe("# 次の文書\n");
  fireEvent.click(displayButton("コード"));

  fireEvent.click(screen.getByText("first.md"));
  expect(await screen.findByRole("heading", { name: "最初の文書" })).toBeTruthy();
  expect(displayButton("ビジュアル").getAttribute("aria-pressed")).toBe("true");
  expect(displayButton("コード").getAttribute("aria-pressed")).toBe("false");
  expect(screen.getByRole<HTMLSelectElement>("combobox", { name: "表示モード（狭い画面）" }).value).toBe("visual");
  expect(screen.queryByRole("textbox", { name: "Markdown本文" })).toBeNull();

  fireEvent.click(screen.getByText("second.md"));
  expect(code().value).toBe("# 次の文書\n");
  expect(displayButton("コード").getAttribute("aria-pressed")).toBe("true");
  expect(screen.queryByRole("heading", { name: "次の文書" })).toBeNull();

  const compact = screen.getByRole<HTMLSelectElement>("combobox", { name: "表示モード（狭い画面）" });
  expect(compact.value).toBe("code");
  fireEvent.change(compact, { target: { value: "split" } });
  expect(await screen.findByRole("heading", { name: "次の文書" })).toBeTruthy();
  expect(code().value).toBe("# 次の文書\n");
  expect(displayButton("コード｜ビジュアル").getAttribute("aria-pressed")).toBe("true");
  fireEvent.change(compact, { target: { value: "visual" } });
  expect(screen.queryByRole("textbox", { name: "Markdown本文" })).toBeNull();
  fireEvent.change(compact, { target: { value: "code" } });
  expect(code().value).toBe("# 次の文書\n");
});
