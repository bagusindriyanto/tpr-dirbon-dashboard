function cellToNumber_(value: CellValue): number {
  if (typeof value !== 'number' && typeof value !== 'string') {
    throw new Error('Nilai sel harus berupa angka');
  }
  const result = Number(value);
  if (!Number.isFinite(result)) {
    throw new Error(`Nilai angka tidak valid: ${value}`);
  }
  return result;
}

function cellToNullableNumber_(value: CellValue): number | '' {
  if (typeof value === 'string' && value.trim() === '') {
    return '';
  }
  if (typeof value !== 'number' && typeof value !== 'string') {
    throw new Error('Nilai sel harus berupa angka');
  }
  const result = Number(value);
  if (!Number.isFinite(result)) {
    throw new Error(`Nilai angka tidak valid: ${value}`);
  }
  return result;
}

function cellToString_(value: CellValue): string {
  const result = String(value);
  return result.trim();
}

function cellToDate_(value: CellValue): Date {
  if (!(value instanceof Date)) {
    throw new Error('Nilai sel harus berupa tanggal');
  }

  return value;
}

function cellToNumberOrZero_(value: CellValue): number {
  const result = cellToNullableNumber_(value);
  return result === '' ? 0 : result;
}
