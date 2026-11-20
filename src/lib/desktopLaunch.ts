import { invoke } from "@tauri-apps/api/core";
import type { MarkdownLoadResult } from "../types/app";
import { loadMarkdown, loadSettingsStatus, type SettingsLoadStatus } from "./commands";

export interface WindowLaunch {
  paths: string[];
  liteMode: boolean;
}

export interface DesktopStartup {
  launch: WindowLaunch;
  settingsStatus?: { data: SettingsLoadStatus } | { error: string };
  firstDocument?: { path: string; result: Promise<{ document: MarkdownLoadResult } | { error: string }> };
  litePreview?: typeof import("../components/LiteMarkdownPreview").LiteMarkdownPreview;
  error?: string;
}

export async function prepareDesktopStartup(): Promise<DesktopStartup> {
  const settings = loadSettingsStatus().then(data => ({ data }), error => ({ error: String(error) }));
  let launch: WindowLaunch;
  try {
    launch = await invoke<WindowLaunch>("get_initial_launch");
  } catch (error) {
    return { launch: { paths: [], liteMode: false }, settingsStatus: await settings, error: String(error) };
  }
  const path = launch.liteMode && launch.paths.length === 1 ? launch.paths[0] : undefined;
  const firstDocument = path ? { path, result: loadMarkdown(path).then(document => ({ document }), error => ({ error: String(error) })) } : undefined;
  const [settingsStatus, preview] = await Promise.all([
    settings,
    path && /\.(?:md|markdown)$/i.test(path) ? import("../components/LiteMarkdownPreview") : undefined,
  ]);
  return { launch, settingsStatus, firstDocument, litePreview: preview?.LiteMarkdownPreview };
}

export function openSecondaryLaunch(path: string, liteMode: boolean): Promise<void> {
  return invoke<void>("open_in_new_window", { path, liteMode });
}
