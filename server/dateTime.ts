const DATE_TIME_FORMAT = 'dd/MM/yyyy HH:mm:ss';

const DATE_FORMAT = 'dd/MM/yyyy';

const DATE_KEY_FORMAT = 'yyyy-MM-dd';

function formatCellDateTime_(value: CellValue): string {
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) {
      throw new Error('Nilai tanggal tidak valid');
    }
    return Utilities.formatDate(
      value,
      Session.getScriptTimeZone(),
      DATE_TIME_FORMAT,
    );
  }

  if (!value) {
    return '';
  }

  return String(value).trim();
}

function formatCellDate_(value: CellValue): string {
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) {
      throw new Error('Nilai tanggal tidak valid');
    }
    return Utilities.formatDate(
      value,
      Session.getScriptTimeZone(),
      DATE_FORMAT,
    );
  }

  if (!value) {
    return '';
  }

  return String(value).trim();
}

function formatCellDateKey_(value: CellValue): string {
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) {
      throw new Error('Nilai tanggal tidak valid');
    }

    return Utilities.formatDate(
      value,
      Session.getScriptTimeZone(),
      DATE_KEY_FORMAT,
    );
  }

  return cellToString_(value);
}
