import { bukaIsiZip } from './xlsx.js';
import { buatZip, unduhBerkasXlsx } from './xlsx-tulis.js';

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
  const akunAktif = orang.filter((o) => o.gaji + o.tambahan !== 0).map((o) => ({
    ...o,
    nama: String(o.nama ?? '').trim(),
    rek: String(o.rekeningAsli ?? o.rek ?? '').replace(/[\s-]/g, ''),
    jumlah: Math.round((o.gaji + o.tambahan) * 100) / 100,
  }));
  const hitungRekening = new Map();
  for (const { rek } of akunAktif) {
    if (rek) hitungRekening.set(rek, (hitungRekening.get(rek) || 0) + 1);
  }

  const baris = [];
  const dilewati = [];
  const ids = new Set();
  for (const o of akunAktif) {
    const { nama, rek, jumlah } = o;
    let alasan;
    if (!nama || nama.length > 70 || nama.startsWith('#') || /[\x00-\x1f]/.test(nama)) alasan = 'Nama penerima belum valid';
    else if (!/^\d{10}$/.test(rek)) alasan = 'Rekening BCA kosong atau belum 10 digit';
    else if (!bankBca(o.bank)) alasan = 'Bank belum tercatat sebagai BCA';
    else if (!Number.isFinite(jumlah) || jumlah <= 0 || jumlah >= 1e13) alasan = 'Nominal tidak valid';
    else if (hitungRekening.get(rek) > 1) alasan = 'Rekening dipakai lebih dari satu karyawan';

    if (alasan) {
      dilewati.push({ nama: nama || o.identity, jumlah, alasan });
      continue;
    }
    const id = await idTransaksi(dari, sampai, o.identity);
    if (ids.has(id)) throw new Error('Ada ID transaksi ganda. Unduhan dibatalkan.');
    ids.add(id);
    baris.push({ id, rek, nama, jumlah });
  }
  return { baris, dilewati };
}

const templateBca = new URL('../templates/Template_Payroll_BCA.xlsx', import.meta.url);
const escXml = (value) => String(value).replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;').replaceAll('>', '&gt;');

function xmlTransaksiBca(baris) {
  return baris.map(({ id, rek, nama, jumlah }, i) => {
    const n = i + 2;
    const teks = (kolom, nilai, gaya = '') =>
      `<c r="${kolom}${n}"${gaya} t="inlineStr"><is><t>${escXml(nilai)}</t></is></c>`;
    return `<row r="${n}"><c r="A${n}" s="20"><v>${i + 1}</v></c>`
      + teks('B', id, ' s="22"') + teks('C', 'BCA', ' s="23"')
      + `<c r="D${n}" s="27"/>`
      + teks('E', rek, ' s="51"') + teks('F', nama)
      + `<c r="G${n}" s="44"><v>${jumlah.toFixed(2)}</v></c></row>`;
  }).join('');
}

export async function unduhTemplateBca(namaFile, baris) {
  const res = await fetch(templateBca);
  if (!res.ok) throw new Error('Template Payroll BCA tidak dapat dimuat.');
  const berkas = await bukaIsiZip(new Uint8Array(await res.arrayBuffer()));
  const lembar = berkas.find((x) => x.nama === 'xl/worksheets/sheet1.xml');
  if (!lembar?.isi) throw new Error('Lembar Data tidak ditemukan pada template BCA.');

  const xml = new TextDecoder().decode(lembar.isi);
  const kepala = xml.match(/<sheetData>\s*(<row\b[^>]*\br="1"[^>]*>[\s\S]+?<\/row>)\s*<\/sheetData>/);
  if (!kepala) throw new Error('Template BCA harus berisi hanya baris judul pada lembar Data.');
  const rentang = `A1:M${baris.length + 1}`;
  const hasil = xml.replace(kepala[0], () => `<sheetData>${kepala[1]}${xmlTransaksiBca(baris)}</sheetData>`)
    .replace(/(<(?:dimension|autoFilter) ref=")A1:M1(")/g, `$1${rentang}$2`);
  lembar.isi = new TextEncoder().encode(hasil);
  unduhBerkasXlsx(namaFile, await buatZip(berkas));
}
