"""Generator dataset spesimen sintetis dokumen resmi Indonesia (SIM, STNK, SPPT PBB-P2)
mengikuti tata letak dokumen nyata (SIM Korlantas modern merah-putih, STNK 2-kolom dwibahasa + SKPD,
dan SPPT PBB-P2 resmi 2-kolom + tabel NJOP) dengan Ground Truth (JSON, CSV, .gt.txt)
serta pemisahan ketat berbasis source-item (train 50% / val 10% / test 40%).

Catatan Privasi:
Seluruh identitas (Nomor SIM, Plat STNK, NOP PBB, Nama, Alamat) murni fiktif / sintetis
untuk keperluan pengujian dan penelitian tanpa menggunakan data pribadi asli (PII),
dan seluruh citra diberi penanda eksplisit "SPESIMEN RISET".
"""

from __future__ import annotations

import argparse
import csv
import json
import random
import shutil
import zipfile
from datetime import date, timedelta
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image, ImageDraw, ImageFont

from augment_dataset import process_directory


REGIONS = [
    ("SULTENG", "KOTA PALU", "7271", "DN", "TATANGA", "PALU"),
    ("SULTRA", "KOTA KENDARI", "7471", "DT", "MANDONGA", "KENDARI"),
    ("JAWA BARAT", "KOTA BANDUNG", "3273", "D", "SUKASARI", "BANDUNG"),
    ("DKI JAKARTA", "JAKARTA PUSAT", "3171", "B", "CEMPAKA PUTIH", "JAKARTA"),
    ("JAWA TIMUR", "KOTA SURABAYA", "3578", "L", "WONOKROMO", "SURABAYA"),
    ("DI YOGYAKARTA", "KABUPATEN SLEMAN", "3404", "AB", "DEPOK", "SLEMAN"),
    ("JAWA TENGAH", "KABUPATEN KEBUMEN", "3305", "AA", "KUWARASAN", "KEBUMEN"),
    ("SULSEL", "KOTA MAKASSAR", "7371", "DD", "PANAKKUKANG", "MAKASSAR"),
    ("BALI", "KOTA DENPASAR", "5171", "DK", "DENPASAR TIMUR", "DENPASAR"),
    ("SULTENG", "KABUPATEN TOLITOLI", "7204", "DN", "BAOLAN", "TOLITOLI"),
]

FIRST_NAMES_M = [
    "ANDI", "BUDI", "DEDI", "FAJAR", "HENDRA",
    "JOKO", "RIZKY", "TARIK", "WAHYU", "ZULFIKAR",
]
FIRST_NAMES_F = [
    "AYU", "DEWI", "FITRI", "INTAN", "LESTARI",
    "MAYA", "NINA", "PUTRI", "RINA", "SITI",
]
LAST_NAMES = [
    "PRATAMA", "SANTOSO", "WIJAYA", "HIDAYAT", "NUGROHO",
    "RAHMAWATI", "KUSUMAWATI", "SYAM", "NASUTION", "MAHENDRA",
]
STREETS = [
    "JL. LAUTE II NO. 92",
    "BTN PALUPI BLOK A NO. 04",
    "JL. MADAKO NO. 12B",
    "JL. MERDEKA NO. 10",
    "JL. DIPONEGORO NO. 24",
    "JL. GATOT SUBROTO NO. 21",
    "JL. SUDIRMAN NO. 45",
    "JL. PAHLAWAN NO. 17",
    "JL. KALIURANG NO. 7",
    "JL. AHMAD YANI NO. 33",
]
OCCUPATIONS = [
    "PEGAWAI NEGERI",
    "KARYAWAN SWASTA",
    "WIRASWASTA",
    "MAHASISWA/I",
    "DOSEN",
]
BLOOD_TYPES = ["A", "B", "AB", "O"]
SIM_CLASSES = ["A", "C", "C", "A", "B I"]
VEHICLES = [
    ("HONDA", "NC11BF1D A/T", "SEPEDA MOTOR", "SOLO", "108", "HIJAU PUTIH"),
    ("HONDA", "VARIO 160 CBS", "SEPEDA MOTOR", "SOLO", "160", "HITAM DOFF"),
    ("YAMAHA", "NMAX 155 ABS", "SEPEDA MOTOR", "SOLO", "155", "BIRU METALIK"),
    ("TOYOTA", "AVANZA 1.5 G", "MOBIL PENUMPANG", "MINIBUS", "1496", "PUTIH METALIK"),
    ("HONDA", "BRIO SATYA", "MOBIL PENUMPANG", "MINIBUS", "1199", "MERAH RALLY"),
    ("SUZUKI", "ERTIGA GX", "MOBIL PENUMPANG", "MINIBUS", "1462", "ABU-ABU"),
]

MONTH_EN = [
    "", "JAN", "FEB", "MAR", "APR", "MAY", "JUN",
    "JUL", "AUG", "SEP", "OCT", "NOV", "DEC",
]
MONTH_ID_SHORT = [
    "", "JAN", "FEB", "MAR", "APR", "MEI", "JUN",
    "JUL", "AGU", "SEP", "OKT", "NOV", "DES",
]
MONTH_ID_FULL = [
    "", "Januari", "Februari", "Maret", "April", "Mei", "Juni",
    "Juli", "Agustus", "September", "Oktober", "November", "Desember",
]


