import { useRef, useState } from "react";

export function PlainTextEditor({ value, onChange, label = "テキスト本文" }: { value: string; onChange?: (value: string) => void; label?: string }) {
  const editor = useRef<HTMLTextAreaElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const find = () => {
    if (!editor.current || !query) return;
    const from = editor.current.selectionEnd;
    const displayed = editor.current.value;
    const index = displayed.toLocaleLowerCase().indexOf(query.toLocaleLowerCase(), from);
    const next = index >= 0 ? index : displayed.toLocaleLowerCase().indexOf(query.toLocaleLowerCase());
    if (next >= 0) { editor.current.focus(); editor.current.setSelectionRange(next, next + query.length); }
  };
  return <div className="plain-text-workspace" onKeyDown={event => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "f") {
      event.preventDefault(); event.stopPropagation(); setSearchOpen(true); requestAnimationFrame(() => search.current?.focus());
    }
    if (event.key === "Escape" && searchOpen) { setSearchOpen(false); editor.current?.focus(); }
  }}>
    {searchOpen && <div className="direct-table-toolbar"><input ref={search} type="search" aria-label="テキストを検索" value={query} onChange={event => setQuery(event.target.value)} onKeyDown={event => { if (event.key === "Enter") find(); }} /><button type="button" onClick={find}>次を検索</button><button type="button" onClick={() => { setSearchOpen(false); editor.current?.focus(); }}>閉じる</button></div>}
    <textarea ref={editor} className="plain-text-document" aria-label={label} value={value} readOnly={!onChange} onChange={event => onChange?.(event.target.value.replace(/\r\n|\r|\n/g, value.match(/\r\n|\r|\n/)?.[0] ?? "\n"))} spellCheck={false} />
  </div>;
}
