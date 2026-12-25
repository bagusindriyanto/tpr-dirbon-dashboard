import type { GetDataResult } from '@/types/output';

export type OutputSection = keyof GetDataResult['outputs'];

const OUTPUT_SECTIONS = [
  'tpr',
  'dirbon',
] as const satisfies readonly OutputSection[];

/**
 * Section yang belum memiliki data output sama sekali. Karena output hanya
 * dibentuk dari target, section kosong berarti target section tersebut belum
 * terisi untuk tanggal/shift aktif.
 */
export function findEmptyOutputSections(
  outputs: GetDataResult['outputs'],
): OutputSection[] {
  return OUTPUT_SECTIONS.filter((section) => outputs[section].length === 0);
}
