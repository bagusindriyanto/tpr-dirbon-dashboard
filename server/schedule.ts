function getWeekdayNumber_(date: Date): number {
  return ((date.getDay() + 6) % 7) + 1;
}

// Sel "Hari Ke-" pada sheet Jam sudah memperhitungkan shift 2 yang melewati
// tengah malam, sehingga tanggal produksi bisa jatuh pada hari berikutnya.
function resolveProductionDateKey_(schedule: Schedule, now: Date): string {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);

  const rollsToTomorrow =
    schedule.currentShift === '2' &&
    schedule.currentDay === getWeekdayNumber_(tomorrow);

  return formatCellDateKey_(rollsToTomorrow ? tomorrow : today);
}

function resolveShiftAt_(timestamp: Date): Shift {
  const minute = timestamp.getMinutes();
  const hour = timestamp.getHours();
  const currentMinute = hour * 60 + minute;

  const lowerLimit = 6 * 60;
  const upperLimit = 19 * 60;

  return currentMinute >= lowerLimit && currentMinute < upperLimit ? '1' : '2';
}

function readCurrentSchedule_(
  sheet: GoogleAppsScript.Spreadsheet.Sheet,
): Schedule {
  const data: CellValue[] = sheet.getRange(2, 2, 1, 4).getValues()[0];
  const currentHour = cellToNumber_(data[0]);
  const currentDay = cellToNumber_(data[1]);
  const currentShift = cellToNumber_(data[2]);
  const alertTimeValue = data[3];
  const alertTimeDate =
    alertTimeValue instanceof Date && !Number.isNaN(alertTimeValue.getTime())
      ? alertTimeValue
      : null;

  if (
    !Number.isInteger(currentHour) ||
    currentHour < 0 ||
    currentHour > PRODUCTION_HOURS
  ) {
    throw new Error(
      `Jam ke- pada sheet '${sheet.getName()}' tidak valid: ${currentHour}`,
    );
  }

  if (!Number.isInteger(currentDay) || currentDay < 1 || currentDay > 7) {
    throw new Error(
      `Hari ke- pada sheet '${sheet.getName()}' tidak valid: ${currentDay}`,
    );
  }

  if (currentShift !== 1 && currentShift !== 2) {
    throw new Error(
      `Shift pada sheet '${sheet.getName()}' tidak valid: ${currentShift}`,
    );
  }

  return {
    currentHour,
    currentDay,
    currentShift: currentShift === 1 ? '1' : '2',
    alertTime: alertTimeDate ? formatCellDateTime_(alertTimeDate) : '',
    alertTimeTime: alertTimeDate ? alertTimeDate.getTime() : 0,
  };
}

function checkCurrentSchedule(): Schedule {
  const {
    tprDirbon: { spreadsheetId, sheetNames },
  } = SPREADSHEET_CONFIG;

  const spreadsheet = SpreadsheetApp.openById(spreadsheetId);
  const sheet = spreadsheet.getSheetByName(sheetNames.schedule);

  if (!sheet) {
    throw new Error(`Sheet '${sheetNames.schedule}' tidak tersedia.`);
  }

  return readCurrentSchedule_(sheet);
}
