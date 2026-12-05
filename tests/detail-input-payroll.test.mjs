import assert from 'node:assert/strict';
import test from 'node:test';
import { fixture } from './payroll-fixture.mjs';

const sesi = new Map();
globalThis.localStorage = { getItem: () => null, setItem: () => {} };
globalThis.sessionStorage = { getItem: (key) => sesi.get(key) };
const D = await import('../js/data.js');
const P = await import('../js/pengguna.js');
const { TABEL, REF } = await import('../js/skema-payroll.js');
const { susunDetailInput, unduhDetailInput } = await import('../js/detail-input-payroll.js');
const { payrollWorkers } = await import('../js/payroll-model.js');
const dari = '2026-10-16', sampai = '2026-10-31';

test('detail input merangkum pekerjaan dan nama serta membedakan pengajuan dengan nilai masuk payroll', () => {
  D.pakaiSkema(TABEL, REF);
  D.state.data = fixture();
  for (const r of D.state.data.tabel.daily_payroll) r.job = 'Pembersihan Blok';
  const [pekerjaan, nama, detail] = susunDetailInput(dari, sampai);
  assert.deepEqual([pekerjaan.nama, nama.nama, detail.nama], [
    'Ringkasan per Pekerjaan', 'Nama dan Pekerjaan', 'Detail Input Harian',
  ]);
  assert.equal(pekerjaan.baris.find((r) => r[3]?.v === 'Pembersihan Blok')[4].v, 2);
  assert.equal(nama.baris.filter((r) => r[4]?.v === 'Pembersihan Blok').length, 2, 'nama sama tetap dua pekerja');
  const input = detail.baris.slice(1);
  for (const status of ['menunggu', 'ditolak']) {
    const row = input.find((r) => r[13].v === status);
    assert.equal(row[11].v, 999999);
    assert.equal(row[12].v, 0);
  }
  const total = payrollWorkers(D.state.data, dari, sampai).reduce((n, r) => n + r.total, 0);
  assert.equal(total, 250000);
  assert.equal(input.reduce((n, r) => n + r[12].v, 0), total);
  assert.equal(pekerjaan.baris.slice(1).reduce((n, r) => n + r[7].v, 0), total);
  assert.equal(nama.baris.slice(1).reduce((n, r) => n + r[8].v, 0), total);
  assert.ok(!detail.baris[0].some((c) => /rekening/i.test(c.v)));
});

test('izin detail input terpisah dari hak edit dan menolak izin lintas divisi yang terbatas', async () => {
  D.state.path = P.BAGIAN_INDUK;
  D.state.data = fixture();
  D.state.data.web.pengguna = {
    pemantau: { hak: { detail_input: true }, akses: { [P.BAGIAN_INDUK]: { divisi: 'semua' } } },
    kepala: { hak: { detail_input: true }, akses: { [P.BAGIAN_INDUK]: { divisi: [1] } } },
  };
  sesi.set('app.siapa', 'pemantau');
  assert.equal(P.bolehUnduhDetailInput(), true);
  assert.equal(P.bolehHalaman('payroll'), true);
  assert.equal(P.bolehInput(), false);
  assert.equal(P.bolehRevisi(), false);
  sesi.set('app.siapa', 'kepala');
  await assert.rejects(unduhDetailInput(dari, sampai), /tidak memiliki hak/);
});
