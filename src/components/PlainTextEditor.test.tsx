import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { PlainTextEditor } from "./PlainTextEditor";
afterEach(cleanup);
it("textarea内部のLFを元のCRLFへ戻して保存後の未保存判定を保つ", () => {
  const change = vi.fn();
  render(<PlainTextEditor value={"a\r\nb"} onChange={change} />);
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "a\nbc" } });
  expect(change).toHaveBeenCalledWith("a\r\nbc");
});
it("Markdownとして解釈せず、変更と検索を扱う", () => {
  const change = vi.fn();
  render(<PlainTextEditor value="# 見出し\n日本語003" onChange={change} />);
  const editor = screen.getByRole("textbox") as HTMLTextAreaElement;
  expect(screen.queryByRole("heading")).toBeNull();
  fireEvent.change(editor, { target: { value: "# 変更" } });
  expect(change).toHaveBeenCalledWith("# 変更");
  fireEvent.keyDown(editor, { ctrlKey: true, key: "f" });
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "003" } });
  fireEvent.click(screen.getByRole("button", { name: "次を検索" }));
  expect(editor.value.slice(editor.selectionStart, editor.selectionEnd)).toBe("003");
});
