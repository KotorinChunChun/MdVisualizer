import { DelimitedTableBlock } from "./DelimitedTableBlock";

/** 通常の表UI・表編集ダイアログを使い、文書の改行と末尾改行を保って下書きへ反映する。 */
export function StandaloneTableView({ source, language, onChange, enableCodex = false }: {
  source: string; language: "csv" | "tsv"; enableCodex?: boolean;
  onChange?: (source: string) => boolean | void | Promise<boolean | void>;
}) {
  return <div className="standalone-table-view"><DelimitedTableBlock language={language} source={source} initialPageSize={50} enableCodex={enableCodex} showViewControls={false} onSave={onChange ? edited => {
    const ending = source.match(/\r\n|\r|\n/)?.[0] ?? "\n";
    const terminal = source.match(/(?:\r\n|\r|\n)$/)?.[0] ?? "";
    return onChange(edited.replace(/\r\n|\r|\n/g, ending) + terminal);
  } : undefined} /></div>;
}
