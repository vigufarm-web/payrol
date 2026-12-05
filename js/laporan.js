import {payrollWorkers,groupPiecework,operatorPayroll} from './payroll-model.js?v=operasional-audit-1';
// laporan.js — halaman laporan: Ringkasan, Payroll per pekerja, dan Rekap
// biaya per divisi/blok/kegiatan. Semua angka dihitung dari data di memori.

import * as D from './data.js';
import * as P from './pengguna.js';
import { dialogRekapGaji } from './rekap-gaji.js';
import { TABEL } from './skema-payroll.js';
import {
  el, tabel, kosongkan, rupiah, rupiahPenuh, angka, hk as fhk, tanggal as ftanggal,
  namaBulan, pesan, taruh, pilihParuh, periodeParuh,
} from './ui.js';

const hidup = (t) => D.baris(t).filter((r) => !r.deleted_at);

function dalamPeriode(periode) {
  const [a, b] = periode.rentang();
  return (r) => r.tanggal >= a && r.tanggal <= b;
}

/** Kumpulkan semua transaksi periode ini per jenis. */
function transaksiPeriode(periode) {
  const saring = dalamPeriode(periode);
  return {
    hk: hidup('daily_payroll').filter(saring),
    borongan: [...hidup('borongan_transactions').filter(saring),...groupPiecework(D.state.data,...periode.rentang())],
    lembur: hidup('lembur_transactions').filter(r=>saring(r)&&D.disetujui('lembur_transactions',r.id)),
    premi: hidup('premi_transactions').filter(r=>saring(r)&&D.disetujui('premi_transactions',r.id)),
    kelompok: D.baris('borongan_group').filter((r) => !r.deleted_at && saring(r)),
  };
}

const jumlah = (baris, kolom = 'nominal') => baris.reduce((n, r) => n + (Number(r[kolom]) || 0), 0);

// =====================================================================
// RINGKASAN
// =====================================================================
function kotakAngka(label, nilai, satuan = '', attrs = {}) {
  return el('div', attrs, [
    el('dt', { teks: label }),
    el('dd', {}, [nilai, satuan ? el('span.satuan', { teks: ' ' + satuan }) : null]),
  ]);
}

/**
 * Grafik batang HK per tanggal.
 * Satu seri, satu warna — judulnya sudah menyebut isinya, jadi tidak perlu legenda.
 * Angka per batang sengaja tidak ditulis semua; nilainya muncul saat disentuh,
 * dan tabel di bawah menyediakan angka lengkapnya.
 */
function grafikHarian(barisHk, periode) {
  const hariAkhir = new Date(periode.tahun, periode.bulan, 0).getDate();
  const per = new Array(hariAkhir).fill(0);
  for (const r of barisHk) {
    const h = Number(String(r.tanggal).slice(8, 10));
    if (h >= 1 && h <= hariAkhir) per[h - 1] += Number(r.hk) || 0;
  }
  const maks = Math.max(...per, 1);
  if (!barisHk.length) return el('p.kosong', { teks: 'Belum ada HK pada periode ini.' });

  const batang = per.map((v, i) => el('div', {
    style: `height:${(v / maks) * 100}%;border-radius:4px 4px 0 0`,
    title: `${i + 1} ${namaBulan(periode.bulan)}: ${fhk(v)} HK`,
    'aria-hidden': 'true',
  }));

  return el('figure', { style: 'margin:0' }, [
    el('figcaption.bantuan', {
      teks: `HK per tanggal — puncaknya ${fhk(maks)} HK. Sentuh batang untuk melihat angkanya.`,
      style: 'margin-bottom:.4rem',
    }),
    el('div.grafik', {}, batang),
    el('div.grafik-sumbu', {}, [
      el('span', { teks: `1 ${namaBulan(periode.bulan).slice(0, 3)}` }),
      el('span', { teks: `${Math.ceil(hariAkhir / 2)}` }),
      el('span', { teks: `${hariAkhir} ${namaBulan(periode.bulan).slice(0, 3)}` }),
    ]),
  ]);
}

/**
 * Ringkasan — angka gabungan satu periode.
 *
 * Dibungkus supaya bisa digambar ulang saat paruh periode gajian diganti
 * (1–15 / 16–akhir / sebulan penuh), dan supaya bagian Alat Berat &
 * Kendaraan — yang datanya ada di berkas lain — bisa diisi belakangan
 * tanpa menahan tampilnya angka payroll.
 */
