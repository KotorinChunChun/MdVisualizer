import type { InteractionMode } from "../components/WorkspaceViewControls";
import type { EditorWorkspaceMode } from "../state/tabsReducer";

export interface StartupPreferences {
  liteMode: boolean;
  defaultMarkdownDisplay: "auto" | EditorWorkspaceMode;
  defaultInteractionMode: InteractionMode;
}

export function normalizeStartupPreferences(settings: Record<string, unknown> = {}): StartupPreferences {
  const display = settings.defaultMarkdownDisplay;
  return {
    liteMode: settings.liteMode === true,
    defaultMarkdownDisplay: display === "edit" || display === "split" || display === "preview" ? display : "auto",
    defaultInteractionMode: settings.defaultInteractionMode === "edit" ? "edit" : "browse",
  };
}

export const DEFAULT_CODE_BLOCK_FOLD_MIN_LINES = 10;

export function normalizeCodeBlockFoldMinLines(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.max(1, Math.min(100000, Math.trunc(value)))
    : DEFAULT_CODE_BLOCK_FOLD_MIN_LINES;
}
