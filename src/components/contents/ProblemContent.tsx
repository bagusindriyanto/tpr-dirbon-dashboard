import { useGetProblems } from '@/api/getProblems';
import type { GetDataFilter } from '@/types/output';
import type {
  Problem,
  ProblemPIC,
  ProblemStatus,
  Shift,
} from '@/types/problem';
import { cn } from '@/lib/utils';
import {
  BadgeCheckIcon,
  CircleCheckIcon,
  CircleDashedIcon,
  ClockIcon,
  LoaderCircleIcon,
  MoonIcon,
  PackageIcon,
  RefreshCwIcon,
  SunIcon,
  TriangleAlertIcon,
  UserCog2Icon,
  WrenchIcon,
} from 'lucide-react';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import {
  Card,
  // CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from '../ui/card';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '../ui/empty';
import { Skeleton } from '../ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '../ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../ui/tabs';

const SKELETON_ROWS = 5;
const COLUMN_COUNT = 8;

type ProblemTabValue = 'active' | 'finished';

const SHIFT_BADGE_CLASSES: Record<Shift, string> = {
  '1': 'border-amber-300 bg-amber-100 text-amber-800 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-300',
  '2': 'border-violet-300 bg-violet-100 text-violet-800 dark:border-violet-700 dark:bg-violet-950 dark:text-violet-300',
};

const PIC_BADGE_CLASSES: Record<ProblemPIC, string> = {
  MT: 'border-zinc-300 bg-zinc-100 text-zinc-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300',
  QC: 'border-orange-300 bg-orange-100 text-orange-700 dark:border-orange-700 dark:bg-orange-950/60 dark:text-orange-300',
  Trainer:
    'border-pink-300 bg-pink-100 text-pink-700 dark:border-pink-700 dark:bg-pink-950/60 dark:text-pink-300',
  Produksi:
    'border-blue-300 bg-blue-100 text-blue-700 dark:border-blue-700 dark:bg-blue-950/60 dark:text-blue-300',
};

const STATUS_BADGE_CLASSES: Record<ProblemStatus, string> = {
  'Belum Proses':
    'border-danger/40 bg-danger/15 text-red-700 dark:text-red-300',
  'Dalam Proses':
    'border-warning/40 bg-warning/15 text-amber-700 dark:text-warning',
  Selesai: 'border-success/40 bg-success/15 text-emerald-700 dark:text-success',
};

function ShiftBadge({ shift }: { shift: Shift }) {
  return (
    <Badge className={SHIFT_BADGE_CLASSES[shift]}>
      {shift === '1' ? (
        <SunIcon data-icon="inline-start" />
      ) : (
        <MoonIcon data-icon="inline-start" />
      )}
      {shift === '1' ? 'Pagi' : 'Malam'}
    </Badge>
  );
}

function StatusBadge({ status }: { status: ProblemStatus }) {
  return (
    <Badge className={STATUS_BADGE_CLASSES[status]}>
      {status === 'Belum Proses' ? (
        <CircleDashedIcon data-icon="inline-start" />
      ) : status === 'Dalam Proses' ? (
        <LoaderCircleIcon className="animate-spin" data-icon="inline-start" />
      ) : (
        <CircleCheckIcon data-icon="inline-start" />
      )}
      {status}
    </Badge>
  );
}

function PicBadge({ pic }: { pic: ProblemPIC }) {
  return (
    <Badge className={PIC_BADGE_CLASSES[pic]}>
      {pic === 'Produksi' ? (
        <PackageIcon data-icon="inline-start" />
      ) : pic === 'MT' ? (
        <WrenchIcon data-icon="inline-start" />
      ) : pic === 'Trainer' ? (
        <UserCog2Icon data-icon="inline-start" />
      ) : (
        <BadgeCheckIcon data-icon="inline-start" />
      )}
      {pic}
    </Badge>
  );
}

type ProblemListViewProps = {
  problems: Problem[];
  tab: ProblemTabValue;
  isPending: boolean;
  isFetching: boolean;
  error: Error | null;
  onRetry: () => void;
};

function ProblemErrorState({
  message,
  isFetching,
  onRetry,
}: {
  message: string;
  isFetching: boolean;
  onRetry: () => void;
}) {
  return (
    <Empty className="py-10 2xl:py-14">
      <EmptyHeader>
        <EmptyMedia
          variant="icon"
          className="bg-destructive/10 text-destructive 2xl:size-12 2xl:[&>svg]:size-6"
        >
          <TriangleAlertIcon />
        </EmptyMedia>
        <EmptyTitle className="2xl:text-xl">Terjadi kesalahan!</EmptyTitle>
        <EmptyDescription className="2xl:text-base">{message}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button
          variant="outline"
          size="sm"
          onClick={onRetry}
          disabled={isFetching}
          className="2xl:h-10 2xl:px-4 2xl:text-base"
        >
          <RefreshCwIcon
            className={cn(isFetching && 'animate-spin')}
            data-icon="inline-start"
          />
          Coba lagi
        </Button>
      </EmptyContent>
    </Empty>
  );
}

function ProblemEmptyState({ tab }: { tab: ProblemTabValue }) {
  const isActiveTab = tab === 'active';

  return (
    <Empty className="py-10 2xl:py-14">
      <EmptyHeader>
        <EmptyMedia
          variant="icon"
          className={cn(
            '2xl:size-12 2xl:[&>svg]:size-6',
            isActiveTab
              ? 'bg-success/10 text-emerald-600 dark:text-success'
              : 'bg-muted text-muted-foreground',
          )}
        >
          {isActiveTab ? <CircleCheckIcon /> : <ClockIcon />}
        </EmptyMedia>
        <EmptyTitle className="2xl:text-xl">
          {isActiveTab
            ? 'Tidak ada problem aktif'
            : 'Belum ada problem selesai'}
        </EmptyTitle>
        <EmptyDescription className="2xl:text-base">
          {isActiveTab
            ? 'Semua problem sudah selesai ditangani.'
            : 'Problem yang sudah selesai akan ditampilkan di sini.'}
        </EmptyDescription>
      </EmptyHeader>
    </Empty>
  );
}

function ProblemListView({
  problems,
  tab,
  isPending,
  isFetching,
  error,
  onRetry,
}: ProblemListViewProps) {
  if (error) {
    return (
      <div className="rounded-xl border bg-card">
        <ProblemErrorState
          message={error.message}
          isFetching={isFetching}
          onRetry={onRetry}
        />
      </div>
    );
  }

  return (
    <div className="max-h-[60dvh] w-full overflow-auto rounded-xl border lg:max-h-[65dvh] 2xl:max-h-[70dvh] **:data-[slot=table-container]:overflow-visible">
      <Table className="min-w-180 text-sm 2xl:text-base">
        <TableHeader className="sticky top-0 z-10 bg-sky-100 shadow-xs dark:bg-sky-950">
          <TableRow className="hover:bg-transparent">
            <TableHead className="w-36 px-3 py-3 text-center text-xs font-bold tracking-wide text-sky-950 uppercase dark:text-sky-100 2xl:w-44 2xl:px-4 2xl:py-4 2xl:text-sm">
              Timestamp
            </TableHead>
            <TableHead className="w-20 px-3 py-3 text-center text-xs font-bold tracking-wide text-sky-950 uppercase dark:text-sky-100 2xl:w-24 2xl:px-4 2xl:py-4 2xl:text-sm">
              Line
            </TableHead>
            <TableHead className="min-w-56 px-3 py-3 text-left text-xs font-bold tracking-wide text-sky-950 uppercase dark:text-sky-100 2xl:min-w-72 2xl:px-4 2xl:py-4 2xl:text-sm">
              Problem
            </TableHead>
            <TableHead className="w-24 px-3 py-3 text-center text-xs font-bold tracking-wide text-sky-950 uppercase dark:text-sky-100 2xl:w-28 2xl:px-4 2xl:py-4 2xl:text-sm">
              Shift
            </TableHead>
            <TableHead className="w-28 px-3 py-3 text-center text-xs font-bold tracking-wide text-sky-950 uppercase dark:text-sky-100 2xl:w-36 2xl:px-4 2xl:py-4 2xl:text-sm">
              PIC
            </TableHead>
            <TableHead className="w-36 px-3 py-3 text-center text-xs font-bold tracking-wide text-sky-950 uppercase dark:text-sky-100 2xl:w-44 2xl:px-4 2xl:py-4 2xl:text-sm">
              Status
            </TableHead>
            <TableHead className="w-32 px-3 py-3 text-center text-xs font-bold tracking-wide text-sky-950 uppercase dark:text-sky-100 2xl:w-40 2xl:px-4 2xl:py-4 2xl:text-sm">
              Start
            </TableHead>
            <TableHead className="w-32 px-3 py-3 text-center text-xs font-bold tracking-wide text-sky-950 uppercase dark:text-sky-100 2xl:w-40 2xl:px-4 2xl:py-4 2xl:text-sm">
              Finish
            </TableHead>
          </TableRow>
        </TableHeader>

        <TableBody>
          {isPending ? (
            Array.from({ length: SKELETON_ROWS }, (_, rowIndex) => (
              <TableRow key={rowIndex} className="hover:bg-transparent">
                {Array.from({ length: COLUMN_COUNT }, (_, cellIndex) => (
                  <TableCell
                    key={cellIndex}
                    className="px-3 py-3 2xl:px-4 2xl:py-4"
                  >
                    <Skeleton className="h-6 w-full 2xl:h-7" />
                  </TableCell>
                ))}
              </TableRow>
            ))
          ) : problems.length === 0 ? (
            <TableRow className="hover:bg-transparent">
              <TableCell colSpan={COLUMN_COUNT} className="p-0">
                <ProblemEmptyState tab={tab} />
              </TableCell>
            </TableRow>
          ) : (
            problems.map((problem) => (
              <TableRow key={problem.id} className="even:bg-muted/40">
                <TableCell className="text-center tabular-nums">
                  {problem.timestamp}
                </TableCell>
                <TableCell className="text-center">
                  <Badge variant="secondary" className="font-bold text-sm">
                    {problem.line}
                  </Badge>
                </TableCell>
                <TableCell className="whitespace-normal">
                  {problem.problem}
                </TableCell>
                <TableCell className="font-semibold text-center">
                  <ShiftBadge shift={problem.shift} />
                </TableCell>
                <TableCell className="text-center">
                  <PicBadge pic={problem.pic} />
                </TableCell>
                <TableCell className="text-center">
                  <StatusBadge status={problem.status} />
                </TableCell>
                <TableCell className="text-center tabular-nums">
                  {problem.start}
                </TableCell>
                <TableCell className="text-center tabular-nums">
                  {problem.finish}
                </TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>
    </div>
  );
}

type ProblemContentProps = {
  filter?: GetDataFilter;
};

export default function ProblemContent({ filter }: ProblemContentProps) {
  const {
    data: problemData = [],
    isPending,
    isFetching,
    error,
    refetch,
  } = useGetProblems(filter);

  const activeProblems = problemData.filter(
    (problem) => problem.status !== 'Selesai',
  );
  const finishedProblems = problemData.filter(
    (problem) => problem.status === 'Selesai',
  );

  // const notStartedCount = activeProblems.filter(
  //   (problem) => problem.status === 'Belum Proses',
  // ).length;
  // const inProgressCount = activeProblems.filter(
  //   (problem) => problem.status === 'Dalam Proses',
  // ).length;
  // const finishedCount = finishedProblems.length;

  return (
    <Card size="sm" className="shadow-lg">
      <CardHeader className="items-center">
        <CardTitle className="font-bold group-data-[size=sm]/card:text-xl">
          Daftar Problem
        </CardTitle>
        {/* <CardAction className="flex flex-wrap items-center justify-end gap-1.5 self-center">
          <Badge className={STATUS_BADGE_CLASSES['Belum Proses']}>
            <CircleDashedIcon data-icon="inline-start" />
            Belum Proses:
            <span className="tabular-nums">{notStartedCount}</span>
          </Badge>
          <Badge className={STATUS_BADGE_CLASSES['Dalam Proses']}>
            <LoaderCircleIcon data-icon="inline-start" />
            Dalam Proses:
            <span className="tabular-nums">{inProgressCount}</span>
          </Badge>
          <Badge className={STATUS_BADGE_CLASSES['Selesai']}>
            <CircleCheckIcon data-icon="inline-start" />
            Selesai:
            <span className="tabular-nums">{finishedCount}</span>
          </Badge>
        </CardAction> */}
      </CardHeader>

      <CardContent className="2xl:px-6">
        <Tabs defaultValue="active" className="w-full gap-3 2xl:gap-4">
          <TabsList className="grid h-auto w-full grid-cols-2 rounded-xl bg-muted p-1 sm:inline-flex sm:w-fit 2xl:p-1.5">
            <TabsTrigger value="active">
              <ClockIcon className="size-4 text-amber-600 dark:text-warning 2xl:size-5" />
              <span>Aktif</span>
              <span
                className={cn(
                  'inline-flex min-w-6 items-center justify-center rounded-full px-1.5 py-0.5 text-xs font-bold tabular-nums 2xl:min-w-7 2xl:px-2 2xl:text-sm',
                  activeProblems.length > 0
                    ? 'bg-danger/15 text-red-700 dark:text-red-300'
                    : 'bg-background text-muted-foreground',
                )}
              >
                {activeProblems.length}
              </span>
            </TabsTrigger>

            <TabsTrigger value="finished">
              <CircleCheckIcon className="size-4 text-emerald-600 dark:text-success 2xl:size-5" />
              <span>Selesai</span>
              <span
                className={cn(
                  'inline-flex min-w-6 items-center justify-center rounded-full px-1.5 py-0.5 text-xs font-bold tabular-nums 2xl:min-w-7 2xl:px-2 2xl:text-sm',
                  finishedProblems.length > 0
                    ? 'bg-success/15 text-emerald-700 dark:text-success'
                    : 'bg-background text-muted-foreground',
                )}
              >
                {finishedProblems.length}
              </span>
            </TabsTrigger>
          </TabsList>

          <TabsContent value="active">
            <ProblemListView
              problems={activeProblems}
              tab="active"
              isPending={isPending}
              isFetching={isFetching}
              error={error}
              onRetry={() => refetch()}
            />
          </TabsContent>

          <TabsContent value="finished">
            <ProblemListView
              problems={finishedProblems}
              tab="finished"
              isPending={isPending}
              isFetching={isFetching}
              error={error}
              onRetry={() => refetch()}
            />
          </TabsContent>
        </Tabs>
      </CardContent>
    </Card>
  );
}
