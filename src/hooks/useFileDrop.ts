import { useEffect, useRef } from "react";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { isSupportedDocumentPath } from "../lib/pathIdentity";

export function useFileDrop(onDrop: (paths: string[]) => void): void {
  const callbackRef = useRef(onDrop);
  callbackRef.current = onDrop;

  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | null = null;
    void getCurrentWebview().onDragDropEvent((event) => {
      if (event.payload.type !== "drop") return;
      // 本文への添付操作はエディターへ渡し、ツールバーのドロップはタブで開く。
      if (event.payload.position && typeof document.elementFromPoint === "function") {
        const target = document.elementFromPoint(event.payload.position.x / window.devicePixelRatio, event.payload.position.y / window.devicePixelRatio);
        if (target?.closest(".markdown-editor, .cm-editor, textarea")) return;
      }
      const documentPaths = event.payload.paths.filter(isSupportedDocumentPath);
      if (documentPaths.length > 0) callbackRef.current(documentPaths);
    }).then((remove) => {
      if (disposed) remove();
      else unlisten = remove;
    }).catch((error) => {
      // Browser-based tests and previews do not expose Tauri's WebView API.
      console.error("Failed to subscribe to file drop events:", error);
    });
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);
}
