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
  KTP: {
    title: "Kartu Tanda Penduduk Elektronik (KTP-el)",
    institution: "Ditjen Dukcapil Kementerian Dalam Negeri",
    legalBasis: "UU No. 24 Tahun 2013 (Berlaku Seumur Hidup)",
    summary:
      "KTP elektronik bagi WNI berlaku seumur hidup sehingga tidak memerlukan perpanjangan berkala dan tidak memicu pengingat kedaluwarsa. Pengurusan hanya diperlukan apabila fisik kartu rusak, hilang, atau terdapat perubahan data kependudukan.",
    feeNote: "Rp 0,- (Gratis, sesuai ketentuan peraturan perundang-undangan)",
    requirements: [
      "Kartu Keluarga (KK) terbaru untuk pembaruan atau perubahan data",
      "KTP-el lama yang rusak (jika mengajukan cetak ulang karena kerusakan)",
      "Surat Keterangan Kehilangan dari Kepolisian/Polsek setempat (jika KTP-el hilang)",
      "Dokumen pendukung perubahan elemen data (misal akta nikah, ijazah, atau surat pindah)",
    ],
    steps: [
      "Periksa apakah seluruh elemen data pada KTP-el masih terbaca jelas dan sesuai data KK.",
      "Siapkan dokumen pendukung sesuai alasan pengajuan (rusak, hilang, atau ubah data).",
      "Datangi Kantor Disdukcapil atau Kecamatan setempat, atau ajukan melalui aplikasi IKD (Identitas Kependudukan Digital).",
      "Lakukan aktivasi Identitas Kependudukan Digital (IKD) di ponsel sebagai salinan digital resmi.",
    ],
    channels: [
      "Kantor Disdukcapil / Mal Pelayanan Publik (MPP)",
      "Aplikasi resmi IKD (Identitas Kependudukan Digital) Kemendagri",
    ],
  },
  SIM: {
    title: "Surat Izin Mengemudi (SIM A, B, C, D)",
    institution: "Korlantas Polri / Satpas",
    legalBasis: "Perpol No. 5 Tahun 2021 (Masa Berlaku 5 Tahun)",
    summary:
      "SIM berlaku selama 5 tahun terhitung sejak tanggal penerbitan (tidak lagi mengikuti tanggal lahir). Perpanjangan wajib dilakukan sebelum tanggal habis berlaku. Keterlambatan 1 hari saja menyebabkan SIM mati dan wajib mengikuti ujian ulang pembuatan SIM baru.",
    feeNote: "PNBP Perpanjangan SIM A: Rp 80.000,- | SIM C: Rp 75.000,- (belum termasuk tes kesehatan & psikologi)",
    requirements: [
      "e-KTP asli dan fotokopi yang masih berlaku",
      "SIM lama asli yang masih berlaku (disarankan mengurus H-30 s.d. H-14 sebelum habis)",
      "Surat Keterangan Sehat Jasmani (pemeriksaan langsung atau melalui portal erikkes.id)",
      "Surat Keterangan Lulus Tes Psikologi SIM (melalui aplikasi e-PPsi atau gerai resmi)",
    ],
    steps: [
      "Pantau jadwal pengingat PindaiMasa mulai H-30 hingga H-14 sebelum masa berlaku SIM berakhir.",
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
    legalBasis: "UU No. 22 Tahun 2009 Pasal 74 (Siklus Ganda 1 Tahunan & 5 Tahunan)",
    summary:
      "STNK memiliki dua siklus kewajiban resmi yang berbeda: (1) Pengesahan Pajak Kendaraan Bermotor (PKB & SWDKLLJ) setiap 1 tahun sekali, serta (2) Perpanjangan STNK & penggantian TNKB (ganti plat) setiap 5 tahun sekali.",
    feeNote: "Sesuai NJKB & tarif daerah PKB + SWDKLLJ; biaya cetak STNK & TNKB 5 tahunan sesuai PP PNBP Polri",
    requirements: [
      "e-KTP asli pemilik kendaraan sesuai yang tercantum di STNK",
      "STNK asli dan Surat Ketetapan Kewajiban Pembayaran (SKKP / Notice Pajak)",
      "BPKB asli (wajib dibawa khusus untuk perpanjangan STNK & ganti plat 5 tahunan)",
      "Kendaraan fisik bermotor wajib dihadirkan di Samsat Induk untuk Cek Fisik nomor rangka & mesin (khusus 5 tahunan)",
    ],
    steps: [
      "Untuk Pajak Tahunan (PKB): cek tanggal PKB di PindaiMasa (siklus pengingat ANNUAL_DUE), lalu bayar sebelum jatuh tempo melalui Samsat, gerai, atau aplikasi SIGNAL.",
      "Untuk Perpanjangan 5 Tahunan (Ganti Plat): kunjungi Samsat Induk sesuai domisili kendaraan dengan membawa kendaraan untuk cek fisik.",
      "Serahkan hasil gesek cek fisik beserta e-KTP, STNK, dan BPKB asli ke loket perpanjangan 5 tahunan.",
      "Setelah pengesahan tahunan atau STNK baru diterima, perbarui tanggal jatuh tempo pada PindaiMasa untuk memperbarui jadwal siklus berikutnya.",
    ],
    channels: [
      "Aplikasi SIGNAL (Samsat Digital Nasional) — khusus Pajak Tahunan",
      "Samsat Induk Kabupaten/Kota — untuk Pajak Tahunan & Ganti Plat 5 Tahunan",
      "Samsat Keliling & Gerai Samsat MPP",
    ],
  },
};
