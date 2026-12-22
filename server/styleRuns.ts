function selectLatestTargetGroup_(
  groups: StyleTarget[][],
): StyleTarget[] | null {
  if (groups.length === 0) return null;

  const currentShift = resolveShiftAt_(new Date());
  const sorted = [...groups].sort((a, b) => {
    const dateOrder = b[0].date.localeCompare(a[0].date);
    if (dateOrder !== 0) return dateOrder;
    return b[0].shift.localeCompare(a[0].shift);
  });
  const latestDate = sorted[0][0].date;
  const latestDateGroups = sorted.filter(
    (group) => group[0].date === latestDate,
  );

  return (
    latestDateGroups.find((group) => group[0].shift === currentShift) ??
    latestDateGroups[0]
  );
}

function buildStyleRuns_(
  rows: ActualOutput[],
  currentHour: number,
  useFullTarget: boolean,
): StyleRun[] {
  const sorted = [...rows].sort(
    (a, b) =>
      a.hour - b.hour ||
      a.style.localeCompare(b.style, 'id') ||
      a.parts.localeCompare(b.parts, 'id'),
  );
  const segments: {
    key: string;
    rows: ActualOutput[];
    firstHour: number;
  }[] = [];

  for (const row of sorted) {
    const key = JSON.stringify([row.style, row.parts]);
    const current = segments[segments.length - 1];
    const previous = current?.rows[current.rows.length - 1];

    if (
      !current ||
      !previous ||
      previous.style !== row.style ||
      previous.parts !== row.parts
    ) {
      segments.push({ key, rows: [row], firstHour: row.hour });
      continue;
    }

    current.rows.push(row);
  }

  const segmentData = segments.map((segment, index) => {
    const first = segment.rows[0];
    const last = segment.rows[segment.rows.length - 1];
    // Segmen pertama dimulai dari jam 1 agar jam kosong sebelum actual
    // pertama tetap terdeteksi sebagai output yang belum diinput.
    const startHour = index === 0 ? 1 : first.hour;
    // Segmen yang mulai di jam yang sama (mis. beberapa part pada satu jam)
    // tidak boleh saling memotong. Cari jam berikutnya yang lebih besar.
    const nextStartHour = segments
      .slice(index + 1)
      .find((candidate) => candidate.firstHour > first.hour)?.firstHour;
    const displayEndHour =
      nextStartHour !== undefined
        ? nextStartHour - 1
        : Math.max(currentHour, last.hour);
    const elapsedHour = Math.max(
      0,
      Math.min(displayEndHour, currentHour) - startHour + 1,
    );
    const rowsByHour = new Map(segment.rows.map((row) => [row.hour, row]));

    // Gap jam di tengah segmen tetap dianggap jam produksi, sehingga jam yang
    // tidak memiliki baris diisi dengan output/repair/reject 0.
    const hours: StyleHour[] = Array.from(
      { length: Math.max(0, displayEndHour - startHour + 1) },
      (_, hourIndex) => {
        const hour = startHour + hourIndex;
        const row = rowsByHour.get(hour);

        return {
          hour,
          output: row?.output ?? 0,
          repair: row?.repair ?? 0,
          reject: row?.reject ?? 0,
          hasData: row?.hasData ?? false,
        };
      },
    );

    return {
      key: segment.key,
      rows: segment.rows,
      startHour,
      endHour: displayEndHour,
      elapsedHour,
      hours,
    };
  });

  // Style+part yang muncul lagi setelah style/part lain digabung menjadi satu
  // run. Jam milik run lain tidak ikut dimasukkan ke run ini.
  const groupedSegments = new Map<string, (typeof segmentData)[number][]>();

  for (const segment of segmentData) {
    const grouped = groupedSegments.get(segment.key) ?? [];
    grouped.push(segment);
    groupedSegments.set(segment.key, grouped);
  }

  return [...groupedSegments.values()].map((runSegments) => {
    const firstSegment = runSegments[0];
    const lastSegment = runSegments[runSegments.length - 1];
    const first = firstSegment.rows[0];
    const last = lastSegment.rows[lastSegment.rows.length - 1];
    const elapsedHour = runSegments.reduce(
      (sum, segment) => sum + segment.elapsedHour,
      0,
    );
    const targetWorkingHour =
      first.targetWorkingHour > 0 ? first.targetWorkingHour : elapsedHour;
    const workingHour = Math.min(elapsedHour, targetWorkingHour);
    const plannedWorkingHour =
      first.targetWorkingHour > 0
        ? Math.min(PRODUCTION_HOURS, first.targetWorkingHour)
        : PRODUCTION_HOURS;
    const hoursByHour = new Map<number, StyleHour>();

    for (const segment of runSegments) {
      for (const entry of segment.hours) {
        const current = hoursByHour.get(entry.hour);

        if (!current) {
          hoursByHour.set(entry.hour, { ...entry });
          continue;
        }

        current.output += entry.output;
        current.repair += entry.repair;
        current.reject += entry.reject;
        current.hasData = Boolean(current.hasData || entry.hasData);
      }
    }

    const hours = [...hoursByHour.values()]
      .sort((a, b) => a.hour - b.hour)
      .map((entry, index) => ({
        ...entry,
        // JK adalah durasi jam kerja run, bukan jam absolut. Jam setelah
        // sejumlah JK jam milik run tidak diwajibkan punya output.
        expected: index < plannedWorkingHour,
      }));
    const totalOutput = hours.reduce((sum, hour) => sum + hour.output, 0);
    const totalRepair = hours.reduce((sum, hour) => sum + hour.repair, 0);
    const totalReject = hours.reduce((sum, hour) => sum + hour.reject, 0);
    const hourlyTarget = first.hourlyTarget;
    // Saat filter tanggal/shift aktif, target tidak boleh dipotong oleh jam
    // actual terakhir. Gunakan target komitmen hari dari sheet target.
    const totalTarget = useFullTarget
      ? first.fullTarget
      : hourlyTarget * workingHour;
    const manPower = last.manPower;

    return {
      id: `${first.line}-${first.date}-${first.shift}-${first.style}-${first.parts || 'no-part'}`,
      style: first.style,
      parts: first.parts,
      operator: first.operator,
      moldings: first.moldings,
      startHour: Math.min(...runSegments.map((segment) => segment.startHour)),
      endHour: Math.max(...runSegments.map((segment) => segment.endHour)),
      hourlyTarget,
      totalTarget,
      totalOutput,
      totalRepair,
      totalReject,
      manPower,
      targetWorkingHour,
      workingHour,
      manHour: manPower * targetWorkingHour,
      wip: last.wip,
      performance: totalTarget > 0 ? totalOutput / totalTarget : 0,
      hours,
    };
  });
}