export function halamanRingkasan({ periode }) {
  const wadah = el('section');
  const isi = el('div');
  const gambarIsi = () => {
    const per = periodeParuh(periode);
    const ringkasan = isiRingkasan(per);
    taruh(kosongkan(isi), ringkasan);
    tempelAlatBerat(isi, per, ringkasan);
  };
  taruh(wadah, pilihParuh(() => gambarIsi()), isi);
  gambarIsi();
  return wadah;
}

/**
 * Bagian "Alat Berat & Kendaraan" di Ringkasan. Datanya dibaca dari berkas
 * bagian sebelah, jadi ditempel setelah angka payroll tampil. Kalau berkasnya
 * tidak terbaca (password beda / belum diupload), bagian ini dilewati diam —
 * angka payroll tidak boleh ikut gagal karenanya.
 */
const JALUR_ALAT = 'data/alat-berat.json';
export function ringkasanOperatorAlat(alat, dari, sampai) {
  const operator = operatorPayroll(alat, dari, sampai);
  const hasil = {
    upah: jumlah(operator, 'upah_harian') + jumlah(operator, 'upah_jam'),
    premi: jumlah(operator, 'premi'),
    total: jumlah(operator, 'total'),
    barisUpah: 0, barisPremi: 0, hm: 0, km: 0, hk: 0, unit: new Set(),
  };
  const operatorAktif = new Set((alat.tabel.operators || [])
    .filter((o) => !o.deleted_at && Number(o.tarif_harian))
    .map((o) => Number(o.id)));
  const nol = (v) => Number(v) || 0;
  for (const r of alat.tabel.work_logs) {
    if (r.deleted_at || r.tanggal < dari || r.tanggal > sampai) continue;
    const acc = alat.web?.persetujuan?.work_logs?.[String(r.id)];
    if (nol(r.hk) && operatorAktif.has(Number(r.operator_id))) hasil.barisUpah++;
    if ((!acc || acc.status === 'disetujui') && nol(r.premi)) hasil.barisPremi++;
    hasil.hm += Math.max(0, nol(r.hm_akhir) - nol(r.hm_awal));
    hasil.km += Math.max(0, nol(r.km_akhir) - nol(r.km_awal));
    hasil.hk += nol(r.hk);
    hasil.unit.add(Number(r.unit_id));
  }
  return hasil;
}

