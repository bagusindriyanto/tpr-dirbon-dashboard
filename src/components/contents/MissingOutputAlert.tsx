import { useGetDashboardData } from '@/api/getDashboardData';
import {
  playAlertSound,
  stopAlertSound,
  unlockAlertSound,
} from '@/lib/alertSound';
import { findMissingOutputs } from '@/lib/missingOutput';
import { findEmptyOutputSections } from '@/lib/missingTarget';
// import { cn } from '@/lib/utils';
import type { GetDataFilter, Output, Shift } from '@/types/output';
import {
  AlertTriangleIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  RefreshCwIcon,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
} from '../ui/alert-dialog';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';

const AUTO_ROTATE_MS = 15_000;
const LIVE_REFETCH_MS = 30_000;
const ALERT_SOUND_REPEAT_MS = 1_600;

const SHIFT_NAME = {
  '1': 'Pagi',
  '2': 'Malam',
} as const;

type MissingOutputAlertProps = {
  filter?: GetDataFilter;
};

type AlertItem = {
  section: 'tpr' | 'dirbon';
  line: string;
  shift: Shift;
  style: string;
  part: string;
  hours: number[];
};

type AlertGroup = {
  key: string;
  section: AlertItem['section'];
  line: string;
  shift: Shift;
  styles: { style: string; part: string; hours: number[] }[];
};

function itemKey(item: Pick<AlertItem, 'section' | 'line' | 'shift'>) {
  return `${item.section}|${item.line}|${item.shift}`;
}

function getDialogPageSize(): number {
  if (typeof window === 'undefined') return 4;

  if (window.innerHeight >= 1200) return 6;
  if (window.innerHeight >= 900) return 4;
  if (window.innerHeight >= 700) return 3;
  return 2;
}

function useDialogPageSize(): number {
  const [pageSize, setPageSize] = useState(getDialogPageSize);

  useEffect(() => {
    const updatePageSize = () => setPageSize(getDialogPageSize());

    window.addEventListener('resize', updatePageSize);
    return () => window.removeEventListener('resize', updatePageSize);
  }, []);

  return pageSize;
}

function groupItems(items: AlertItem[]): AlertGroup[] {
  const groups: AlertGroup[] = [];

  for (const item of items) {
    const key = itemKey(item);
    const last = groups[groups.length - 1];

    if (last && last.key === key) {
      last.styles.push({
        style: item.style,
        part: item.part,
        hours: item.hours,
      });
      continue;
    }

    groups.push({
      key,
      section: item.section,
      line: item.line,
      shift: item.shift,
      styles: [{ style: item.style, part: item.part, hours: item.hours }],
    });
  }

  return groups;
}

