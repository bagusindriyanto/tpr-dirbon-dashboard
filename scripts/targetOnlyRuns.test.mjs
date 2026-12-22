import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

// File server adalah script global Apps Script (tanpa import/export), jadi
// fungsi backend tidak bisa diimpor langsung. Transpile file yang dibutuhkan
// lalu jalankan dalam satu konteks agar deklarasi globalnya tersedia.
function loadBuildTargetOnlyRuns_() {
  const serverDirectory = new URL('../server/', import.meta.url);
  const configSource = readFileSync(new URL('config.ts', serverDirectory), 'utf8');
  const productionHours = configSource.match(/const PRODUCTION_HOURS = (\d+);/)?.[1];
  assert.ok(productionHours, 'PRODUCTION_HOURS tidak ditemukan di server/config.ts');

  const code = ['sheetColumns.ts', 'schedule.ts', 'styleRuns.ts']
    .map((file) => {
      const source = readFileSync(new URL(file, serverDirectory), 'utf8');
      return ts.transpileModule(source, {
        compilerOptions: {
          target: ts.ScriptTarget.ES2022,
          module: ts.ModuleKind.None,
        },
      }).outputText;
    })
    .join('\n');

  const context = vm.createContext({});
  vm.runInContext(
    [
      `const PRODUCTION_HOURS = ${productionHours};`,
      code,
      'globalThis.buildTargetOnlyRuns_ = buildTargetOnlyRuns_;',
      'globalThis.resolveSequentialRunEndHour_ = resolveSequentialRunEndHour_;',
      'globalThis.alignActualRunsToSequentialSchedule_ = alignActualRunsToSequentialSchedule_;',
    ].join('\n'),
    context,
  );
  return {
    buildTargetOnlyRuns_: context.buildTargetOnlyRuns_,
    resolveSequentialRunEndHour_: context.resolveSequentialRunEndHour_,
    alignActualRunsToSequentialSchedule_:
      context.alignActualRunsToSequentialSchedule_,
  };
}

const {
  buildTargetOnlyRuns_,
  resolveSequentialRunEndHour_,
  alignActualRunsToSequentialSchedule_,
} = loadBuildTargetOnlyRuns_();

function makeTarget(overrides = {}) {
  return {
    date: '2026-12-18',
    line: 'T01',
    shift: '1',
    style: 'STYLE-A',
    prcs: 'PRC1',
    parts: '(Part A)',
    target: 700,
    totalWorkingHour: 7,
    operator: 'OP',
    manPower: 5,
    moldings: [],
    ...overrides,
  };
}

function buildRun(currentHour, useFullTarget, overrides, initialStartHour) {
  const [run] = buildTargetOnlyRuns_(
    [makeTarget(overrides)],
    new Map(),
    currentHour,
    useFullTarget,
    initialStartHour,
  );
  return run;
}

test('target kumulatif mengikuti jam berjalan saat output masih kosong', () => {
  const run = buildRun(2, false);

  assert.equal(run.hourlyTarget, 100);
  assert.equal(run.targetWorkingHour, 7);
  assert.equal(run.workingHour, 2);
  assert.equal(run.totalTarget, 200);
  assert.equal(run.totalOutput, 0);
});

test('target kumulatif nol sebelum jam produksi pertama', () => {
  const run = buildRun(0, false);

  assert.equal(run.workingHour, 0);
  assert.equal(run.totalTarget, 0);
});

test('target kumulatif tidak melewati target penuh setelah JK selesai', () => {
  const run = buildRun(9, false);

  assert.equal(run.workingHour, 7);
  assert.equal(run.totalTarget, 700);
});

test('mode filter tetap memakai target komitmen penuh', () => {
  const run = buildRun(2, true);

  assert.equal(run.totalTarget, 700);
});

test('flag expected tetap mengikuti JK rencana, bukan jam berjalan', () => {
  const run = buildRun(2, false);

  assert.equal(run.hours.length, 10);
  // Array.from menghasilkan array realm utama; array dari konteks VM
  // memiliki prototype berbeda sehingga gagal pada deepStrictEqual.
  assert.deepEqual(
    Array.from(run.hours)
      .filter((entry) => entry.expected)
      .map((entry) => entry.hour),
    [1, 2, 3, 4, 5, 6, 7],
  );
  assert.ok(run.hours.every((entry) => !entry.hasData && entry.output === 0));
});

