import { describe, expect, it } from "vitest";
import { standaloneEditedContent } from "./standaloneDocument";
describe("形式別エディターの反映内容", () => {
  it.each(["\r\n", "\r", "\n"])("元の改行%sへ統一して本文を保持する", ending => {
    expect(standaloneEditedContent(`a${ending}b`, "変更\n003\n")).toBe(`変更${ending}003${ending}`);
  });
  it("改行を削除した編集結果に末尾改行を勝手に加えない", () => {
    expect(standaloneEditedContent("<svg>\r\n</svg>\r\n", "<svg/>")).toBe("<svg/>");
  });
});
