import { useEffect, useRef, useState } from "react";
import { NEW_DOCUMENT_FORMATS, type NewDocumentExtension } from "../lib/documentFormats";

export function NewDocumentMenu({ disabled, onNew, onNewPng }: { disabled?: boolean; onNew: (extension: NewDocumentExtension) => void; onNewPng: () => void }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    root.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    const dismiss = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [open]);
  return <div className="new-document-menu" ref={root} onKeyDown={event => {
    if (event.key === "Escape") { setOpen(false); button.current?.focus(); }
    if (open && ["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) {
      event.preventDefault();
      const items = [...root.current!.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')];
      const index = items.indexOf(document.activeElement as HTMLButtonElement);
      items[event.key === "Home" ? 0 : event.key === "End" ? items.length - 1 : (index + (event.key === "ArrowUp" ? -1 : 1) + items.length) % items.length]?.focus();
    }
  }}>
    <button ref={button} type="button" title="新規（Ctrl+NでMarkdown）" aria-haspopup="menu" aria-expanded={open} disabled={disabled} onClick={() => setOpen(!open)}>新規▼</button>
    {open && <div role="menu" aria-label="新規ファイル">
      {NEW_DOCUMENT_FORMATS.map(format => <button key={format.extension} role="menuitem" type="button" onClick={() => { setOpen(false); onNew(format.extension); }}>{`*.${format.extension}`}</button>)}
      <button role="menuitem" type="button" onClick={() => { setOpen(false); button.current?.focus(); onNewPng(); }}>*.png</button>
    </div>}
  </div>;
}
