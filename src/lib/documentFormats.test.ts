import { describe, expect, it } from "vitest";
import { NEW_DOCUMENT_FORMATS } from "./documentFormats";
import { initialTabsState, tabsReducer } from "../state/tabsReducer";
import { isSupportedDocumentPath } from "./pathIdentity";

describe("形式別の新規文書", () => {
  it("新規候補を指定の7形式だけにする", () => {
    expect(NEW_DOCUMENT_FORMATS.map(format => format.extension)).toEqual(["md", "txt", "csv", "tsv", "svg", "drawio", "mmd"]);
  });
  it.each(NEW_DOCUMENT_FORMATS)("$extensionの下書きを元のタブを保って作る", format => {
    const first = tabsReducer(initialTabsState, { type: "NEW_MARKDOWN" });
    const state = tabsReducer(first, { type: "NEW_DOCUMENT", extension: format.extension });
    expect(state.tabs[0]).toEqual(first.tabs[0]);
    expect(state.tabs[1]).toMatchObject({ path: `無題-2.${format.extension}`, dirty: true, untitled: true, draft: format.content, document: { kind: format.kind } });
    expect(isSupportedDocumentPath(`C:\\試験\\FILE.${format.extension.toUpperCase()}`)).toBe(true);
  });
});
