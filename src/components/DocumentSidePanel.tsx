import { useEffect, useId, useState, type ReactNode } from "react";
import { useFocusTrap } from "../hooks/useFocusTrap";
import "../styles/document-side-panel.css";

export type DocumentSidePanelTab = "toc" | "search" | "images";

const PANEL_LABELS: Record<DocumentSidePanelTab, string> = {
  toc: "目次",
  search: "検索",
  images: "画像",
};

const OVERLAY_MEDIA_QUERY = "(max-width: 859px)";

function readIsOverlayDrawer(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return window.matchMedia(OVERLAY_MEDIA_QUERY).matches;
}

export function DocumentSidePanel({
  activeTab,
  onTabChange,
  onClose,
  toc,
  search,
  images,
  disabledTabs = [],
}: {
  activeTab: DocumentSidePanelTab | null;
  onTabChange: (tab: DocumentSidePanelTab | null) => void;
  onClose: () => void;
  toc: ReactNode;
  search: ReactNode;
  images: ReactNode;
  disabledTabs?: DocumentSidePanelTab[];
}) {
  const generatedId = useId().replace(/:/g, "");
  const panelId = `document-side-panel-${generatedId}`;
  const panelTitleId = `${panelId}-title`;
  const [isOverlayDrawer, setIsOverlayDrawer] = useState(readIsOverlayDrawer);
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const media = window.matchMedia(OVERLAY_MEDIA_QUERY);
    const update = () => setIsOverlayDrawer(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  const panelRef = useFocusTrap<HTMLElement>(Boolean(activeTab && isOverlayDrawer), onClose);
  const content = activeTab === "toc" ? toc : activeTab === "search" ? search : images;

  return <section className={`document-side-panel-root${activeTab ? " is-open" : ""}`} aria-label="文書サイドパネル">
    <nav className="document-side-panel__rail" aria-label="サイドパネルを選択">
      {(Object.keys(PANEL_LABELS) as DocumentSidePanelTab[]).map((tab) => {
        const isDisabled = disabledTabs.includes(tab);
        return <button
          key={tab}
          type="button"
          aria-controls={panelId}
          aria-expanded={activeTab === tab}
          aria-label={`${PANEL_LABELS[tab]}パネル`}
          title={isDisabled ? `現在の表示モードでは${PANEL_LABELS[tab]}パネルを利用できません` : undefined}
          disabled={isDisabled}
          onClick={() => onTabChange(activeTab === tab ? null : tab)}
        >
          <span aria-hidden="true">{tab === "toc" ? "☰" : tab === "search" ? "⌕" : "▧"}</span>
          <small>{PANEL_LABELS[tab]}</small>
        </button>;
      })}
    </nav>
    {activeTab && <>
      <button type="button" className="document-side-panel__backdrop" aria-label="サイドパネルを閉じる" onClick={onClose} />
      <aside
        ref={panelRef}
        id={panelId}
        className="document-side-panel"
        role={isOverlayDrawer ? "dialog" : undefined}
        aria-modal={isOverlayDrawer ? "true" : undefined}
        tabIndex={-1}
        aria-labelledby={panelTitleId}
      >
        <header className="document-side-panel__header">
          <strong id={panelTitleId}>{PANEL_LABELS[activeTab]}</strong>
          <button type="button" aria-label="サイドパネルを閉じる" onClick={onClose}>×</button>
        </header>
        <div className="document-side-panel__content">{content}</div>
      </aside>
    </>}
  </section>;
}
