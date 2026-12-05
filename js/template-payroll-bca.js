export const kepalaBca = [
  "No",
  "Transaction ID",
  "Transfer Type ",
  "Beneficiary ID",
  "Credited Account",
  "Receiver Name",
  "Amount",
  "NIP",
  "Remark",
  "Beneficiary email address",
  "Receiver Swift Code",
  "Receiver Cust Type",
  "Receiver Cust Residence"
];

export const legendaBca = [
  [
    "Column",
    "Keterangan",
    "Length (max. karakter)",
    null,
    "Transfer Type",
    "Keterangan"
  ],
  [
    "No",
    "Nomor baris",
    "-",
    null,
    "BCA",
    "Transfer sesama BCA"
  ],
  [
    "Transaction ID",
    "ID Transaksi harus unik, tidak boleh ada yang sama dalam waktu 3 bulan",
    18,
    null,
    "LLG",
    "Transfer Bank Lain dalam negeri dengan LLG"
  ],
  [
    "Transfer Type",
    "Jenis layanan transfer",
    3,
    null,
    "RTG",
    "Transfer Bank Lain dalam negeri dengan RTGS"
  ],
  [
    "Beneficiary ID",
    "Khusus fitur Designated Account, wajib diisi",
    70,
    null,
    null,
    null
  ],
  [
    "Credited Acc.",
    "Nomor rekening tujuan transaksi",
    34,
    null,
    null,
    null
  ],
  [
    "Receiver Name",
    "Nama penerima tujuan transaksi",
    70,
    null,
    "Receiver Cust. Type",
    "Keterangan"
  ],
  [
    "Amount",
    "Nomimal transaksi dengan format 2 angka decimal",
    "13 + 2 decimal",
    null,
    1,
    "Perorangan"
  ],
  [
    "NIP",
    "Nomor Induk Karyawan/ Pegawai ",
    18,
    null,
    2,
    "Perusahaan"
  ],
  [
    "Remark ",
    "Keterangan yang diinput nasabah dan muncul di mutasi",
    18,
    null,
    3,
    "Pemerintah"
  ],
  [
    "Beneficiary Email",
    "Diisi dengan alamat email untuk pengiriman notifikasi transaksi berhasil\nGunakan karakter koma (,) untuk input email lebih dari 1",
    300,
    null,
    null,
    null
  ],
  [
    "Receiver Bank Cd",
    "SWIFT Code bank tujuan transaksi",
    11,
    null,
    "Receiver Cust. Residen",
    "Keterangan"
  ],
  [
    "Receiver Cust. Type",
    "Jenis tipe nasabah tujuan transaksi",
    1,
    null,
    1,
    "Residence / Penduduk"
  ],
  [
    "Receiver Cust. Residen",
    "Jenis residen nasabah tujuan transaksi",
    1,
    null,
    2,
    "Non Residence / Bukan Penduduk"
  ]
];
