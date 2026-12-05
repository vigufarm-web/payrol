import test from 'node:test';
import assert from 'node:assert/strict';
import { alat } from './payroll-fixture.mjs';
globalThis.localStorage = { getItem: () => null, setItem: () => {} };
globalThis.sessionStorage = globalThis.localStorage;
const { ringkasanOperatorAlat } = await import('../js/laporan.js');

test('rincian operator menjumlahkan upah dan premi disetujui satu kali pada periode aktif', () => {
  const data = structuredClone(alat);
  data.tabel.work_logs.push(
    { ...data.tabel.work_logs[0], id: 4, deleted_at: 'x' },
    { ...data.tabel.work_logs[0], id: 5, tanggal: '2026-11-01' },
  );
  const a = ringkasanOperatorAlat(data, '2026-10-16', '2026-10-31');
  assert.deepEqual([a.upah,a.premi,a.total,a.barisUpah,a.barisPremi], [300000,15000,315000,3,1]);
  const kosong = ringkasanOperatorAlat(data, '2026-12-01', '2026-12-15');
  assert.deepEqual([kosong.total,kosong.barisUpah,kosong.barisPremi], [0,0,0]);
});