test('target-only berurutan dimulai setelah JK target sebelumnya', () => {
  const [first, second] = buildTargetOnlyRuns_(
    [
      makeTarget({ style: 'STYLE-A', target: 500, totalWorkingHour: 5 }),
      makeTarget({
        style: 'STYLE-B',
        parts: '(Part B)',
        target: 300,
        totalWorkingHour: 3,
      }),
    ],
    new Map(),
    6,
    false,
  );

  assert.equal(first.startHour, 1);
  assert.equal(first.endHour, 5);
  assert.deepEqual(
    Array.from(first.hours).map((entry) => entry.hour),
    [1, 2, 3, 4, 5],
  );
  assert.equal(first.totalTarget, 500);
  assert.equal(first.workingHour, 5);

  assert.equal(second.startHour, 6);
  assert.equal(second.endHour, 10);
  assert.deepEqual(
    Array.from(second.hours).map((entry) => entry.hour),
    [6, 7, 8, 9, 10],
  );
  assert.deepEqual(
    Array.from(second.hours)
      .filter((entry) => entry.expected)
      .map((entry) => entry.hour),
    [6, 7, 8],
  );
  assert.equal(second.workingHour, 1);
  assert.equal(second.totalTarget, 100);
});

test('target-only mulai dari jam setelah actual sesuai JK rencana', () => {
  const run = buildRun(7, false, { target: 500, totalWorkingHour: 5 }, 6);

  assert.equal(run.startHour, 6);
  assert.equal(run.endHour, 10);
  assert.deepEqual(
    Array.from(run.hours).map((entry) => entry.hour),
    [6, 7, 8, 9, 10],
  );
  assert.equal(run.workingHour, 2);
  assert.equal(run.totalTarget, 200);
});

test('target-only tanpa sisa jam tetap dibuat dengan hours kosong', () => {
  const run = buildRun(10, true, { target: 700, totalWorkingHour: 7 }, 11);

  assert.equal(run.startHour, 11);
  assert.equal(run.endHour, 10);
  assert.equal(run.hours.length, 0);
  assert.equal(run.workingHour, 0);
  assert.equal(run.totalTarget, 700);
});

test('actual dipotong di batas blok rencana saat ada target-only berikutnya', () => {
  const hours = Array.from({ length: 6 }, (_, index) => ({
    hour: index + 1,
    output: index < 3 ? 10 : 0,
    repair: 0,
    reject: 0,
    hasData: index < 3,
    expected: index < 5,
  }));
  const run = {
    id: 'T01-2026-12-18-1-STYLE-A-(Part A)',
    style: 'STYLE-A',
    parts: '(Part A)',
    operator: 'OP',
    moldings: [],
    startHour: 1,
    endHour: 6,
    hourlyTarget: 100,
    totalTarget: 500,
    totalOutput: 30,
    totalRepair: 0,
    totalReject: 0,
    manPower: 5,
    targetWorkingHour: 5,
    workingHour: 5,
    manHour: 25,
    wip: 0,
    performance: 0.06,
    hours,
  };

  assert.equal(resolveSequentialRunEndHour_(run), 5);

  const [aligned] = alignActualRunsToSequentialSchedule_([run]);
  assert.equal(aligned.endHour, 5);
  assert.deepEqual(
    Array.from(aligned.hours).map((entry) => entry.hour),
    [1, 2, 3, 4, 5],
  );
  assert.equal(aligned.totalOutput, 30);

  const extended = {
    ...run,
    hours: hours.map((entry) => ({
      ...entry,
      output: entry.hour <= 3 || entry.hour === 7 ? 10 : 0,
      hasData: entry.hour <= 3 || entry.hour === 7,
    })).concat({
      hour: 7,
      output: 10,
      repair: 0,
      reject: 0,
      hasData: true,
      expected: false,
    }),
  };
  assert.equal(resolveSequentialRunEndHour_(extended), 7);
});
