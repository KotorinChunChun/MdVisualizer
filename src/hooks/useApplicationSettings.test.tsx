import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_MARKDOWN_STYLE_SETTINGS } from "../lib/markdownStyle";
import { DEFAULT_SYNTAX_HIGHLIGHT_SETTINGS } from "../lib/syntaxHighlight";
import { DEFAULT_EXTERNAL_APPS, DEFAULT_CLIPBOARD_IMAGE_SETTINGS, DEFAULT_EMBEDDED_PATH_STYLE, DEFAULT_IMAGE_A4_TARGET_WIDTH, DEFAULT_IMAGE_EQUAL_PADDING, DEFAULT_PRESENTATION_LINE_THRESHOLD } from "../types/settings";
import { useApplicationSettings } from "./useApplicationSettings";

const mocks = vi.hoisted(() => ({
  loadMarkdownStyle: vi.fn(),
  loadSettingsStatus: vi.fn(),
  openMarkdownStyle: vi.fn(),
  saveMarkdownStyle: vi.fn(),
  saveSettings: vi.fn(),
  updateExternalAppSettings: vi.fn(),
}));

vi.mock("../lib/commands", () => mocks);

describe("useApplicationSettings print migration", () => {
  const originalMatchMedia = window.matchMedia;

  beforeEach(() => {
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      value: (query: string) => ({ matches: false, media: query, onchange: null, addEventListener: vi.fn(), removeEventListener: vi.fn(), addListener: vi.fn(), removeListener: vi.fn(), dispatchEvent: vi.fn() }),
    });
    mocks.loadMarkdownStyle.mockResolvedValue({ css: "", path: "", revision: "" });
    mocks.saveSettings.mockResolvedValue({});
    mocks.loadSettingsStatus.mockResolvedValue({ settings: {
      theme: "system", zoom: 100, documentViewModes: {}, autoReload: "on", foldStates: {}, externalApps: DEFAULT_EXTERNAL_APPS,
      presentationLineThreshold: DEFAULT_PRESENTATION_LINE_THRESHOLD, imageA4TargetWidth: DEFAULT_IMAGE_A4_TARGET_WIDTH,
      imageEqualPadding: DEFAULT_IMAGE_EQUAL_PADDING, clipboardImage: DEFAULT_CLIPBOARD_IMAGE_SETTINGS,
      embeddedPathStyle: DEFAULT_EMBEDDED_PATH_STYLE, syntaxHighlight: DEFAULT_SYNTAX_HIGHLIGHT_SETTINGS,
      markdownStyle: DEFAULT_MARKDOWN_STYLE_SETTINGS,
      printStyle: { headingColor: "#1f2328", borderColor: "#d0d7de", backgroundColor: "#ffffff", fontFamily: "system", monochrome: false },
    }, recoveredFiles: [] });
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    Object.defineProperty(window, "matchMedia", { configurable: true, value: originalMatchMedia });
  });

  it("persists defaults for metadata fields when loading the legacy print object", async () => {
    const setToast = vi.fn();
    const { result } = renderHook(() => useApplicationSettings(setToast));
    await waitFor(() => expect(mocks.saveSettings).toHaveBeenCalledWith(expect.objectContaining({
      printStyle: expect.objectContaining({ foldMode: "all", showTitle: true, showFilename: true, showDate: true }),
    })));
    expect(result.current.printStyle).toMatchObject({ foldMode: "all", showTitle: true, showFilename: true, showDate: true });
  });

  it("コード折畳の行数設定を再読込する", async () => {
    mocks.loadSettingsStatus.mockResolvedValue({ settings: { codeBlockFoldMinLines: 24 }, recoveredFiles: [] });
    const setToast = vi.fn();
    const { result } = renderHook(() => useApplicationSettings(setToast));
    await waitFor(() => expect(result.current.codeBlockFoldMinLines).toBe(24));
  });

  it("ライトモードを読込・保存し、本文や表示設定を置換しない", async () => {
    mocks.loadSettingsStatus.mockResolvedValue({ settings: { liteMode: true, theme: "dark" }, recoveredFiles: [] });
    const setToast = vi.fn();
    const { result } = renderHook(() => useApplicationSettings(setToast));
    await waitFor(() => expect(result.current.liteMode).toBe(true));
    act(() => result.current.updateLiteMode(false));
    expect(result.current.liteMode).toBe(false);
    expect(result.current.theme).toBe("dark");
    expect(mocks.saveSettings).toHaveBeenCalledWith({ liteMode: false });
  });

  it("applies normalized print CSS variables without changing document view state", async () => {
    const setToast = vi.fn();
    const { result } = renderHook(() => useApplicationSettings(setToast));
    await act(async () => {});
    expect(document.documentElement.dataset.printMonochrome).toBe("false");
    expect(document.documentElement.style.getPropertyValue("--print-font-family")).toContain("system-ui");
    expect(result.current.documentViewModes).toEqual({});
  });

  it("関連付け起動では設定読込の前からライトモードを使い、切替を保存しない", async () => {
    const setToast = vi.fn();
    const { result } = renderHook(() => useApplicationSettings(setToast, true));
    expect(result.current.liteMode).toBe(true);
    await waitFor(() => expect(mocks.loadMarkdownStyle).toHaveBeenCalled());
    expect(result.current.liteMode).toBe(true);
    act(() => result.current.updateLiteMode(false));
    expect(result.current.liteMode).toBe(false);
    expect(mocks.saveSettings.mock.calls.every(([settings]) => !("liteMode" in settings))).toBe(true);
  });

  it("起動時の設定を初回描画から使い、関連付けウィンドウの切替と既定値を分ける", async () => {
    const initialSettings = { data: { settings: { liteMode: false, defaultMarkdownDisplay: "split", defaultInteractionMode: "edit" }, recoveredFiles: [] } };
    const setToast = vi.fn();
    const { result } = renderHook(() => useApplicationSettings(setToast, true, initialSettings));
    expect(result.current.liteMode).toBe(true);
    expect(result.current.startupPreferences).toEqual(initialSettings.data.settings);
    await waitFor(() => expect(mocks.loadMarkdownStyle).toHaveBeenCalled());
    expect(mocks.loadSettingsStatus).not.toHaveBeenCalled();
    act(() => { result.current.updateLiteMode(false); result.current.updateLiteMode(true); });
    expect(result.current.startupPreferences.liteMode).toBe(false);
    expect(mocks.saveSettings.mock.calls.every(([settings]) => !("liteMode" in settings))).toBe(true);
  });
});
