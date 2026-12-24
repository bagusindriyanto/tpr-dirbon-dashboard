import type { Output, ScheduleSnapshot, Shift } from '@/types/output';

export type MissingOutputSection = 'tpr' | 'dirbon';

export type MissingOutputHour = {
  hour: number;
  style: string;
  part: string;
};

export type MissingOutput = {
  section: MissingOutputSection;
  line: string;
  shift: Shift;
  hours: MissingOutputHour[];
};

/**
 * Kumpulkan jam produksi yang belum memiliki input. Jam dicek sampai
 * `currentHour` line dari sheet `Jam Ke`, kecuali saat toleransi line masih
 * berjalan: jam terbaru (`currentHour`) ditahan dan hanya jam sebelumnya yang
 * dicek. Jam harus masih termasuk rencana kerja run (`expected !== false`).
 * Jam dengan output 0 yang memang diisi tidak dianggap hilang karena `hasData`
 * bernilai true.
 */
export function findMissingOutputs(
  outputs: Output[],
  section: MissingOutputSection,
  schedule: Pick<ScheduleSnapshot, 'currentShift'> | null,
  isLineReady: (output: Output) => boolean = () => true,
): MissingOutput[] {
  if (!schedule) return [];

  const shift = schedule.currentShift;

  return outputs
    .filter((output) => output.shift === shift)
    .map((output) => {
      const currentHour = isLineReady(output)
        ? output.currentHour
        : Math.max(0, output.currentHour - 1);
      const hours =
        currentHour <= 0
          ? []
          : output.data
              .flatMap((run) =>
                run.hours
                  .filter(
                    (entry) =>
                      entry.hasData === false &&
                      entry.expected !== false &&
                      entry.hour <= currentHour,
                  )
                  .map((entry) => ({
                    hour: entry.hour,
                    style: run.style,
                    part: run.parts,
                  })),
              )
              .sort((a, b) => a.hour - b.hour);

      return { section, line: output.line, shift, hours };
    })
    .filter((output) => output.hours.length > 0)
    .sort((a, b) => a.line.localeCompare(b.line, 'id', { numeric: true }));
}
