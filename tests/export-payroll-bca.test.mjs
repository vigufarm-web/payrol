import assert from 'node:assert/strict';
import test from 'node:test';
import { susunTemplateBca } from '../js/export-payroll-bca.js';

const dari = '2026-11-16';
const sampai = '2026-11-30';
const orang = [
  { identity: 'p1', nama: 'Pekerja A', bank: 'BCA', rek: '0012345678', gaji: 90000, tambahan: 15000 },
  { identity: 'p2', nama: 'Pekerja B', bank: 'BCA', rek: '0012345679', gaji: 75000, tambahan: 2000 },
];

test('ekspor BCA menjaga pasangan rekening, nama dan nominal dalam kolom E–G', async () => {
  const { baris: data } = await susunTemplateBca(orang, dari, sampai);
  assert.deepEqual(data.map(({ rek, nama, jumlah }) => [rek, nama, jumlah]), [
    ['0012345678', 'Pekerja A', 105000],
    ['0012345679', 'Pekerja B', 77000],
  ]);
  const { baris: ulang } = await susunTemplateBca(orang.toReversed(), dari, sampai);
  assert.match(data[0].id, /^\d{18}$/);
  assert.equal(data[0].id, ulang[1].id);
});

test('ekspor melewatkan dan merinci rekening kosong serta semua pemilik rekening ganda', async () => {
  const hasil = await susunTemplateBca([
    orang[0], { ...orang[1], rek: orang[0].rek },
    { ...orang[0], identity: 'p3', nama: 'Pekerja C', rek: '' },
    { ...orang[1], identity: 'p4', nama: 'Pekerja D' },
  ], dari, sampai);
  assert.deepEqual(hasil.baris.map((r) => r.nama), ['Pekerja D']);
  assert.deepEqual(hasil.dilewati.map((r) => r.nama), ['Pekerja A', 'Pekerja B', 'Pekerja C']);
  assert.match(hasil.dilewati[0].alasan, /lebih dari satu/);
  assert.match(hasil.dilewati[2].alasan, /belum 10 digit/);
});
