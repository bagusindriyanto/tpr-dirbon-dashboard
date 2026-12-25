import assert from 'node:assert/strict';
import test from 'node:test';
import { findEmptyOutputSections } from '../src/lib/missingTarget.ts';

const filled = [{ line: 'T01' }];

test('mendeteksi section TPR kosong saja', () => {
  assert.deepEqual(
    findEmptyOutputSections({ tpr: [], dirbon: filled }),
    ['tpr'],
  );
});

test('mendeteksi section Dirbon kosong saja', () => {
  assert.deepEqual(
    findEmptyOutputSections({ tpr: filled, dirbon: [] }),
    ['dirbon'],
  );
});

test('mendeteksi kedua section kosong', () => {
  assert.deepEqual(findEmptyOutputSections({ tpr: [], dirbon: [] }), [
    'tpr',
    'dirbon',
  ]);
});

test('tidak ada section kosong saat keduanya terisi', () => {
  assert.deepEqual(
    findEmptyOutputSections({ tpr: filled, dirbon: filled }),
    [],
  );
});
