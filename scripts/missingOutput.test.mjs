import assert from 'node:assert/strict';
import test from 'node:test';
import { findMissingOutputs } from '../src/lib/missingOutput.ts';

function outputWithHours(
  hours,
  currentHour = 9,
  line = 'T01',
  { hourChangedAt = '', alertDelayMs = 0 } = {},
) {
  return [
    {
      line,
      shift: '1',
      currentHour,
      hourChangedAt,
      alertDelayMs,
      performance: 0,
      data: [
        {
          id: `${line}-1`,
          style: 'STYLE-A',
          parts: '',
          hours,
        },
      ],
      produksi: 0,
      mt: 0,
      trainer: 0,
      qc: 0,
      problems: [],
    },
  ];
}

const schedule = { currentShift: '1' };
const missingHours = (count) =>
  Array.from({ length: count }, (_, index) => ({
    hour: index + 1,
    output: 0,
    repair: 0,
    reject: 0,
    hasData: false,
    expected: true,
  }));

test('jam setelah JK tidak dianggap output hilang', () => {
  const hours = Array.from({ length: 9 }, (_, index) => ({
    hour: index + 1,
    output: index < 7 ? 10 : 0,
    repair: 0,
    reject: 0,
    hasData: index < 7,
    expected: index < 7,
  }));

  const missing = findMissingOutputs(outputWithHours(hours), 'tpr', schedule);

  assert.deepEqual(missing, []);
});

test('JK dihitung sebagai durasi dari jam mulai run', () => {
  const hours = [8, 9, 10].map((hour) => ({
    hour,
    output: hour === 8 ? 10 : 0,
    repair: 0,
    reject: 0,
    hasData: hour === 8,
    expected: true,
  }));

  const missing = findMissingOutputs(
    outputWithHours(hours, 10),
    'tpr',
    schedule,
  );

  assert.deepEqual(
    missing[0]?.hours.map((entry) => entry.hour),
    [9, 10],
  );
});

test('jam tanpa penanda expected tetap dianggap wajib', () => {
  const hours = [1, 2].map((hour) => ({
    hour,
    output: 0,
    repair: 0,
    reject: 0,
    hasData: false,
  }));

  const missing = findMissingOutputs(
    outputWithHours(hours, 2),
    'tpr',
    schedule,
  );

  assert.deepEqual(
    missing[0]?.hours.map((entry) => entry.hour),
    [1, 2],
  );
});

test('batas jam mengikuti currentHour masing-masing line', () => {
  const missing = findMissingOutputs(
    [
      ...outputWithHours(missingHours(4), 2, 'T01'),
      ...outputWithHours(missingHours(4), 4, 'T02'),
    ],
    'tpr',
    schedule,
  );

  assert.deepEqual(
    missing.map((entry) => [
      entry.line,
      entry.hours.map((hour) => hour.hour),
    ]),
    [
      ['T01', [1, 2]],
      ['T02', [1, 2, 3, 4]],
    ],
  );
});

test('toleransi menahan jam terbaru saat line belum siap', () => {
  const missing = findMissingOutputs(
    outputWithHours(missingHours(4), 4, 'T01', {
      hourChangedAt: '22/12/2026 10:00:00',
      alertDelayMs: 10 * 60 * 1000,
    }),
    'tpr',
    schedule,
    (output) => output.alertDelayMs <= 0,
  );

  assert.deepEqual(
    missing[0]?.hours.map((entry) => entry.hour),
    [1, 2, 3],
  );
});

test('line yang sudah melewati toleransi memeriksa jam terbaru', () => {
  const missing = findMissingOutputs(
    outputWithHours(missingHours(4), 4, 'T01', {
      hourChangedAt: '22/12/2026 10:00:00',
      alertDelayMs: 0,
    }),
    'tpr',
    schedule,
    (output) => output.alertDelayMs <= 0,
  );

  assert.deepEqual(
    missing[0]?.hours.map((entry) => entry.hour),
    [1, 2, 3, 4],
  );
});

test('selama toleransi hanya jam terbaru yang kosong tidak memicu alert', () => {
  const hours = [1, 2, 3, 4].map((hour) => ({
    hour,
    output: hour < 4 ? 10 : 0,
    repair: 0,
    reject: 0,
    hasData: hour < 4,
    expected: true,
  }));
  const isLineReady = (output) => output.alertDelayMs <= 0;

  const pending = findMissingOutputs(
    outputWithHours(hours, 4, 'T01', {
      hourChangedAt: '22/12/2026 10:00:00',
      alertDelayMs: 10 * 60 * 1000,
    }),
    'tpr',
    schedule,
    isLineReady,
  );
  const ready = findMissingOutputs(
    outputWithHours(hours, 4, 'T01', {
      hourChangedAt: '22/12/2026 10:00:00',
      alertDelayMs: 0,
    }),
    'tpr',
    schedule,
    isLineReady,
  );

  assert.deepEqual(pending, []);
  assert.deepEqual(
    ready[0]?.hours.map((entry) => entry.hour),
    [4],
  );
});

test('status toleransi dihitung per line', () => {
  const missing = findMissingOutputs(
    [
      ...outputWithHours(missingHours(3), 3, 'T01', {
        hourChangedAt: '22/12/2026 10:00:00',
        alertDelayMs: 10 * 60 * 1000,
      }),
      ...outputWithHours(missingHours(3), 3, 'T02', {
        hourChangedAt: '22/12/2026 10:00:00',
        alertDelayMs: 0,
      }),
    ],
    'tpr',
    schedule,
    (output) => output.alertDelayMs <= 0,
  );

  assert.deepEqual(
    missing.map((entry) => [
      entry.line,
      entry.hours.map((hour) => hour.hour),
    ]),
    [
      ['T01', [1, 2]],
      ['T02', [1, 2, 3]],
    ],
  );
});
