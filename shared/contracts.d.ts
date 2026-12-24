export type StyleHour = {
  hour: number;
  output: number;
  repair: number;
  reject: number;
  /** false = belum ada input untuk jam ini (beda dengan output 0). */
  hasData?: boolean;
  /**
   * false = jam di luar rencana kerja (JK) run ini, sehingga tidak wajib
   * diisi. undefined dianggap true.
   */
  expected?: boolean;
};

export type MoldingItem = {
  size: string;
  molding: string;
};

export type StyleRun = {
  id: string;
  style: string;
  parts: string;
  operator: string;
  /** Pasangan size dan isi molding dari sheet target untuk style ini. */
  moldings: MoldingItem[];
  /** Jam paling awal dari seluruh segmen run. */
  startHour: number;
  /**
   * Jam paling akhir dari seluruh segmen run. Untuk target-only tanpa sisa
   * jam, `hours` kosong dan `endHour < startHour`.
   */
  endHour: number;
  hourlyTarget: number;
  totalTarget: number;
  totalOutput: number;
  totalRepair: number;
  totalReject: number;
  manPower: number;
  /** JK dari target: jam kerja yang direncanakan untuk style ini. */
  targetWorkingHour: number;
  /** Jam kerja berjalan sampai jam produksi saat ini (dibatasi JK). */
  workingHour: number;
  manHour: number;
  wip: number;
  performance: number;
  /**
   * Jam milik run ini. Bisa tidak berurutan jika style+part yang sama muncul
   * lagi setelah style/part lain.
   */
  hours: StyleHour[];
};

export type Output = {
  line: string;
  shift: Shift;
  /** Jam produksi berjalan untuk line ini pada tanggal/shift tersebut. */
  currentHour: number;
  /** Waktu perubahan jam (`Waktu Perpindahan`), format dd/MM/yyyy HH:mm:ss. */
  hourChangedAt: string;
  /**
   * Sisa toleransi (ms) sejak `Waktu Perpindahan`. Selama nilainya > 0, jam
   * terbaru (`currentHour`) belum dianggap wajib diisi. 0 berarti langsung siap.
   */
  alertDelayMs: number;
  performance: number;
  data: StyleRun[];
  produksi: number;
  mt: number;
  trainer: number;
  qc: number;
  problems: string[];
};

export type Problem = {
  /** Tanggal produksi problem (yyyy-MM-dd) dari sheet Kanban. */
  date: string;
  timestamp: string;
  shift: Shift;
  line: string;
  hour: number;
  problem: string;
  pic: ProblemPIC;
  status: ProblemStatus;
  start: string;
  finish: string;
  timestampTime: number;
  id: number;
};

export type Outstanding = {
  date: string;
  style: string;
  spo: string;
  qty: number;
};

export type Section = 'tpr' | 'dirbon';
export type Shift = '1' | '2';
export type ProblemPIC = 'MT' | 'Produksi' | 'Trainer' | 'QC';
export type ProblemStatus = 'Belum Proses' | 'Dalam Proses' | 'Finish Proses';

export type GetDataFilter = {
  /** Tanggal awal shift dalam format yyyy-MM-dd. */
  date?: string;
  shift?: Shift;
};

export type GasResult<TData> = Record<Section, TData[]>;

/** Snapshot jadwal aktif dari sheet `Jam Ke`. */
export type ScheduleSnapshot = {
  /** Tanggal produksi yang dipakai untuk membaca target dan actual. */
  date: string;
  currentShift: Shift;
};

export type GetDataResult = {
  outputs: GasResult<Output>;
  problems: Problem[];
  /** null jika request memakai filter tanggal/shift. */
  schedule: ScheduleSnapshot | null;
};

export type GasFunctions = {
  getData: (filter?: GetDataFilter) => GetDataResult;
  getOutstandingData: () => GasResult<Outstanding>;
};
