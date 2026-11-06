import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { NewDocumentMenu } from "./NewDocumentMenu";
afterEach(cleanup);
it("キーボードで新規TSVを選んでメニューを閉じる", () => {
  const onNew = vi.fn();
  render(<NewDocumentMenu onNew={onNew} />);
  fireEvent.click(screen.getByRole("button", { name: "新規▼" }));
  expect(screen.getAllByRole("menuitem")).toHaveLength(7);
  fireEvent.keyDown(document.activeElement!, { key: "ArrowDown" });
  expect(document.activeElement?.textContent).toBe("*.txt");
  fireEvent.click(screen.getByRole("menuitem", { name: "*.tsv" }));
  expect(onNew).toHaveBeenCalledWith("tsv");
  expect(screen.queryByRole("menu")).toBeNull();
});
