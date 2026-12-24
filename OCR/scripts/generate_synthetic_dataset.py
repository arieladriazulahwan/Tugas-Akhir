"""Generator dataset spesimen sintetis dokumen resmi Indonesia (SIM, STNK, SPPT PBB-P2)
untuk PindaiMasa — lengkap dengan Ground Truth (JSON, CSV, dan file .gt.txt)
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

from PIL import Image, ImageDraw, ImageFont

from augment_dataset import process_directory


REGIONS = [
    ("SULAWESI TENGGARA", "KOTA KENDARI", "7471", "DT", "MANDONGA", "KENDARI"),
    ("JAWA BARAT", "KOTA BANDUNG", "3273", "D", "SUKASARI", "BANDUNG"),
    ("DKI JAKARTA", "JAKARTA SELATAN", "3174", "B", "MAMPANG PRAPATAN", "JAKARTA"),
    ("JAWA TIMUR", "KOTA SURABAYA", "3578", "L", "WONOKROMO", "SURABAYA"),
    ("DI YOGYAKARTA", "KABUPATEN SLEMAN", "3404", "AB", "DEPOK", "SLEMAN"),
    ("JAWA TENGAH", "KOTA SEMARANG", "3374", "H", "SEMARANG TENGAH", "SEMARANG"),
    ("SULAWESI SELATAN", "KOTA MAKASSAR", "7371", "DD", "PANAKKUKANG", "MAKASSAR"),
    ("BALI", "KOTA DENPASAR", "5171", "DK", "DENPASAR TIMUR", "DENPASAR"),
    ("SUMATERA UTARA", "KOTA MEDAN", "1271", "BK", "MEDAN BARU", "MEDAN"),
    ("BANTEN", "KOTA TANGERANG", "3671", "A", "KARAWACI", "TANGERANG"),
]

FIRST_NAMES_M = [
    "ANDI", "BUDI", "DEDI", "FAJAR", "HENDRA",
    "JOKO", "RIZKY", "TARIQ", "WAHYU", "ZULFIKAR",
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
    "JL. LAUTE NO. 92",
    "JL. SUKASARI NO. 12",
    "JL. KEMANG TIMUR NO. 8",
    "JL. MERDEKA NO. 10",
    "JL. DIPONEGORO NO. 24",
    "JL. GATOT SUBROTO NO. 21",
    "JL. SUDIRMAN NO. 45",
    "JL. PAHLAWAN NO. 17",
    "JL. KALIURANG NO. 7",
    "JL. AHMAD YANI NO. 33",
]
OCCUPATIONS = [
    "PEGAWAI NEGERI SIPIL",
    "KARYAWAN SWASTA",
    "WIRASWASTA",
    "PELAJAR/MAHASISWA",
    "DOSEN",
]
BLOOD_TYPES = ["A", "B", "AB", "O"]
SIM_CLASSES = ["A", "C", "C", "A", "B I"]
VEHICLES = [
    ("HONDA / VARIO 160 CBS", "SEPEDA MOTOR / SOLO", "160 CC", "HITAM DOFF"),
    ("YAMAHA / NMAX 155 ABS", "SEPEDA MOTOR / SOLO", "155 CC", "BIRU METALIK"),
    ("HONDA / BEAT STREET", "SEPEDA MOTOR / SOLO", "110 CC", "SILVER"),
    ("TOYOTA / AVANZA 1.5 G", "MINIBUS", "1496 CC", "PUTIH METALIK"),
    ("HONDA / BRIO SATYA", "MINIBUS", "1199 CC", "MERAH RALLY"),
    ("SUZUKI / ERTIGA GX", "MINIBUS", "1462 CC", "ABU-ABU"),
]

MONTH_EN = [
    "", "JAN", "FEB", "MAR", "APR", "MAY", "JUN",
    "JUL", "AUG", "SEP", "OCT", "NOV", "DEC",
]
MONTH_ID_SHORT = [
    "", "JAN", "FEB", "MAR", "APR", "MEI", "JUN",
    "JUL", "AGS", "SEP", "OKT", "NOV", "DES",
]


def load_font(size: int, bold: bool = False, mono: bool = False) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    candidates: list[str] = []
    if mono:
        candidates = [
            "C:/Windows/Fonts/consolab.ttf" if bold else "C:/Windows/Fonts/consola.ttf",
            "C:/Windows/Fonts/courbd.ttf" if bold else "C:/Windows/Fonts/cour.ttf",
            "/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf" if bold else "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf",
        ]
    else:
        candidates = [
            "C:/Windows/Fonts/arialbd.ttf" if bold else "C:/Windows/Fonts/arial.ttf",
            "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf" if bold else "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
            "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf" if bold else "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
        ]

    for path_str in candidates:
        if Path(path_str).exists():
            return ImageFont.truetype(path_str, size=size)
    return ImageFont.load_default()


def assign_split(index: int, total: int) -> str:
    """Split deterministik 50% train / 10% val / 40% test berbasis indeks source-item."""
    train_cutoff = round(total * 0.50)
    val_cutoff = train_cutoff + max(1, round(total * 0.10))
    if index < train_cutoff:
        return "train"
    if index < val_cutoff:
        return "val"
    return "test"


def fmt_ddmmyyyy(d: date) -> str:
    return d.strftime("%d-%m-%Y")


def fmt_rupiah(amount: int) -> str:
    return "Rp " + f"{amount:,}".replace(",", ".")


def draw_avatar_placeholder(draw: ImageDraw.ImageDraw, box: tuple[int, int, int, int], accent: tuple[int, int, int]) -> None:
    x1, y1, x2, y2 = box
    draw.rectangle(box, fill=(215, 224, 232), outline=(150, 165, 180), width=2)
    cx = (x1 + x2) // 2
    head_r = min(x2 - x1, y2 - y1) // 5
    draw.ellipse((cx - head_r, y1 + 28, cx + head_r, y1 + 28 + 2 * head_r), fill=accent)
    draw.pieslice((x1 + 18, y1 + 38 + 2 * head_r, x2 - 18, y2 + 45), start=180, end=360, fill=accent)
    draw.text((x1 + 14, y2 - 24), "SPESIMEN", fill=(70, 80, 95), font=load_font(14, bold=True))


def render_sim_card(record: dict[str, Any], out_path: Path) -> str:
    W, H = 1040, 650
    img = Image.new("RGB", (W, H), (248, 250, 252))
    draw = ImageDraw.Draw(img)

    # Top banner Korlantas style
    draw.rounded_rectangle((12, 12, W - 12, H - 12), radius=24, fill=(255, 255, 255), outline=(148, 163, 184), width=4)
    draw.rectangle((16, 16, W - 16, 116), fill=(239, 246, 255))
    draw.rectangle((16, 116, W - 16, 124), fill=(185, 28, 28))

    f_polri = load_font(22, bold=True)
    f_title = load_font(28, bold=True)
    f_num = load_font(30, bold=True, mono=True)
    f_line = load_font(24, bold=False)
    f_exp = load_font(25, bold=True)
    f_small = load_font(15, bold=True)

    draw.text((48, 30), "KEPOLISIAN NEGARA REPUBLIK INDONESIA", fill=(30, 58, 138), font=f_polri)
    draw.text((48, 62), f"SURAT IZIN MENGEMUDI {record['license_class']}", fill=(15, 23, 42), font=f_title)
    draw.text((710, 74), "INDONESIA DRIVING LICENSE", fill=(100, 116, 139), font=f_small)

    # Foto kiri
    draw_avatar_placeholder(draw, (46, 160, 250, 430), accent=(37, 99, 235))

    # Nomor SIM & garis data bernomor sesuai kartu SIM modern
    draw.text((285, 148), record["license_number"], fill=(15, 23, 42), font=f_num)

    lines = [
        f"1. {record['full_name']}",
        f"2. {record['place_of_birth']}, {record['dob_display']}",
        f"3. {record['blood_type']} - {record['gender_short']}",
        f"4. {record['address']}",
        f"5. {record['occupation']}",
        f"6. {record['province_short']}",
    ]

    y = 208
    for ln in lines:
        draw.text((285, y), ln, fill=(15, 23, 42), font=f_line)
        y += 50

    draw.text((148, 456), "SPESIMEN RISET", fill=(100, 116, 139), font=f_small, anchor="mm")
    exp_line = f"{record['expiry_label']} {record['expiry_display']}"
    draw.text((285, 544), exp_line, fill=(185, 28, 28), font=f_exp)

    out_path.parent.mkdir(parents=True, exist_ok=True)
    img.save(out_path, format="PNG")

    raw_gt = "\n".join([
        "KEPOLISIAN NEGARA REPUBLIK INDONESIA",
        f"SURAT IZIN MENGEMUDI {record['license_class']}",
        "INDONESIA DRIVING LICENSE",
        record["license_number"],
        *lines,
        exp_line,
    ])
    return raw_gt


def render_stnk_card(record: dict[str, Any], out_path: Path) -> str:
    W, H = 1120, 740
    img = Image.new("RGB", (W, H), (249, 248, 236))
    draw = ImageDraw.Draw(img)

    draw.rounded_rectangle((14, 14, W - 14, H - 14), radius=18, fill=(250, 249, 238), outline=(100, 116, 100), width=4)
    draw.rectangle((18, 18, W - 18, 112), fill=(232, 240, 224))
    draw.line([(18, 112), (W - 18, 112)], fill=(100, 116, 100), width=3)

    f_polri = load_font(22, bold=True)
    f_title = load_font(26, bold=True)
    f_lbl = load_font(21, bold=True)
    f_val = load_font(21, bold=False)
    f_due = load_font(22, bold=True)
    f_note = load_font(18, bold=True)
    f_small = load_font(15, bold=True)

    draw.text((46, 30), "KEPOLISIAN NEGARA REPUBLIK INDONESIA", fill=(20, 45, 25), font=f_polri)
    draw.text((46, 62), "SURAT TANDA NOMOR KENDARAAN BERMOTOR", fill=(15, 23, 42), font=f_title)
    draw.text((W - 46, 42), f"SAMSAT {record['city_short']}", fill=(21, 94, 55), font=f_small, anchor="rm")
    draw.text((W - 46, 72), "SPESIMEN RISET", fill=(100, 116, 139), font=f_small, anchor="rm")

    rows = [
        ("NOMOR REGISTRASI", record["plate_number"]),
        ("NAMA PEMILIK", record["owner_name"]),
        ("ALAMAT", record["address"]),
        ("MERK / TYPE", record["brand_type"]),
        ("JENIS / MODEL", record["vehicle_type"]),
        ("TAHUN PEMBUATAN", record["manufacture_year"]),
        ("ISI SILINDER", record["cylinder_capacity"]),
        ("NOMOR RANGKA", record["frame_number"]),
        ("NOMOR MESIN", record["engine_number"]),
        ("WARNA", record["color"]),
    ]

    y = 136
    for label, val in rows:
        draw.text((46, y), label, fill=(15, 23, 42), font=f_lbl)
        draw.text((310, y), f": {val}", fill=(15, 23, 42), font=f_val)
        y += 43

    # Kotak penekanan siklus ganda (PKB 1 Thn opsional / SKPD, dan Plat 5 Thn wajib)
    draw.rounded_rectangle((42, 578, W - 42, 690), radius=12, fill=(241, 245, 232), outline=(120, 140, 110), width=2)
    extra_lines: list[str] = []
    if record["has_skpd_line"] and record["annual_due_display"]:
        ann_line = f"JATUH TEMPO PAJAK : {record['annual_due_display']}"
        draw.text((62, 594), ann_line, fill=(180, 83, 9), font=f_due)
        extra_lines.append(ann_line)
    else:
        note_line = "CATATAN DOKUMEN   : LEMBAR STNK 5 TAHUNAN (TANPA SKPD PKB)"
        draw.text((62, 596), note_line, fill=(71, 85, 105), font=f_note)
        extra_lines.append(note_line)

    exp_line = f"BERLAKU SAMPAI    : {record['expiry_display']}"
    draw.text((62, 638), exp_line, fill=(185, 28, 28), font=f_due)
    extra_lines.append(exp_line)

    out_path.parent.mkdir(parents=True, exist_ok=True)
    img.save(out_path, format="PNG")

    raw_gt = "\n".join([
        "KEPOLISIAN NEGARA REPUBLIK INDONESIA",
        "SURAT TANDA NOMOR KENDARAAN BERMOTOR",
        f"SAMSAT {record['city_short']}",
        *[f"{lbl} : {val}" for lbl, val in rows],
        *extra_lines,
    ])
    return raw_gt


def render_pbb_card(record: dict[str, Any], out_path: Path) -> str:
    W, H = 1120, 740
    img = Image.new("RGB", (W, H), (245, 249, 253))
    draw = ImageDraw.Draw(img)

    # Bingkai dokumen SPPT PBB-P2 bergaya resmi Pemda/Bapenda
    draw.rounded_rectangle((14, 14, W - 14, H - 14), radius=18, fill=(255, 255, 255), outline=(59, 98, 148), width=4)
    draw.rectangle((18, 18, W - 18, 134), fill=(230, 239, 251))
    draw.line([(18, 134), (W - 18, 134)], fill=(59, 98, 148), width=3)

    f_pemda = load_font(20, bold=True)
    f_title = load_font(25, bold=True)
    f_sub = load_font(17, bold=True)
    f_nop = load_font(25, bold=True)
    f_lbl = load_font(20, bold=True)
    f_val = load_font(20, bold=False)
    f_amount = load_font(23, bold=True)
    f_due = load_font(22, bold=True)
    f_small = load_font(15, bold=True)

    draw.text((46, 26), f"PEMERINTAH {record['city_header']} - BAPENDA", fill=(30, 58, 138), font=f_pemda)
    draw.text((46, 56), "SURAT PEMBERITAHUAN PAJAK TERHUTANG", fill=(15, 23, 42), font=f_title)
    draw.text((46, 90), "PAJAK BUMI DAN BANGUNAN PERDESAAN DAN PERKOTAAN (SPPT PBB-P2)", fill=(30, 64, 118), font=f_sub)

    draw.text((W - 46, 38), "SPESIMEN RISET", fill=(100, 116, 139), font=f_small, anchor="rm")
    draw.text((W - 46, 68), f"TAHUN PAJAK : {record['tax_year']}", fill=(15, 23, 42), font=f_pemda, anchor="rm")

    # Baris NOP 18-digit langsung di atas bidang putih agar tidak terpotong kotak tabel oleh Tesseract
    draw.text((46, 160), "NOP", fill=(15, 23, 42), font=f_nop)
    draw.text((380, 160), f": {record['nop']}", fill=(15, 23, 42), font=f_nop)
    draw.line([(42, 206), (W - 42, 206)], fill=(191, 211, 236), width=2)

    rows = [
        ("NAMA WAJIB PAJAK", record["taxpayer_name"]),
        ("LETAK OBJEK PAJAK", record["object_address"]),
        ("KABUPATEN / KOTA", record["city_short"]),
        ("LUAS BUMI / BANGUNAN", f"{record['land_area']} M2 / {record['building_area']} M2"),
        ("NJOP PBB TERCATAT", record["njop_display"]),
    ]

    y = 232
    for label, val in rows:
        draw.text((46, y), label, fill=(15, 23, 42), font=f_lbl)
        draw.text((380, y), f": {val}", fill=(15, 23, 42), font=f_val)
        y += 46

    draw.text((46, y + 8), "PBB YANG HARUS DIBAYAR", fill=(15, 23, 42), font=f_lbl)
    draw.text((380, y + 6), f": {record['tax_amount']}", fill=(185, 28, 28), font=f_amount)

    # Kotak tanggal ganda (Penetapan vs Jatuh Tempo) untuk menguji Date Role Classification
    draw.rounded_rectangle((42, 566, W - 42, 688), radius=12, fill=(244, 247, 252), outline=(110, 140, 185), width=2)
    draw.text((62, 586), f"DITETAPKAN TANGGAL : {record['issue_display']}", fill=(51, 65, 85), font=f_lbl)
    draw.text((62, 634), f"TGL JATUH TEMPO    : {record['expiry_display']}", fill=(185, 28, 28), font=f_due)

    out_path.parent.mkdir(parents=True, exist_ok=True)
    img.save(out_path, format="PNG")

    raw_gt = "\n".join([
        f"PEMERINTAH {record['city_header']} - BAPENDA",
        "SURAT PEMBERITAHUAN PAJAK TERHUTANG",
        "PAJAK BUMI DAN BANGUNAN PERDESAAN DAN PERKOTAAN (SPPT PBB-P2)",
        f"TAHUN PAJAK : {record['tax_year']}",
        f"NOP : {record['nop']}",
        *[f"{lbl} : {val}" for lbl, val in rows],
        f"PBB YANG HARUS DIBAYAR : {record['tax_amount']}",
        f"DITETAPKAN TANGGAL : {record['issue_display']}",
        f"TGL JATUH TEMPO : {record['expiry_display']}",
    ])
    return raw_gt


def build_synthetic_records(count_per_class: int, seed: int) -> dict[str, list[dict[str, Any]]]:
    rng = random.Random(seed)
    base_today = date(2026, 12, 24)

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

        street = f"{STREETS[i % len(STREETS)]} {city_short}"
        blood = BLOOD_TYPES[i % len(BLOOD_TYPES)]
        occupation = OCCUPATIONS[i % len(OCCUPATIONS)]
        split = assign_split(i, count_per_class)

        # 1. SIM (Siklus 5 tahun)
        sim_class = SIM_CLASSES[i % len(SIM_CLASSES)]
        sim_num = f"{3100 + i * 17:04d}-{dob.year % 100:02d}{dob.month:02d}-{100 + i:06d}"
        exp_sim = base_today + timedelta(days=rng.choice([12, 28, 120, 450, 900, 1450]))
        exp_sim_disp = (
            f"{exp_sim.day:02d} {MONTH_EN[exp_sim.month]} {exp_sim.year}"
            if i % 4 == 3
            else fmt_ddmmyyyy(exp_sim)
        )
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
            "address": street,
            "city_short": city_short,
            "occupation": occupation,
            "province_short": prov,
            "expiry_label": "Berlaku s/d" if i % 2 == 0 else "Berlaku Hingga :",
            "expiry_iso": exp_sim.isoformat(),
            "expiry_display": exp_sim_disp,
        })

        # 2. STNK (Siklus ganda PKB 1 tahunan & Plat 5 tahunan; sebagian lembar 5-tahunan tanpa SKPD)
        brand, vtype, cc, color = VEHICLES[i % len(VEHICLES)]
        plate_num = f"{plate_code} {1100 + i * 37} {'XYZ'[i % 3]}{'AB'[i % 2]}"
        annual_due = base_today + timedelta(days=rng.choice([10, 25, 90, 210, 320]))
        five_year_exp = date(annual_due.year + 3, annual_due.month, annual_due.day)
        has_skpd_line = (i % 5 != 3)  # 20% sampel lembar 5 tahunan saja -> menguji auto-derivasi PKB
        use_bilingual = (i % 5 == 4)
        ann_disp = (
            f"{annual_due.day:02d} {MONTH_ID_SHORT[annual_due.month]} / {MONTH_EN[annual_due.month]} {annual_due.year}"
            if (use_bilingual and has_skpd_line)
            else (fmt_ddmmyyyy(annual_due) if has_skpd_line else None)
        )
        exp_stnk_disp = (
            f"{five_year_exp.day:02d} {MONTH_ID_SHORT[five_year_exp.month]} / {MONTH_EN[five_year_exp.month]} {five_year_exp.year}"
            if use_bilingual
            else fmt_ddmmyyyy(five_year_exp)
        )
        stnk_records.append({
            "source_id": f"STNK-{i+1:03d}",
            "document_type": "STNK",
            "split": split,
            "plate_number": plate_num,
            "owner_name": full_name,
            "address": street,
            "city_short": city_short,
            "brand_type": brand,
            "vehicle_type": vtype,
            "manufacture_year": str(2020 + (i % 6)),
            "cylinder_capacity": cc,
            "frame_number": f"MH1KF0{10 + i:02d}RK{100000 + i * 73}",
            "engine_number": f"KF01E{100000 + i * 91}",
            "color": color,
            "has_skpd_line": has_skpd_line,
            "annual_due_iso": annual_due.isoformat() if has_skpd_line else None,
            "annual_due_display": ann_disp,
            "expiry_iso": five_year_exp.isoformat(),
            "expiry_display": exp_stnk_disp,
        })

        # 3. SPPT PBB-P2 (NOP 18-digit, Tahun Pajak, Tanggal Penetapan decoy, & Jatuh Tempo tahunan)
        nop = (
            f"{region_prefix[:2]}.{region_prefix[2:]}."
            f"{10 + (i % 9):03d}.{1 + ((i * 2) % 15):03d}."
            f"{1 + ((i * 3) % 25):03d}-{100 + i * 7:04d}.{i % 3}"
        )
        tax_year = str(2026 + (i % 2))
        issue_date = date(int(tax_year), 1, 2 + (i % 15))
        due_date = base_today + timedelta(days=rng.choice([14, 45, 110, 185, 280, 340]))
        use_text_pbb_due = (i % 4 == 3)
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
        njop_val = (land_area * 1_100_000) + (building_area * 1_450_000)
        tax_val = 165_000 + (i % 9) * 35_000
        pbb_records.append({
            "source_id": f"PBB-{i+1:03d}",
            "document_type": "PBB",
            "split": split,
            "city_header": city_hdr,
            "city_short": city_short,
            "subdistrict": subdist,
            "nop": nop,
            "tax_year": tax_year,
            "taxpayer_name": full_name,
            "object_address": street,
            "land_area": land_area,
            "building_area": building_area,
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
        description="Buat dataset spesimen sintetis SIM, STNK, dan SPPT PBB-P2 beserta ground truth dan augmentasi."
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

    # Bersihkan paket zip lama jika berasal dari skema KTP terdahulu
    old_ktp_zip = dataset_root / "_bundles" / "ktp_dataset.zip"
    if old_ktp_zip.exists():
        old_ktp_zip.unlink()

    ground_truth_items: list[dict[str, Any]] = []
    manifest_rows: list[dict[str, str]] = []

    for cat, items in records_by_cat.items():
        cat_dir = dataset_root / cat
        # Bersihkan file sintesis lama di folder kategori agar sinkron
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
        # Jalankan augment_dataset pada sim/, stnk/, pbb/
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
                "note": "Dataset spesimen sintetis bebas PII (SIM, STNK, SPPT PBB-P2) berpenanda SPESIMEN RISET dengan source-item split 50/10/40.",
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
