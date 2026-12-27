import { describe, expect, it } from "vitest";
import { sanitizeSvgXml } from "./svgSafety";

describe("SVG safety", () => {
  it("removes executable elements, event handlers, styles, and external references", () => {
    const result = sanitizeSvgXml('<svg xmlns="http://www.w3.org/2000/svg" onload="bad()"><script>bad()</script><style>path{fill:red}</style><image href="https://evil.test/a.png"/><path onclick="bad()" style="fill:url(https://evil.test/a)" d="M0 0"/></svg>');
    expect(result).not.toMatch(/script|onload|onclick|https:|<style/i);
    expect(result).toContain('d="M0 0"');
  });

  it("keeps local fragment references and rejects malformed XML", () => {
    expect(sanitizeSvgXml('<svg xmlns="http://www.w3.org/2000/svg"><use href="#shape"/></svg>')).toContain('href="#shape"');
    expect(() => sanitizeSvgXml("<svg><path></svg>")).toThrow("有効なSVG");
  });

  it("blocks XML/HTML5 case-differential tags, SMIL animations, custom href prefixes, and DTD entities", () => {
    const attack = [
      '<svg xmlns="http://www.w3.org/2000/svg" xmlns:x="http://www.w3.org/1999/xlink">',
      '<SCRIPT>alert(1)</SCRIPT>',
      '<FOREIGNOBJECT width="100" height="100"><IFRAME srcdoc="&lt;script&gt;alert(1)&lt;/script&gt;"/></FOREIGNOBJECT>',
      '<animate attributeName="href" values="#;javascript:alert(1)"/>',
      '<set attributeName="onload" to="alert(1)"/>',
      '<a href="data:image/svg+xml,&lt;svg onload=alert(1)/&gt;"><rect width="10" height="10"/><SCRIPT>alert(2)</SCRIPT></a>',
      '<image x:href="https://evil.test/track.png" width="10" height="10"/>',
      '<div xmlns="http://www.w3.org/1999/xhtml" onclick="alert(1)">html</div>',
      '<circle cx="10" cy="10" r="5"/>',
      '</svg>',
    ].join("");
    const result = sanitizeSvgXml(attack);
    expect(result).not.toMatch(/script|foreignobject|iframe|animate|<set\b|<a\b|javascript:|evil\.test|<div\b|data:image/i);
    expect(result).toContain("<rect");
    expect(result).toContain("<circle");

    expect(() => sanitizeSvgXml('<!DOCTYPE svg [<!ENTITY xxe "boom">]><svg xmlns="http://www.w3.org/2000/svg"/>')).toThrow("有効なSVG");
  });
});
