import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { MarkdownLoadResult } from "../types/app";

vi.mock("./MermaidBlock", () => ({
  MermaidBlock: ({ source, mode, diagramCount, headingTitle, editable, onSourceChange, showViewControls }: { source: string; mode: string; diagramCount: number; headingTitle?: string; editable?: boolean; onSourceChange?: (source: string) => void; showViewControls?: boolean }) => (
    <button type="button" data-testid="mermaid-preview" data-mode={mode} data-count={diagramCount} data-title={headingTitle} data-editable={String(editable)} data-view-controls={String(showViewControls)} onClick={() => onSourceChange?.("flowchart LR\nA --> C")}>{source}</button>
  ),
}));

vi.mock("./DrawioBlock", () => ({
  DrawioBlock: ({ source, headingTitle, onSave, showViewControls }: { source: string; headingTitle?: string; onSave?: (source: string) => void; showViewControls?: boolean }) => (
    <button type="button" data-testid="drawio-preview" data-title={headingTitle} data-view-controls={String(showViewControls)} onClick={() => onSave?.("<mxfile><diagram name=\"saved\"/></mxfile>")}>{source}</button>
  ),
}));

import { StandaloneDocumentPreview } from "./StandaloneDocumentPreview";

function document(kind: MarkdownLoadResult["kind"], path: string, content: string): MarkdownLoadResult {
  return {
    path,
    kind,
    content,
    base_dir: "C:\\docs",
    image_paths: [],
    encoding: "UTF-8",
    size_bytes: content.length,
    modified_at: "2026-08-09 12:00",
    revision: "revision-1",
  };
}

describe("StandaloneDocumentPreview", () => {
  afterEach(cleanup);

  it("routes Mermaid source through the existing renderer and its draft callback", async () => {
    const onTextChange = vi.fn();
    render(<StandaloneDocumentPreview
      document={document("mermaid", "C:\\docs\\flow.mmd", "flowchart LR\nA --> B")}
      imageVersions={{}}
      theme="nord"
      windowId="main"
      tabId="tab-2"
      onTextChange={onTextChange}
    />);

    expect((await screen.findByTestId("mermaid-preview")).textContent).toContain("A --> B");
    expect(screen.getByTestId("mermaid-preview").getAttribute("data-mode")).toBe("on");
    expect(screen.getByTestId("mermaid-preview").getAttribute("data-count")).toBe("1");
    expect(screen.getByTestId("mermaid-preview").dataset.title).toBe("flow.mmd");
    expect(screen.getByTestId("mermaid-preview").dataset.editable).toBe("true");
    expect(screen.getByTestId("mermaid-preview").dataset.viewControls).toBe("false");
    expect(screen.queryByRole("group", { name: "ファイルの表示" })).toBeNull();
    screen.getByTestId("mermaid-preview").click();
    expect(onTextChange).toHaveBeenCalledWith("flowchart LR\nA --> C");
  });

  it("routes a draw.io file through the existing draw.io renderer and save callback", async () => {
    const onDrawioSave = vi.fn();
    render(<StandaloneDocumentPreview
      document={document("drawio", "C:\\docs\\system.drawio", "<mxfile><diagram/></mxfile>")}
      imageVersions={{}}
      theme="dark"
      windowId="main"
      tabId="tab-3"
      onDrawioSave={onDrawioSave}
    />);

    (await screen.findByTestId("drawio-preview")).click();
    expect((await screen.findByTestId("drawio-preview")).textContent).toContain("mxfile");
    expect(screen.getByTestId("drawio-preview").dataset.title).toBe("system.drawio");
    expect(screen.getByTestId("drawio-preview").dataset.viewControls).toBe("false");
    expect(onDrawioSave).toHaveBeenCalledWith("<mxfile><diagram name=\"saved\"/></mxfile>");
  });
});