async function tempelAlatBerat(tempat, per, ringkasan) {
  if (D.state.aplikasi !== 'PayrollHK') return;
  // Jangan meminta berkas yang memang tidak terdaftar di daftar.json —
  // permintaannya akan dijawab 404 dan mengotori log galat tanpa guna.
  const tempatAlat = el('section');
  tempat.append(tempatAlat);
  let alat = null;
  if (D.state.daftar?.dataset?.[JALUR_ALAT]) {
    try { alat = await D.muatBagianLain(JALUR_ALAT); } catch { /* tampilkan peringatan */ }
  }
  if (!alat?.tabel?.work_logs) {
    if (!tempatAlat.isConnected) return;
    const box = tempat.querySelector('[data-total-upah]');
    if (box) box.append(el('p.bantuan', {teks:'Baru upah kebun. Data Alat Berat & Kendaraan belum dapat dibaca; total gabungan belum tersedia.'}));
    return;
  }

  const [dari, sampai] = per.rentang();
  const operator = ringkasanOperatorAlat(alat, dari, sampai);
  if (!tempatAlat.isConnected) return;
  ringkasan.replaceWith(isiRingkasan(per, operator));
  const totalKebun = payrollWorkers(D.state.data, dari, sampai).reduce((n, r) => n + r.total, 0);
  const totalOperator = operator.total;
  const totalBox = tempat.querySelector('[data-total-upah]');
  if (totalBox) {
    totalBox.querySelector('dt').textContent = 'Total upah gabungan';
    totalBox.querySelector('dd').replaceChildren(rupiah(totalKebun + totalOperator), el('span.satuan', {teks:' Rp'}));
    totalBox.append(el('p.bantuan', {teks:`Kebun ${rupiah(totalKebun)} + ALB & kendaraan ${rupiah(totalOperator)}`}));
  }
  if (P.adalahAdmin()) {
    try {
      const lintas = await D.petaHkBagianLain({wajibLengkap:true});
      const cocok = new Map();
      for (const r of hidup('daily_payroll')) {
        if (r.tanggal < dari || r.tanggal > sampai) continue;
        const pekerja = D.cari('employees', r.employee_id);
        const lain = D.hkLintas(lintas, pekerja, r.tanggal);
        if (!lain) continue;
        const k = `${r.employee_id}|${r.tanggal}`;
        const x = cocok.get(k) || {pekerja, tanggal:r.tanggal, hk:0, lain};
        x.hk += Number(r.hk) || 0;
        cocok.set(k, x);
      }
      if (tempatAlat.isConnected && cocok.size) tempatAlat.append(el('div.lembar', {}, [
        el('div.lembar-isi', {}, [el('h2', {teks:'Peringatan HK lintas bagian'}),
          el('p.bantuan',{teks:'Periksa pembagian HK dan identitas. Kecocokan nama tanpa rekening perlu diperiksa; data tidak diubah otomatis.'}),
          ...[...cocok.values()].map(x=>el('p',{teks:`${x.pekerja?.nama || 'Pekerja'} · ${ftanggal(x.tanggal)}: kebun ${fhk(x.hk)} + ${x.lain.bagian} ${fhk(x.lain.hk)} = ${fhk(x.hk+x.lain.hk)} HK${x.lain.lemah?' · perlu cek identitas':''}`}))])
      ]));
    } catch {
      if (tempatAlat.isConnected) tempatAlat.append(el('p.bantuan',{teks:'Pemeriksaan HK lintas bagian belum lengkap. Muat ulang dan periksa akses data.'}));
    }
  }
  if (!operator.unit.size) return;

  taruh(tempatAlat, el('div.lembar', {}, [
    el('div.lembar-kepala', {}, [el('h2', { teks: 'Alat Berat & Kendaraan' })]),
    el('div.lembar-isi', {}, [
      tabel([
        { l: 'Jenis', k: 'jenis' },
        { l: 'Nilai (Rp)', k: 'nilai', jenis: 'uang', total: true },
      ], [
        // Hanya upah & premi operator. Solar dan servis sengaja TIDAK ikut —
        // itu biaya unit, bukan upah orang, dan tempatnya di laporan bagian
        // Alat Berat & Kendaraan sendiri.
        { jenis: 'Upah operator', nilai: Math.round(operator.upah) },
        { jenis: 'Premi operator', nilai: Math.round(operator.premi) },
      ], { kosong: 'Belum ada kegiatan unit pada periode ini.' }),
      el('p.bantuan', {
        teks: `${operator.unit.size} unit beroperasi · ${angka(operator.hk, 2)} HK operator · `
          + `${angka(operator.hm, 1)} HM · ${angka(operator.km, 1)} KM. `
          + 'Upah dan premi operator sudah termasuk Total upah di atas. Premi menunggu persetujuan belum dihitung.',
      }),
    ]),
  ]));
}

