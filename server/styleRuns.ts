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

// Target ada tetapi actual untuk style tersebut belum ada. Tampilkan card
// dengan target kumulatif mengikuti jam berjalan (dibatasi JK), sama seperti
// run ber-actual, dan seluruh jam produksi berstatus belum ada data.
function buildTargetOnlyRuns_(
  targets: StyleTarget[],
  wipByStyle: Map<string, number>,
  currentHour: number,
  useFullTarget: boolean,
): StyleRun[] {
  return targets.map((target) => {
    const hourlyTarget =
      target.totalWorkingHour > 0 ? target.target / target.totalWorkingHour : 0;
    const targetWorkingHour =
      target.totalWorkingHour > 0 ? target.totalWorkingHour : PRODUCTION_HOURS;
    const plannedWorkingHour = Math.min(PRODUCTION_HOURS, targetWorkingHour);
    // Run target-only selalu mulai dari jam 1, jadi jam berjalan saat ini
    // adalah elapsed hour-nya.
    const elapsedHour = Math.max(0, Math.min(currentHour, PRODUCTION_HOURS));
    const workingHour = Math.min(elapsedHour, targetWorkingHour);
    const hours: StyleHour[] = Array.from(
      { length: PRODUCTION_HOURS },
      (_, index) => ({
        hour: index + 1,
        output: 0,
        repair: 0,
        reject: 0,
        hasData: false,
        expected: index < plannedWorkingHour,
      }),
    );

    return {
      id: `${target.line}-${target.date}-${target.shift}-${target.style}-${target.parts || 'no-part'}`,
      style: target.style,
      parts: target.parts,
      operator: target.operator,
      moldings: target.moldings,
      startHour: 1,
      endHour: PRODUCTION_HOURS,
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
