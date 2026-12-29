function readProblems_(filter: GetDataFilter = {}): Problem[] {
  const { date, shift } = filter;
  const now = new Date();
  const isHistorical = Boolean(date);
  const {
    tprDirbon: { spreadsheetId, sheetNames },
  } = SPREADSHEET_CONFIG;
  const spreadsheet = SpreadsheetApp.openById(spreadsheetId);
  const sheet = spreadsheet.getSheetByName(sheetNames.problem);

  if (!sheet) {
    throw new Error(`Sheet '${sheetNames.problem}' tidak tersedia.`);
  }

  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];

  const data: CellValue[][] = sheet.getRange(2, 1, lastRow - 1, 13).getValues();

  const problems = data.reduce<Problem[]>((acc, row) => {
    const timestamp = cellToDate_(row[0]);
    const problemDate = formatCellDateKey_(row[6]);
    const line = cellToString_(row[1]);
    const problem = cellToString_(row[2]);
    const pic = cellToString_(row[3]) as ProblemPIC;
    const start = row[4] instanceof Date ? cellToDate_(row[4]) : null;
    const finish = row[5] instanceof Date ? cellToDate_(row[5]) : null;
    const id = cellToNumber_(row[7]);
    const problemShift = cellToString_(row[11]) as Shift;
    const hour = cellToNumberOrZero_(row[12]);

    if (!Number.isInteger(hour) || hour < 1 || hour > PRODUCTION_HOURS)
      return acc;

    const status: ProblemStatus = !start
      ? 'Belum Proses'
      : !finish
        ? 'Dalam Proses'
        : 'Selesai';
    const elapsedTime = !finish ? 0 : now.getTime() - finish.getTime();

    if (date && problemDate !== date) return acc;
    if (shift && problemShift !== shift) return acc;

    if (
      !isHistorical &&
      status === 'Selesai' &&
      elapsedTime > 24 * 60 * 60 * 1000
    )
      return acc;

    acc.push({
      date: problemDate,
      timestamp: formatCellDateTime_(timestamp),
      shift: problemShift,
      line,
      hour,
      problem,
      pic,
      status,
      start: start ? formatCellDateTime_(start) : '-',
      finish: finish ? formatCellDateTime_(finish) : '-',
      timestampTime: timestamp.getTime(),
      id,
    });

    return acc;
  }, []);

  problems.sort((a, b) => {
    const aFinish = a.status === 'Selesai';
    const bFinish = b.status === 'Selesai';

    if (aFinish !== bFinish) return aFinish ? 1 : -1;

    if (a.status !== b.status) return a.status.localeCompare(b.status);

    if (aFinish && bFinish) return b.timestampTime - a.timestampTime;

    return a.timestampTime - b.timestampTime;
  });

  return problems;
}
