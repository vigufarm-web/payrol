import assert from 'node:assert/strict';
import test from 'node:test';
import { alat } from './payroll-fixture.mjs';
globalThis.localStorage = { getItem: () => null, setItem: () => {} };
globalThis.sessionStorage = globalThis.localStorage;
const D = await import('../js/data.js');
const { halamanMonitorAlat } = await import('../js/input-operasional-alat.js');

class Elemen {
  nodes = [];
  classList = { add() {} };
  get firstChild() { return this.nodes[0]; }
  append(...nodes) { this.nodes.push(...nodes); }
  removeChild(child) { this.nodes.splice(this.nodes.indexOf(child), 1); }
  setAttribute() {}
  addEventListener() {}
  querySelector() { return null; }
}
const label = (n) => n instanceof Elemen ? [n.textContent, ...n.nodes.flatMap(label)] : [n];

test('laporan ALB menampilkan rekap operator untuk pemegang hak tanpa solar dan servis', (t) => {
  globalThis.Node = Elemen;
  globalThis.document = { createElement: () => new Elemen(), createTextNode: (v) => v };
  t.after(() => { delete globalThis.Node; delete globalThis.document; });
  D.state.data = structuredClone(alat);
  for (const row of D.state.data.tabel.work_logs) row.tanggal = '2026-10-12';
  D.state.data.tabel.fuel_logs = [{ tanggal: '2026-10-12', liter: 10, harga_liter: 10000 }];
  D.state.data.tabel.service_logs = [{ tanggal: '2026-10-12', biaya: 40000 }];
  const config = { periode: { tahun: 2026, bulan: 10 }, bisaEdit: () => false };
  const a = label(halamanMonitorAlat({ ...config, hak: { upahOperator: () => true } }));
  assert.ok(a.includes('Rekap gaji per operator'));
  assert.ok(a.includes('OP UJI'));
  assert.ok(a.includes('315.000'));
  assert.ok(a.includes('15.000'));
  assert.ok(!a.some((x) => /solar|servis|atur target/i.test(x ?? '')));
  const b = label(halamanMonitorAlat({ ...config, hak: { upahOperator: () => false } }));
  assert.ok(!b.includes('OP UJI'));
  assert.ok(b.includes('315.000'));
});