def load_font(
    size: int,
    bold: bool = False,
    mono: bool = False,
    family_idx: int = 0,
) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    fam = family_idx % 4
    candidates: list[str] = []
    if mono:
        if fam % 2 == 0:
            candidates = [
                "C:/Windows/Fonts/consolab.ttf" if bold else "C:/Windows/Fonts/consola.ttf",
                "/usr/share/fonts/truetype/liberation/LiberationMono-Bold.ttf" if bold else "/usr/share/fonts/truetype/liberation/LiberationMono-Regular.ttf",
                "/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf" if bold else "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf",
            ]
        else:
            candidates = [
                "C:/Windows/Fonts/courbd.ttf" if bold else "C:/Windows/Fonts/cour.ttf",
                "/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf" if bold else "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf",
                "/usr/share/fonts/truetype/liberation/LiberationMono-Bold.ttf" if bold else "/usr/share/fonts/truetype/liberation/LiberationMono-Regular.ttf",
            ]
        eff_size = max(10, int(round(size * 0.94)))
    elif fam == 1:
        candidates = [
            "C:/Windows/Fonts/calibrib.ttf" if bold else "C:/Windows/Fonts/calibri.ttf",
            "/usr/share/fonts/truetype/crosextra/Carlito-Bold.ttf" if bold else "/usr/share/fonts/truetype/crosextra/Carlito-Regular.ttf",
            "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf" if bold else "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
        ]
        eff_size = size
    elif fam == 2:
        candidates = [
            "C:/Windows/Fonts/tahomabd.ttf" if bold else "C:/Windows/Fonts/tahoma.ttf",
            "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf" if bold else "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
            "/usr/share/fonts/truetype/freefont/FreeSansBold.ttf" if bold else "/usr/share/fonts/truetype/freefont/FreeSans.ttf",
        ]
        eff_size = max(10, int(round(size * 0.94)))
    elif fam == 3:
        candidates = [
            "C:/Windows/Fonts/georgiab.ttf" if bold else "C:/Windows/Fonts/georgia.ttf",
            "/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf" if bold else "/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf",
            "/usr/share/fonts/truetype/liberation/LiberationSerif-Bold.ttf" if bold else "/usr/share/fonts/truetype/liberation/LiberationSerif-Regular.ttf",
        ]
        eff_size = max(10, int(round(size * 0.92)))
    else:
        candidates = [
            "C:/Windows/Fonts/arialbd.ttf" if bold else "C:/Windows/Fonts/arial.ttf",
            "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf" if bold else "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
            "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf" if bold else "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
        ]
        eff_size = size

    for path_str in candidates:
        if Path(path_str).exists():
            return ImageFont.truetype(path_str, size=eff_size)
    return ImageFont.load_default()


def apply_background_texture(img: Image.Image, doc_id: str, is_plastic: bool = False) -> Image.Image:
    """Menambahkan tekstur serat/pantulan halus pada latar blangko sebelum teks digambar."""
    arr = np.asarray(img, dtype=np.float32)
    h, w = arr.shape[:2]
    seed_val = sum((i + 1) * ord(ch) for i, ch in enumerate(doc_id))
    rng = np.random.default_rng(seed_val)
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    diag = ((xx / max(1, w)) * 0.65 + (yy / max(1, h)) * 0.35 - 0.5) * rng.uniform(-14.0, 14.0)
    wave_freq = 0.08 if is_plastic else 0.045
    micro_wave = np.sin(yy * wave_freq + xx * 0.02) * (3.5 if is_plastic else 2.2)
    grain = rng.normal(0.0, 2.5, size=(h, w)).astype(np.float32)
    delta = (diag + micro_wave + grain)[:, :, None]
    out = np.clip(arr + delta, 0, 255).astype(np.uint8)
    return Image.fromarray(out)


def assign_split(index: int, total: int) -> str:
    """Split deterministik 50% train / 10% val / 40% test berbasis indeks source-item."""
    train_cutoff = round(total * 0.50)
    val_cutoff = train_cutoff + max(1, round(total * 0.10))
    if index < train_cutoff:
        return "train"
    if index < val_cutoff:
        return "val"
    return "test"


def fmt_ddmmyyyy(d: date, sep: str = "-") -> str:
    return d.strftime(f"%d{sep}%m{sep}%Y")


def fmt_rupiah(amount: int, prefix: str = "Rp ") -> str:
    return prefix + f"{amount:,}".replace(",", ".")


def draw_avatar_placeholder(draw: ImageDraw.ImageDraw, box: tuple[int, int, int, int], accent: tuple[int, int, int]) -> None:
    x1, y1, x2, y2 = box
    draw.rectangle(box, fill=(215, 224, 232), outline=(150, 165, 180), width=2)
    cx = (x1 + x2) // 2
    head_r = min(x2 - x1, y2 - y1) // 5
    draw.ellipse((cx - head_r, y1 + 26, cx + head_r, y1 + 26 + 2 * head_r), fill=accent)
    draw.pieslice((x1 + 16, y1 + 36 + 2 * head_r, x2 - 16, y2 + 40), start=180, end=360, fill=accent)
    draw.text((x1 + 12, y2 - 22), "SPESIMEN", fill=(70, 80, 95), font=load_font(13, bold=True))


def render_sim_card(record: dict[str, Any], out_path: Path) -> str:
    """Merender kartu SIM Indonesia modern (merah-putih Korlantas + tanggal kanan bawah)."""
    W, H = 1040, 650
    img = Image.new("RGB", (W, H), (242, 246, 250))
    draw = ImageDraw.Draw(img)

    # Latar kartu putih-biru lembut + bingkai bulat + tekstur kartu laminasi
    draw.rounded_rectangle((10, 10, W - 10, H - 10), radius=24, fill=(247, 250, 253), outline=(148, 163, 184), width=3)
    img = apply_background_texture(img, record["source_id"], is_plastic=True)
    draw = ImageDraw.Draw(img)

    # Banner merah-putih atas ala SIM Indonesia baru
    for y_band in range(14, 126):
        t = (y_band - 14) / 112.0
        r = int(196 + t * 24)
        g = int(20 + t * 18)
        b = int(20 + t * 18)
        draw.line([(14, y_band), (W - 14, y_band)], fill=(r, g, b))

    # Emblem polisi sederhana di kiri header
    draw.ellipse((34, 24, 114, 106), fill=(212, 168, 52), outline=(255, 232, 140), width=3)
    draw.text((74, 65), "POLRI", fill=(120, 42, 12), font=load_font(15, bold=True), anchor="mm")

    fam = int(record["source_id"].split("-")[1])
    f_ind = load_font(42, bold=True, family_idx=fam)
    f_sub = load_font(22, bold=True, family_idx=fam)
    f_drv = load_font(20, bold=True, family_idx=fam)
    f_cls = load_font(56, bold=True, family_idx=fam)
    f_num = load_font(30, bold=True, mono=(fam % 2 == 0), family_idx=fam)
    f_line = load_font(22, bold=True, family_idx=fam)
    f_exp = load_font(25, bold=True, mono=(fam % 3 == 0), family_idx=fam)
    f_small = load_font(14, bold=True, family_idx=fam)

    draw.text((134, 24), "INDONESIA", fill=(255, 255, 255), font=f_ind)
    draw.text((134, 76), "SURAT IZIN MENGEMUDI", fill=(255, 235, 235), font=f_sub)
    draw.text((W - 46, 54), "DRIVING LICENSE", fill=(255, 245, 245), font=f_drv, anchor="rm")

    # Huruf golongan besar & nomor SIM kanan atas di bawah banner (ala sim 2/3.jpeg & sim.png)
    draw.text((870, 152), record["license_class"], fill=(15, 23, 42), font=f_cls, anchor="mm")
    draw.text((985, 198), record["license_number"], fill=(15, 23, 42), font=f_num, anchor="rm")

    # Pasfoto utama kiri + tanda tangan placeholder + miniatur foto kanan
    draw_avatar_placeholder(draw, (42, 190, 246, 460), accent=(37, 99, 235))
    draw.text((144, 492), "SPESIMEN RISET", fill=(100, 116, 139), font=f_small, anchor="mm")
    draw_avatar_placeholder(draw, (845, 340, 965, 485), accent=(100, 116, 139))

    # Daftar data bernomor 1..6 (termasuk alamat multi-baris ala SIM real)
    lines = [
        f"1. {record['full_name']}",
        f"2. {record['place_of_birth']}, {record['dob_display']}",
        f"3. {record['blood_type']} - {record['gender_short']}",
        f"4. {record['address_line1']}",
        f"   {record['address_line2']}",
        f"5. {record['occupation']}",
        f"6. {record['province_short']}",
    ]

    y = 228
    for idx_ln, ln in enumerate(lines):
        draw.text((274, y), ln, fill=(15, 23, 42), font=f_line)
        y += 34 if idx_ln == 3 else 44

    # Tanggal masa berlaku pojok kanan bawah (mayoritas langsung tanggal tanpa label ala SIM 2024)
    exp_line = (
        f"{record['expiry_label']} {record['expiry_display']}"
        if record["expiry_label"]
        else record["expiry_display"]
    )
    draw.text((972, 560), exp_line, fill=(15, 23, 42), font=f_exp, anchor="rm")

    out_path.parent.mkdir(parents=True, exist_ok=True)
    img.save(out_path, format="PNG")

    raw_gt = "\n".join([
        "INDONESIA",
        "SURAT IZIN MENGEMUDI",
        f"DRIVING LICENSE {record['license_class']}",
        record["license_number"],
        *lines,
        exp_line,
    ])
    return raw_gt


