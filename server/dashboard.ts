const ALERT_TOLERANCE_MS = 30 * 60 * 1000;

function getData(
  filter: GetDataFilter = {},
): ReturnType<GasFunctions['getData']> {
  const { date, shift } = filter;
  const isAuto = !date && !shift;

  if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new Error(`Format tanggal filter harus yyyy-MM-dd: ${date}`);
  }

  if (shift && shift !== '1' && shift !== '2') {
    throw new Error(`Shift filter tidak valid: ${shift}`);
  }

  const {
    tprDirbon: { spreadsheetId, sheetNames },
  } = SPREADSHEET_CONFIG;
  const spreadsheet = SpreadsheetApp.openById(spreadsheetId);
  const wipSheet = spreadsheet.getSheetByName(sheetNames.wip);
  const targetsSheet = spreadsheet.getSheetByName(sheetNames.target);
  const actualSheet = spreadsheet.getSheetByName(sheetNames.actual);
  const scheduleSheet = isAuto
    ? spreadsheet.getSheetByName(sheetNames.schedule)
    : null;

  if (
    !wipSheet ||
    !targetsSheet ||
    !actualSheet ||
    (isAuto && !scheduleSheet)
  ) {
    throw new Error(`Sheet tidak tersedia.`);
  }

  // Jadwal hanya dipakai saat tanggal dan shift sama-sama otomatis.
  const now = new Date();
  const schedule = scheduleSheet
    ? resolveAutoSchedule_(readLineSchedules_(scheduleSheet), now)
    : null;
  const autoDate = schedule ? schedule.date : '';
  // Kirim snapshot yang sama ke frontend agar tanggal/shift aktif tidak
  // dihitung ulang dari jam browser.
  const scheduleSnapshot = schedule
    ? {
        date: schedule.date,
        currentShift: schedule.shift,
      }
    : null;

  const wipData: CellValue[][] = wipSheet.getDataRange().getValues();
  const targetsData: CellValue[][] = targetsSheet.getDataRange().getValues();
  const actualData: CellValue[][] = actualSheet.getDataRange().getValues();
  const wipByStyle = parseWipByStyle_(wipData);
  const { byPart: targetByPart, byStyle: targetByStyle } =
    parseTargetReferences_(targetsData);
  const problems = readProblems_(filter);

  // Mode otomatis memakai tanggal/shift dari sheet Jam Ke. Mode filter memakai
  // filter apa adanya; jika hanya tanggal, group shift dipilih nanti.
  const outputDate = schedule ? autoDate : date;
  const outputShift = schedule ? schedule.shift : shift;

  const rows = aggregateActualOutputs_(parseActualOutputs_(actualData))
    .filter(
      (row) =>
        (!outputDate || row.date === outputDate) &&
        (!outputShift || row.shift === outputShift),
    )
    .map((row) => {
      const styleKey = createStyleReferenceKey_(
        row.date,
        row.line,
        row.shift,
        row.style,
      );
      const partKey = createPartReferenceKey_(
        row.date,
        row.line,
        row.shift,
        row.style,
        row.prcs,
      );
      // Actual yang punya part harus cocok persis. Fallback ke level style
      // hanya dipakai untuk actual lama yang kolom part-nya kosong.
      const target = row.parts
        ? targetByPart.get(partKey)
        : targetByStyle.get(styleKey);
      const targetKey = row.parts
        ? target
          ? partKey
          : ''
        : target
          ? styleKey
          : '';
      const totalWorkingHour = target?.totalWorkingHour ?? 0;

      return {
        ...row,
        parts: target?.parts ?? row.parts,
        operator: target?.operator ?? '-',
        manPower: target?.manPower ?? 0,
        wip: wipByStyle.get(styleKey) ?? 0,
        hourlyTarget:
          target && totalWorkingHour > 0 ? target.target / totalWorkingHour : 0,
        targetWorkingHour: totalWorkingHour,
        fullTarget: target?.target ?? 0,
        targetKey,
        moldings: target?.moldings ?? [],
      };
    });

  const actualGroupsByLine = new Map<string, Map<string, ActualOutput[]>>();

  for (const row of rows) {
    const lineGroups =
      actualGroupsByLine.get(row.line) ?? new Map<string, ActualOutput[]>();
    const groupKey = `${row.date}|${row.shift}`;
    const group = lineGroups.get(groupKey) ?? [];

    group.push(row);
    lineGroups.set(groupKey, group);
    actualGroupsByLine.set(row.line, lineGroups);
  }

  const targetGroupsByLine = new Map<string, Map<string, StyleTarget[]>>();

  for (const target of targetByPart.values()) {
    if (outputDate && target.date !== outputDate) continue;
    if (outputShift && target.shift !== outputShift) continue;

    const lineGroups =
      targetGroupsByLine.get(target.line) ?? new Map<string, StyleTarget[]>();
    const groupKey = `${target.date}|${target.shift}`;
    const group = lineGroups.get(groupKey) ?? [];

    group.push(target);
    lineGroups.set(groupKey, group);
    targetGroupsByLine.set(target.line, lineGroups);
  }

  const activeProblemsByLine = new Map<string, Problem[]>();

  for (const problem of problems) {
    if (problem.status === 'Finish Proses') continue;

    const lineProblems = activeProblemsByLine.get(problem.line) ?? [];
    lineProblems.push(problem);
    activeProblemsByLine.set(problem.line, lineProblems);
  }

  const tprData: Output[] = [];
  const dirbonData: Output[] = [];

  // Target menentukan line yang tampil. Actual hanya mengisi output per jam.
  for (const [line, lineGroups] of targetGroupsByLine) {
    const targets = selectLatestTargetGroup_([...lineGroups.values()]);

    if (!targets) continue;

    const groupKey = `${targets[0].date}|${targets[0].shift}`;
    const actualRows = actualGroupsByLine.get(line)?.get(groupKey) ?? [];
    const targetPartKeys = new Set(
      targets.map((target) =>
        createPartReferenceKey_(
          target.date,
          target.line,
          target.shift,
          target.style,
          target.prcs,
        ),
      ),
    );
    const targetStyleKeys = new Set(
      targets.map((target) =>
        createStyleReferenceKey_(
          target.date,
          target.line,
          target.shift,
          target.style,
        ),
      ),
    );
    const targetActualRows = actualRows.filter(
      (row) =>
        row.targetKey !== '' &&
        (targetPartKeys.has(row.targetKey) ||
          targetStyleKeys.has(row.targetKey)),
    );
    const lineSchedule = schedule?.lineSchedules.get(line);
    const currentHour = schedule
      ? (lineSchedule?.currentHour ?? 0)
      : targetActualRows.reduce((max, row) => Math.max(max, row.hour), 0);
    const hourChangedAt = lineSchedule?.hourChangedAt ?? '';
    const alertDelayMs =
      lineSchedule && lineSchedule.hourChangedAtTime > 0
        ? Math.max(
            0,
            lineSchedule.hourChangedAtTime +
              ALERT_TOLERANCE_MS -
              now.getTime(),
          )
        : 0;
    const actualRuns =
      targetActualRows.length > 0
        ? buildStyleRuns_(targetActualRows, currentHour, !isAuto)
        : [];
    const coveredTargetKeys = new Set<string>();

    for (const row of targetActualRows) {
      if (targetPartKeys.has(row.targetKey)) {
        coveredTargetKeys.add(row.targetKey);
        continue;
      }

      // Fallback style mencakup seluruh part pada style tersebut.
      for (const target of targets) {
        if (
          createStyleReferenceKey_(
            target.date,
            target.line,
            target.shift,
            target.style,
          ) === row.targetKey
        ) {
          coveredTargetKeys.add(
            createPartReferenceKey_(
              target.date,
              target.line,
              target.shift,
              target.style,
              target.prcs,
            ),
          );
        }
      }
    }

    const targetOnlyTargets = targets.filter(
      (target) =>
        !coveredTargetKeys.has(
          createPartReferenceKey_(
            target.date,
            target.line,
            target.shift,
            target.style,
            target.prcs,
          ),
        ),
    );
    const sequentialActualRuns =
      targetOnlyTargets.length > 0
        ? alignActualRunsToSequentialSchedule_(actualRuns)
        : actualRuns;
    const targetOnlyStartHour =
      targetOnlyTargets.length > 0 && actualRuns.length > 0
        ? Math.max(
            ...actualRuns.map((run) => resolveSequentialRunEndHour_(run)),
          ) + 1
        : 1;
    const runs = [
      ...sequentialActualRuns,
      ...buildTargetOnlyRuns_(
        targetOnlyTargets,
        wipByStyle,
        currentHour,
        !isAuto,
        targetOnlyStartHour,
      ),
    ].sort(
      (a, b) =>
        a.startHour - b.startHour ||
        a.style.localeCompare(b.style, 'id') ||
        a.parts.localeCompare(b.parts, 'id'),
    );

    if (runs.length === 0) continue;

    const totalOutput = runs.reduce((sum, run) => sum + run.totalOutput, 0);
    const totalTarget = runs.reduce((sum, run) => sum + run.totalTarget, 0);
    const lineProblems = activeProblemsByLine.get(line) ?? [];

    const entry: Output = {
      line,
      shift: targets[0].shift,
      currentHour,
      hourChangedAt,
      alertDelayMs,
      performance: totalTarget > 0 ? totalOutput / totalTarget : 0,
      data: runs,
      produksi: lineProblems.some((problem) => problem.pic === 'Produksi')
        ? 1
        : 0,
      mt: lineProblems.some((problem) => problem.pic === 'MT') ? 1 : 0,
      trainer: lineProblems.some((problem) => problem.pic === 'Trainer')
        ? 1
        : 0,
      qc: lineProblems.some((problem) => problem.pic === 'QC') ? 1 : 0,
      problems: lineProblems.map((problem) => problem.problem),
    };

    if (line.startsWith('T')) tprData.push(entry);
    if (line.startsWith('D')) dirbonData.push(entry);
  }

  tprData.sort((a, b) => a.line.localeCompare(b.line));
  dirbonData.sort((a, b) => a.line.localeCompare(b.line));

  return {
    outputs: { tpr: tprData, dirbon: dirbonData },
    problems,
    schedule: scheduleSnapshot,
  };
}
