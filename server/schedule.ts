function resolveShiftAt_(timestamp: Date): Shift {
  const minute = timestamp.getMinutes();
  const hour = timestamp.getHours();
  const currentMinute = hour * 60 + minute;

  const lowerLimit = 6 * 60;
  const upperLimit = 19 * 60;

  return currentMinute >= lowerLimit && currentMinute < upperLimit ? '1' : '2';
}

function parseLineSchedules_(data: CellValue[][]): LineSchedule[] {
  if (data.length < 2) return [];

  const headers = data[0].map(normalizeSheetHeader_);
  const columns = buildColumnMap_(headers, SCHEDULE_COLUMN_ALIASES);
  const requiredColumns = Object.keys(
    SCHEDULE_COLUMN_ALIASES,
  ) as (keyof typeof SCHEDULE_COLUMN_ALIASES)[];
  const missingColumns = requiredColumns.filter((key) => columns[key] < 0);

  if (missingColumns.length > 0) {
    throw new Error(
      `Kolom jadwal tidak ditemukan: ${missingColumns.join(', ')}. Periksa header sheet '${SPREADSHEET_CONFIG.tprDirbon.sheetNames.schedule}'.`,
    );
  }

  const schedules: LineSchedule[] = [];

  for (let i = 1; i < data.length; i++) {
    const row = data[i];
    const date = formatCellDateKey_(row[columns.date]);
    const line = cellToString_(row[columns.line]);
    const shift = cellToString_(row[columns.shift]) as Shift;

    if (!date || !line) continue;
    if (shift !== '1' && shift !== '2') continue;

    // Sel `Jam Ke-` boleh kosong saat line tidak aktif atau shift tidak cocok.
    const currentHour = cellToNumberOrZero_(row[columns.currentHour]);
    if (
      !Number.isInteger(currentHour) ||
      currentHour < 0 ||
      currentHour > PRODUCTION_HOURS
    ) {
      continue;
    }

    schedules.push({ date, shift, line, currentHour });
  }

  return schedules;
}

function readLineSchedules_(
  sheet: GoogleAppsScript.Spreadsheet.Sheet,
): LineSchedule[] {
  return parseLineSchedules_(sheet.getDataRange().getValues());
}

function resolveAutoSchedule_(
  schedules: LineSchedule[],
  now: Date,
): {
  date: string;
  shift: Shift;
  currentHoursByLine: Map<string, number>;
} {
  if (schedules.length === 0) {
    throw new Error(
      `Sheet '${SPREADSHEET_CONFIG.tprDirbon.sheetNames.schedule}' belum memiliki data jadwal.`,
    );
  }

  const shift = resolveShiftAt_(now);
  const shiftSchedules = schedules.filter((entry) => entry.shift === shift);
  const source = shiftSchedules.length > 0 ? shiftSchedules : schedules;
  let date = '';

  for (const entry of source) {
    if (entry.date > date) date = entry.date;
  }

  const currentHoursByLine = new Map<string, number>();

  // Jika baris untuk shift aktif belum ada, jangan memakai jam shift lain.
  // Semua line dianggap belum masuk jam produksi sampai datanya tersedia.
  if (shiftSchedules.length === 0) {
    return { date, shift, currentHoursByLine };
  }

  for (const entry of shiftSchedules) {
    if (entry.date === date) {
      currentHoursByLine.set(entry.line, entry.currentHour);
    }
  }

  return { date, shift, currentHoursByLine };
}
