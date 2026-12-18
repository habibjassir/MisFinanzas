import type { CurrencyCode } from '../domain/index.js';
import { parseCsv, parsePdfTextLines } from './codec.js';
import type { StatementRow } from './contracts.js';

type TabularCell = string | number | boolean | Date | null;
type TabularRow = readonly TabularCell[];

const DATE_HEADERS = new Set([
  'fecha',
  'date',
  'fecha operacion',
  'fecha movimiento',
  'fecha valor',
  'posting date',
  'transaction date',
]);

const DESCRIPTION_HEADERS = new Set([
  'descripcion',
  'description',
  'concepto',
  'memo',
  'detalle',
  'detail',
  'comercio',
  'merchant',
  'referencia',
  'reference',
]);

const AMOUNT_HEADERS = new Set(['monto', 'amount', 'valor', 'value', 'importe', 'total']);

const CURRENCY_HEADERS = new Set(['moneda', 'currency', 'divisa']);

interface HeaderMap {
  readonly dateIndex: number;
  readonly descriptionIndex: number;
  readonly amountIndex: number;
  readonly currencyIndex: number;
  readonly startRowIndex: number;
}

function normalizeHeader(cell: TabularCell | undefined): string {
  if (typeof cell !== 'string') {
    return '';
  }
  return cell
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}

function detectHeaderMap(firstRow: TabularRow): HeaderMap | null {
  let dateIndex = -1;
  let descriptionIndex = -1;
  let amountIndex = -1;
  let currencyIndex = -1;

  for (let i = 0; i < firstRow.length; i += 1) {
    const label = normalizeHeader(firstRow[i]);
    if (label.length === 0) {
      continue;
    }
    if (dateIndex === -1 && DATE_HEADERS.has(label)) {
      dateIndex = i;
    } else if (descriptionIndex === -1 && DESCRIPTION_HEADERS.has(label)) {
      descriptionIndex = i;
    } else if (amountIndex === -1 && AMOUNT_HEADERS.has(label)) {
      amountIndex = i;
    } else if (currencyIndex === -1 && CURRENCY_HEADERS.has(label)) {
      currencyIndex = i;
    }
  }

  const matchedCore =
    (dateIndex !== -1 ? 1 : 0) +
    (descriptionIndex !== -1 ? 1 : 0) +
    (amountIndex !== -1 ? 1 : 0);

  if (matchedCore < 2) {
    return null;
  }

  return {
    dateIndex: dateIndex !== -1 ? dateIndex : 0,
    descriptionIndex: descriptionIndex !== -1 ? descriptionIndex : 1,
    amountIndex: amountIndex !== -1 ? amountIndex : 2,
    currencyIndex,
    startRowIndex: 1,
  };
}

