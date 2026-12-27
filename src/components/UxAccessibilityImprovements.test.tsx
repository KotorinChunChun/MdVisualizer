import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const cropMocks = vi.hoisted(() => ({
  cropImage: vi.fn(),
}));
vi.mock("../lib/commands", async () => {
  const actual = await vi.importActual<typeof import("../lib/commands")>("../lib/commands");
  return { ...actual, cropImage: cropMocks.cropImage };
});

import { CodexConversationHistory } from "../features/codex/CodexConversationHistory";
import { formatProductVersion, WindowTitle } from "../lib/windowTitle";
import { initialTabsState, tabsReducer } from "../state/tabsReducer";
import { CropOverlay } from "./CropOverlay";
import { DocumentSidePanel } from "./DocumentSidePanel";
import { SettingsPanel } from "./SettingsPanel";
import { TableEditorDialog } from "./TableEditorDialog";
import { Toast } from "./Toast";

function mockMatchMedia(narrowMatches: boolean) {
  const original = window.matchMedia;
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: query.includes("859px") ? narrowMatches : !narrowMatches,
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
  return () => {
    window.matchMedia = original;
  };
}

describe("UX and Accessibility Improvements", () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.clearAllMocks();
  });

  it("does not trap focus or expose modal dialog role on desktop docked DocumentSidePanel, and traps only in narrow overlay", () => {
    const restoreDesktop = mockMatchMedia(false);
    const onClose = vi.fn();
    const { unmount } = render(
      <div>
        <textarea aria-label="本文エディター" />
        <DocumentSidePanel
          activeTab="toc"
          onTabChange={vi.fn()}
          onClose={onClose}
          toc={<div>見出し一覧</div>}
          search={<div>検索</div>}
          images={<div>画像一覧</div>}
        />
      </div>,
    );
    expect(screen.queryByRole("dialog")).toBeNull();
    const editor = screen.getByLabelText("本文エディター");
    editor.focus();
    fireEvent.focusIn(editor);
    expect(document.activeElement).toBe(editor);
    unmount();
    restoreDesktop();

    const restoreNarrow = mockMatchMedia(true);
    render(
      <DocumentSidePanel
        activeTab="toc"
        onTabChange={vi.fn()}
        onClose={onClose}
        toc={<div>見出し一覧</div>}
        search={<div>検索</div>}
        images={<div>画像一覧</div>}
      />,
    );
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveAttribute("aria-modal", "true");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
    restoreNarrow();
  });

  it("guards TableEditorDialog against IME composition Enter, prompts before dirty Escape, and stacks delete confirmation Escape", () => {
    const onCancel = vi.fn();
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(false);
    render(
      <TableEditorDialog
        initialHeaders={["項目", "値"]}
        initialRows={[["A", "10"], ["B", "20"]]}
        onCancel={onCancel}
        onSave={vi.fn()}
      />,
    );

    const firstCell = screen.getByDisplayValue("A");
    firstCell.focus();
    fireEvent.keyDown(firstCell, { key: "Enter", isComposing: true, keyCode: 229 });
    expect(document.activeElement).toBe(firstCell);

    fireEvent.change(firstCell, { target: { value: "更新済み" } });
    fireEvent.keyDown(window, { key: "Escape" });
    expect(confirmSpy).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();

    // Open non-empty row deletion confirmation; Escape must close only the confirmation dialog
    fireEvent.contextMenu(firstCell);
    fireEvent.click(screen.getByRole("menuitem", { name: "行を削除" }));
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(onCancel).not.toHaveBeenCalled();
  });

  it("prevents empty retention days blur in CodexConversationHistory from wiping history as 0 days", async () => {
    const onRetentionChange = vi.fn();
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(false);
    render(
      <CodexConversationHistory
        sessions={[]}
        selectedId={null}
        retentionDays={30}
        onSelect={vi.fn()}
        onClose={vi.fn()}
        onRetentionChange={onRetentionChange}
      />,
    );

    const input = screen.getByLabelText("会話履歴の保持日数") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "" } });
    fireEvent.blur(input);
    expect(onRetentionChange).not.toHaveBeenCalled();
    expect(input.value).toBe("30");

    fireEvent.change(input, { target: { value: "0" } });
    fireEvent.blur(input);
    expect(confirmSpy).toHaveBeenCalledTimes(1);
    expect(onRetentionChange).not.toHaveBeenCalled();
    await waitFor(() => expect(input.value).toBe("30"));
  });

  it("does not overwrite image when pressing Enter inside CropOverlay padding input", () => {
    render(
      <CropOverlay
        target={{ fullPath: "C:/docs/sample.png", filename: "sample.png", rawSrc: "asset://localhost/sample.png" }}
        onApply={vi.fn()}
        onCancel={vi.fn()}
        onError={vi.fn()}
      />,
    );

    const topPadding = screen.getByLabelText("上の余白");
    topPadding.focus();
    fireEvent.keyDown(topPadding, { key: "Enter", bubbles: true });
    expect(cropMocks.cropImage).not.toHaveBeenCalled();
  });

  it("exposes accessible Toast live region roles and pauses auto-dismiss while hovered", () => {
    vi.useFakeTimers();
    const onClose = vi.fn();
    const { rerender } = render(
      <Toast
        toast={{ id: "t1", message: "保存しました", type: "success" }}
        onRestore={vi.fn()}
        onClose={onClose}
      />,
    );

    const status = screen.getByRole("status");
    expect(status).toHaveAttribute("aria-live", "polite");
    expect(screen.getByRole("button", { name: "通知を閉じる" })).toBeInTheDocument();

    fireEvent.mouseEnter(status);
    act(() => {
      vi.advanceTimersByTime(10000);
    });
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.mouseLeave(status);
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(onClose).toHaveBeenCalledTimes(1);

    rerender(
      <Toast
        toast={{ id: "t2", message: "読み込みに失敗しました", type: "error" }}
        onRestore={vi.fn()}
        onClose={onClose}
      />,
    );
    expect(screen.getByRole("alert")).toHaveAttribute("aria-live", "assertive");
  });

  it("reports SettingsPanel dirty state, scopes Ctrl+S to active Settings tab, and formats WindowTitle product version", () => {
    const onDirtyChange = vi.fn();
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(
      <SettingsPanel
        active={false}
        onDirtyChange={onDirtyChange}
        apps={[]}
        presentationLineThreshold={12}
        onSave={onSave}
      />,
    );

    expect(onDirtyChange).toHaveBeenLastCalledWith(false);
    fireEvent.change(screen.getByLabelText("プレゼン統合行数"), { target: { value: "20" } });
    expect(onDirtyChange).toHaveBeenLastCalledWith(true);

    // Inactive SettingsPanel must not intercept Ctrl+S from an active document tab
    fireEvent.keyDown(window, { key: "s", ctrlKey: true });
    expect(onSave).not.toHaveBeenCalled();

    let tabs = tabsReducer(initialTabsState, { type: "OPEN_SETTINGS" });
    tabs = tabsReducer(tabs, { type: "SETTINGS_DIRTY", dirty: true });
    expect(tabs.tabs[0]?.dirty).toBe(true);

    expect(formatProductVersion("0.0.19+beta.2")).toBe("0.0.19.2");
    expect(WindowTitle.create("sample.md")).toMatch(/^sample\.md - MdVisualizer - ver \d+\.\d+\.\d+(?:\.\d+)?$/);
  });
});