def render_stnk_card(record: dict[str, Any], out_path: Path) -> str:
    """Merender STNK 2-kolom dwibahasa (stnk sisi belakang) atau SKPD Pajak (Stnk sisi depan)."""
    W, H = 1240, 780

    fam = int(record["source_id"].split("-")[1])

    if record["doc_variant"] == "SKPD_SHEET":
        # Varian SKPD Pembayaran Tahunan PKB/SWDKLLJ (mengikuti Stnk sisi depan.jpeg)
        img = Image.new("RGB", (W, H), (247, 250, 241))
        draw = ImageDraw.Draw(img)

        draw.rounded_rectangle((14, 14, W - 14, H - 14), radius=14, fill=(248, 250, 242), outline=(90, 118, 92), width=3)
        draw.rectangle((18, 18, W - 18, 108), fill=(228, 239, 224))
        draw.line([(18, 108), (W - 18, 108)], fill=(90, 118, 92), width=2)
        img = apply_background_texture(img, record["source_id"], is_plastic=False)
        draw = ImageDraw.Draw(img)

        f_hdr = load_font(20, bold=True, family_idx=fam)
        f_title = load_font(23, bold=True, family_idx=fam)
        f_lbl = load_font(18, bold=True, family_idx=fam)
        f_val = load_font(18, bold=False, mono=(fam % 2 == 1), family_idx=fam)
        f_due = load_font(22, bold=True, family_idx=fam)
        f_small = load_font(14, bold=True, family_idx=fam)

        draw.text((40, 26), "SURAT KETETAPAN PAJAK DAERAH PKB/BBN-KB DAN SWDKLLJ", fill=(15, 35, 22), font=f_title)
        draw.text((40, 62), f"PEMBAHARUAN STNK · SAMSAT {record['city_short']}", fill=(21, 94, 55), font=f_hdr)
        draw.text((W - 40, 34), "SPESIMEN RISET", fill=(100, 116, 139), font=f_small, anchor="rm")
        draw.text((W - 40, 66), f"No. : {record['serial_no']}", fill=(15, 23, 42), font=f_hdr, anchor="rm")

        left_rows = [
            ("NO. POLISI", record["plate_number"]),
            ("NAMA PEMILIK", record["owner_name"]),
            ("ALAMAT", record["address"]),
            ("MERK / TYPE", record["brand_type"]),
            ("JENIS / MODEL", record["vehicle_type"]),
            ("TAHUN PEMBUATAN", record["manufacture_year"]),
            ("SILINDER / HP", record["cylinder_capacity"]),
            ("WARNA KB", record["color"]),
            ("RANGKA / NIK", record["frame_number"]),
            ("MESIN", record["engine_number"]),
        ]

        y = 132
        for lbl, val in left_rows:
            draw.text((40, y), lbl, fill=(15, 23, 42), font=f_lbl)
            draw.text((250, y), f": {val}", fill=(15, 23, 42), font=f_val)
            y += 42

        # Panel kanan: Rincian ketetapan & tanggal riwayat PKB terakhir + penetapan
        draw.rectangle((690, 130, W - 36, 470), fill=(255, 255, 255), outline=(140, 160, 135), width=2)
        draw.text((710, 146), "RINCIAN PENETAPAN PAJAK DAERAH (Rp)", fill=(15, 23, 42), font=f_lbl)
        draw.line([(690, 182), (W - 36, 182)], fill=(140, 160, 135), width=1)
        tax_lines = [
            ("PKB POKOK", record["pkb_amount"]),
            ("SWDKLLJ", "Rp 35.000"),
            ("PNBP STNK / TNKB", "Rp 160.000"),
            ("JUMLAH DIBAYAR", record["skpd_total"]),
        ]
        ty = 202
        for tlbl, tval in tax_lines:
            draw.text((710, ty), tlbl, fill=(30, 41, 59), font=f_lbl)
            draw.text((W - 56, ty), tval, fill=(15, 23, 42), font=f_val, anchor="rm")
            ty += 42

        draw.text((710, 405), f"DITETAPKAN TANGGAL : {record['issue_display']}", fill=(51, 65, 85), font=f_lbl)
        draw.text((710, 495), f"PKB TERAKHIR       : {record['last_pkb_display']}", fill=(71, 85, 105), font=f_lbl)

        # Sorotan bawah kiri: BERLAKU SAMPAI (masa pajak tahunan SKPD)
        draw.rounded_rectangle((36, 595, W - 36, 725), radius=10, fill=(239, 246, 231), outline=(110, 140, 100), width=2)
        due_line = f"BERLAKU SAMPAI : {record['annual_due_display']}"
        draw.text((58, 622), due_line, fill=(180, 60, 12), font=f_due)
        draw.text((58, 672), f"CATATAN SAMSAT : JATUH TEMPO PAJAK TAHUNAN PKB ({record['city_short']})", fill=(51, 65, 85), font=f_small)

        out_path.parent.mkdir(parents=True, exist_ok=True)
        img.save(out_path, format="PNG")

        raw_gt = "\n".join([
            "SURAT KETETAPAN PAJAK DAERAH PKB/BBN-KB DAN SWDKLLJ",
            f"PEMBAHARUAN STNK SAMSAT {record['city_short']}",
            *[f"{lbl} : {val}" for lbl, val in left_rows],
            f"PKB TERAKHIR : {record['last_pkb_display']}",
            f"DITETAPKAN TANGGAL : {record['issue_display']}",
            due_line,
        ])
        return raw_gt

    # Varian STNK_SHEET: 2-kolom dwibahasa mengikuti stnk sisi belakang.jpeg
    img = Image.new("RGB", (W, H), (235, 246, 244))
    draw = ImageDraw.Draw(img)

    draw.rounded_rectangle((12, 12, W - 12, H - 12), radius=16, fill=(239, 248, 246), outline=(88, 128, 122), width=3)
    draw.rectangle((16, 16, W - 16, 104), fill=(217, 236, 233))
    draw.line([(16, 104), (W - 16, 104)], fill=(88, 128, 122), width=2)
    img = apply_background_texture(img, record["source_id"], is_plastic=False)
    draw = ImageDraw.Draw(img)

    f_polri = load_font(20, bold=True, family_idx=fam)
    f_title = load_font(23, bold=True, family_idx=fam)
    f_sub = load_font(13, bold=True, family_idx=fam)
    f_lbl = load_font(17, bold=True, family_idx=fam)
    f_val = load_font(18, bold=False, mono=(fam % 2 == 1), family_idx=fam)
    f_due = load_font(22, bold=True, family_idx=fam)
    f_small = load_font(13, bold=True, family_idx=fam)

    draw.text((40, 24), "KEPOLISIAN NEGARA REPUBLIK INDONESIA · INDONESIAN NATIONAL POLICE", fill=(15, 48, 44), font=f_polri)
    draw.text((40, 54), "SURAT TANDA NOMOR KENDARAAN BERMOTOR / VEHICLE REGISTRATION CERTIFICATE", fill=(15, 23, 42), font=f_title)
    draw.text((W - 36, 30), f"No. : {record['serial_no']}", fill=(15, 23, 42), font=f_lbl, anchor="rm")
    draw.text((W - 36, 58), "SPESIMEN RISET", fill=(71, 85, 105), font=f_small, anchor="rm")

    left_rows = [
        ("NOMOR REGISTRASI", record["plate_number"]),
        ("NAMA PEMILIK", record["owner_name"]),
        ("ALAMAT", record["address"]),
        ("MERK / TYPE", record["brand_type"]),
        ("JENIS / MODEL", record["vehicle_type"]),
        ("TAHUN PEMBUATAN", record["manufacture_year"]),
        ("ISI SILINDER", record["cylinder_capacity"]),
        ("NOMOR RANGKA", record["frame_number"]),
        ("NOMOR MESIN", record["engine_number"]),
    ]

    right_rows = [
        ("WARNA", record["color"]),
        ("BAHAN BAKAR", "BENSIN"),
        ("WARNA TNKB", record["plate_color"]),
        ("TAHUN REGISTRASI", record["reg_year"]),
        ("NOMOR BPKB", record["bpkb_no"]),
        ("KODE LOKASI", record["city_short"]),
    ]

    y_l = 126
    for lbl, val in left_rows:
        draw.text((38, y_l), lbl, fill=(15, 23, 42), font=f_lbl)
        draw.text((248, y_l), f": {val}", fill=(15, 23, 42), font=f_val)
        y_l += 46

    y_r = 126
    for lbl, val in right_rows:
        draw.text((668, y_r), lbl, fill=(15, 23, 42), font=f_lbl)
        draw.text((878, y_r), f": {val}", fill=(15, 23, 42), font=f_val)
        y_r += 46

    # Kotak Pengesahan Validation 1-4 ala STNK asli
    draw.text((668, 420), "PENGESAHAN / VALIDATION", fill=(51, 65, 85), font=f_sub)
    draw.rectangle((668, 444, 870, 524), outline=(100, 128, 124), width=2)
    draw.line([(769, 444), (769, 524)], fill=(100, 128, 124), width=1)
    draw.line([(668, 484), (870, 484)], fill=(100, 128, 124), width=1)
    draw.text((718, 464), "1", fill=(100, 116, 139), font=f_lbl, anchor="mm")
    draw.text((820, 464), "2", fill=(100, 116, 139), font=f_lbl, anchor="mm")
    draw.text((718, 504), "3", fill=(100, 116, 139), font=f_lbl, anchor="mm")
    draw.text((820, 504), "4", fill=(100, 116, 139), font=f_lbl, anchor="mm")

    # Baris siklus ganda di bawah (PKB opsional + Berlaku Sampai / Date of Expire 5Y)
    draw.rounded_rectangle((36, 580, W - 36, 730), radius=10, fill=(246, 251, 249), outline=(92, 132, 126), width=2)
    extra_lines: list[str] = []
    if record["has_skpd_line"] and record["annual_due_display"]:
        ann_line = f"JATUH TEMPO PAJAK : {record['annual_due_display']}"
        draw.text((58, 600), ann_line, fill=(180, 83, 9), font=f_due)
        extra_lines.append(ann_line)
    else:
        note_line = "CATATAN DOKUMEN   : LEMBAR STNK 5 TAHUNAN (TANPA LAMPIRAN SKPD PKB)"
        draw.text((58, 604), note_line, fill=(71, 85, 105), font=f_lbl)
        extra_lines.append(note_line)

    exp_line = f"BERLAKU SAMPAI / DATE OF EXPIRE : {record['expiry_display']}"
    draw.text((58, 662), exp_line, fill=(185, 28, 28), font=f_due)
    extra_lines.append(exp_line)

    out_path.parent.mkdir(parents=True, exist_ok=True)
    img.save(out_path, format="PNG")

    raw_gt = "\n".join([
        "KEPOLISIAN NEGARA REPUBLIK INDONESIA",
        "SURAT TANDA NOMOR KENDARAAN BERMOTOR",
        "VEHICLE REGISTRATION CERTIFICATE",
        *[f"{lbl} : {val}" for lbl, val in left_rows],
        *[f"{lbl} : {val}" for lbl, val in right_rows],
        *extra_lines,
    ])
    return raw_gt


