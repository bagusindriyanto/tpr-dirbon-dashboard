type LineSchedule = {
  /** Tanggal produksi (yyyy-MM-dd) dari sheet `Jam Ke`. */
  date: string;
  shift: Shift;
  line: string;
  /** 0 = line tidak aktif/belum masuk jam produksi, 1..10 = jam produksi. */
  currentHour: number;
};
