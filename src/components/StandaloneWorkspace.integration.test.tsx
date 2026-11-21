// 配線試験では共有表UIの初回transformを試験開始前に完了させる。
import "./StandaloneTableView";
import "./DrawioBlock";
import "./MermaidBlock";
import "./SvgSourceEditor";
import { useState } from "react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BrowserCapabilitiesContext, desktopBrowserCapabilities } from "./BrowserCapabilities";
import { StandaloneDocumentPreview } from "./StandaloneDocumentPreview";
import { WorkspaceViewControls } from "./WorkspaceViewControls";
import { standaloneEditedContent } from "../lib/standaloneDocument";
import type { MarkdownLoadResult } from "../types/app";
import { DRAWIO_ORIGIN } from "../lib/drawio";

vi.mock("../lib/mermaidService", () => ({
  mermaidInputError: () => null, mermaidRenderId: () => "standalone-test",
  renderMermaid: vi.fn().mockResolvedValue('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 50"><text>図</text></svg>'),
}));

function Workspace({ kind, source }: { kind: MarkdownLoadResult["kind"]; source: string }) {
  const [draft, setDraft] = useState(source);
  const [mode, setMode] = useState<"edit" | "preview" | "split">("preview");
  return <BrowserCapabilitiesContext.Provider value={{ ...desktopBrowserCapabilities, canUseCodexActions: false }}>
    <WorkspaceViewControls code={mode !== "preview"} preview={mode === "edit" ? "off" : "preview"} direction="auto"
      onDirectionChange={() => {}} onChange={(code, preview) => setMode(preview === "off" ? "edit" : code ? "split" : "preview")} />
    <StandaloneDocumentPreview document={{ path: `C:/tests/test.${kind}`, kind, content: draft, base_dir: "C:/tests", image_paths: [], encoding: "UTF-8", modified_at: "", size_bytes: source.length, revision: "r1" }}
      imageVersions={{}} theme="light" windowId="test" tabId="test-tab" mode={mode}
      onTextChange={text => setDraft(standaloneEditedContent(source, text))}
      onDrawioSave={text => { setDraft(standaloneEditedContent(source, text)); return true; }} />
    <output data-testid="draft">{draft}</output>
  </BrowserCapabilitiesContext.Provider>;
}
afterEach(cleanup);

describe("単独ファイルと既存エディターの接続", () => {
  it.each(["csv", "tsv"] as const)("%sのソース・既存表UIを往復して改行と先頭ゼロを保持する", async kind => {
    const delimiter = kind === "csv" ? "," : "\t";
    const source = `名前${delimiter}ID\r\n日本語${delimiter}003\r\n`;
    render(<Workspace kind={kind} source={source} />);
    expect(await screen.findByRole("region", { name: `${kind.toUpperCase()}表` })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "コード" }));
    const editor = await screen.findByLabelText("ファイルのテキスト");
    fireEvent.change(editor, { target: { value: `名前${delimiter}ID\n変更${delimiter}003\n` } });
    fireEvent.click(screen.getByRole("button", { name: "ビジュアル" }));
    expect(await screen.findByText("変更", { selector: "td" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "表を編集" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("button", { name: "列 1の右に挿入" })).toBeTruthy();
    fireEvent.change(within(dialog).getByLabelText("行 1 列 1"), { target: { value: "表編集" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "反映" }));
    await waitFor(() => expect(screen.getByTestId("draft").textContent).toBe(`名前${delimiter}ID\r\n表編集${delimiter}003\r\n`));
    fireEvent.click(screen.getByRole("button", { name: "コード｜ビジュアル" }));
    expect(await screen.findByLabelText("ファイルのテキスト")).toBeTruthy();
    expect(screen.getByText("表編集", { selector: "td" })).toBeTruthy();
  });

  it("空のSVGにも既存SVGエディターを開き、安全なSVGを下書きへ反映する", async () => {
    render(<Workspace kind="svg" source={'<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480"/>\r\n'} />);
    fireEvent.click(await screen.findByRole("button", { name: "編集" }));
    const dialog = await screen.findByRole("dialog", { name: "SVG編集: test.svg" });
    fireEvent.change(within(dialog).getByLabelText("SVG XML"), { target: { value: '<svg xmlns="http://www.w3.org/2000/svg"><script>bad()</script><circle cx="20" cy="20" r="10"/></svg>' } });
    fireEvent.click(within(dialog).getByRole("button", { name: "反映" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByTestId("draft").textContent).toContain("circle");
    expect(screen.getByTestId("draft").textContent).not.toContain("script");
  });

  it("SVGの反映拒否を表示し、編集中のソースを消さない", async () => {
    render(<StandaloneDocumentPreview document={{ path: "empty.svg", kind: "svg", content: "<svg/>", base_dir: "", image_paths: [], encoding: "UTF-8", modified_at: "", size_bytes: 0, revision: "" }} imageVersions={{}} theme="light" windowId="test" tabId="svg" onTextChange={() => false} />);
    fireEvent.click(await screen.findByRole("button", { name: "編集" }));
    const textarea = await screen.findByLabelText("SVG XML");
    fireEvent.change(textarea, { target: { value: '<svg><circle r="10"/></svg>' } });
    fireEvent.click(screen.getByRole("button", { name: "反映" }));
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect((textarea as HTMLTextAreaElement).value).toContain("circle");
  });

  it("不正なCSVでもテキストへ戻って修正できる", async () => {
    render(<Workspace kind="csv" source={'name\n"unclosed'} />);
    expect(await screen.findByRole("alert")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "コード" }));
    fireEvent.change(await screen.findByLabelText("ファイルのテキスト"), { target: { value: "name\nfixed" } });
    fireEvent.click(screen.getByRole("button", { name: "ビジュアル" }));
    expect(await screen.findByText("fixed", { selector: "td" })).toBeTruthy();
  });

  it("draw.ioの編集結果を同じ下書きへ反映し、ソース表示でも確認できる", async () => {
    render(<Workspace kind="drawio" source="<mxfile><diagram/></mxfile>" />);
    fireEvent.click(await screen.findByRole("button", { name: "編集" }));
    const iframe = await screen.findByTitle("draw.io editor") as HTMLIFrameElement;
    fireEvent(window, new MessageEvent("message", { origin: DRAWIO_ORIGIN, source: iframe.contentWindow, data: { event: "save", xml: '<mxfile><diagram><mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/><mxCell id="changed" vertex="1" parent="1"><mxGeometry x="10" y="10" width="50" height="30" as="geometry"/></mxCell></root></mxGraphModel></diagram></mxfile>', exit: true } }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    fireEvent.click(screen.getByRole("button", { name: "コード" }));
    expect((await screen.findByLabelText("ファイルのテキスト") as HTMLTextAreaElement).value).toContain('id="changed"');
  });

  it("Mermaidの既存GUI編集を開き、取消時にソースを保持する", async () => {
    const source = "flowchart LR\nA --> B";
    render(<Workspace kind="mermaid" source={source} />);
    fireEvent.click(await screen.findByRole("button", { name: "Mermaid GUI編集" }));
    const dialog = await screen.findByRole("dialog", { name: "Mermaid GUI編集" });
    expect(within(dialog).getByTitle("Mermaid GUI編集")).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "キャンセル" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByTestId("draft").textContent).toBe(source);
  });
});