def render_pbb_card(record: dict[str, Any], out_path: Path) -> str:
    """Merender lembar SPPT PBB-P2 resmi (mengikuti layout pbb.png & pbb 1.png tanpa PII)."""
    W, H = 1180, 820
    # Warna blangko hangat ala SPPT PBB resmi (terang & kontras tinggi untuk OCR)
    bg_color = (255, 248, 241) if int(record["source_id"].split("-")[1]) % 2 == 1 else (254, 244, 244)
    border_col = (180, 95, 55)

    img = Image.new("RGB", (W, H), bg_color)
    draw = ImageDraw.Draw(img)

    draw.rounded_rectangle((14, 14, W - 14, H - 14), radius=12, fill=(255, 252, 248), outline=border_col, width=3)
    draw.rectangle((18, 18, W - 18, 134), fill=(252, 236, 222))
    draw.line([(18, 134), (W - 18, 134)], fill=border_col, width=2)
    img = apply_background_texture(img, record["source_id"], is_plastic=False)
    draw = ImageDraw.Draw(img)

    fam = int(record["source_id"].split("-")[1])
    f_pemda = load_font(18, bold=True, family_idx=fam)
    f_title = load_font(23, bold=True, family_idx=fam)
    f_sub = load_font(18, bold=True, family_idx=fam)
    f_lbl = load_font(18, bold=True, family_idx=fam)
    f_val = load_font(18, bold=False, mono=(fam % 2 == 0), family_idx=fam)
    f_tbl = load_font(16, bold=False, mono=(fam % 2 == 0), family_idx=fam)
    f_tbl_b = load_font(16, bold=True, family_idx=fam)
    f_amount = load_font(22, bold=True, family_idx=fam)
    f_due = load_font(21, bold=True, family_idx=fam)
    f_small = load_font(14, bold=True, family_idx=fam)

    draw.text((40, 24), f"PEMERINTAH {record['city_header']} - BAPENDA", fill=(30, 41, 59), font=f_pemda)
    draw.text((40, 54), "SURAT PEMBERITAHUAN PAJAK TERHUTANG", fill=(15, 23, 42), font=f_title)
    draw.text((40, 88), f"PAJAK BUMI DAN BANGUNAN TAHUN {record['tax_year']} {record['sector']}", fill=(120, 45, 18), font=f_sub)

    draw.text((W - 40, 28), "SPPT PBB · SPESIMEN RISET", fill=(100, 116, 139), font=f_small, anchor="rm")
    draw.text((W - 40, 62), f"AKUN : 411311", fill=(51, 65, 85), font=f_pemda, anchor="rm")

    # Baris NOP 18 digit & NPWP langsung di atas bidang putih bersih
    draw.text((40, 152), f"NOP : {record['nop']}", fill=(15, 23, 42), font=load_font(22, bold=True, mono=(fam % 2 == 0), family_idx=fam))
    draw.text((W - 40, 154), "NPWP : BELUM ADA", fill=(71, 85, 105), font=f_lbl, anchor="rm")
    draw.line([(36, 188), (W - 36, 188)], fill=(214, 178, 156), width=2)

    # Blok identitas Letak Objek & Wajib Pajak (eksplisit berlabel agar 100% akurat dibaca OCR & HIE)
    draw.text((40, 204), "NAMA WAJIB PAJAK", fill=(15, 23, 42), font=f_lbl)
    draw.text((350, 204), f": {record['taxpayer_name']}", fill=(15, 23, 42), font=f_val)
    draw.text((40, 240), "LETAK OBJEK PAJAK", fill=(15, 23, 42), font=f_lbl)
    draw.text((350, 240), f": {record['object_address']}, {record['subdistrict']}, {record['city_short']}", fill=(15, 23, 42), font=f_val)
    draw.text((40, 276), "KABUPATEN / KOTA", fill=(15, 23, 42), font=f_lbl)
    draw.text((350, 276), f": {record['city_short']}", fill=(15, 23, 42), font=f_val)

    # Tabel Rincian NJOP ala pbb.png / pbb 1.png
    tbl_top = 324
    tbl_bot = 456
    draw.rectangle((36, tbl_top, W - 36, tbl_bot), outline=border_col, width=2)
    draw.rectangle((38, tbl_top + 2, W - 38, tbl_top + 38), fill=(250, 236, 224))
    draw.line([(36, tbl_top + 38), (W - 36, tbl_top + 38)], fill=border_col, width=1)
    for vx in [260, 420, 560, 840]:
        draw.line([(vx, tbl_top), (vx, tbl_bot)], fill=border_col, width=1)

    draw.text((48, tbl_top + 10), "OBJEK PAJAK", fill=(15, 23, 42), font=f_tbl_b)
    draw.text((274, tbl_top + 10), "LUAS (M2)", fill=(15, 23, 42), font=f_tbl_b)
    draw.text((434, tbl_top + 10), "KELAS", fill=(15, 23, 42), font=f_tbl_b)
    draw.text((574, tbl_top + 10), "NJOP PER M2 (Rp)", fill=(15, 23, 42), font=f_tbl_b)
    draw.text((854, tbl_top + 10), "TOTAL NJOP (Rp)", fill=(15, 23, 42), font=f_tbl_b)

    draw.text((48, tbl_top + 52), "BUMI", fill=(15, 23, 42), font=f_tbl)
    draw.text((274, tbl_top + 52), str(record["land_area"]), fill=(15, 23, 42), font=f_tbl)
    draw.text((434, tbl_top + 52), "B49", fill=(15, 23, 42), font=f_tbl)
    draw.text((574, tbl_top + 52), "1.100.000", fill=(15, 23, 42), font=f_tbl)
    draw.text((854, tbl_top + 52), record["njop_bumi_display"], fill=(15, 23, 42), font=f_tbl)

    draw.text((48, tbl_top + 90), "BANGUNAN", fill=(15, 23, 42), font=f_tbl)
    draw.text((274, tbl_top + 90), str(record["building_area"]), fill=(15, 23, 42), font=f_tbl)
    draw.text((434, tbl_top + 90), "A02", fill=(15, 23, 42), font=f_tbl)
    draw.text((574, tbl_top + 90), "1.450.000", fill=(15, 23, 42), font=f_tbl)
    draw.text((854, tbl_top + 90), record["njop_bangunan_display"], fill=(15, 23, 42), font=f_tbl)

    draw.text((40, 480), "NJOP sebagai dasar pengenaan PBB", fill=(51, 65, 85), font=f_tbl)
    draw.text((450, 480), f": {record['njop_display']}", fill=(51, 65, 85), font=f_tbl)
    draw.text((40, 512), "NJOPTKP (NJOP Tidak Kena Pajak)", fill=(51, 65, 85), font=f_tbl)
    draw.text((450, 512), ": Rp 12.000.000", fill=(51, 65, 85), font=f_tbl)

    # Baris jumlah PBB harus dibayar
    draw.text((40, 558), "PBB YANG HARUS DIBAYAR", fill=(15, 23, 42), font=f_lbl)
    draw.text((350, 556), f": {record['tax_amount']}", fill=(185, 28, 28), font=f_amount)

    # Kotak bawah: Tanggal Jatuh Tempo (kiri) & Tanggal Penerbitan Kota (kanan)
    draw.rounded_rectangle((36, 622, W - 36, 774), radius=10, fill=(255, 247, 238), outline=border_col, width=2)
    due_line = f"TGL. JATUH TEMPO : {record['expiry_display']}"
    issue_line = f"DITETAPKAN TANGGAL : {record['issue_display']}"
    draw.text((56, 644), due_line, fill=(185, 28, 28), font=f_due)
    draw.text((56, 688), issue_line, fill=(51, 65, 85), font=f_lbl)
    draw.text((56, 730), "TEMPAT PEMBAYARAN : BANK PEMDA / TUNAI / POS", fill=(71, 85, 105), font=f_small)
    draw.text((W - 56, 654), f"{record['city_short']}, {record['issue_display']}", fill=(51, 65, 85), font=f_lbl, anchor="rm")
    draw.text((W - 56, 700), "KEPALA BAPENDA", fill=(71, 85, 105), font=f_small, anchor="rm")
    draw.text((W - 56, 728), "(SPESIMEN RISET)", fill=(100, 116, 139), font=f_small, anchor="rm")

    out_path.parent.mkdir(parents=True, exist_ok=True)
    img.save(out_path, format="PNG")

    raw_gt = "\n".join([
        f"PEMERINTAH {record['city_header']} - BAPENDA",
        "SURAT PEMBERITAHUAN PAJAK TERHUTANG",
        f"PAJAK BUMI DAN BANGUNAN TAHUN {record['tax_year']} {record['sector']}",
        f"NOP : {record['nop']}",
        f"NAMA WAJIB PAJAK : {record['taxpayer_name']}",
        f"LETAK OBJEK PAJAK : {record['object_address']}, {record['subdistrict']}, {record['city_short']}",
        f"PBB YANG HARUS DIBAYAR : {record['tax_amount']}",
        due_line,
        issue_line,
    ])
    return raw_gt


