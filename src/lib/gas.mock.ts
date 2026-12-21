import type {
  GasFunctions,
  Output,
  ScheduleSnapshot,
  Shift,
} from '../../shared/contracts';
import { createMockOutput } from '@/mocks/output';
import { createMockProblems } from '@/mocks/problem';
import { getProductionHour } from './shift';

function getShiftFromTimestamp(timestampTime: number): Shift {
  const hour = new Date(timestampTime).getHours();
  return hour >= 6 && hour < 19 ? '1' : '2';
}

function getDateKeyFromTimestamp(timestampTime: number): string {
  const value = new Date(timestampTime);
  const pad = (part: number) => String(part).padStart(2, '0');
  return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
}

function getMockSchedule(now = new Date()): ScheduleSnapshot {
  const currentShift = getShiftFromTimestamp(now.getTime());

  return {
    date: getDateKeyFromTimestamp(now.getTime()),
    currentShift,
  };
}

export const gasMock: GasFunctions = {
  getData: (filter) => {
    const date = filter?.date;
    const shift = filter?.shift;
    const now = new Date();
    const schedule = getMockSchedule(now);
    const baseHour = getProductionHour(now, schedule.currentShift);
    const currentHourForLine = (index: number) =>
      Math.max(0, baseHour - (index % 3));
    const filterByShift = (items: Output[]) =>
      shift ? items.filter((item) => item.shift === shift) : items;

    // Mock output tidak menyimpan tanggal, jadi filter tanggal hanya
    // disimulasikan pada daftar problem.
    const problems = createMockProblems().filter((problem) => {
      if (date && getDateKeyFromTimestamp(problem.timestampTime) !== date) {
        return false;
      }
      if (shift && getShiftFromTimestamp(problem.timestampTime) !== shift) {
        return false;
      }
      return true;
    });

    return {
      outputs: {
        tpr: filterByShift(
          Array.from({ length: 20 }, (_, i) =>
            createMockOutput(`T${i + 1}`, currentHourForLine(i)),
          ),
        ),
        dirbon: filterByShift(
          Array.from({ length: 5 }, (_, i) =>
            createMockOutput(`D${i + 1}`, currentHourForLine(i)),
          ),
        ),
      },
      problems,
      schedule,
    };
  },
  getOutstandingData: () => ({
    tpr: [],
    dirbon: [],
  }),
};
