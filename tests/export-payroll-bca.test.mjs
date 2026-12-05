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
  const [data] = await susunTemplateBca(orang, dari, sampai);
  assert.deepEqual(data.baris[0].slice(4, 7).map((c) => c.v), ['Credited Account', 'Receiver Name', 'Amount']);
  assert.deepEqual(data.baris.slice(1).map((r) => r.slice(4, 7).map((c) => c.v)), [
    ['0012345678', 'Pekerja A', 105000],
    ['0012345679', 'Pekerja B', 77000],
  ]);
  const [ulang] = await susunTemplateBca(orang.toReversed(), dari, sampai);
  assert.match(data.baris[1][1].v, /^\d{18}$/);
  assert.equal(data.baris[1][1].v, ulang.baris[2][1].v);
});

test('ekspor BCA menolak rekening ganda atau rekening yang belum valid', async () => {
  await assert.rejects(
    susunTemplateBca([orang[0], { ...orang[1], rek: orang[0].rek }], dari, sampai),
    /dipakai lebih dari satu karyawan/,
  );
  await assert.rejects(susunTemplateBca([{ ...orang[0], rek: '' }], dari, sampai), /harus 10 digit/);
});
