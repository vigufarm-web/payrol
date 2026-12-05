import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { fixture, alat } from './payroll-fixture.mjs';

globalThis.localStorage = { getItem: () => null, setItem: () => {} };
globalThis.sessionStorage = globalThis.localStorage;
const D = await import('../js/data.js');
const { susunRekap, unduhPayrollBca } = await import('../js/rekap-gaji.js');

const employeeAccounts = ['0012345678', '0012345679'];
const operatorAccount = '0098765432';
const cases = [
  ['2026-10-26', '2026-10-16', '2026-10-31', 100000, 565000],
  ['2026-11-01', '2026-11-01', '2026-11-15', 110000, 575000],
  ['2026-11-30', '2026-11-16', '2026-11-30', 130000, 595000],
  ['2026-12-15', '2026-12-01', '2026-12-15', 150000, 615000],
  ['2027-01-01', '2026-12-16', '2027-01-15', 170000, 635000],
];

function dataPeriode(hari, pokokA) {
  const data = fixture();
  for (const table of Object.values(data.tabel)) {
    for (const r of table) if (r.tanggal) r.tanggal = hari;
  }
  for (const [i, employee] of data.tabel.employees.entries()) {
    employee.rekening = employeeAccounts[i];
    employee.bank = 'BCA';
  }
  data.tabel.daily_payroll[0].nominal = pokokA;
  const operator = structuredClone(alat);
  operator.tabel.operators[0].bank = 'BCA';
  operator.tabel.operators[0].no_rekening = operatorAccount;
  for (const r of operator.tabel.work_logs) r.tanggal = hari;
  return { data, alatData: operator };
}

async function kotakUnduhan(t) {
  const template = await readFile(new URL('../templates/Template_Payroll_BCA.xlsx', import.meta.url));
  t.mock.method(globalThis, 'fetch', async () => new Response(template));
  let klik;
  let blob;
  const a = { click: () => { klik = a.download; }, remove() {} };
  t.mock.method(URL, 'createObjectURL', (value) => { blob = value; return 'blob:uji'; });
  t.mock.method(URL, 'revokeObjectURL', () => {});
  t.mock.method(globalThis, 'setTimeout', (f) => f());
  const oldDocument = globalThis.document;
  globalThis.document = { body: { append() {} }, createElement: () => a };
  t.after(() => { globalThis.document = oldDocument; });
  return () => ({ klik, blob });
}

async function isiData(blob) {
  const zip = new Uint8Array(await blob.arrayBuffer());
  const buffer = new DataView(zip.buffer);
  const decoder = new TextDecoder();
  for (let offset = 0; buffer.getUint32(offset, true) === 0x04034b50;) {
    const size = buffer.getUint32(offset + 18, true);
    const nameSize = buffer.getUint16(offset + 26, true);
    const extraSize = buffer.getUint16(offset + 28, true);
    const start = offset + 30 + nameSize + extraSize;
    const name = decoder.decode(zip.slice(offset + 30, offset + 30 + nameSize));
    if (name === 'xl/worksheets/sheet1.xml') {
      const compressed = new Blob([zip.slice(start, start + size)]);
      const inflated = compressed.stream().pipeThrough(new DecompressionStream('deflate-raw'));
      return new Response(inflated).text();
    }
    offset = start + size;
  }
  throw new Error('Lembar Data tidak ada');
}

function transaksi(xml) {
  const angkaAtauTeks = (row, ref) => row.match(
    new RegExp(`<c r="${ref}"[^>]*>(?:<v>([^<]*)</v>|<is><t[^>]*>([^<]*)</t></is>)</c>`),
  )?.slice(1).find((x) => x != null);
  return [...xml.matchAll(/<row r="(\d+)"[^>]*>([\s\S]*?)<\/row>/g)].slice(1).map(([,i,row]) => ({
    id: angkaAtauTeks(row, 'B' + i),
    rek: angkaAtauTeks(row, 'E' + i),
    nama: angkaAtauTeks(row, 'F' + i),
    nilai: Number(angkaAtauTeks(row, 'G' + i)),
  }));
}

test('unduhan BCA lima periode cocok per rekening dengan rekap dan angka independently expected', async (t) => {
  const tangkap = await kotakUnduhan(t);
  const ids = new Set();
  for (const [hari, dari, sampai, pokok, jumlah] of cases) {
    const { data, alatData } = dataPeriode(hari, pokok);
    D.state.data = data;
    D.state.aplikasi = 'PayrollHK';
    D.state.path = 'data/payroll.json';
    const rekap = await susunRekap(dari, sampai, { alatData });
    const summary = rekap[0].baris.filter((r) => typeof r[0]?.v === 'number');
    await unduhPayrollBca(dari, sampai, { alatData });
    const { klik, blob } = tangkap();
    assert.equal(klik, `Payroll_BCA_${dari}_sd_${sampai}.xlsx`);
    const rows = transaksi(await isiData(blob));
    assert.equal(rows.length, 3);
    assert.deepEqual(
      rows.map(({ rek, nama, nilai }) => [rek, nama, nilai]),
      summary.map((r) => [r[2].v, r[1].v, r[6].v]),
    );
    assert.deepEqual(new Map(rows.map((r) => [r.rek, r.nilai])), new Map([
      [employeeAccounts[0], pokok + 100000],
      [employeeAccounts[1], 50000],
      [operatorAccount, 315000],
    ]));
    assert.equal(rows.reduce((n, r) => n + r.nilai, 0), jumlah);
    for (const row of rows) {
      assert.match(row.id, /^\d{18}$/);
      assert.ok(!ids.has(row.id));
      ids.add(row.id);
    }
    await unduhPayrollBca(dari, sampai, { alatData });
    assert.deepEqual(transaksi(await isiData(tangkap().blob)), rows);
  }
  assert.equal(ids.size, 15);
});

test('periode kosong tidak mengunduh; rekening kosong dikeluarkan tanpa menahan transfer valid', async (t) => {
  const tangkap = await kotakUnduhan(t);
  const { data, alatData } = dataPeriode('2026-11-30', 130000);
  D.state.data = data;
  D.state.aplikasi = 'PayrollHK';
    D.state.path = 'data/payroll.json';
  const kosong = await unduhPayrollBca('2026-11-01', '2026-11-15', { alatData });
  assert.equal(kosong.baris.length, 0);
  assert.equal(tangkap().blob, undefined);
  data.tabel.employees[0].rekening = '';
  const hasil = await unduhPayrollBca('2026-11-16', '2026-11-30', { alatData });
  assert.deepEqual(hasil.dilewati, [{ nama: 'UJI A', jumlah: 230000, alasan: 'Rekening BCA kosong atau belum 10 digit' }]);
  const isi = transaksi(await isiData(tangkap().blob));
  assert.equal(isi.length, 2);
  assert.equal(isi.reduce((n, r) => n + r.nilai, 0), 365000);
  assert.ok(isi.every((r) => r.rek !== employeeAccounts[0]));
});