export default function MissingOutputAlert({
  filter,
}: MissingOutputAlertProps) {
  const isLive = !filter?.date && !filter?.shift;
  const refetchInterval = isLive ? LIVE_REFETCH_MS : undefined;
  const { data, isPending, isFetching, isError, refetch } = useGetDashboardData(
    filter,
    { refetchInterval },
  );
  const pageSize = useDialogPageSize();
  const [page, setPage] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [dismissedKey, setDismissedKey] = useState<string | null>(null);
  const [readyByLine, setReadyByLine] = useState<Record<string, string>>({});
  const schedule = data?.schedule ?? null;

  // Output hanya terbentuk dari target. Section yang array output-nya kosong
  // berarti target section tersebut belum terisi untuk tanggal/shift aktif.
  const emptySections = useMemo(() => {
    if (!isLive || !schedule || !data) return [];
    return findEmptyOutputSections(data.outputs);
  }, [data, isLive, schedule]);

  // Toleransi mengikuti `Waktu Perpindahan` masing-masing line. Server mengirim
  // sisa waktunya agar penjadwalan tidak bergantung pada jam browser.
  useEffect(() => {
    if (!isLive || !data) return;

    const timers = [...data.outputs.tpr, ...data.outputs.dirbon]
      .filter(
        (output) => output.alertDelayMs > 0 && output.hourChangedAt !== '',
      )
      .map((output) =>
        window.setTimeout(() => {
          setReadyByLine((previous) =>
            previous[output.line] === output.hourChangedAt
              ? previous
              : { ...previous, [output.line]: output.hourChangedAt },
          );
        }, output.alertDelayMs),
      );

    return () => {
      for (const timer of timers) window.clearTimeout(timer);
    };
  }, [data, isLive]);

  // Alert mengikuti jam berjalan masing-masing line dari sheet `Jam Ke`.
  // Satu item = satu style pada satu line. Line dengan banyak style dipecah
  // agar tidak memaksa dialog memanjang ke bawah.
  const items = useMemo(() => {
    if (!isLive) return [];

    if (!schedule) return [];

    // Selama toleransi berjalan, jam terbaru line belum dianggap wajib diisi.
    // Jam-jam sebelumnya yang masih kosong tetap ditampilkan.
    const isLineReady = (output: Output) =>
      output.alertDelayMs <= 0 ||
      readyByLine[output.line] === output.hourChangedAt;

    // Problem pada line + shift + jam yang sama juga dianggap sudah terisi.
    // Hanya problem dengan tanggal produksi berjalan yang dipakai agar problem
    // lama yang masih terbuka tidak ikut menutupi alert hari ini.
    const problemData = data?.problems ?? [];
    const coveredHours = new Set(
      problemData
        .filter((problem) => problem.date === schedule.date)
        .map((problem) => `${problem.line}|${problem.shift}|${problem.hour}`),
    );

    const missing = [
      ...findMissingOutputs(
        data?.outputs.tpr ?? [],
        'tpr',
        schedule,
        isLineReady,
      ),
      ...findMissingOutputs(
        data?.outputs.dirbon ?? [],
        'dirbon',
        schedule,
        isLineReady,
      ),
    ];

    return missing.flatMap((entry) => {
      const uncoveredHours = entry.hours.filter(
        ({ hour }) => !coveredHours.has(`${entry.line}|${entry.shift}|${hour}`),
      );

      if (uncoveredHours.length === 0) return [];

      const byStylePart = new Map<
        string,
        { style: string; part: string; hours: number[] }
      >();

      for (const { hour, style, part } of uncoveredHours) {
        const stylePartKey = JSON.stringify([style, part]);
        const item = byStylePart.get(stylePartKey) ?? {
          style,
          part,
          hours: [],
        };
        item.hours.push(hour);
        byStylePart.set(stylePartKey, item);
      }

      return [...byStylePart.values()].map(
        ({ style, part, hours }): AlertItem => ({
          section: entry.section,
          line: entry.line,
          shift: entry.shift,
          style,
          part,
          hours,
        }),
      );
    });
  }, [data, isLive, readyByLine, schedule]);

  const itemsKey = useMemo(
    () =>
      items
        .map(
          (item) =>
            `${itemKey(item)}|${item.style}|${item.part}|${item.hours.join(',')}`,
        )
        .join(';'),
    [items],
  );

  const targetKey =
    emptySections.length > 0 && schedule
      ? `target|${schedule.date}|${schedule.currentShift}|${emptySections.join(',')}`
      : '';
  const hasTargetEmpty = emptySections.length > 0;
  const hasOutputMissing = items.length > 0;
  const hasAlert = hasTargetEmpty || hasOutputMissing;
  const alertKey = [targetKey, itemsKey].filter(Boolean).join(';');

  // Setelah semua data terisi, izinkan alert muncul lagi untuk kasus baru.
  // Penyesuaian state saat render ini aman karena hanya terjadi satu kali
  // ketika daftar berubah menjadi kosong.
  if (!hasAlert && dismissedKey !== null) {
    setDismissedKey(null);
  }

  const open =
    isLive &&
    !isPending &&
    !isError &&
    hasAlert &&
    alertKey !== dismissedKey;

  const pageCount = Math.max(1, Math.ceil(items.length / pageSize));
  const safePage = Math.min(page, pageCount - 1);
  const pageItems = items.slice(
    safePage * pageSize,
    safePage * pageSize + pageSize,
  );
  const groups = groupItems(pageItems);
  const continuedKey =
    safePage > 0 && items[safePage * pageSize - 1]
      ? itemKey(items[safePage * pageSize - 1])
      : null;

  const lineCount = new Set(items.map(itemKey)).size;
  const hourCount = items.reduce((sum, item) => sum + item.hours.length, 0);
  const targetSummary = emptySections
    .map((section) => (section === 'tpr' ? 'TPR' : 'Dirbon'))
    .join(' & ');
  const dialogTitle =
    hasTargetEmpty && hasOutputMissing
      ? 'Data belum lengkap'
      : hasTargetEmpty
        ? 'Target belum diinput'
        : 'Output belum diinput';
  const dialogDescription =
    hasTargetEmpty && hasOutputMissing
      ? `${targetSummary} tanpa target · ${lineCount} line · ${hourCount} jam kosong`
      : hasTargetEmpty
        ? `Target ${targetSummary} belum diisi${
            schedule
              ? ` · ${schedule.date} · Shift ${SHIFT_NAME[schedule.currentShift]}`
              : ''
          }`
        : `${lineCount} line · ${hourCount} jam kosong`;

  useEffect(() => {
    if (!open || pageCount <= 1 || isPaused) return;

    const interval = window.setInterval(() => {
      setPage((value) => (value + 1) % pageCount);
    }, AUTO_ROTATE_MS);

    return () => window.clearInterval(interval);
  }, [isPaused, open, pageCount]);

  // Browser memblokir audio sebelum ada interaksi. Unlock sekali saat user
  // pertama kali mengklik atau menekan tombol di mana pun.
  useEffect(() => {
    const unlock = () => {
      void unlockAlertSound();
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };

    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);

    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  useEffect(() => {
    if (!open) return;

    let cancelled = false;

    const play = async () => {
      await unlockAlertSound();
      if (!cancelled) playAlertSound();
    };

    void play();
    const interval = window.setInterval(() => {
      void play();
    }, ALERT_SOUND_REPEAT_MS);

    return () => {
      cancelled = true;
      window.clearInterval(interval);
      stopAlertSound();
    };
  }, [open]);

  const goToPage = (nextPage: number) => {
    if (pageCount <= 1) return;
    setPage((nextPage + pageCount) % pageCount);
  };

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) setDismissedKey(alertKey);
      }}
    >
      {hasAlert && (
        <AlertDialogContent
          className="border-destructive/40"
          onMouseEnter={() => setIsPaused(true)}
          onMouseLeave={() => setIsPaused(false)}
        >
          <AlertDialogHeader>
            <AlertDialogMedia className="bg-destructive/10 text-destructive">
              <AlertTriangleIcon />
            </AlertDialogMedia>
            <AlertDialogTitle>{dialogTitle}</AlertDialogTitle>
            <AlertDialogDescription>
              {dialogDescription}
            </AlertDialogDescription>
          </AlertDialogHeader>

          <div className="flex max-h-[65vh] flex-col gap-2 overflow-y-auto pr-1">
            {emptySections.map((section) => (
              <section
                key={`target-${section}`}
                className="rounded-lg border border-destructive/20 bg-destructive/5 p-2.5"
              >
                <header className="mb-2 flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="text-sm font-bold leading-none">
                    {section === 'tpr' ? 'TPR' : 'Dirbon'}
                  </span>
                  <Badge variant="destructive">Target belum diisi</Badge>
                  {schedule && (
                    <span className="text-xs text-muted-foreground">
                      Shift {SHIFT_NAME[schedule.currentShift]}
                    </span>
                  )}
                </header>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Belum ada data target untuk section ini.
                </p>
              </section>
            ))}

            {groups.map((group) => {
              const isContinued = continuedKey === group.key;

              return (
                <section
                  key={group.key}
                  className="rounded-lg border border-destructive/20 bg-destructive/5 p-2.5"
                >
                  <header className="mb-2 flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="text-sm font-bold leading-none">
                      {group.line}
                    </span>
                    <Badge variant="outline" className="bg-background/60">
                      {group.section.toUpperCase()}
                    </Badge>
                    <span className="text-xs text-muted-foreground">
                      Shift {SHIFT_NAME[group.shift]}
                    </span>
                    {isContinued && (
                      <span className="text-xs italic text-muted-foreground">
                        (lanjutan)
                      </span>
                    )}
                  </header>

                  <div className="flex flex-col gap-1.5">
                    {group.styles.map((entry) => (
                      <div
                        key={`${entry.style}-${entry.part}`}
                        className="flex flex-wrap items-center gap-1.5"
                      >
                        <span
                          className="max-w-full truncate text-xs font-semibold"
                          title={
                            entry.part
                              ? `${entry.style} (${entry.part})`
                              : entry.style
                          }
                        >
                          {entry.style}
                          {entry.part ? ` (${entry.part})` : ''}
                        </span>
                        {entry.hours.map((hour) => (
                          <Badge key={hour} variant="destructive">
                            Jam ke-{hour}
                          </Badge>
                        ))}
                      </div>
                    ))}
                  </div>
                </section>
              );
            })}
          </div>

          {pageCount > 1 && (
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1">
                <Button
                  type="button"
                  variant="outline"
                  size="icon-sm"
                  onClick={() => goToPage(safePage - 1)}
                  aria-label="Halaman sebelumnya"
                >
                  <ChevronLeftIcon />
                </Button>
                <span className="min-w-14 text-center text-xs font-semibold tabular-nums text-muted-foreground">
                  {safePage + 1} / {pageCount}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="icon-sm"
                  onClick={() => goToPage(safePage + 1)}
                  aria-label="Halaman berikutnya"
                >
                  <ChevronRightIcon />
                </Button>
              </div>
            </div>
          )}

          <p className="text-xs leading-relaxed text-muted-foreground">
            {hasTargetEmpty ? (
              <>
                {hasOutputMissing
                  ? 'Target dan output di atas belum lengkap.'
                  : 'Target di atas belum diisi.'}{' '}
                <strong className="font-semibold text-foreground">
                  {hasOutputMissing
                    ? 'Mohon segera lengkapi target, lalu isi output atau problem agar popup segera tertutup.'
                    : 'Mohon segera lengkapi data target agar popup segera tertutup.'}
                </strong>
              </>
            ) : (
              <>
                Jam di atas sudah melewati toleransi.{' '}
                <strong className="font-semibold text-foreground">
                  Mohon untuk segera mengisi output atau problem agar popup
                  segera tertutup.
                </strong>
              </>
            )}
          </p>

          <AlertDialogFooter>
            <Button
              variant="outline"
              onClick={() => refetch()}
              disabled={isFetching}
            >
              <RefreshCwIcon
                className={isFetching ? 'animate-spin' : ''}
                data-icon="inline-start"
              />
              Refresh data
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      )}
    </AlertDialog>
  );
}
