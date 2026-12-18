/** JK/MP pada beberapa baris target yang sama harus konsisten. */
function mergeUniqueNumber_(current: number, next: number): number {
  if (!current) return next;
  if (!next) return current;
  return Math.max(current, next);
}

function mergeMoldings_(
  current: MoldingItem[],
  next: MoldingItem[],
): MoldingItem[] {
  const result = [...current];

  for (const item of next) {
    if (
      !result.some(
        (existing) =>
          existing.size === item.size && existing.molding === item.molding,
      )
    ) {
      result.push({ ...item });
    }
  }

  return result;
}

function mergePartName_(current: string, next: string): string {
  if (!current) return next;
  if (!next || current === next) return current;

  const parts = new Set(current.split(' / ').filter(Boolean));
  parts.add(next);
  return [...parts].join(' / ');
}

function parseActualOutputs_(data: CellValue[][]): ActualOutput[] {
  if (data.length < 2) return [];

  const headers = data[0].map(normalizeSheetHeader_);
  const columns = buildColumnMap_(headers, ACTUAL_COLUMN_ALIASES);
  const requiredColumns = Object.keys(
    ACTUAL_COLUMN_ALIASES,
  ) as (keyof typeof ACTUAL_COLUMN_ALIASES)[];
  const missingColumns = requiredColumns.filter((key) => columns[key] < 0);

  if (missingColumns.length > 0) {
    throw new Error(
      `Kolom output tidak ditemukan: ${missingColumns.join(', ')}. Periksa header sheet '${SPREADSHEET_CONFIG.tprDirbon.sheetNames.actual}'.`,
    );
  }

  const rows: ActualOutput[] = [];

  for (let i = 1; i < data.length; i++) {
    const row = data[i];
    const date = formatCellDateKey_(row[columns.date]);
    const line = cellToString_(row[columns.line]);
    const shift = cellToString_(row[columns.shift]) as Shift;

    if (!date || !line) continue;
    if (shift !== '1' && shift !== '2') continue;

    const hour = cellToNumberOrZero_(row[columns.hour]);
    if (!Number.isInteger(hour) || hour < 1 || hour > PRODUCTION_HOURS)
      continue;

    const style = cellToString_(row[columns.style]);
    if (!style) continue;

    // Part adalah bagian identity target/actual. Kolomnya opsional agar sheet
    // lama tetap bisa dibaca.
    const prcs = cellToString_(row[columns.prcs]);
    const parts = cellToString_(row[columns.parts]);

    rows.push({
      date,
      shift,
      line,
      style,
      prcs,
      parts,
      operator: '-',
      hour,
      output: cellToNumberOrZero_(row[columns.output]),
      repair: cellToNumberOrZero_(row[columns.repair]),
      reject: cellToNumberOrZero_(row[columns.reject]),
      hasData: cellToNullableNumber_(row[columns.output]) !== '',
      manPower: 0,
      wip: 0,
      hourlyTarget: 0,
      targetWorkingHour: 0,
      fullTarget: 0,
      targetKey: '',
      moldings: [],
    });
  }

  return rows;
}

// Satu style/part/jam bisa terdiri dari beberapa baris size. Jumlahkan
// output, repair, dan reject sebelum membentuk style run.
function aggregateActualOutputs_(rows: ActualOutput[]): ActualOutput[] {
  const aggregated = new Map<string, ActualOutput>();

  for (const row of rows) {
    const key = JSON.stringify([
      row.date,
      row.line,
      row.shift,
      row.style,
      row.parts,
      row.hour,
    ]);
    const current = aggregated.get(key);

    if (!current) {
      aggregated.set(key, { ...row });
      continue;
    }

    current.output += row.output;
    current.repair += row.repair;
    current.reject += row.reject;
    current.hasData = current.hasData || row.hasData;
  }

  return [...aggregated.values()];
}