function isiRingkasan(periode, operator) {
  const t = transaksiPeriode(periode);

  const totalHk = t.hk.reduce((n, r) => n + (Number(r.hk) || 0), 0);
  const upahHk = jumlah(t.hk);
  const upahBorongan = jumlah(t.borongan);
  const upahLembur = jumlah(t.lembur);
  const upahPremi = jumlah(t.premi);
  const [dari, sampai] = periode.rentang();
  const total = payrollWorkers(D.state.data, dari, sampai).reduce((n, r) => n + r.total, 0);

  const pekerjaAktif = new Set([
    ...t.hk.map((r) => r.employee_id),
    ...t.borongan.map((r) => r.employee_id),
    ...t.lembur.map((r) => r.employee_id),
    ...t.premi.map((r) => r.employee_id),
  ]);

  const rincian = [
    { jenis: 'HK harian', baris: t.hk.length, nilai: upahHk },
    { jenis: 'Borongan', baris: t.borongan.filter(r=>!r._group_id).length + new Set(t.borongan.filter(r=>r._group_id).map(r=>r._group_id)).size, nilai: upahBorongan },
    { jenis: 'Lembur', baris: t.lembur.length, nilai: upahLembur },
    { jenis: 'Premi', baris: t.premi.length, nilai: upahPremi },
  ];

  // biaya per divisi (HK + borongan + lembur + premi yang punya divisi)
  const perDivisi = new Map();
  const tambahDivisi = (id, n) => {
    const k = id == null || id === '' ? 0 : Number(id);
    perDivisi.set(k, (perDivisi.get(k) || 0) + n);
  };
  for (const r of t.hk) tambahDivisi(r.division_id, Number(r.nominal) || 0);
  for (const r of t.borongan) tambahDivisi(r.division_id, Number(r.nominal) || 0);
  for (const r of t.lembur) tambahDivisi(r.division_id, Number(r.nominal) || 0);
  for (const r of t.premi) tambahDivisi(r.division_id, Number(r.nominal) || 0);
  const divisiBaris = [...perDivisi.entries()]
    .map(([id, nilai]) => ({ divisi: id ? D.labelRef('divisions', id) : '(tanpa divisi)', nilai }))
    .sort((a, b) => b.nilai - a.nilai);

  if (operator) {
    rincian.push(
      { jenis: 'Upah operator Alat Berat & Kendaraan', baris: operator.barisUpah, nilai: operator.upah },
      { jenis: 'Premi operator Alat Berat & Kendaraan', baris: operator.barisPremi, nilai: operator.premi },
    );
    divisiBaris.push({ divisi: 'Alat Berat & Kendaraan (upah operator)', nilai: operator.total });
  }

  const terakhir = [...t.hk].sort((a, b) => String(b.tanggal).localeCompare(String(a.tanggal)))[0];

  return el('section', {}, [
    el('div.lembar', {}, [
      el('dl.angka-utama', {}, [
        kotakAngka('Total HK', fhk(totalHk), 'HK'),
        kotakAngka('Total upah kebun', rupiah(total), 'Rp', {'data-total-upah':''}),
        kotakAngka('Pekerja tercatat', angka(pekerjaAktif.size), `dari ${angka(D.aktif('employees').length)} aktif`),
        kotakAngka('Rata-rata pekerja kebun', pekerjaAktif.size ? rupiah(total / pekerjaAktif.size) : '–', 'Rp'),
      ]),
    ]),

    el('section', {}, [
      el('div.lembar', {}, [
        el('div.lembar-kepala', {}, [el('h2', { teks: `Pergerakan harian — ${periode.judul()}` })]),
        el('div.lembar-isi', {}, [
          grafikHarian(t.hk, periode),
          terakhir
            ? el('p.bantuan', { style: 'margin-top:.7rem', teks: `Input HK terakhir: ${ftanggal(terakhir.tanggal)}.` })
            : null,
        ]),
      ]),
    ]),

    el('section', {}, [
      el('div.lembar', {}, [
        el('div.lembar-kepala', {}, [el('h2', { teks: 'Upah menurut jenis' })]),
        el('div.lembar-isi', {}, [
          tabel([
            { l: 'Jenis', k: 'jenis' },
            { l: 'Jumlah baris', k: 'baris', jenis: 'angka', total: true },
            { l: 'Nilai (Rp)', k: 'nilai', jenis: 'uang', total: true },
          ], rincian, { kosong: 'Belum ada transaksi pada periode ini.' }),
        ]),
      ]),
    ]),

    el('section', {}, [
      el('div.lembar', {}, [
        el('div.lembar-kepala', {}, [el('h2', { teks: 'Biaya per divisi' })]),
        el('div.lembar-isi', {}, [
          tabel([
            { l: 'Divisi', k: 'divisi' },
            { l: 'Biaya (Rp)', k: 'nilai', jenis: 'uang', total: true },
          ], divisiBaris, { kosong: 'Belum ada biaya tercatat.' }),
        ]),
      ]),
    ]),
  ]);
}

// =====================================================================
// PAYROLL PER PEKERJA
// =====================================================================
export function barisPayroll(periode) { return payrollWorkers(D.state.data,...periode.rentang()); }

