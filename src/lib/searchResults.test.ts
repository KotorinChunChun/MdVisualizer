import { describe, expect, it } from "vitest";
import { findSearchResults, replaceSearchMatches } from "./searchResults";

describe("findSearchResults", () => {
  it("includes source line, context, and heading path", () => {
    const result = findSearchResults("# Root\nintro\n## Child\nfind me\nafter", "find", { contextLines: 1 });
    expect(result.results[0]).toMatchObject({ line: 4, column: 1, headingPath: ["Root", "Child"], before: ["## Child"], after: ["after"] });
  });
  it("caps output and reports invalid expressions", () => {
    expect(findSearchResults("a\na\na", "a", { limit: 2 }).truncated).toBe(true);
    expect(findSearchResults("a", "(", { regex: true }).error).toMatch(/正規表現エラー/);
  });
  it("handles empty, 500, and 501 result boundaries", () => {
    expect(findSearchResults("a", "").results).toHaveLength(0);
    const content = Array.from({ length: 501 }, () => "needle").join("\n");
    const result = findSearchResults(content, "needle");
    expect(result.results).toHaveLength(500);
    expect(result.truncated).toBe(true);
  });
});

describe("replaceSearchMatches", () => {
  it("replaces only the selected occurrence and treats replacement text literally", () => {
    const content = "a+b A+B\r\na+b";
    const target = findSearchResults(content, "a+b").results[1];
    expect(replaceSearchMatches(content, "a+b", "$&", {}, target)).toEqual({ content: "a+b $&\r\na+b", count: 1 });
    expect(replaceSearchMatches(content, "a+b", "x", { caseSensitive: true }, target)).toEqual({ content, count: 0 });
  });

  it("deletes all matches beyond the panel limit and preserves mixed line endings", () => {
    const content = "A1\r\na2\ra3\n" + "a4\n".repeat(500);
    expect(replaceSearchMatches(content, "^a\\d$", "", { regex: true })).toEqual({ content: "\r\n\r\n" + "\n".repeat(500), count: 503 });
  });

  it.each(["(", "(?=a)", "a\\nb", ""])("does not mutate the source for invalid or unsupported matches: %s", (query) => {
    const content = "a\nb";
    expect(replaceSearchMatches(content, query, "new", { regex: true })).toEqual({ content, count: 0 });
  });
});
