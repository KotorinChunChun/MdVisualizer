import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_EXTERNAL_APPS } from "../types/settings";
import { SettingsPanel } from "./SettingsPanel";

describe("SettingsPanel", () => {
  it("起動モード、Markdownの表示、操作モードを保存する", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<SettingsPanel apps={DEFAULT_EXTERNAL_APPS} presentationLineThreshold={10} onSave={onSave} />);
    fireEvent.change(screen.getByLabelText("通常起動時のモード"), { target: { value: "lite" } });
    fireEvent.change(screen.getByLabelText("Markdownの初期表示"), { target: { value: "split" } });
    fireEvent.change(screen.getByLabelText("起動時の操作モード"), { target: { value: "edit" } });
    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    await waitFor(() => expect(onSave.mock.calls[0]?.[10]).toEqual({ liteMode: true, defaultMarkdownDisplay: "split", defaultInteractionMode: "edit" }));
  });

  it("コード折畳の既定10行を変更して保存する", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<SettingsPanel apps={DEFAULT_EXTERNAL_APPS} presentationLineThreshold={10} onSave={onSave} />);
    const input = screen.getByLabelText("コードブロックを折りたたむ最小行数") as HTMLInputElement;
    expect(input.value).toBe("10");
    fireEvent.change(input, { target: { value: "25" } });
    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][9]).toBe(25);
  });
  afterEach(cleanup);

  it("edits placement and saves a normalized draft", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<SettingsPanel apps={DEFAULT_EXTERNAL_APPS} presentationLineThreshold={10} onSave={onSave} />);
    fireEvent.change(screen.getAllByLabelText("表示場所")[2], { target: { value: "primary" } });
    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0][2].placement).toBe("primary");
    expect(onSave.mock.calls[0][1]).toBe(10);
    expect(onSave.mock.calls[0][2]).toBe(3508);
    expect(onSave.mock.calls[0][3]).toBe(32);
    expect(onSave.mock.calls[0][4]).toMatchObject({ theme: "adaptive", customColors: false });
    expect(onSave.mock.calls[0][5]).toMatchObject({ headingColor: "#1f2328", monochrome: false });
    expect(onSave.mock.calls[0][6]).toMatchObject({ breakMode: "commonmark", useThemeColor: true, fontSize: 16, lineHeight: 1.65 });
    expect(onSave.mock.calls[0][7]).toEqual({ storage: "base64", pngLocation: "image", absoluteDirectory: "", fixedFilename: "test.png", externalFileDisplayName: false });
    expect(onSave.mock.calls[0][8]).toBe("fence-title");
  });

  it("外部ファイルパスの埋め込み表現を選択して保存する", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<SettingsPanel apps={DEFAULT_EXTERNAL_APPS} presentationLineThreshold={10} embeddedPathStyle="heading" onSave={onSave} />);

    const select = screen.getByLabelText("外部ファイルパスの埋め込み表現") as HTMLSelectElement;
    expect(select.value).toBe("heading");
    fireEvent.change(select, { target: { value: "fence-colon" } });
    fireEvent.click(screen.getByRole("button", { name: "保存" }));

    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][8]).toBe("fence-colon");
  });

  it("keeps required built-ins undeletable and validates a new document app", async () => {
    render(<SettingsPanel apps={DEFAULT_EXTERNAL_APPS} presentationLineThreshold={10} onSave={vi.fn()} />);
    expect((screen.getAllByRole("button", { name: "削除" })[0] as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "文書用アプリを追加" }));
    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    expect((await screen.findByRole("alert")).textContent).toContain("実行ファイル");
  });

  it("separates document and image apps, with the Paint direct action editable", () => {
    render(<SettingsPanel apps={DEFAULT_EXTERNAL_APPS} presentationLineThreshold={10} onSave={vi.fn()} />);
    expect(screen.getByRole("heading", { name: "文書用アプリ" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "画像用アプリ" })).toBeTruthy();
    const buttons = screen.getAllByRole("button", { name: "削除" }) as HTMLButtonElement[];
    expect(buttons[0].disabled).toBe(true);
    expect(buttons[1].disabled).toBe(false);
    expect(buttons[2].disabled).toBe(false);
    expect(buttons[3].disabled).toBe(false);
  });

  it("adds image apps to the image section and orders them independently", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<SettingsPanel apps={DEFAULT_EXTERNAL_APPS} presentationLineThreshold={10} onSave={onSave} />);
    fireEvent.click(screen.getByRole("button", { name: "画像用アプリを追加" }));
    const executableInputs = screen.getAllByLabelText("実行ファイル");
    fireEvent.change(executableInputs[executableInputs.length - 1], { target: { value: "image-tool.exe" } });
    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0].find((app: typeof DEFAULT_EXTERNAL_APPS[number]) => app.executable === "image-tool.exe")?.target).toBe("image");
  });

  it("edits image padding preferences and includes them when saving", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<SettingsPanel apps={DEFAULT_EXTERNAL_APPS} presentationLineThreshold={10} imageA4TargetWidth={4000} imageEqualPadding={24} onSave={onSave} />);
    fireEvent.change(screen.getByLabelText("A4横の想定横幅"), { target: { value: "4200" } });
    fireEvent.change(screen.getByLabelText("四辺の等間隔余白"), { target: { value: "40" } });
    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0].slice(2, 4)).toEqual([4200, 40]);
  });

  it("previews and saves a syntax highlighting preset with custom base colors", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<SettingsPanel apps={DEFAULT_EXTERNAL_APPS} presentationLineThreshold={10} onSave={onSave} />);
    fireEvent.change(screen.getByLabelText("シンタックス配色"), { target: { value: "monokai" } });
    fireEvent.click(screen.getByLabelText("コード基本色を上書き"));
    fireEvent.change(screen.getByLabelText("コード背景色"), { target: { value: "#101010" } });
    fireEvent.change(screen.getByLabelText("コード本文色"), { target: { value: "#f0f0f0" } });
    expect(screen.getByLabelText("シンタックス配色プレビュー").getAttribute("data-syntax-theme")).toBe("monokai");
    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][4]).toEqual({ theme: "monokai", customColors: true, background: "#101010", foreground: "#f0f0f0" });
  });

  it("previews and saves typed print colors, font, and monochrome mode", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<SettingsPanel apps={DEFAULT_EXTERNAL_APPS} presentationLineThreshold={10} onSave={onSave} />);
    fireEvent.change(screen.getByLabelText("印刷見出し色"), { target: { value: "#123456" } });
    fireEvent.change(screen.getByLabelText("印刷罫線色"), { target: { value: "#654321" } });
    fireEvent.change(screen.getByLabelText("印刷背景色"), { target: { value: "#eeeeee" } });
    fireEvent.change(screen.getByLabelText("印刷フォント"), { target: { value: "serif" } });
    fireEvent.click(screen.getByLabelText("白黒印刷"));
    expect(screen.getByLabelText("印刷スタイルプレビュー").getAttribute("style")).toContain("rgb(255, 255, 255)");
    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][5]).toMatchObject({ headingColor: "#123456", borderColor: "#654321", backgroundColor: "#eeeeee", fontFamily: "serif", monochrome: true, foldMode: "all", showTitle: true, showFilename: true, showDate: true });
  });

  it("saves the selected fold mode and metadata visibility flags", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<SettingsPanel apps={DEFAULT_EXTERNAL_APPS} presentationLineThreshold={10} onSave={onSave} />);
    fireEvent.change(screen.getByLabelText("印刷時の折りたたみ"), { target: { value: "current" } });
    fireEvent.click(screen.getByLabelText("文書タイトル"));
    fireEvent.click(screen.getByLabelText("印刷日時"));
    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][5]).toMatchObject({ foldMode: "current", showTitle: false, showFilename: true, showDate: false });
  });

  it("previews and saves Markdown layout settings with a generated CSS file", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    const onOpenMarkdownStyle = vi.fn().mockResolvedValue(undefined);
    const onReloadMarkdownStyle = vi.fn().mockResolvedValue(undefined);
    render(<SettingsPanel
      apps={DEFAULT_EXTERNAL_APPS}
      presentationLineThreshold={10}
      markdownStylePath="C:\\AppData\\markdown-style.css"
      onOpenMarkdownStyle={onOpenMarkdownStyle}
      onReloadMarkdownStyle={onReloadMarkdownStyle}
      onSave={onSave}
    />);
    fireEvent.change(screen.getByLabelText("Markdown改行モード"), { target: { value: "soft-break" } });
    fireEvent.click(screen.getByLabelText("Markdownテーマ文字色"));
    fireEvent.change(screen.getByLabelText("Markdown文字色"), { target: { value: "#123456" } });
    fireEvent.change(screen.getByLabelText("Markdown文字サイズ"), { target: { value: "19" } });
    fireEvent.change(screen.getByLabelText("Markdownフォント"), { target: { value: "serif" } });
    fireEvent.change(screen.getByLabelText("Markdown行間"), { target: { value: "1.8" } });
    expect((screen.getByLabelText("Markdown CSS内容") as HTMLTextAreaElement).value).toContain("white-space: pre-line");
    expect(screen.getByText(/markdown-style\.css/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "CSSファイルを開く" }));
    fireEvent.click(screen.getByRole("button", { name: "外部変更を再読込" }));
    await waitFor(() => expect(onOpenMarkdownStyle).toHaveBeenCalled());
    await waitFor(() => expect(onReloadMarkdownStyle).toHaveBeenCalled());
    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][6]).toEqual({ breakMode: "soft-break", useThemeColor: false, color: "#123456", fontSize: 19, fontFamily: "serif", lineHeight: 1.8 });
  });

  it("does not ask users for SharePoint application registration values", () => {
    render(<SettingsPanel apps={DEFAULT_EXTERNAL_APPS} presentationLineThreshold={10} onSave={vi.fn()} />);
    expect(screen.queryByLabelText("SharePointクライアントID")).toBeNull();
    expect(screen.queryByLabelText("SharePointテナント")).toBeNull();
  });

  it("configures PNG paste destinations and validates an absolute folder", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<SettingsPanel apps={DEFAULT_EXTERNAL_APPS} presentationLineThreshold={10} onSave={onSave} />);
    fireEvent.change(screen.getByLabelText("貼り付け画像の保存形式"), { target: { value: "png" } });
    fireEvent.change(screen.getByLabelText("貼り付け画像のPNG保存先"), { target: { value: "absolute" } });
    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    expect((await screen.findByRole("alert")).textContent).toContain("絶対パス");

    fireEvent.change(screen.getByLabelText("貼り付け画像の絶対保存フォルダー"), { target: { value: "C:\\Markdown Images" } });
    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][7]).toEqual({ storage: "png", pngLocation: "absolute", absoluteDirectory: "C:\\Markdown Images", fixedFilename: "test.png", externalFileDisplayName: false });
  });

  it("configures a fixed PNG filename for overwrite", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<SettingsPanel apps={DEFAULT_EXTERNAL_APPS} presentationLineThreshold={10} onSave={onSave} />);
    fireEvent.change(screen.getByLabelText("貼り付け画像の保存形式"), { target: { value: "png" } });
    fireEvent.change(screen.getByLabelText("貼り付け画像のPNG保存先"), { target: { value: "fixed" } });
    fireEvent.change(screen.getByLabelText("貼り付け画像の固定ファイル名"), { target: { value: "test" } });
    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][7]).toEqual({ storage: "png", pngLocation: "fixed", absoluteDirectory: "", fixedFilename: "test", externalFileDisplayName: false });
  });

  it("allows external drop names without changing the clipboard image alt default", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<SettingsPanel apps={DEFAULT_EXTERNAL_APPS} presentationLineThreshold={10} onSave={onSave} />);
    fireEvent.click(screen.getByLabelText("外部ファイルの名前を表示"));
    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][7]).toMatchObject({ storage: "base64", externalFileDisplayName: true });
  });
});

it("設定の保存ツールチップとCtrl+Sの動作を一致させる", async () => {
  const onSave=vi.fn().mockResolvedValue(undefined);
  render(<SettingsPanel apps={DEFAULT_EXTERNAL_APPS} presentationLineThreshold={10} onSave={onSave} />);
  expect(screen.getByRole("button",{name:"保存"}).title).toBe("設定を保存（Ctrl+S）");
  fireEvent.keyDown(window,{key:"s",ctrlKey:true});
  await waitFor(()=>expect(onSave).toHaveBeenCalledTimes(1));
  cleanup();
});