def build_synthetic_records(count_per_class: int, seed: int) -> dict[str, list[dict[str, Any]]]:
    rng = random.Random(seed)
    base_today = date(2026, 12, 28)

    sim_records: list[dict[str, Any]] = []
    stnk_records: list[dict[str, Any]] = []
    pbb_records: list[dict[str, Any]] = []

    for i in range(count_per_class):
        prov, city_hdr, region_prefix, plate_code, subdist, city_short = REGIONS[i % len(REGIONS)]
        is_male = (i % 2 == 0)
        first = FIRST_NAMES_M[(i // 2) % len(FIRST_NAMES_M)] if is_male else FIRST_NAMES_F[(i // 2) % len(FIRST_NAMES_F)]
        last = LAST_NAMES[(i * 3 + 1) % len(LAST_NAMES)]
        full_name = f"{first} {last}"

        dob_year = 1975 + (i * 2) % 27
        dob_month = ((i * 3) % 12) + 1
        dob_day = ((i * 5) % 27) + 1
        dob = date(dob_year, dob_month, dob_day)

        street1 = STREETS[i % len(STREETS)]
        street2 = f"{subdist} {city_short}"
        full_street = f"{street1} {city_short}"
        blood = BLOOD_TYPES[i % len(BLOOD_TYPES)]
        occupation = OCCUPATIONS[i % len(OCCUPATIONS)]
        split = assign_split(i, count_per_class)

        # 1. SIM (Siklus 5 tahun - layout Korlantas merah-putih ala IMG.zip)
        sim_class = SIM_CLASSES[i % len(SIM_CLASSES)]
        sim_num = f"{2400 + i * 17:04d}-{dob.year % 100:02d}{dob.month:02d}-{100 + i:06d}"
        exp_sim = base_today + timedelta(days=rng.choice([12, 28, 120, 450, 900, 1450]))
        if i % 4 == 3:
            exp_sim_disp = f"{exp_sim.day:02d} {MONTH_EN[exp_sim.month]} {exp_sim.year}"
        elif i % 3 == 1:
            exp_sim_disp = fmt_ddmmyyyy(exp_sim, sep=".")
        else:
            exp_sim_disp = fmt_ddmmyyyy(exp_sim, sep="-")
        # 70% tanpa label (seperti SIM baru di IMG.zip), 30% berlabel eksplisit
        expiry_label = "" if (i % 10) < 7 else ("Berlaku s/d" if i % 2 == 0 else "Berlaku Hingga :")
        sim_records.append({
            "source_id": f"SIM-{i+1:03d}",
            "document_type": "SIM",
            "split": split,
            "license_class": sim_class,
            "license_number": sim_num,
            "full_name": full_name,
            "place_of_birth": city_short,
            "dob_iso": dob.isoformat(),
            "dob_display": fmt_ddmmyyyy(dob),
            "gender_short": "PRIA" if is_male else "WANITA",
            "gender_norm": "Laki-laki" if is_male else "Perempuan",
            "blood_type": blood,
            "address_line1": street1,
            "address_line2": street2,
            "address": f"{street1}, {street2}",
            "occupation": occupation,
            "province_short": prov,
            "expiry_label": expiry_label,
            "expiry_iso": exp_sim.isoformat(),
            "expiry_display": exp_sim_disp,
        })

        # 2. STNK (Campuran Lembar STNK 2-kolom dwibahasa & SKPD Tahunan ala IMG.zip)
        brand, vmodel, vkind, vmod_cat, cc, color = VEHICLES[i % len(VEHICLES)]
        brand_type = f"{brand} / {vmodel}"
        vehicle_type = f"{vkind} / {vmod_cat}"
        plate_num = f"{plate_code} {1100 + i * 37} {'XYZ'[i % 3]}{'AB'[i % 2]}"
        annual_due = base_today + timedelta(days=rng.choice([10, 25, 90, 210, 320]))
        five_year_exp = date(annual_due.year + 3, annual_due.month, annual_due.day)
        last_pkb = date(annual_due.year - 1, annual_due.month, annual_due.day)
        skpd_issue = date(annual_due.year - 1, max(1, min(12, annual_due.month)), 3)

        # Varian: 20% SKPD saja (Stnk sisi depan), 20% STNK 5Y tanpa SKPD, 60% STNK+SKPD
        if i % 5 == 2:
            doc_variant = "SKPD_SHEET"
            has_skpd_line = True
        elif i % 5 == 3:
            doc_variant = "STNK_SHEET"
            has_skpd_line = False
        else:
            doc_variant = "STNK_SHEET"
            has_skpd_line = True

        ann_disp = fmt_ddmmyyyy(annual_due, sep="/" if doc_variant == "SKPD_SHEET" else "-")
        if doc_variant == "STNK_SHEET" and i % 4 == 0:
            exp_stnk_disp = f"{five_year_exp.day:02d} {MONTH_ID_FULL[five_year_exp.month].upper()} {five_year_exp.year}"
        elif i % 5 == 4:
            exp_stnk_disp = f"{five_year_exp.day:02d} {MONTH_ID_SHORT[five_year_exp.month]} / {MONTH_EN[five_year_exp.month]} {five_year_exp.year}"
        else:
            exp_stnk_disp = fmt_ddmmyyyy(five_year_exp)

        pkb_val = 163_200 + (i % 7) * 45_000
        stnk_records.append({
            "source_id": f"STNK-{i+1:03d}",
            "document_type": "STNK",
            "doc_variant": doc_variant,
            "split": split,
            "serial_no": f"{1277200 + i:07d}",
            "plate_number": plate_num,
            "owner_name": full_name,
            "address": full_street,
            "city_short": city_short,
            "brand_type": brand_type,
            "vehicle_type": vehicle_type,
            "manufacture_year": str(2018 + (i % 8)),
            "cylinder_capacity": f"{cc} CC",
            "frame_number": f"MH1JF0{10 + i:02d}RK{100000 + i * 73}",
            "engine_number": f"JF02E{100000 + i * 91}",
            "color": color,
            "plate_color": "PUTIH" if (i % 2 == 0) else "HITAM",
            "reg_year": str(2023 + (i % 3)),
            "bpkb_no": f"U-{2900 + i:04d}68",
            "pkb_amount": fmt_rupiah(pkb_val),
            "skpd_total": fmt_rupiah(pkb_val + 195_000),
            "last_pkb_display": fmt_ddmmyyyy(last_pkb, sep="/"),
            "issue_display": fmt_ddmmyyyy(skpd_issue, sep="/"),
            "has_skpd_line": has_skpd_line,
            "annual_due_iso": annual_due.isoformat() if has_skpd_line else None,
            "annual_due_display": ann_disp if has_skpd_line else None,
            "expiry_iso": five_year_exp.isoformat() if doc_variant == "STNK_SHEET" else None,
            "expiry_display": exp_stnk_disp if doc_variant == "STNK_SHEET" else None,
        })

        # 3. SPPT PBB-P2 (layout blangko PBB resmi ala pbb.png & pbb 1.png)
        nop = (
            f"{region_prefix[:2]}.{region_prefix[2:]}."
            f"{10 + (i % 9):03d}.{1 + ((i * 2) % 15):03d}."
            f"{1 + ((i * 3) % 25):03d}-{100 + i * 7:04d}.{i % 3}"
        )
        tax_year = str(2026 + (i % 2))
        issue_date = date(int(tax_year), 1, 2 + (i % 15))
        due_date = base_today + timedelta(days=rng.choice([14, 45, 110, 185, 280, 340]))
        use_text_pbb_due = (i % 2 == 1)
        pbb_issue_disp = (
            f"{issue_date.day:02d} {MONTH_ID_SHORT[issue_date.month]} {issue_date.year}"
            if use_text_pbb_due
            else fmt_ddmmyyyy(issue_date)
        )
        pbb_due_disp = (
            f"{due_date.day:02d} {MONTH_ID_SHORT[due_date.month]} {due_date.year}"
            if use_text_pbb_due
            else fmt_ddmmyyyy(due_date)
        )
        land_area = 90 + (i % 7) * 20
        building_area = 45 + (i % 5) * 18
        njop_bumi = land_area * 1_100_000
        njop_bgn = building_area * 1_450_000
        njop_val = njop_bumi + njop_bgn
        tax_val = 165_000 + (i % 9) * 35_000
        pbb_records.append({
            "source_id": f"PBB-{i+1:03d}",
            "document_type": "PBB",
            "split": split,
            "city_header": city_hdr,
            "city_short": city_short,
            "subdistrict": subdist,
            "sector": "PERKOTAAN" if i % 2 == 0 else "PEDESAAN",
            "nop": nop,
            "tax_year": tax_year,
            "taxpayer_name": full_name,
            "object_address": street1,
            "land_area": land_area,
            "building_area": building_area,
            "njop_bumi_display": fmt_rupiah(njop_bumi, prefix=""),
            "njop_bangunan_display": fmt_rupiah(njop_bgn, prefix=""),
            "njop_display": fmt_rupiah(njop_val),
            "tax_amount": fmt_rupiah(tax_val),
            "issue_iso": issue_date.isoformat(),
            "issue_display": pbb_issue_disp,
            "expiry_iso": due_date.isoformat(),
            "expiry_display": pbb_due_disp,
        })

    return {"sim": sim_records, "stnk": stnk_records, "pbb": pbb_records}


def zip_directory(src_dir: Path, zip_path: Path) -> None:
    zip_path.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for file_path in sorted(src_dir.rglob("*")):
            if file_path.is_file() and not file_path.name.startswith("."):
                zf.write(file_path, arcname=file_path.relative_to(src_dir))


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Buat dataset spesimen sintetis SIM, STNK, dan SPPT PBB-P2 mengikuti tata letak asli beserta ground truth dan augmentasi 4 kondisi."
    )
    parser.add_argument("--count", type=int, default=50, help="Jumlah dokumen per kelas (default: 50 -> total 150 dokumen sumber / 600 citra).")
    parser.add_argument("--seed", type=int, default=2026, help="Seed deterministik.")
    parser.add_argument(
        "--dataset-root",
        default=str(Path(__file__).resolve().parent.parent / "dataset"),
        help="Folder root dataset (default: OCR/dataset).",
    )
    parser.add_argument(
        "--skip-augment",
        action="store_true",
        help="Lewati pembuatan variasi buram/miring/gelap.",
    )
    parser.add_argument(
        "--create-zips",
        action="store_true",
        help="Buat paket arsip .zip di OCR/dataset/_bundles untuk unggahan efisien.",
    )
    args = parser.parse_args()

    dataset_root = Path(args.dataset_root)
    records_by_cat = build_synthetic_records(args.count, args.seed)

    old_ktp_zip = dataset_root / "_bundles" / "ktp_dataset.zip"
    if old_ktp_zip.exists():
        old_ktp_zip.unlink()

    ground_truth_items: list[dict[str, Any]] = []
    manifest_rows: list[dict[str, str]] = []

    for cat, items in records_by_cat.items():
        cat_dir = dataset_root / cat
        cat_dir.mkdir(parents=True, exist_ok=True)
        for old_file in cat_dir.glob("*"):
            if old_file.is_file() and not old_file.name.startswith("."):
                old_file.unlink()

        for rec in items:
            filename = f"{rec['source_id'].lower()}_{rec['split']}.png"
            out_img = cat_dir / filename

            if cat == "sim":
                raw_gt = render_sim_card(rec, out_img)
                expected_fields = {
                    "licenseClass": rec["license_class"],
                    "licenseNumber": rec["license_number"],
                    "fullName": rec["full_name"],
                    "dateOfBirth": rec["dob_iso"],
                    "expiryDate": rec["expiry_iso"],
                }
            elif cat == "stnk":
                raw_gt = render_stnk_card(rec, out_img)
                expected_fields = {
                    "docVariant": rec["doc_variant"],
                    "plateNumber": rec["plate_number"],
                    "ownerName": rec["owner_name"],
                    "hasSkpdLine": rec["has_skpd_line"],
                    "annualDueDate": rec["annual_due_iso"],
                    "expiryDate": rec["expiry_iso"],
                }
            else:
                raw_gt = render_pbb_card(rec, out_img)
                expected_fields = {
                    "nop": rec["nop"],
                    "taxYear": rec["tax_year"],
                    "taxpayerName": rec["taxpayer_name"],
                    "objectAddress": rec["object_address"],
                    "taxAmount": rec["tax_amount"],
                    "issueDate": rec["issue_iso"],
                    "expiryDate": rec["expiry_iso"],
                }

            gt_txt_path = cat_dir / f"{out_img.stem}.gt.txt"
            gt_txt_path.write_text(raw_gt + "\n", encoding="utf-8")

            gt_entry = {
                "source_id": rec["source_id"],
                "document_type": rec["document_type"],
                "split": rec["split"],
                "condition": "baik",
                "image_relpath": f"{cat}/{filename}",
                "gt_txt_relpath": f"{cat}/{gt_txt_path.name}",
                "expected_fields": expected_fields,
            }
            ground_truth_items.append(gt_entry)
            manifest_rows.append({
                "source_id": rec["source_id"],
                "document_type": rec["document_type"],
                "split": rec["split"],
                "condition": "baik",
                "file": f"{cat}/{filename}",
            })

    if not args.skip_augment:
        aug_dir = dataset_root / "augmented"
        if aug_dir.exists():
            shutil.rmtree(aug_dir)

        source_lookup = {
            item["image_relpath"].replace("\\", "/"): item
            for item in ground_truth_items
        }
        for cat in ["sim", "stnk", "pbb"]:
            cat_aug_records = process_directory(
                dataset_root / cat,
                aug_dir / cat,
                seed=args.seed,
            )
            for aug_rec in cat_aug_records:
                src_rel = f"{cat}/{aug_rec['source_file']}".replace("\\", "/")
                base_meta = source_lookup.get(src_rel)
                if not base_meta or aug_rec["condition"] == "baik":
                    continue
                aug_file_rel = f"augmented/{cat}/{aug_rec['output_file']}".replace("\\", "/")
                manifest_rows.append({
                    "source_id": base_meta["source_id"],
                    "document_type": base_meta["document_type"],
                    "split": base_meta["split"],
                    "condition": aug_rec["condition"],
                    "file": aug_file_rel,
                })

    gt_json_path = dataset_root / "ground_truth.json"
    gt_json_path.write_text(
        json.dumps(
            {
                "project": "PindaiMasa",
                "note": "Dataset spesimen sintetis bebas PII meniru tata letak dokumen asli IMG.zip (SIM Korlantas, STNK 2-kolom/SKPD, SPPT PBB-P2) berpenanda SPESIMEN RISET dengan source-item split 50/10/40 [v2-multifont].",
                "total_source_documents": len(ground_truth_items),
                "total_images_with_augmentations": len(manifest_rows),
                "documents": ground_truth_items,
            },
            indent=2,
            ensure_ascii=False,
        ),
        encoding="utf-8",
    )

    manifest_csv_path = dataset_root / "dataset_manifest.csv"
    with open(manifest_csv_path, "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(
            f,
            fieldnames=["source_id", "document_type", "split", "condition", "file"],
        )
        writer.writeheader()
        writer.writerows(manifest_rows)

    if args.create_zips:
        bundles_dir = dataset_root / "_bundles"
        for cat in ["sim", "stnk", "pbb"]:
            zip_directory(dataset_root / cat, bundles_dir / f"{cat}_dataset.zip")
        if (dataset_root / "augmented").exists():
            zip_directory(dataset_root / "augmented", bundles_dir / "augmented_dataset.zip")

    print(
        f"✅ Dataset selesai dibuat: {len(ground_truth_items)} dokumen dasar "
        f"({args.count}/kelas), total {len(manifest_rows)} citra di {dataset_root}"
    )


if __name__ == "__main__":
    main()
