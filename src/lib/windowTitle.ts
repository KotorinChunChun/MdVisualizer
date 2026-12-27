import { version } from "../../package.json";

export function formatProductVersion(rawVersion: string): string {
  return rawVersion.trim().replace("+beta.", ".").replace("+", ".");
}

export class WindowTitle {
  static create(screen?: string): string {
    const title = `MdVisualizer - ver ${formatProductVersion(version)}`;
    return screen ? `${screen} - ${title}` : title;
  }
}
