import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SearchBar } from "./SearchBar";

afterEach(cleanup);

function searchState(query: string, resultCount: number) {
  return { ready: true, query, setQuery: vi.fn(), regex: false, setRegex: vi.fn(), caseSensitive: false, setCaseSensitive: vi.fn(), resultCount, activeIndex: resultCount ? 0 : -1, setActiveIndex: vi.fn(), next: vi.fn(), previous: vi.fn(), error: null, results: [], truncated: false, contextLines: 2, setContextLines: vi.fn(), clear: vi.fn() };
}

describe("SearchBar", () => {
  it("moves to the next result with Enter and the previous result with Shift+Enter", () => {
    const search = searchState("needle", 2);
    render(<SearchBar search={search} inputRef={{ current: null }} onClose={vi.fn()} />);
    const input = screen.getByRole("textbox", { name: "検索キーワードを入力" });

    fireEvent.keyDown(input, { key: "Enter" });
    fireEvent.keyDown(input, { key: "Enter", shiftKey: true });

    expect(search.next).toHaveBeenCalledOnce();
    expect(search.previous).toHaveBeenCalledOnce();
  });

  it("closes through its close button without requiring a search term", () => {
    const onClose = vi.fn();
    const search = searchState("", 0);
    render(<SearchBar search={search} inputRef={{ current: null }} onClose={onClose} />);

    fireEvent.click(screen.getByRole("button", { name: "検索を閉じる" }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("supports empty replacement by keyboard and blocks actions while the query is pending", () => {
    const search = searchState("needle", 2);
    const apply = vi.fn(() => 2);
    const onToggle = vi.fn();
    const panel = (ready: boolean, open: boolean) => <SearchBar search={{ ...search, ready }} inputRef={{ current: null }} onClose={vi.fn()} embedded replace={{ open, enabled: true, onToggle, apply }} />;
    const { rerender } = render(panel(false, false));
    fireEvent.click(screen.getByRole("button", { name: "置換 ▾" }));
    expect(onToggle).toHaveBeenCalledOnce();
    rerender(panel(false, true));
    const input = screen.getByRole("textbox", { name: "置換後のテキスト" });
    fireEvent.keyDown(input, { key: "Enter" });
    fireEvent.click(screen.getByRole("button", { name: "すべて置換" }));
    expect(apply).not.toHaveBeenCalled();
    rerender(panel(true, true));
    fireEvent.keyDown(input, { key: "Enter" });
    fireEvent.change(input, { target: { value: "new" } });
    fireEvent.click(screen.getByRole("button", { name: "すべて置換" }));
    expect(apply.mock.calls).toEqual([["", false], ["new", true]]);
    expect(screen.getByRole("status").textContent).toBe("2件を置換しました");
  });
});
