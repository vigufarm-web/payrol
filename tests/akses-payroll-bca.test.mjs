import test from 'node:test';
import assert from 'node:assert/strict';

const sesi = new Map();
globalThis.localStorage = { getItem: () => null, setItem: () => {} };
globalThis.sessionStorage = {
  getItem: (key) => sesi.get(key), setItem: (key, value) => sesi.set(key, value),
};
const D = await import('../js/data.js');
const P = await import('../js/pengguna.js');
const { halamanPayroll } = await import('../js/laporan.js');
const { unduhPayrollBca } = await import('../js/rekap-gaji.js');
const payroll = P.BAGIAN_INDUK;

test('pemantau semua divisi dapat unduh BCA dengan hak terpisah tanpa akses edit', async (t) => {
  D.state.path = payroll;
  D.state.data = { web: { pengguna: {
    ho: { nama: 'Pemantau HO', akses: { [payroll]: { divisi: 'semua' } }, hak: { laporan: true, ekspor_bca: true } },
    kebun: { nama: 'Kepala divisi', akses: { [payroll]: { divisi: [1] } }, hak: { laporan: true, ekspor_bca: true, setuju: true } },
    lihat: { nama: 'Pemantau', akses: { [payroll]: { divisi: 'semua' } }, hak: { laporan: true } },
    admin: { nama: 'Admin', admin: true },
  } } };
  assert.equal(P.bolehUnduhPayrollBca(), false);
  sesi.set('app.siapa', 'ho');
  assert.equal(P.bolehUnduhPayrollBca(), true);
  assert.equal(P.bolehLaporan(), true);
  assert.equal(P.bolehInput(), false);
  assert.equal(P.bolehRevisi(), false);
  assert.equal(P.bolehSetuju(), false);
  assert.equal(P.bolehBatal(), false);
  assert.equal(P.adalahAdmin(), false);
  assert.equal(P.bolehHalaman('payroll'), true);
  assert.equal(P.bolehHalaman('rekap'), false);
  assert.equal(P.punyaHak('upah'), false);
  assert.equal(P.bolehLihatRincianPayroll(), false);

  class Elemen {
    nodes = [];
    classList = { add() {} };
    append(node) { this.nodes.push(node); }
    setAttribute() {}
    addEventListener() {}
  }
  globalThis.Node = Elemen;
  globalThis.document = { createElement: () => new Elemen(), createTextNode: (v) => v };
  t.after(() => { delete globalThis.Node; delete globalThis.document; });
  const page = halamanPayroll({ periode: {} });
  const labels = (n) => n instanceof Elemen ? [n.textContent, ...n.nodes.flatMap(labels)] : [n];
  assert.equal(labels(page).filter((label) => label === 'Unduh Payroll BCA').length, 2);
  assert.ok(!labels(page).includes('Unduh CSV'));
  D.state.data.web.pengguna.ho.hak.upah_payroll = true;
  assert.equal(P.bolehLihatRincianPayroll(), true);
  assert.equal(P.bolehHalaman('rekap'), false);
  assert.equal(P.bolehInput(), false);
  assert.equal(P.bolehRevisi(), false);
  for (const user of ['kebun', 'lihat']) {
    sesi.set('app.siapa', user);
    assert.equal(P.bolehUnduhPayrollBca(), false);
    assert.equal(P.bolehHalaman('payroll'), false);
    await assert.rejects(unduhPayrollBca('2026-11-16', '2026-11-30'), /tidak memiliki hak/);
  }
  sesi.set('app.siapa', 'admin');
  assert.equal(P.bolehUnduhPayrollBca(), true);
  D.state.path = 'data/alat-berat.json';
  assert.equal(P.bolehUnduhPayrollBca(), false);
});
