/** 保存処理が保持する元の改行と下書きを一致させ、保存後の誤ったdirty判定を防ぐ。 */
export function standaloneEditedContent(original: string, edited: string): string {
  return edited.replace(/\r\n|\r|\n/g, original.match(/\r\n|\r|\n/)?.[0] ?? "\n");
}
