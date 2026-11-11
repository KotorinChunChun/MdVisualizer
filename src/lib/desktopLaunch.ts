import { invoke } from "@tauri-apps/api/core";
import type { MarkdownLoadResult } from "../types/app";
import { loadMarkdown } from "./commands";

export interface WindowLaunch {
  paths: string[];
  liteMode: boolean;
}

export interface DesktopStartup {
  launch: WindowLaunch;
  firstDocument?: { path: string; result: Promise<{ document: MarkdownLoadResult } | { error: string }> };
  litePreview?: typeof import("../components/LiteMarkdownPreview").LiteMarkdownPreview;
  error?: string;
}

export async function prepareDesktopStartup(): Promise<DesktopStartup> {
  let launch: WindowLaunch;
  try {
    launch = await invoke<WindowLaunch>("get_initial_launch");
  } catch (error) {
    return { launch: { paths: [], liteMode: false }, error: String(error) };
  }
  if (!launch.liteMode || launch.paths.length !== 1) return { launch };

  const [path] = launch.paths;
  const result = loadMarkdown(path).then(document => ({ document }), error => ({ error: String(error) }));
  const { LiteMarkdownPreview } = await import("../components/LiteMarkdownPreview");
  return { launch, firstDocument: { path, result }, litePreview: LiteMarkdownPreview };
}

export function openSecondaryLaunch(path: string, liteMode: boolean): Promise<void> {
  return invoke<void>("open_in_new_window", { path, liteMode });
}
