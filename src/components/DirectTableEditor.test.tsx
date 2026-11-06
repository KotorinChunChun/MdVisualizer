import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { DirectTableEditor } from "./DirectTableEditor";
afterEach(cleanup);
it("先頭行・空行・先頭ゼロを保持し、開くだけで下書きを変更しない", () => {
  const change = vi.fn();
  render(<DirectTableEditor language="csv" source={'名前,ID\r\n"日本,語",003\r\n\r\n'} onChange={change} />);
  expect(change).not.toHaveBeenCalled();
  expect((screen.getByLabelText("行 2 列 2") as HTMLInputElement).value).toBe("003");
  fireEvent.change(screen.getByLabelText("行 1 列 1"), { target: { value: "名称" } });
  expect(change).toHaveBeenLastCalledWith('名称,ID\r\n"日本,語",003\r\n\r\n');
});
it("TSVの複数セルを貼り付けて行列を拡張できる", () => {
  const change = vi.fn();
  render(<DirectTableEditor language="tsv" source={"a\tb\n1\t2"} onChange={change} />);
  fireEvent.paste(screen.getByLabelText("行 2 列 2"), { clipboardData: { getData: () => "003\t日本語\n004\t追加" } });
  expect(change).toHaveBeenLastCalledWith("a\tb\n1\t003\t日本語\n\t004\t追加");
});
it("大きい表のDOMを200行に制限し、検索は全行を対象にする", () => {
  render(<DirectTableEditor language="csv" source={Array.from({ length: 500 }, (_, i) => `row-${i}`).join("\n")} />);
  expect(screen.getAllByRole("textbox")).toHaveLength(200);
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "row-499" } });
  expect(screen.getAllByRole("textbox")).toHaveLength(1);
  expect((screen.getByLabelText("行 500 列 1") as HTMLInputElement).value).toBe("row-499");
});