// Urutan kerja style per line dianggap sequential mengikuti blok JK rencana.
// Actual yang melewati JK tetap dihitung sampai jam data terakhirnya agar jam
// style berikutnya ikut bergeser dan tidak menimpa output yang sudah ada.
function resolveSequentialRunEndHour_(run: StyleRun): number {
  const targetWorkingHour =
    run.targetWorkingHour > 0 ? run.targetWorkingHour : PRODUCTION_HOURS;
  const plannedEndHour = Math.min(
    PRODUCTION_HOURS,
    run.startHour + Math.max(1, Math.ceil(targetWorkingHour)) - 1,
  );
  const lastDataHour = run.hours.reduce(
    (max, entry) =>
      entry.hasData ||
      entry.output !== 0 ||
      entry.repair !== 0 ||
      entry.reject !== 0
        ? Math.max(max, entry.hour)
        : max,
    0,
  );

  return Math.max(
    Math.min(run.startHour, PRODUCTION_HOURS),
    plannedEndHour,
    lastDataHour,
  );
}

// Saat ada target-only setelah run actual, jam aktual setelah batas blok
// rencana tidak boleh tetap dimiliki run actual karena akan tumpang tindih
// dengan style berikutnya. Data aktual setelah JK tetap dipertahankan.
function alignActualRunsToSequentialSchedule_(runs: StyleRun[]): StyleRun[] {
  return runs.map((run) => {
    const endHour = resolveSequentialRunEndHour_(run);
    const hours = run.hours
      .filter((entry) => entry.hour <= endHour)
      .map((entry) => ({ ...entry }));
    const totalOutput = hours.reduce((sum, hour) => sum + hour.output, 0);
    const totalRepair = hours.reduce((sum, hour) => sum + hour.repair, 0);
    const totalReject = hours.reduce((sum, hour) => sum + hour.reject, 0);

    return {
      ...run,
      endHour: hours[hours.length - 1]?.hour ?? run.startHour,
      hours,
      totalOutput,
      totalRepair,
      totalReject,
      performance: run.totalTarget > 0 ? totalOutput / run.totalTarget : 0,
    };
  });
}

