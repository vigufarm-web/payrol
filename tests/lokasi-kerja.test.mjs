import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.localStorage = { getItem: () => null };
const D = await import('../js/data.js');
const { automaticGISData, assertGISBlockActive } = await import('../js/gis-model.js');

const catalog = {
  schema: 1, revision: 'gis-1', as_of: '2026-12-08',
  blocks: [{ id: 'gis-p1', name: 'P01', commodity: 'Padi', active: true, gis_area_ha: 2,
    aliases: [], plantings: [] }],
};

function mulai(data) {
  D.state.aplikasi = 'PayrollHK';
  D.state.data = data || {
    web: { gis: { authoritative: true, mappings: { 1: 'gis-p1' }, catalog } },
    tabel: {
      divisions: [{ id: 1, nama_divisi: 'Padi', status: 'Aktif' },
        { id: 2, nama_divisi: 'Infrastruktur', status: 'Aktif' },
        { id: 3, nama_divisi: 'Lama', status: 'Tidak Aktif' }],
      blocks: [{ id: 1, kode_blok: 'P01', nama_blok: 'P01', division_id: 1, luas: 2 }],
      employee_types: [], daily_payroll: [], borongan_transactions: [],
      lembur_transactions: [], premi_transactions: [],
    },
  };
  D.pasangPenjagaTulis(null);
  return D.state.data;
}

test('lokasi kerja dibuat aktif, luas nol, dan lolos pemilihan HK tanpa ID GIS', () => {
  const data = mulai();
  const lokasi = D.tambahLokasiKerja({ nama: '  Jalan   Kebun  ', divisiId: 2, keterangan: 'Ruas utama', luas: 3 });
  assert.equal(lokasi.nama_blok, 'Jalan Kebun');
  assert.equal(lokasi.luas, 0);
  assert.equal(lokasi.lokasi_kerja, true);
  assert.equal(lokasi.kode_blok, 'LK-2');
  assert.equal(lokasi.division_id, 2);
  assert.ok(D.aktif('blocks').includes(lokasi));
  lokasi.gis_active = false; // Salinan dari versi lama dapat membawa flag GIS yang kedaluwarsa.
  assert.ok(D.aktif('blocks').includes(lokasi));
  assert.doesNotThrow(() => assertGISBlockActive(data, 'payrol', { block_id: lokasi.id }));
  assert.deepEqual(data.web.gis.mappings, { 1: 'gis-p1' });
  assert.throws(() => D.tambah('blocks', { nama_blok: 'Blok baru' }), /Peta Kebun/);
});

test('penjaga Master Blok tetap berlaku dan input tidak sah tidak mengubah data', () => {
  const data = mulai();
  const sebelum = structuredClone(data.tabel.blocks);
  assert.throws(() => D.tambahLokasiKerja({ nama: ' ', divisiId: 1 }), /Nama lokasi/);
  assert.throws(() => D.tambahLokasiKerja({ nama: 'Embung', divisiId: 3 }), /divisi yang aktif/);
  assert.throws(() => D.tambahLokasiKerja({ nama: 'p01', divisiId: 1 }), /sudah tercatat/);
  D.pasangPenjagaTulis((aksi, tabel) => {
    assert.equal(aksi, 'tambah');
    assert.equal(tabel, 'blocks');
    return 'Master Blok memerlukan hak kelola blok.';
  });
  assert.throws(() => D.tambahLokasiKerja({ nama: 'Embung', divisiId: 2 }), /hak kelola blok/);
  assert.deepEqual(data.tabel.blocks, sebelum);
});

test('sinkronisasi mempertahankan lokasi kerja meski nama sama dengan blok GIS baru', () => {
  const data = mulai();
  const lokasi = D.tambahLokasiKerja({ nama: 'Embung', divisiId: 2 });
  const referensi = { ...catalog, revision: 'gis-2', blocks: [...catalog.blocks,
    { id: 'gis-eb1', name: 'Embung', commodity: 'Infrastruktur', active: true, gis_area_ha: 1,
      aliases: [], plantings: [] }] };
  const { data: hasil } = automaticGISData(data, referensi, 'payrol', '2026-12-08T10:00:00Z');
  assert.equal(hasil.web.gis.mappings[lokasi.id], undefined);
  assert.ok(hasil.tabel.blocks.some((r) => r.id === lokasi.id && r.gis_active && r.luas === 0));
  assert.ok(hasil.tabel.blocks.some((r) => hasil.web.gis.mappings[r.id] === 'gis-eb1' && r.luas === 1));
  assert.doesNotThrow(() => assertGISBlockActive(hasil, 'payrol', { block_id: lokasi.id }));
});

test('simpan bersamaan menjaga lokasi, referensi HK, dan snapshot transaksi tetap berpasangan', () => {
  const dasar = structuredClone(mulai());
  const lokal = mulai(structuredClone(dasar));
  const lokasi = D.tambahLokasiKerja({ nama: 'Embung Utara', divisiId: 2 });
  D.tambah('daily_payroll', { block_id: lokasi.id, division_id: 2, employee_id: 1, tanggal: '2026-12-08', hk: 0.5 });
  const remote = structuredClone(dasar);
  remote.tabel.blocks.push({ id: 2, kode_blok: 'P02', nama_blok: 'P02', division_id: 1, luas: 0.5 });
  remote.web.gis.mappings[2] = 'gis-p2';
  const hasil = D.gabungTiga(dasar, lokal, remote);
  const tersimpan = hasil.tabel.blocks.find((r) => r.lokasi_kerja);
  const hk = hasil.tabel.daily_payroll[0];
  assert.equal(tersimpan.kode_blok, 'LK-3');
  assert.equal(hk.block_id, tersimpan.id);
  assert.equal(hasil.web.gis.snapshots[`daily_payroll:${hk.id}`].local_block_id, tersimpan.id);
  assert.equal(hasil.web.gis.mappings[2], 'gis-p2');
  assert.equal(hasil.tabel.blocks.find((r) => r.id === 2).nama_blok, 'P02');
  assert.equal(lokal.tabel.daily_payroll[0].block_id, lokasi.id);
});

test('lokasi duplikat yang dibuat bersamaan ditolak saat penggabungan', () => {
  const dasar = structuredClone(mulai());
  const lokal = mulai(structuredClone(dasar));
  D.tambahLokasiKerja({ nama: 'Embung Utara', divisiId: 2 });
  const remote = mulai(structuredClone(dasar));
  const duplikat = D.tambahLokasiKerja({ nama: 'embung utara', divisiId: 2 });
  duplikat.updated_at += ' lainnya';
  assert.throws(() => D.gabungTiga(dasar, lokal, remote), /sudah tercatat/);
  assert.equal(remote.tabel.blocks.length, 2);
  assert.equal(lokal.tabel.blocks.length, 2);
});
