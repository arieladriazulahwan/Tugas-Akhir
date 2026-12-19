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
    id: "demo-ktp",
    category: "KTP",
    title: "e-KTP Sandra Zulvikar",
    owner: "SANDRA ZULVIKAR SYAM",
    number: "7471010107770001",
    issuedAt: "2015-08-20",
    notes: "KTP-el berlaku seumur hidup sesuai UU No. 24 Tahun 2013.",
    fields: {
      NIK: "7471010107770001",
      Nama: "SANDRA ZULVIKAR SYAM",
      "Tempat lahir": "KENDARI",
      "Tanggal lahir": "1977-07-01",
      Alamat: "JL. LAUTE NO. 92, MANDONGA, KENDARI",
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
    notes: "Diperpanjang di Satpas Kendari. Golongan C (Roda Dua).",
    fields: {
      "Nomor SIM": "3242-7707-000031",
      Nama: "SANDRA ZULVIKAR SYAM",
      Golongan: "C",
      Alamat: "JL. LAUTE NO. 92, MANDONGA, KENDARI",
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
    number: "DT 4589 XY",
    issuedAt: "2024-08-20",
    annualTaxDue: dateAfterDays(6), // H-6 supaya tampil di countdown harian H-7 s.d. H-1!
    fiveYearDue: "2029-08-20",
    notes: "Pajak tahunan PKB Samsat Kendari. Ganti plat 5 tahunan pada 2029.",
    fields: {
      "Nomor polisi": "DT 4589 XY",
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
