const SCHEDULE_COLUMN_ALIASES = {
  date: ['tanggal'],
  shift: ['shift'],
  line: ['line'],
  currentHour: ['jam ke'],
  hourChangedAt: ['waktu perpindahan'],
} as const;

const ACTUAL_COLUMN_ALIASES = {
  date: ['tanggal'],
  shift: ['shift'],
  hour: ['jam ke'],
  line: ['line'],
  style: ['grup style'],
  prcs: ['prc'],
  parts: ['part'],
  output: ['actual output jam'],
  repair: ['repair'],
  reject: ['reject'],
} as const;

const WIP_COLUMN_ALIASES = {
  date: ['tanggal'],
  shift: ['shift'],
  line: ['line'],
  style: ['grup style'],
  wip: ['qty wip line'],
} as const;

const TARGET_COLUMN_ALIASES = {
  date: ['tanggal'],
  shift: ['shift'],
  line: ['line'],
  style: ['grup style'],
  prcs: ['prc'],
  parts: ['part'],
  target: ['target komitmen hari'],
  totalWorkingHour: ['jk'],
  operator: ['helper line'],
  manPower: ['mp'],
  size: ['size'],
  molding: ['isi molding'],
} as const;

function normalizeSheetHeader_(value: CellValue): string {
  return cellToString_(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function findSheetColumn_(
  headers: string[],
  aliases: readonly string[],
): number {
  for (const alias of aliases) {
    const index = headers.indexOf(alias);
    if (index >= 0) return index;
  }

  return -1;
}

function buildColumnMap_<T extends Record<string, readonly string[]>>(
  headers: string[],
  aliases: T,
): { [K in keyof T]: number } {
  const result = {} as { [K in keyof T]: number };

  for (const key of Object.keys(aliases) as (keyof T)[]) {
    result[key] = findSheetColumn_(headers, aliases[key]);
  }

  return result;
}

function createStyleReferenceKey_(
  date: string,
  line: string,
  shift: Shift,
  style: string,
): string {
  return JSON.stringify([date, line, shift, style]);
}

function createPartReferenceKey_(
  date: string,
  line: string,
  shift: Shift,
  style: string,
  prcs: string,
): string {
  return JSON.stringify([date, line, shift, style, prcs]);
}
