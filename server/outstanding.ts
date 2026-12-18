function getOutstandingData(): ReturnType<GasFunctions['getOutstandingData']> {
  const {
    distribusi: { spreadsheetId, sheetNames },
  } = SPREADSHEET_CONFIG;
  const spreadsheet = SpreadsheetApp.openById(spreadsheetId);
  const sheet = spreadsheet.getSheetByName(sheetNames.supply);

  if (!sheet) {
    throw new Error(`Sheet '${sheetNames.supply}' tidak tersedia.`);
  }

  const [, , ...data]: CellValue[][] = sheet
    .getDataRange()
    .getValues()
    .filter((row) => !!row[0]);

  const calculateOutstanding_ = (
    balance: number,
    finish: number,
    cummSupply: number,
  ) => {
    if (finish < cummSupply) {
      return balance * -1;
    }
    return balance * -1 - (finish - cummSupply);
  };

  const tprOutstandings: Outstanding[] = [];
  const dirbonOutstandings: Outstanding[] = [];

  data.forEach((row) => {
    const date = formatCellDate_(row[1]);
    const spo = cellToString_(row[2]);
    const style = cellToString_(row[3]);

    const cummSupply = cellToNumber_(row[5]);
    const balance = cellToNumber_(row[6]);
    const finishTpr = cellToNullableNumber_(row[15]);
    const finishDirbon = cellToNullableNumber_(row[14]);

    if (finishTpr === '' || finishDirbon === '' || balance >= 0) return;

    const tprOutstanding = calculateOutstanding_(balance, finishTpr, cummSupply);
    const dirbonOutstanding = calculateOutstanding_(balance, finishDirbon, cummSupply);

    if (tprOutstanding > 0) {
      tprOutstandings.push({
        date,
        spo: spo === '#N/A' ? 'Loading...' : spo,
        style: style === '#N/A' ? 'Loading...' : style,
        qty: tprOutstanding,
      });
    }

    if (dirbonOutstanding > 0) {
      dirbonOutstandings.push({
        date,
        spo: spo === '#N/A' ? 'Loading...' : spo,
        style: style === '#N/A' ? 'Loading...' : style,
        qty: dirbonOutstanding,
      });
    }
  });

  const result = {
    tpr: tprOutstandings.sort((a, b) => b.qty - a.qty),
    dirbon: dirbonOutstandings.sort((a, b) => b.qty - a.qty),
  };

  return result;
}
