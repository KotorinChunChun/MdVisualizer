import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { NewDocumentMenu } from "./NewDocumentMenu";

afterEach(cleanup);

it("キーボードで新規TSVを選んでメニューを閉じる", () => {
  const onNew = vi.fn();
  render(<NewDocumentMenu onNew={onNew} onNewPng={vi.fn()} />);
  fireEvent.click(screen.getByRole("button", { name: "新規▼" }));
  expect(screen.getAllByRole("menuitem")).toHaveLength(8);
  fireEvent.keyDown(document.activeElement!, { key: "ArrowDown" });
  expect(document.activeElement?.textContent).toBe("*.txt");
  fireEvent.click(screen.getByRole("menuitem", { name: "*.tsv" }));
  expect(onNew).toHaveBeenCalledWith("tsv");
  expect(screen.queryByRole("menu")).toBeNull();
});

it("PNGをテキスト文書の下書き作成と区別して開く", () => {
  const onNew = vi.fn();
  const onNewPng = vi.fn();
  render(<NewDocumentMenu onNew={onNew} onNewPng={onNewPng} />);
  const trigger = screen.getByRole("button", { name: "新規▼" });
  fireEvent.click(trigger);
  fireEvent.keyDown(screen.getByRole("menu"), { key: "End" });
  const pngItem = screen.getByRole("menuitem", { name: "*.png" });
  expect(document.activeElement).toBe(pngItem);
  fireEvent.click(pngItem);
  expect(onNewPng).toHaveBeenCalledOnce();
  expect(onNew).not.toHaveBeenCalled();
  expect(screen.queryByRole("menu")).toBeNull();
});
