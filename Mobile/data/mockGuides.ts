import type { DocumentCategory } from "@/types/document";

export type OfficialGuide = {
  title: string;
  institution: string;
  legalBasis: string;
  summary: string;
  feeNote: string;
  requirements: string[];
  steps: string[];
  channels: string[];
};

export const guideContent: Record<DocumentCategory, OfficialGuide> = {
  SIM: {
    title: "Surat Izin Mengemudi (SIM A, B, C, D)",
    institution: "Korlantas Polri / Satpas",
    legalBasis: "Perpol No. 5 Tahun 2021 (Masa Berlaku 5 Tahun)",
    summary:
      "SIM berlaku selama 5 tahun terhitung sejak tanggal penerbitan (tidak lagi mengikuti tanggal lahir). Perpanjangan wajib dilakukan sebelum tanggal habis berlaku. Keterlambatan 1 hari saja menyebabkan SIM mati dan wajib mengikuti ujian teori dan praktik pembuatan SIM baru.",
    feeNote:
      "PNBP Perpanjangan SIM A: Rp 80.000,- | SIM C: Rp 75.000,- (belum termasuk tes kesehatan & psikologi)",
    requirements: [
      "e-KTP asli dan fotokopi yang masih berlaku",
      "SIM lama asli yang masih berlaku (disarankan mengurus H-30 s.d. H-14 sebelum habis)",
      "Surat Keterangan Sehat Jasmani (pemeriksaan langsung atau melalui portal e-Rikkes)",
      "Surat Keterangan Lulus Tes Psikologi SIM (melalui aplikasi e-PPsi atau gerai resmi)",
    ],
    steps: [
      "Pantau jadwal pengingat PindaiMasa pada tahun terakhir masa berlaku (H-30 hingga H-1 sebelum habis).",
      "Lengkapi tes kesehatan (e-Rikkes) dan tes psikologi (e-PPsi) terlebih dahulu.",
      "Pilih layanan perpanjangan melalui Satpas terdekat, Bus SIM Keliling, atau aplikasi Digital Korlantas Polri (SINAR).",
      "Setelah kartu SIM baru terbit, perbarui nomor dan tanggal masa berlaku baru di PindaiMasa agar audit trail dan pengingat otomatis tersinkron.",
    ],
    channels: [
      "Satpas Polri Wilayah / Gerai SIM MPP",
      "Bus SIM Keliling",
      "Aplikasi Digital Korlantas Polri (SINAR)",
    ],
  },
  STNK: {
    title: "Surat Tanda Nomor Kendaraan Bermotor (STNK)",
    institution: "Samsat (Polri, Bapenda Provinsi, Jasa Raharja)",
    legalBasis: "UU No. 22 Tahun 2009 Pasal 70 & 74 (Siklus Ganda 1 Tahunan & 5 Tahunan)",
    summary:
      "STNK memiliki dua siklus kewajiban resmi yang berbeda: (1) Pengesahan Pajak Kendaraan Bermotor (PKB & SWDKLLJ) setiap 1 tahun sekali pada lembar SKPD, serta (2) Perpanjangan STNK & penggantian TNKB (ganti plat) setiap 5 tahun sekali.",
    feeNote:
      "Sesuai NJKB & tarif daerah PKB + SWDKLLJ; biaya cetak STNK & TNKB 5 tahunan sesuai PP PNBP Polri",
    requirements: [
      "e-KTP asli pemilik kendaraan sesuai yang tercantum di STNK",
      "STNK asli dan Surat Ketetapan Kewajiban Pembayaran (SKPD / Notice Pajak)",
      "BPKB asli (wajib dibawa khusus untuk perpanjangan STNK & ganti plat 5 tahunan)",
      "Kendaraan fisik bermotor wajib dihadirkan di Samsat Induk untuk Cek Fisik rangka & mesin (khusus 5 tahunan)",
    ],
    steps: [
      "Untuk Pajak Tahunan (PKB): cek tanggal PKB di PindaiMasa (siklus pengingat ANNUAL_DUE), lalu bayar sebelum jatuh tempo melalui Samsat, gerai, atau aplikasi SIGNAL.",
      "Untuk Perpanjangan 5 Tahunan (Ganti Plat): kunjungi Samsat Induk sesuai domisili kendaraan dengan membawa kendaraan untuk cek fisik.",
      "Serahkan hasil gesek cek fisik beserta e-KTP, STNK, dan BPKB asli ke loket perpanjangan 5 tahunan.",
      "Setelah pengesahan tahunan atau STNK baru diterima, perbarui tanggal jatuh tempo di PindaiMasa untuk mencatat riwayat versi.",
    ],
    channels: [
      "Aplikasi SIGNAL (Samsat Digital Nasional) — khusus Pajak Tahunan",
      "Samsat Induk Kabupaten/Kota — untuk Pajak Tahunan & Ganti Plat 5 Tahunan",
      "Samsat Keliling & Gerai Samsat MPP",
    ],
  },
  PBB: {
    title: "SPPT Pajak Bumi dan Bangunan Perdesaan & Perkotaan (PBB-P2)",
    institution: "Badan Pendapatan Daerah (Bapenda) Kabupaten / Kota",
    legalBasis:
      "UU No. 1 Tahun 2022 tentang HKPD & PP No. 35 Tahun 2023 (Siklus Jatuh Tempo Tahunan)",
    summary:
      "SPPT PBB-P2 diterbitkan setiap tahun dengan tanggal jatuh tempo pembayaran yang tertera pada lembar tagihan (terpisah dari tanggal penetapan/cetak SPPT). Keterlambatan melewati tanggal jatuh tempo dikenai sanksi bunga administratif sebesar 1% per bulan (dihitung penuh 1 bulan meski terlambat beberapa hari) hingga maksimal 24 bulan.",
    feeNote:
      "Berdasarkan NJOP dikurangi NJOPTKP dan tarif Perda masing-masing daerah; denda telat 1%/bulan",
    requirements: [
      "Lembar SPPT PBB tahun berjalan atau Nomor Objek Pajak (NOP) 18 digit",
      "KTP-el / identitas pemilik atau kuasanya (untuk konfirmasi wajib pajak di loket)",
      "Bukti lunas SPPT PBB tahun sebelumnya (jika diminta saat pembayaran di loket bank/Bapenda)",
    ],
    steps: [
      "Catat NOP 18 digit dan tanggal jatuh tempo dari lembar SPPT PBB menggunakan fitur Pindai OCR PindaiMasa.",
      "Pantau hitung mundur H-30, H-14, dan harian H-7 s.d. H-0 untuk menghindari denda bulanan 1%.",
      "Lakukan pembayaran menggunakan NOP 18 digit melalui kanal perbankan daerah, marketplace mitra, QRIS, kantor pos, atau loket Bapenda.",
      "Setelah membayar, perbarui tanggal jatuh tempo tahun pajak berikutnya pada halaman detail agar riwayat versi tercatat.",
    ],
    channels: [
      "Mobile Banking / ATM Bank Pembangunan Daerah & Bank Himbara",
      "Loket Bapenda / Kecamatan / Mall Pelayanan Publik (MPP)",
      "Pos Indonesia & Kanal Pembayaran Digital Resmi Daerah",
    ],
  },
};