function formatUtcIsoDate(date: Date): string {
  const year = String(date.getUTCFullYear()).padStart(4, '0');
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function cellToString(cell: TabularCell | undefined): string {
  if (cell === null || cell === undefined) {
    return '';
  }
  if (cell instanceof Date) {
    return formatUtcIsoDate(cell);
  }
  return String(cell).trim();
}

function cellToAmountRaw(cell: TabularCell | undefined): string | number {
  if (typeof cell === 'number') {
    return cell;
  }
  return cellToString(cell);
}

function mapTabularRowsToStatementRows(rows: readonly TabularRow[]): readonly StatementRow[] {
  const firstRow = rows[0];
  if (firstRow === undefined) {
    return [];
  }

  const map: HeaderMap = detectHeaderMap(firstRow) ?? {
    dateIndex: 0,
    descriptionIndex: 1,
    amountIndex: 2,
    currencyIndex: -1,
    startRowIndex: 0,
  };

  const result: StatementRow[] = [];

  for (let i = map.startRowIndex; i < rows.length; i += 1) {
    const row = rows[i];
    if (row === undefined) {
      continue;
    }

    const date = cellToString(row[map.dateIndex]);
    const description = cellToString(row[map.descriptionIndex]);
    const amountRaw = cellToAmountRaw(row[map.amountIndex]);
    const currencyText =
      map.currencyIndex !== -1 ? cellToString(row[map.currencyIndex]).toUpperCase() : '';

    const hasAmount =
      typeof amountRaw === 'number' ? Number.isFinite(amountRaw) : amountRaw.length > 0;
    if (date.length === 0 && description.length === 0 && !hasAmount) {
      continue;
    }

    const currencyCode: CurrencyCode | undefined =
      currencyText.length > 0 ? currencyText : undefined;

    result.push({
      date,
      description,
      amountRaw,
      ...(currencyCode !== undefined ? { currencyCode } : {}),
    });
  }

  return result;
}

interface PositionedTextRun {
  readonly x: number;
  readonly y: number;
  readonly text: string;
}

function groupPdfRunsIntoLines(runs: readonly PositionedTextRun[]): string[] {
  if (runs.length === 0) {
    return [];
  }

  const buckets = new Map<number, PositionedTextRun[]>();
  for (const run of runs) {
    const lineKey = Math.round(run.y / 2) * 2;
    const existing = buckets.get(lineKey);
    if (existing !== undefined) {
      existing.push(run);
    } else {
      buckets.set(lineKey, [run]);
    }
  }

  const orderedKeys = [...buckets.keys()].sort((a, b) => b - a);
  const lines: string[] = [];

  for (const key of orderedKeys) {
    const rowRuns = buckets.get(key);
    if (rowRuns === undefined) {
      continue;
    }
    rowRuns.sort((a, b) => a.x - b.x);
    const line = rowRuns
      .map((run) => run.text.trim())
      .filter((part) => part.length > 0)
      .join(' ');
    if (line.length > 0) {
      lines.push(line);
    }
  }

  return lines;
}

function getFileExtension(fileName: string): string {
  const dotIndex = fileName.lastIndexOf('.');
  if (dotIndex === -1) {
    return '';
  }
  return fileName.slice(dotIndex).toLowerCase();
}

async function readXlsxStatementFile(file: File): Promise<readonly StatementRow[]> {
  const { readSheet } = await import('read-excel-file/browser');
  const sheetRows = await readSheet(file);
  return mapTabularRowsToStatementRows(sheetRows);
}

async function readPdfStatementFile(file: File): Promise<readonly StatementRow[]> {
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    'pdfjs-dist/build/pdf.worker.mjs',
    import.meta.url,
  ).toString();

  const buffer = await file.arrayBuffer();
  const loadingTask = pdfjs.getDocument({ data: new Uint8Array(buffer) });

  try {
    const documentProxy = await loadingTask.promise;
    const allLines: string[] = [];
    for (let pageNumber = 1; pageNumber <= documentProxy.numPages; pageNumber += 1) {
      const page = await documentProxy.getPage(pageNumber);
      const textContent = await page.getTextContent();
      const runs: PositionedTextRun[] = [];

      for (const item of textContent.items) {
        if (!('str' in item) || item.str.trim().length === 0) {
          continue;
        }
        const x = typeof item.transform[4] === 'number' ? item.transform[4] : 0;
        const y = typeof item.transform[5] === 'number' ? item.transform[5] : 0;
        runs.push({ x, y, text: item.str });
      }

      allLines.push(...groupPdfRunsIntoLines(runs));
    }
    return parsePdfTextLines(allLines);
  } finally {
    await loadingTask.destroy();
  }
}

/** Reads a local CSV, TXT, XLSX, or PDF statement entirely in the browser without uploading it. */
export async function readStatementFile(file: File): Promise<readonly StatementRow[]> {
  const ext = getFileExtension(file.name);

  if (ext === '.csv' || ext === '.txt') {
    const text = await file.text();
    const rows = parseCsv(text);
    return mapTabularRowsToStatementRows(rows);
  }

  if (ext === '.xlsx') {
    return readXlsxStatementFile(file);
  }

  if (ext === '.pdf') {
    return readPdfStatementFile(file);
  }

  throw new Error(
    `Unsupported statement file format "${ext || file.name}". Expected .csv, .txt, .xlsx, or .pdf.`,
  );
}