function parseWipByStyle_(data: CellValue[][]): Map<string, number> {
  const references = new Map<string, number>();

  if (data.length < 2) return references;

  const headers = data[0].map(normalizeSheetHeader_);
  const columns = buildColumnMap_(headers, WIP_COLUMN_ALIASES);
  const requiredColumns = Object.keys(
    WIP_COLUMN_ALIASES,
  ) as (keyof typeof WIP_COLUMN_ALIASES)[];
  const missingColumns = requiredColumns.filter((key) => columns[key] < 0);

  if (missingColumns.length > 0) {
    throw new Error(
      `Kolom WIP tidak ditemukan: ${missingColumns.join(', ')}. Periksa header sheet '${SPREADSHEET_CONFIG.tprDirbon.sheetNames.wip}'.`,
    );
  }

  for (let i = 1; i < data.length; i++) {
    const row = data[i];
    const date = formatCellDateKey_(row[columns.date]);
    const line = cellToString_(row[columns.line]);
    const shift = cellToString_(row[columns.shift]) as Shift;
    const style = cellToString_(row[columns.style]);

    if (!date || !line || !style) continue;
    if (shift !== '1' && shift !== '2') continue;

    references.set(
      createStyleReferenceKey_(date, line, shift, style),
      cellToNumberOrZero_(row[columns.wip]),
    );
  }

  return references;
}

function parseTargetReferences_(data: CellValue[][]): TargetReferences {
  const byPart = new Map<string, StyleTarget>();
  const byStyle = new Map<string, StyleTarget>();

  if (data.length < 2) return { byPart, byStyle };

  const headers = data[0].map(normalizeSheetHeader_);
  const columns = buildColumnMap_(headers, TARGET_COLUMN_ALIASES);
  const requiredColumns = Object.keys(
    TARGET_COLUMN_ALIASES,
  ) as (keyof typeof TARGET_COLUMN_ALIASES)[];
  const missingColumns = requiredColumns.filter((key) => columns[key] < 0);

  if (missingColumns.length > 0) {
    throw new Error(
      `Kolom target tidak ditemukan: ${missingColumns.join(', ')}. Periksa header sheet '${SPREADSHEET_CONFIG.tprDirbon.sheetNames.target}'.`,
    );
  }

  for (let i = 1; i < data.length; i++) {
    const row = data[i];
    const date = formatCellDateKey_(row[columns.date]);
    const line = cellToString_(row[columns.line]);
    const shift = cellToString_(row[columns.shift]) as Shift;
    const style = cellToString_(row[columns.style]);

    if (!date || !line || !style) continue;
    if (shift !== '1' && shift !== '2') continue;

    const prcs = cellToString_(row[columns.prcs]);
    const parts = cellToString_(row[columns.parts]);
    const key = createPartReferenceKey_(date, line, shift, style, prcs);
    const current = byPart.get(key);
    const size = cellToString_(row[columns.size]);
    const molding = cellToString_(row[columns.molding]);
    const rowMoldings = size && molding ? [{ size, molding }] : [];
    const moldings = mergeMoldings_(current?.moldings ?? [], rowMoldings);
    const target = cellToNumberOrZero_(row[columns.target]);
    const totalWorkingHour = cellToNumberOrZero_(row[columns.totalWorkingHour]);
    const operator = cellToString_(row[columns.operator]) || '-';
    const manPower = cellToNumberOrZero_(row[columns.manPower]);

    if (current) {
      // Satu part bisa terdiri dari beberapa size/molding. Target dijumlahkan,
      // sedangkan JK/MP dianggap nilai yang sama untuk part tersebut.
      current.target += target;
      current.totalWorkingHour = mergeUniqueNumber_(
        current.totalWorkingHour,
        totalWorkingHour,
      );
      current.manPower = mergeUniqueNumber_(current.manPower, manPower);
      current.operator =
        current.operator === '-' && operator !== '-'
          ? operator
          : current.operator;
      current.moldings = moldings;
      continue;
    }

    byPart.set(key, {
      date,
      line,
      shift,
      style,
      prcs,
      parts,
      target,
      totalWorkingHour,
      operator,
      manPower,
      moldings,
    });
  }

  // Fallback untuk actual lama yang kolom part-nya kosong. Target semua part
  // pada style yang sama digabung agar tetap ada target pembanding.
  for (const target of byPart.values()) {
    const key = createStyleReferenceKey_(
      target.date,
      target.line,
      target.shift,
      target.style,
    );
    const current = byStyle.get(key);

    if (!current) {
      byStyle.set(key, { ...target, moldings: [...target.moldings] });
      continue;
    }

    current.target += target.target;
    current.totalWorkingHour = mergeUniqueNumber_(
      current.totalWorkingHour,
      target.totalWorkingHour,
    );
    current.manPower += target.manPower;
    current.operator =
      current.operator === '-' && target.operator !== '-'
        ? target.operator
        : current.operator;
    current.parts = mergePartName_(current.parts, target.parts);
    current.moldings = mergeMoldings_(current.moldings, target.moldings);
  }

  return { byPart, byStyle };
}
