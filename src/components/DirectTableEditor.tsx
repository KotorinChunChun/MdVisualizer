import { useMemo, useRef, useState } from "react";
import { columnLabel, parseDelimitedTable, serializeDelimitedTable } from "../lib/delimitedTable";

const PAGE_SIZE = 200;

/** ファイルの先頭行も通常のセルとして編集し、見出しや数式へ自動変換しない。 */
export function DirectTableEditor({ source, language, onChange, disabled = false }: {
  source: string; language: "csv" | "tsv"; onChange?: (source: string) => void; disabled?: boolean;
}) {
  const search = useRef<HTMLInputElement>(null);
  const [initial] = useState(() => {
    try { return { table: parseDelimitedTable(source, language, { hasHeader: false }), error: "" }; }
    catch (error) { return { table: null, error: String(error) }; }
  });
  const [rows, setRows] = useState(() => initial.table?.rows.length ? initial.table.rows : [[""]]);
  const [lengths, setLengths] = useState(() => initial.table?.rawRowLengths ?? [1]);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const width = rows.reduce((width, row) => Math.max(width, row.length), 1);
  const matches = useMemo(() => rows.flatMap((row, index) => !query || row.some(cell => cell.toLocaleLowerCase().includes(query.toLocaleLowerCase())) ? [index] : []), [rows, query]);
  const lastPage = Math.max(0, Math.ceil(matches.length / PAGE_SIZE) - 1);
  const currentPage = Math.min(page, lastPage);
  const publish = (next: string[][], nextLengths: number[]) => {
    setRows(next); setLengths(nextLengths);
    const ending = source.match(/(?:\r\n|\r|\n)$/)?.[0] ?? "";
    const text = serializeDelimitedTable({ delimiter: language === "csv" ? "," : "\t", headers: [], rows: next, rawRowLengths: nextLengths, hasHeader: false, lineEnding: source.match(/\r\n|\r|\n/)?.[0] });
    onChange?.(text + ending);
  };
  const update = (row: number, column: number, value: string) => {
    const next = [...rows];
    next[row] = [...rows[row]];
    next[row][column] = value;
    const nextLengths = [...lengths]; nextLengths[row] = Math.max(nextLengths[row] ?? 1, column + 1);
    publish(next, nextLengths);
  };
  if (initial.error) return <div role="alert" className="direct-table-error">{initial.error}</div>;
  return <section className="direct-table" aria-label={`${language.toUpperCase()}エディター`} onKeyDown={event => { if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "f") { event.preventDefault(); event.stopPropagation(); search.current?.focus(); } }}>
    <div className="direct-table-toolbar">
      <input ref={search} type="search" aria-label="表内を検索" placeholder="検索" value={query} onChange={event => { setQuery(event.target.value); setPage(0); }} />
      <button type="button" disabled={disabled || !onChange} onClick={() => { publish([...rows, Array(width).fill("")], [...lengths, width]); setPage(Math.floor(rows.length / PAGE_SIZE)); }}>行を追加</button>
      <button type="button" disabled={disabled || !onChange} onClick={() => publish(rows.map(row => [...row, ""]), rows.map(() => width + 1))}>列を追加</button>
      <span>{rows.length}行 × {width}列</span>
    </div>
    <div className="direct-table-scroll">
      <table aria-label={`${language.toUpperCase()}データ`}><thead><tr><th scope="col">#</th>{Array.from({ length: width }, (_, column) => <th key={column} scope="col">{columnLabel(column)}</th>)}</tr></thead>
        <tbody>{matches.slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE).map(row => <tr key={row}>
          <th scope="row">{row + 1}</th>{Array.from({ length: width }, (_, column) => <td key={column}>
            <input aria-label={`行 ${row + 1} 列 ${column + 1}`} value={rows[row][column] ?? ""} readOnly={disabled || !onChange} onChange={event => update(row, column, event.target.value)} onPaste={event => {
              const pasted = event.clipboardData.getData("text/plain");
              if (!/[\t\r\n]/.test(pasted) || disabled || !onChange) return;
              try {
                const table = parseDelimitedTable(pasted, "tsv", { hasHeader: false });
                if (!table.rows.length) return;
                event.preventDefault();
                const next = rows.map(cells => [...cells]); const nextLengths = [...lengths];
                table.rows.forEach((cells, offset) => {
                  while (next.length <= row + offset) { next.push([]); nextLengths.push(0); }
                  cells.forEach((cell, index) => { next[row + offset][column + index] = cell; });
                  nextLengths[row + offset] = Math.max(nextLengths[row + offset] ?? 0, column + cells.length);
                });
                publish(next, nextLengths);
              } catch { /* 単一セルの通常貼付を維持する。 */ }
            }} />
          </td>)}</tr>)}</tbody>
      </table>
    </div>
    <div className="direct-table-footer">
      <button type="button" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>前</button>
      <span>{currentPage + 1} / {lastPage + 1}（{matches.length}行）</span>
      <button type="button" disabled={currentPage === lastPage} onClick={() => setPage(currentPage + 1)}>次</button>
    </div>
  </section>;
}
