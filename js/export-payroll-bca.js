import { GAYA } from './xlsx-tulis.js';
import { kepalaBca, legendaBca } from './template-payroll-bca.js';

function bankBca(bank) {
  return ['BCA', 'BANK BCA', 'BANK CENTRAL ASIA', 'PT BANK CENTRAL ASIA TBK']
    .includes(String(bank ?? '').trim().toUpperCase().replace(/[.,]/g, '').replace(/\s+/g, ' '));
}

async function idTransaksi(dari, sampai, identity) {
  const bahan = new TextEncoder().encode(JSON.stringify([dari, sampai, identity]));
  const hash = new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', bahan));
  const kode = new DataView(hash.buffer).getBigUint64(0) % (10n ** 18n);
  return kode.toString().padStart(18, '0');
}

export async function susunTemplateBca(orang, dari, sampai) {
  const baris = [kepalaBca.map((v) => ({ v }))];
  const rekening = new Set();
  const ids = new Set();
  const masalah = [];
  for (const o of orang) {
    const jumlah = o.gaji + o.tambahan;
    if (jumlah === 0) continue;
    const nama = String(o.nama ?? '').trim();
    const rek = String(o.rekeningAsli ?? o.rek ?? '').replace(/[\s-]/g, '');
    const label = nama || o.identity;
    if (!nama || nama.length > 70 || nama.startsWith('#') || /[\x00-\x1f]/.test(nama)) masalah.push(`${label}: nama penerima belum valid.`);
    else if (!bankBca(o.bank)) masalah.push(`${label}: bank belum tercatat sebagai BCA.`);
    else if (!/^\d{10}$/.test(rek)) masalah.push(`${label}: rekening BCA harus 10 digit.`);
    else if (!Number.isFinite(jumlah) || jumlah <= 0 || jumlah >= 1e13) masalah.push(`${label}: nominal tidak valid.`);
    else if (rekening.has(rek)) masalah.push(`${label}: rekening dipakai lebih dari satu karyawan.`);
    else {
      const id = await idTransaksi(dari, sampai, o.identity);
      if (ids.has(id)) {
        masalah.push(`${label}: ID transaksi ganda.`);
        continue;
      }
      rekening.add(rek);
      ids.add(id);
      baris.push([
        { v: baris.length }, { v: id }, { v: 'BCA' }, null,
        { v: rek }, { v: nama }, { v: Math.round(jumlah * 100) / 100, g: GAYA.desimalDua },
        null, null, null, null, null, null,
      ]);
    }
  }
  if (masalah.length) {
    const sisa = masalah.length > 5 ? ` (+${masalah.length - 5} lainnya)` : '';
    throw new Error(`Periksa master karyawan: ${masalah.slice(0, 5).join(' ')}${sisa}`);
  }
  if (baris.length === 1) throw new Error('Tidak ada gaji yang perlu ditransfer pada periode ini.');
  return [
    { nama: 'Data', baris, lebar: [6, 20, 15, 17, 22, 32, 18, 15, 18, 25, 22, 20, 22] },
    { nama: 'Legend', baris: legendaBca.map((r) => r.map((v) => v == null ? null : { v })),
      lebar: [28, 80, 22, 5, 23, 48] },
    { nama: 'Sheet3', baris: [] },
  ];
}
