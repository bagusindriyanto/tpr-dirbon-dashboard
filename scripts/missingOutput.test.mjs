import assert from 'node:assert/strict';
import test from 'node:test';
import { findMissingOutputs } from '../src/lib/missingOutput.ts';

function outputWithHours(hours) {
  return [
    {
      line: 'T01',
      shift: '1',
      performance: 0,
      data: [
        {
          id: 'T01-1',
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

const schedule = { currentHour: 9, currentShift: '1' };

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

  const missing = findMissingOutputs(outputWithHours(hours), 'tpr', {
    currentHour: 10,
    currentShift: '1',
  });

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

  const missing = findMissingOutputs(outputWithHours(hours), 'tpr', {
    currentHour: 2,
    currentShift: '1',
  });

  assert.deepEqual(
    missing[0]?.hours.map((entry) => entry.hour),
    [1, 2],
  );
});
