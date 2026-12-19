"""Generator dataset spesimen sintetis dokumen resmi Indonesia (KTP-el, SIM, STNK)
untuk PindaiMasa — lengkap dengan Ground Truth (JSON, CSV, dan file .gt.txt)
serta pemisahan ketat berbasis source-item (train 70% / val 15% / test 15%).

Catatan Privasi:
Seluruh identitas (NIK, Nomor SIM, Plat STNK, Nama, Alamat) murni fiktif / sintetis
untuk keperluan pengujian dan penelitian tanpa menggunakan data pribadi asli (PII).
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
RELIGIONS = ["ISLAM", "KRISTEN", "KATOLIK", "HINDU", "BUDDHA"]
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
    """Split deterministik 70% train / 15% val / 15% test berbasis indeks source-item."""
    train_cutoff = round(total * 0.70)
    val_cutoff = train_cutoff + max(1, round(total * 0.15))
    if index < train_cutoff:
        return "train"
    if index < val_cutoff:
        return "val"
    return "test"


def fmt_ddmmyyyy(d: date) -> str:
    return d.strftime("%d-%m-%Y")


def draw_avatar_placeholder(draw: ImageDraw.ImageDraw, box: tuple[int, int, int, int], accent: tuple[int, int, int]) -> None:
    x1, y1, x2, y2 = box
    draw.rectangle(box, fill=(215, 224, 232), outline=(150, 165, 180), width=2)
    cx = (x1 + x2) // 2
    head_r = min(x2 - x1, y2 - y1) // 5
    draw.ellipse((cx - head_r, y1 + 28, cx + head_r, y1 + 28 + 2 * head_r), fill=accent)
    draw.pieslice((x1 + 18, y1 + 38 + 2 * head_r, x2 - 18, y2 + 45), start=180, end=360, fill=accent)
    draw.text((x1 + 14, y2 - 24), "SPECIMEN", fill=(70, 80, 95), font=load_font(14, bold=True))


def render_ktp_card(record: dict[str, Any], out_path: Path) -> str:
    W, H = 1040, 650
    img = Image.new("RGB", (W, H), (218, 240, 250))
    draw = ImageDraw.Draw(img)

    # Gradasi halus latar kartu e-KTP
    for y in range(H):
        t = y / H
        r = int(214 + t * 24)
        g = int(238 + t * 12)
        b = int(252 - t * 6)
        draw.line([(0, y), (W, y)], fill=(r, g, b))

    # Bingkai kartu
    draw.rounded_rectangle((12, 12, W - 12, H - 12), radius=24, outline=(120, 165, 195), width=4)

    f_hdr = load_font(26, bold=True)
    f_nik = load_font(28, bold=True, mono=True)
    f_lbl = load_font(20, bold=True)
    f_val = load_font(20, bold=False)
    f_small = load_font(16, bold=False)

    # Header Provinsi & Kota
    draw.text((W // 2, 34), f"PROVINSI {record['province']}", fill=(15, 23, 42), font=f_hdr, anchor="mm")
    draw.text((W // 2, 68), record["city_header"], fill=(15, 23, 42), font=f_hdr, anchor="mm")
    draw.line([(40, 92), (W - 40, 92)], fill=(140, 180, 205), width=2)

    # NIK (teks tegas monospace agar terbaca akurat)
    draw.text((44, 112), f"NIK               : {record['nik']}", fill=(10, 15, 30), font=f_nik)

    fields_rows = [
        ("Nama", record["full_name"]),
        ("Tempat/Tgl Lahir", f"{record['place_of_birth']}, {record['dob_display']}"),
        ("Jenis Kelamin", f"{record['gender']}      Gol. Darah : {record['blood_type']}"),
        ("Alamat", record["address"]),
        ("    RT/RW", record["rt_rw"]),
        ("    Kel/Desa", record["subdistrict"]),
        ("    Kecamatan", record["subdistrict"]),
        ("Agama", record["religion"]),
        ("Status Perkawinan", record["marital_status"]),
        ("Pekerjaan", record["occupation"]),
        ("Kewarganegaraan", "WNI"),
        ("Berlaku Hingga", "SEUMUR HIDUP"),
    ]

    y = 152
    for label, val in fields_rows:
        draw.text((44, y), label, fill=(15, 23, 42), font=f_lbl)
        draw.text((255, y), f": {val}", fill=(15, 23, 42), font=f_val)
        y += 36

    # Foto spesimen placeholder kanan atas (posisikan kota & watermark di footer agar tidak bertabrakan horizontal dengan baris field)
    draw_avatar_placeholder(draw, (780, 145, 985, 410), accent=(185, 45, 55))
    draw.text((882, 580), f"{record['city_short']}", fill=(30, 41, 59), font=f_small, anchor="mm")
    draw.text((882, 608), "SPESIMEN SINTETIS", fill=(100, 116, 139), font=f_small, anchor="mm")

    out_path.parent.mkdir(parents=True, exist_ok=True)
    img.save(out_path, format="PNG")

    raw_gt = "\n".join([
        f"PROVINSI {record['province']}",
        record["city_header"],
        f"NIK : {record['nik']}",
        f"Nama : {record['full_name']}",
        f"Tempat/Tgl Lahir : {record['place_of_birth']}, {record['dob_display']}",
        f"Jenis Kelamin : {record['gender']} Gol. Darah : {record['blood_type']}",
        f"Alamat : {record['address']}",
        f"RT/RW : {record['rt_rw']}",
        f"Kel/Desa : {record['subdistrict']}",
        f"Kecamatan : {record['subdistrict']}",
        f"Agama : {record['religion']}",
        f"Status Perkawinan : {record['marital_status']}",
        f"Pekerjaan : {record['occupation']}",
        "Kewarganegaraan : WNI",
        "Berlaku Hingga : SEUMUR HIDUP",
    ])
    return raw_gt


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
    draw.text((700, 74), "INDONESIA DRIVING LICENSE", fill=(100, 116, 139), font=f_small)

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

    draw.text((148, 456), "SPESIMEN SINTETIS", fill=(100, 116, 139), font=f_small, anchor="mm")
    exp_line = f"{record['expiry_label']} {record['expiry_display']}"
    draw.text((540, 554), exp_line, fill=(185, 28, 28), font=f_exp)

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
    f_small = load_font(15, bold=True)

    draw.text((46, 30), "KEPOLISIAN NEGARA REPUBLIK INDONESIA", fill=(20, 45, 25), font=f_polri)
    draw.text((46, 62), "SURAT TANDA NOMOR KENDARAAN BERMOTOR", fill=(15, 23, 42), font=f_title)
    draw.text((W - 46, 42), f"SAMSAT {record['city_short']}", fill=(21, 94, 55), font=f_small, anchor="rm")
    draw.text((W - 46, 72), "SPESIMEN SINTETIS", fill=(100, 116, 139), font=f_small, anchor="rm")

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

    # Kotak penekanan siklus ganda (Pajak PKB 1 Thn & Plat 5 Thn)
    draw.rounded_rectangle((42, 578, W - 42, 690), radius=12, fill=(241, 245, 232), outline=(120, 140, 110), width=2)
    draw.text((62, 594), f"JATUH TEMPO PAJAK : {record['annual_due_display']}", fill=(180, 83, 9), font=f_due)
    draw.text((62, 638), f"BERLAKU SAMPAI    : {record['expiry_display']}", fill=(185, 28, 28), font=f_due)

    out_path.parent.mkdir(parents=True, exist_ok=True)
    img.save(out_path, format="PNG")

    raw_gt = "\n".join([
        "KEPOLISIAN NEGARA REPUBLIK INDONESIA",
        "SURAT TANDA NOMOR KENDARAAN BERMOTOR",
        f"SAMSAT {record['city_short']}",
        *[f"{lbl} : {val}" for lbl, val in rows],
        f"JATUH TEMPO PAJAK : {record['annual_due_display']}",
        f"BERLAKU SAMPAI : {record['expiry_display']}",
    ])
    return raw_gt


def build_synthetic_records(count_per_class: int, seed: int) -> dict[str, list[dict[str, Any]]]:
    rng = random.Random(seed)
    base_today = date(2026, 12, 19)

    ktp_records: list[dict[str, Any]] = []
    sim_records: list[dict[str, Any]] = []
    stnk_records: list[dict[str, Any]] = []

    for i in range(count_per_class):
        prov, city_hdr, nik_prefix, plate_code, subdist, city_short = REGIONS[i % len(REGIONS)]
        is_male = (i % 2 == 0)
        first = FIRST_NAMES_M[(i // 2) % len(FIRST_NAMES_M)] if is_male else FIRST_NAMES_F[(i // 2) % len(FIRST_NAMES_F)]
        last = LAST_NAMES[(i * 3 + 1) % len(LAST_NAMES)]
        full_name = f"{first} {last}"

        dob_year = 1975 + (i * 2) % 27
        dob_month = ((i * 3) % 12) + 1
        dob_day = ((i * 5) % 27) + 1
        dob = date(dob_year, dob_month, dob_day)
        dd_code = dob.day + (0 if is_male else 40)
        nik = f"{nik_prefix}01{dd_code:02d}{dob.month:02d}{str(dob.year)[2:]}{1001 + i:04d}"

        street = f"{STREETS[i % len(STREETS)]} {city_short}"
        blood = BLOOD_TYPES[i % len(BLOOD_TYPES)]
        occupation = OCCUPATIONS[i % len(OCCUPATIONS)]
        split = assign_split(i, count_per_class)

        # KTP-el
        issue_ktp = date(2015 + (i % 8), ((i + 2) % 12) + 1, 10)
        use_text_dob = (i % 5 == 4)
        dob_ktp_disp = f"{dob.day:02d} {MONTH_EN[dob.month]} {dob.year}" if use_text_dob else fmt_ddmmyyyy(dob)
        ktp_records.append({
            "source_id": f"KTP-{i+1:03d}",
            "document_type": "KTP",
            "split": split,
            "province": prov,
            "city_header": city_hdr,
            "city_short": city_short,
            "nik": nik,
            "full_name": full_name,
            "place_of_birth": city_short,
            "dob_iso": dob.isoformat(),
            "dob_display": dob_ktp_disp,
            "gender": "LAKI-LAKI" if is_male else "PEREMPUAN",
            "gender_norm": "Laki-laki" if is_male else "Perempuan",
            "blood_type": blood,
            "address": street,
            "rt_rw": f"00{(i % 7) + 1}/00{((i + 2) % 5) + 1}",
            "subdistrict": subdist,
            "religion": RELIGIONS[i % len(RELIGIONS)],
            "marital_status": "KAWIN" if i % 3 != 0 else "BELUM KAWIN",
            "occupation": occupation,
            "issue_display": fmt_ddmmyyyy(issue_ktp),
            "expiry_date": None,
        })

        # SIM (5 tahun)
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

        # STNK (Siklus ganda PKB 1 tahunan & Plat 5 tahunan)
        brand, vtype, cc, color = VEHICLES[i % len(VEHICLES)]
        plate_num = f"{plate_code} {1100 + i * 37} {'XYZ'[i % 3]}{'AB'[i % 2]}"
        annual_due = base_today + timedelta(days=rng.choice([10, 25, 90, 210, 320]))
        five_year_exp = date(annual_due.year + 3, annual_due.month, annual_due.day)
        use_bilingual = (i % 5 == 4)
        ann_disp = (
            f"{annual_due.day:02d} {MONTH_ID_SHORT[annual_due.month]} / {MONTH_EN[annual_due.month]} {annual_due.year}"
            if use_bilingual
            else fmt_ddmmyyyy(annual_due)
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
            "annual_due_iso": annual_due.isoformat(),
            "annual_due_display": ann_disp,
            "expiry_iso": five_year_exp.isoformat(),
            "expiry_display": exp_stnk_disp,
        })

    return {"ktp": ktp_records, "sim": sim_records, "stnk": stnk_records}


def zip_directory(src_dir: Path, zip_path: Path) -> None:
    zip_path.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for file_path in sorted(src_dir.rglob("*")):
            if file_path.is_file() and not file_path.name.startswith("."):
                zf.write(file_path, arcname=file_path.relative_to(src_dir))


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Buat dataset spesimen sintetis KTP-el, SIM, STNK beserta ground truth dan augmentasi."
    )
    parser.add_argument("--count", type=int, default=20, help="Jumlah dokumen per kelas (default: 20).")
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

            if cat == "ktp":
                raw_gt = render_ktp_card(rec, out_img)
                expected_fields = {
                    "nik": rec["nik"],
                    "fullName": rec["full_name"],
                    "dateOfBirth": rec["dob_iso"],
                    "address": rec["address"],
                    "expiryDate": None,
                }
            elif cat == "sim":
                raw_gt = render_sim_card(rec, out_img)
                expected_fields = {
                    "licenseClass": rec["license_class"],
                    "licenseNumber": rec["license_number"],
                    "fullName": rec["full_name"],
                    "dateOfBirth": rec["dob_iso"],
                    "expiryDate": rec["expiry_iso"],
                }
            else:
                raw_gt = render_stnk_card(rec, out_img)
                expected_fields = {
                    "plateNumber": rec["plate_number"],
                    "ownerName": rec["owner_name"],
                    "annualDueDate": rec["annual_due_iso"],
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
        # Jalankan augment_dataset pada ktp/, sim/, stnk/
        for cat in ["ktp", "sim", "stnk"]:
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
                "note": "Dataset spesimen sintetis bebas PII (KTP-el, SIM, STNK) dengan source-item split 70/15/15.",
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
        for cat in ["ktp", "sim", "stnk"]:
            zip_directory(dataset_root / cat, bundles_dir / f"{cat}_dataset.zip")
        if (dataset_root / "augmented").exists():
            zip_directory(dataset_root / "augmented", bundles_dir / "augmented_dataset.zip")

    print(
        f"✅ Dataset selesai dibuat: {len(ground_truth_items)} dokumen dasar "
        f"({args.count}/kelas), total {len(manifest_rows)} citra di {dataset_root}"
    )


if __name__ == "__main__":
    main()
