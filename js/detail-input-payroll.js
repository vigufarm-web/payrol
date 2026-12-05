import * as D from './data.js';
import { approved, payrollLedger } from './payroll-model.js';
import { bolehUnduhDetailInput } from './pengguna.js';
import { GAYA, S, unduhXlsx } from './xlsx-tulis.js';

const tambahan = [
  ['lembur_transactions', 'lembur'],
  ['premi_transactions', 'premi'],
];
const jenisInput = { hk: 'HK harian', borongan: 'Borongan', lembur: 'Lembur', premi: 'Premi' };
const ringkasTeks = (v) => String(v ?? '').trim().replace(/\s+/g, ' ');
const kunciTeks = (v) => ringkasTeks(v).toLowerCase();
const angka = (v) => Number(v) || 0;
const numeric = (v, g = GAYA.angka) => ({ v, g });

function kegiatanDanPekerjaan(r) {
  const kegiatan = D.labelRef('activities', r.activity_id);
  const jenis = D.labelRef('job_types', r.job_type_id);
  const komponen = D.labelRef('wage_components', r.wage_component_id);
  const pekerjaan = ringkasTeks(r.job || r.keterangan_manual || jenis || komponen || kegiatan || jenisInput[r.type]);
  return { kegiatan, pekerjaan };
}

export function barisDetailInput(dari, sampai) {
  const data = D.state.data;
  const hanyaPeriode = (r) => !r.deleted_at && r.tanggal >= dari && r.tanggal <= sampai;
  const belumDisetujui = tambahan.flatMap(([tabel, type]) => D.baris(tabel)
    .filter((r) => hanyaPeriode(r) && !approved(data, tabel, r.id))
    .map((r) => ({ ...r, type, hk: 0, amount: angka(r.nominal), dibayar: false,
      status: data.web?.persetujuan?.[tabel]?.[String(r.id)]?.status || 'menunggu' })));
  const masukPayroll = payrollLedger(data, dari, sampai).map((r) => ({ ...r, dibayar: true,
    status: r.type === 'lembur' || r.type === 'premi' ? 'Disetujui' : 'Tercatat' }));
  return [...masukPayroll, ...belumDisetujui].map((r) => {
    const employee = D.cari('employees', r.employee_id);
    return {
      tanggal: r.tanggal, orang: String(r.employee_id ?? ''), nama: employee?.nama || D.labelRef('employees', r.employee_id),
      divisi: D.labelRef('divisions', r.division_id), blok: D.labelBlokPada(r.block_id, r.tanggal),
      jenis: jenisInput[r.type], ...kegiatanDanPekerjaan(r),
      hk: angka(r.hk), nominal: r.amount, dibayar: r.dibayar ? r.amount : 0,
      status: r.status, catatan: ringkasTeks(r.catatan),
      volume: r.qty == null ? null : angka(r.qty), satuan: r.satuan || '',
      tarif: r.tarif_snapshot == null ? null : angka(r.tarif_snapshot),
      nomor: String(r.nomor_transaksi ?? r.id ?? ''),
    };
  }).sort((a, b) => a.tanggal.localeCompare(b.tanggal) || a.divisi.localeCompare(b.divisi, 'id')
      || a.nama.localeCompare(b.nama, 'id') || a.nomor.localeCompare(b.nomor, 'id'));
}

function kelompokkan(rows, denganNama) {
  const kelompok = new Map();
  for (const r of rows) {
    const bagian = [r.divisi, r.jenis, r.kegiatan, r.pekerjaan].map(kunciTeks);
    const key = JSON.stringify(denganNama ? [r.orang, ...bagian] : bagian);
    const ringkasan = kelompok.get(key) || { ...r, jumlah: 0, hk: 0, nominal: 0, dibayar: 0 };
    ringkasan.jumlah++;
    ringkasan.hk += r.hk;
    ringkasan.nominal += r.nominal;
    ringkasan.dibayar += r.dibayar;
    kelompok.set(key, ringkasan);
  }
  return [...kelompok.values()].sort((a, b) => a.divisi.localeCompare(b.divisi, 'id')
    || (denganNama ? a.nama.localeCompare(b.nama, 'id') : 0) || a.pekerjaan.localeCompare(b.pekerjaan, 'id'));
}

function tabelExcel(nama, kepala, rows, lebar) {
  const akhir = String.fromCharCode(64 + kepala.length);
  return { nama, lebar, baris: [kepala.map(S.kepala), ...rows], bekukan: 1, filter: `A1:${akhir}${rows.length + 1}` };
}

export function susunDetailInput(dari, sampai) {
  const rows = barisDetailInput(dari, sampai);
  if (!rows.length) throw new Error('Tidak ada input upah pada periode ini.');
  const ukuran = ['Divisi', 'Jenis input', 'Kegiatan', 'Pekerjaan', 'Jumlah baris', 'HK', 'Nominal input (Rp)', 'Masuk payroll (Rp)'];
  const ringkas = (r) => [
    ...[r.divisi, r.jenis, r.kegiatan, r.pekerjaan].map(S.teks),
    numeric(r.jumlah), numeric(r.hk), numeric(r.nominal, GAYA.uang), numeric(r.dibayar, GAYA.uang),
  ];
  return [
    tabelExcel('Ringkasan per Pekerjaan', ukuran, kelompokkan(rows, false).map(ringkas), [22, 15, 25, 38, 14, 9, 21, 21]),
    tabelExcel('Nama dan Pekerjaan', ['Nama karyawan', ...ukuran],
      kelompokkan(rows, true).map((r) => [S.teks(r.nama), ...ringkas(r)]), [30, 22, 15, 25, 38, 14, 9, 21, 21]),
    tabelExcel('Detail Input Harian', ['Tanggal', 'Nama karyawan', 'Divisi', 'Blok', 'Jenis input', 'Kegiatan',
      'Pekerjaan', 'HK', 'Volume', 'Satuan', 'Tarif (Rp)', 'Nominal input (Rp)', 'Masuk payroll (Rp)', 'Status', 'Catatan', 'No. input'],
    rows.map((r) => [
      ...[r.tanggal, r.nama, r.divisi, r.blok, r.jenis, r.kegiatan, r.pekerjaan].map(S.teks),
      numeric(r.hk), numeric(r.volume), S.teks(r.satuan), numeric(r.tarif, GAYA.uang),
      numeric(r.nominal, GAYA.uang), numeric(r.dibayar, GAYA.uang),
      ...[r.status, r.catatan, r.nomor].map(S.teks),
    ]), [15, 30, 22, 18, 15, 25, 38, 9, 11, 13, 16, 21, 21, 15, 40, 24]),
  ];
}

export async function unduhDetailInput(dari, sampai) {
  if (!bolehUnduhDetailInput()) throw new Error('Akun ini tidak memiliki hak unduh detail input Payroll.');
  await unduhXlsx(`Detail_Input_Payroll_${dari}_sd_${sampai}.xlsx`, susunDetailInput(dari, sampai));
}