// Target ada tetapi actual untuk style tersebut belum ada. Tampilkan card
// dengan target kumulatif mengikuti jam berjalan (dibatasi JK), sama seperti
// run ber-actual, dan jam produksi yang menjadi blok style tersebut berstatus
// belum ada data. Style target-only juga disusun sequential setelah JK style
// sebelumnya; jika tidak ada sisa jam, run tetap dibuat dengan hours kosong.
function buildTargetOnlyRuns_(
  targets: StyleTarget[],
  wipByStyle: Map<string, number>,
  currentHour: number,
  useFullTarget: boolean,
  initialStartHour = 1,
): StyleRun[] {
  let cursor = Math.max(1, initialStartHour);
  const schedule = targets.map((target) => {
    const targetWorkingHour =
      target.totalWorkingHour > 0
        ? target.totalWorkingHour
        : PRODUCTION_HOURS;
    const startHour = cursor;
    const availableHour = Math.max(0, PRODUCTION_HOURS - startHour + 1);
    const plannedWorkingHour = Math.min(availableHour, targetWorkingHour);
    // Jam blok dihitung bulat ke atas agar JK pecahan tetap mendapat slot jam.
    const blockHour = Math.max(
      0,
      Math.min(availableHour, Math.ceil(targetWorkingHour)),
    );

    cursor = startHour + blockHour;

    return { target, startHour, plannedWorkingHour };
  });

  return schedule.map(({ target, startHour, plannedWorkingHour }, index) => {
    const hourlyTarget =
      target.totalWorkingHour > 0 ? target.target / target.totalWorkingHour : 0;
    const targetWorkingHour =
      target.totalWorkingHour > 0 ? target.totalWorkingHour : PRODUCTION_HOURS;
    const nextStartHour = schedule[index + 1]?.startHour;
    const endHour =
      nextStartHour !== undefined
        ? Math.min(PRODUCTION_HOURS, nextStartHour - 1)
        : PRODUCTION_HOURS;
    const hours: StyleHour[] = Array.from(
      { length: Math.max(0, endHour - startHour + 1) },
      (_, hourIndex) => ({
        hour: startHour + hourIndex,
        output: 0,
        repair: 0,
        reject: 0,
        hasData: false,
        expected: hourIndex < plannedWorkingHour,
      }),
    );
    const elapsedHour = Math.max(
      0,
      Math.min(currentHour, PRODUCTION_HOURS) - startHour + 1,
    );
    const workingHour = Math.min(elapsedHour, targetWorkingHour);

    return {
      id: `${target.line}-${target.date}-${target.shift}-${target.style}-${target.parts || 'no-part'}`,
      style: target.style,
      parts: target.parts,
      operator: target.operator,
      moldings: target.moldings,
      startHour,
      endHour,
      hourlyTarget,
      totalTarget: useFullTarget ? target.target : hourlyTarget * workingHour,
      totalOutput: 0,
      totalRepair: 0,
      totalReject: 0,
      manPower: target.manPower,
      targetWorkingHour,
      workingHour,
      manHour: target.manPower * targetWorkingHour,
      wip:
        wipByStyle.get(
          createStyleReferenceKey_(
            target.date,
            target.line,
            target.shift,
            target.style,
          ),
        ) ?? 0,
      performance: 0,
      hours,
    };
  });
}
