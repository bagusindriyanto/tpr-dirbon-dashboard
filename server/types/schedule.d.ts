type LineSchedule = {
  /** Tanggal produksi (yyyy-MM-dd) dari sheet `Jam Ke`. */
  date: string;
  shift: Shift;
  line: string;
  /** 0 = line tidak aktif/belum masuk jam produksi, 1..10 = jam produksi. */
  currentHour: number;
  /** Waktu perubahan jam (`Waktu Perpindahan`), format dd/MM/yyyy HH:mm:ss. */
  hourChangedAt: string;
  /** Epoch ms dari `Waktu Perpindahan`; 0 jika kosong/tidak valid. */
  hourChangedAtTime: number;
};

type LineScheduleState = Pick<
  LineSchedule,
  'currentHour' | 'hourChangedAt' | 'hourChangedAtTime'
>;