function unduhCsv(namaFile, kolom, data) {
  const bariskan = (nilai) => {
    const s = String(nilai ?? '');
    return /[";\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
  };
  const isi = [kolom.map((k) => bariskan(k.l)).join(';')]
    .concat(data.map((r) => kolom.map((k) => bariskan(k.nilai ? k.nilai(r) : r[k.k])).join(';')))
    .join('\r\n');
  // BOM supaya Excel membaca huruf beraksen dengan benar
  const berkas = new Blob(['﻿' + isi], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(berkas);
  const a = el('a', { href: url, download: namaFile });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  pesan(`${namaFile} diunduh.`, 'sukses');
}

function tombolUnduhPayrollBca(periode) {
  return el('button.tombol-samar.tombol-kecil', {
    type: 'button', teks: 'Unduh Payroll BCA',
    onclick: () => dialogRekapGaji(periode, 'bca'),
  });
}

function tombolUnduhDetailInput(periode) {
  return el('button.tombol-samar.tombol-kecil', {
    type: 'button', teks: 'Unduh Detail Input',
    onclick: () => dialogRekapGaji(periode, 'detail'),
  });
}

export function halamanPayroll({ periode }) {
  if (!P.bolehLihatRincianPayroll()) {
    if (!P.bolehHalaman('payroll')) return el('section', {}, ['Akun ini tidak memiliki akses Payroll.']);
    return el('section.lembar', {}, [
      el('div.lembar-kepala', {}, [
        el('h2', { teks: P.bolehUnduhPayrollBca() ? 'Unduh Payroll BCA' : 'Laporan Input Payroll' }),
        P.bolehUnduhPayrollBca() ? tombolUnduhPayrollBca(periode) : null,
        P.bolehUnduhDetailInput() ? tombolUnduhDetailInput(periode) : null,
      ]),
      el('div.lembar-isi', {}, [
        el('p.bantuan', { teks: 'Pilih periode gaji untuk mengunduh laporan.' }),
      ]),
    ]);
  }
  const data = barisPayroll(periode);
  let tampilkanRekening = false;
  const tempat = el('div');

  const kolomDasar = () => [
    { l: 'NIK', k: 'nik' },
    { l: 'Nama', k: 'nama' },
    { l: 'Hari kerja', k: 'hari_kerja', jenis: 'angka', total: true },
    { l: 'HK', k: 'hk', jenis: 'hk', total: true },
    { l: 'Upah HK (Rp)', k: 'upah_hk', jenis: 'uang', total: true },
    { l: 'Borongan (Rp)', k: 'borongan', jenis: 'uang', total: true },
    { l: 'Lembur (Rp)', k: 'lembur', jenis: 'uang', total: true },
    { l: 'Premi (Rp)', k: 'premi', jenis: 'uang', total: true },
    { l: 'Total (Rp)', k: 'total', jenis: 'uang', total: true },
    ...(tampilkanRekening
      ? [{ l: 'Bank', k: 'bank' }, { l: 'No. rekening', k: 'rekening' }]
      : []),
  ];

  const gambarTabel = () => {
    kosongkan(tempat).append(tabel(kolomDasar(), data, {
      kosong: `Belum ada data upah pada ${periode.judul()}.`,
    }));
  };
  gambarTabel();

  return el('section', {}, [
    el('div.lembar', {}, [
      el('div.lembar-kepala', {}, [
        el('h2', { teks: `Upah pekerja — ${periode.judul()}` }),
        el('label.samar', { style: 'display:flex;gap:.3rem;align-items:center;font-size:.85rem' }, [
          el('input', {
            type: 'checkbox',
            onchange: (e) => { tampilkanRekening = e.target.checked; gambarTabel(); },
          }),
          'Tampilkan bank & rekening',
        ]),
        P.punyaHak('upah') ? el('button.tombol-samar', {
          type: 'button', teks: 'Unduh CSV',
          onclick: () => unduhCsv(
            `Payroll ${periode.judul()}.csv`,
            [...kolomDasar().filter(c=>!['bank','rekening'].includes(c.k)), { l: 'Bank', k: 'bank' }, { l: 'No. rekening', k: 'rekening' }],
            data),
        }) : null,
        // rekap gaji resmi (8 lembar) — khusus admin yang pegang semua divisi
        (!P.adaPengguna() || P.siapa()?.admin === true) ? el('button.tombol-utama.tombol-kecil', {
          type: 'button', teks: 'Unduh Rekap Gaji (Excel)',
          onclick: () => dialogRekapGaji(periode),
        }) : null,
        P.bolehUnduhPayrollBca() ? tombolUnduhPayrollBca(periode) : null,
        P.bolehUnduhDetailInput() ? tombolUnduhDetailInput(periode) : null,
        el('button.tombol-samar', { type: 'button', teks: 'Cetak', onclick: () => window.print() }),
      ]),
      el('div.lembar-isi', {}, [
        el('p.bantuan', {
          teks: 'CSV mengikuti angka tabel ini. Rekap Excel menggabungkan payroll aktif + operator alat, dengan audit subtotal terpisah. Upah HK memakai tarif saat dicatat; borongan kelompok termasuk dan tambahan yang belum disetujui tidak dihitung.',
        }),
        tempat,
      ]),
    ]),
  ]);
}

// =====================================================================
// REKAP per divisi / blok / kegiatan
// =====================================================================
function rekapMenurut(periode, ambilKunci, labelKunci) {
  const t = transaksiPeriode(periode);
  const peta = new Map();
  const tambah = (kunci, { hk = 0, nominal = 0 }) => {
    const k = kunci == null || kunci === '' ? 0 : Number(kunci);
    const b = peta.get(k) || { kunci: k, hk: 0, nominal: 0, baris: 0 };
    b.hk += hk; b.nominal += nominal; b.baris += 1;
    peta.set(k, b);
  };
  for (const r of t.hk) tambah(ambilKunci(r, 'hk'), { hk: Number(r.hk) || 0, nominal: Number(r.nominal) || 0 });
  for (const r of t.borongan) tambah(ambilKunci(r, 'borongan'), { nominal: Number(r.nominal) || 0 });
  for (const r of t.lembur) tambah(ambilKunci(r, 'lembur'), { nominal: Number(r.nominal) || 0 });
  for (const r of t.premi) tambah(ambilKunci(r, 'premi'), { nominal: Number(r.nominal) || 0 });

  return [...peta.values()]
    .map((b) => ({ ...b, label: b.kunci ? labelKunci(b.kunci) : '(tidak diisi)' }))
    .sort((a, b) => b.nominal - a.nominal);
}

function lembarRekap(judul, data, labelKolom) {
  return el('div.lembar', {}, [
    el('div.lembar-kepala', {}, [
      el('h2', { teks: judul }),
      el('button.tombol-samar.tombol-kecil', {
        type: 'button', teks: 'Unduh CSV',
        onclick: () => unduhCsv(`${judul}.csv`, [
          { l: labelKolom, k: 'label' },
          { l: 'Baris', k: 'baris' },
          { l: 'HK', k: 'hk' },
          { l: 'Biaya', k: 'nominal' },
        ], data),
      }),
    ]),
    el('div.lembar-isi', {}, [
      tabel([
        { l: labelKolom, k: 'label' },
        { l: 'Baris', k: 'baris', jenis: 'angka', total: true },
        { l: 'HK', k: 'hk', jenis: 'hk', total: true },
        { l: 'Biaya (Rp)', k: 'nominal', jenis: 'uang', total: true },
      ], data, { kosong: 'Belum ada data pada periode ini.' }),
    ]),
  ]);
}

export function halamanRekap({ periode }) {
  const perDivisi = rekapMenurut(periode, (r) => r.division_id, (id) => D.labelRef('divisions', id));
  // nama blok dihitung pada AKHIR periode yang dilihat, supaya rekap bulan
  // lama tidak ikut berganti siklus saat dicetak ulang hari ini
  const akhirPeriode = periode.rentang()[1];
  const perBlok = rekapMenurut(periode, (r) => r.block_id,
    (id) => D.labelBlokPada(id, akhirPeriode));
  const perKegiatan = rekapMenurut(
    periode,
    (r, jenis) => (jenis === 'hk' || jenis === 'borongan' ? r.activity_id : null),
    (id) => D.labelRef('activities', id),
  );

  return el('section', {}, [
    lembarRekap('Rekap per divisi', perDivisi, 'Divisi'),
    el('div', { style: 'height:1.6rem' }),
    lembarRekap('Rekap per blok', perBlok, 'Blok'),
    el('div', { style: 'height:1.6rem' }),
    lembarRekap('Rekap per kegiatan', perKegiatan, 'Kegiatan'),
    el('p.bantuan', {
      style: 'margin-top:1rem',
      teks: 'Lembur dan premi ikut terhitung di divisi/blok bila kolomnya diisi; kalau kosong masuk ke "(tidak diisi)". '
        + 'Rekap per kegiatan hanya mencakup HK harian dan borongan, karena lembur/premi tidak punya kolom kegiatan.',
    }),
  ]);
}
