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
    ].join('\n'),
    context,
  );
  return context.buildTargetOnlyRuns_;
}

const buildTargetOnlyRuns_ = loadBuildTargetOnlyRuns_();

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

function buildRun(currentHour, useFullTarget, overrides) {
  const [run] = buildTargetOnlyRuns_(
    [makeTarget(overrides)],
    new Map(),
    currentHour,
    useFullTarget,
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
