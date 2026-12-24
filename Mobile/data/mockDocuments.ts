import type { DocumentRecord } from "@/types/document";

function dateAfterDays(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

export const mockDocuments: DocumentRecord[] = [
  {
    id: "demo-pbb",
    category: "PBB",
    title: "SPPT PBB Rumah Palu 2026",
    owner: "ARIEL ADRIAZUL",
    number: "72.71.010.001.001-0123.0",
    issuedAt: "2026-02-10",
    expiresAt: dateAfterDays(21), // H-21 agar tampil pada pantauan aktif <= 1 tahun
    notes: "Letak Objek: JL. MOH. YAMIN NO. 15 PALU | Tahun Pajak: 2026 | Ketetapan: Rp 245.000",
    fields: {
      NOP: "72.71.010.001.001-0123.0",
      "Tahun Pajak": "2026",
      "Nama Wajib Pajak": "ARIEL ADRIAZUL",
      "Letak Objek Pajak": "JL. MOH. YAMIN NO. 15, PALU",
      "PBB Terhutang": "Rp 245.000",
    },
    versions: [],
  },
  {
    id: "demo-sim",
    category: "SIM",
    title: "SIM C Motor Pribadi",
    owner: "SANDRA ZULVIKAR SYAM",
    number: "3242-7707-000031",
    issuedAt: "2023-06-16",
    expiresAt: "2028-06-16",
    notes: "Diperpanjang di Satpas Palu. Golongan C (Roda Dua).",
    fields: {
      "Nomor SIM": "3242-7707-000031",
      Nama: "SANDRA ZULVIKAR SYAM",
      Golongan: "C",
      Alamat: "JL. SAM RATULANGI NO. 42, PALU",
    },
    versions: [
      {
        id: 1,
        document_id: 2,
        previous_document_number: "3242-7707-000010",
        new_document_number: "3242-7707-000031",
        previous_expiry_date: "2023-06-16",
        new_expiry_date: "2028-06-16",
        change_notes: "Perpanjangan SIM C periode 5 tahun kedua.",
        changed_at: "2023-06-16T09:00:00.000Z",
      },
    ],
  },
  {
    id: "demo-stnk",
    category: "STNK",
    title: "STNK Honda Vario 160",
    owner: "SANDRA ZULVIKAR SYAM",
    number: "DN 4589 XY",
    issuedAt: "2024-08-20",
    annualTaxDue: dateAfterDays(6), // H-6 supaya tampil di countdown harian H-7 s.d. H-1!
    fiveYearDue: "2029-08-20",
    notes: "Pajak tahunan PKB Samsat Palu. Ganti plat 5 tahunan pada 2029.",
    fields: {
      "Nomor polisi": "DN 4589 XY",
      "Nama pemilik": "SANDRA ZULVIKAR SYAM",
      "Merek / tipe": "HONDA / VARIO 160 CBS",
      "Nomor rangka": "MH1KF0112RK123456",
      "Nomor mesin": "KF01E1123456",
    },
    versions: [],
  },
  {
    id: "demo-sim-expired",
    category: "SIM",
    title: "SIM A Mobil Pribadi",
    owner: "SANDRA ZULVIKAR SYAM",
    number: "3171-8812-000492",
    issuedAt: "2020-01-10",
    expiresAt: dateAfterDays(-5), // Lewat 5 hari (H+5 -> memicu pengingat pasca-kedaluwarsa)
    notes: "SIM A kedaluwarsa 5 hari lalu. Segera urus pembuatan SIM baru di Satpas.",
    fields: {
      "Nomor SIM": "3171-8812-000492",
      Nama: "SANDRA ZULVIKAR SYAM",
      Golongan: "A",
    },
    versions: [],
  },
];
