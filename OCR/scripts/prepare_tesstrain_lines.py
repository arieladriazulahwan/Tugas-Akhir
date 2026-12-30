"""Menyiapkan pasangan citra 1-baris (.png) dan label 1-baris (.gt.txt) untuk fine-tuning
Tesseract LSTM (tesstrain) dari dataset PindaiMasa (SIM, STNK/SKPD, SPPT PBB-P2).

Fitur utama:
1. Membaca metadata ketat `ground_truth.json` dan `dataset_manifest.csv`.
2. Secara default HANYA memakai split `train` (50%) dan `val` (10%) sehingga data `test` (40%)
   tetap terisolasi penuh (zero data leakage).
3. Memotong tiap baris teks sesuai koordinat tata letak dokumen nyata untuk kondisi:
   - `baik` (citra bersih asli)
   - `buram` (dari OCR/dataset/augmented/.../buram)
   - `gelap` (dari OCR/dataset/augmented/.../gelap)
   - `gelap_norm` (simulasi normalisasi kontras ala Sharp backend pada citra redup)
   - `miring_line` (kemiringan garis ringan +/-2.0 derajat dari citra baik agar tetap valid bagi LSTM baris)
4. Menginversi pita merah-putih pada header SIM menjadi teks gelap di atas latar terang agar kompatibel
   dengan binerisasi Otsu Tesseract / tesstrain.
"""

from __future__ import annotations

import argparse
import csv
import json
import random
from pathlib import Path
from typing import Any

import cv2
import numpy as np
from PIL import Image


def load_allowed_unicharset(unicharset_path: Path | None) -> set[str] | None:
    if not unicharset_path or not unicharset_path.exists():
        return None
    allowed: set[str] = {" "}
    lines = unicharset_path.read_text(encoding="utf-8", errors="replace").splitlines()
    for ln in lines[1:]:
        if not ln:
            continue
        tok = ln.split(" ", 1)[0]
        if tok in {"NULL", "Joined"} or tok.startswith("|"):
            continue
        allowed.add(tok)
    return allowed if len(allowed) > 1 else None


def normalize_gt_text(text: str) -> str:
    return " ".join(text.strip().split())


def extract_specs_for_doc(doc: dict[str, Any], gt_lines: list[str]) -> list[tuple[tuple[int, int, int, int], str, bool]]:
    """Mengembalikan daftar (bbox (x1, y1, x2, y2), gt_text, invert_polarity) untuk satu dokumen."""
    doc_type = doc["document_type"]
    specs: list[tuple[tuple[int, int, int, int], str, bool]] = []

    if doc_type == "SIM":
        if len(gt_lines) < 12:
            raise ValueError(f"{doc['source_id']} SIM membutuhkan 12 baris GT, ditemukan {len(gt_lines)}")

        specs.append(((128, 16, 440, 74), gt_lines[0], True))    # INDONESIA
        specs.append(((128, 70, 500, 112), gt_lines[1], True))   # SURAT IZIN MENGEMUDI

        drv_line = normalize_gt_text(gt_lines[2])
        cls_text = drv_line.replace("DRIVING LICENSE", "", 1).strip()
        specs.append(((740, 32, 1005, 78), "DRIVING LICENSE", True))
        if cls_text:
            specs.append(((785, 126, 955, 182), cls_text, False))

        specs.append(((620, 181, 1002, 224), gt_lines[3], False))  # Nomor SIM

        sim_y = [228, 272, 316, 360, 394, 438, 482]
        for idx, y in enumerate(sim_y):
            y2 = y + (30 if idx == 3 else 36)
            specs.append(((264, y - 8, 835, y2), gt_lines[4 + idx], False))

        specs.append(((480, 536, 992, 586), gt_lines[11], False))  # Berlaku / Tanggal
        return specs

    if doc_type == "STNK":
        variant = doc.get("expected_fields", {}).get("docVariant", "STNK_SHEET")
        if variant == "SKPD_SHEET":
            if len(gt_lines) < 15:
                raise ValueError(f"{doc['source_id']} SKPD membutuhkan 15 baris GT, ditemukan {len(gt_lines)}")

            specs.append(((30, 20, 960, 56), gt_lines[0], False))
            # Baris 1 ("PEMBAHARUAN STNK ...") dilewati karena simbol middle-dot di citra tidak sama dgn ASCII GT
            for i in range(10):
                y = 132 + i * 42
                specs.append(((30, y - 6, 675, y + 30), gt_lines[2 + i], False))

            # Perhatikan: di citra SKPD, DITETAPKAN TANGGAL di y=405, PKB TERAKHIR di y=495
            specs.append(((700, 488, 1190, 526), gt_lines[12], False))  # PKB TERAKHIR
            specs.append(((700, 398, 1190, 436), gt_lines[13], False))  # DITETAPKAN TANGGAL
            specs.append(((48, 612, 860, 656), gt_lines[14], False))    # BERLAKU SAMPAI
            return specs

        # STNK_SHEET (2 kolom dwibahasa)
        if len(gt_lines) < 20:
            raise ValueError(f"{doc['source_id']} STNK_SHEET membutuhkan 20 baris GT, ditemukan {len(gt_lines)}")

        combined_hdr = f"{normalize_gt_text(gt_lines[1])} / {normalize_gt_text(gt_lines[2])}"
        specs.append(((30, 46, 1072, 86), combined_hdr, False))

        for i in range(9):
            y_l = 126 + i * 46
            specs.append(((28, y_l - 6, 650, y_l + 30), gt_lines[3 + i], False))

        for i in range(6):
            y_r = 126 + i * 46
            specs.append(((658, y_r - 6, 1212, y_r + 30), gt_lines[12 + i], False))

        specs.append(((46, 592, 1192, 640), gt_lines[18], False))
        specs.append(((46, 652, 1192, 698), gt_lines[19], False))
        return specs

    if doc_type == "PBB":
        if len(gt_lines) < 9:
            raise ValueError(f"{doc['source_id']} PBB membutuhkan 9 baris GT, ditemukan {len(gt_lines)}")

        specs.append(((30, 18, 890, 50), gt_lines[0], False))
        specs.append(((30, 48, 910, 84), gt_lines[1], False))
        specs.append(((30, 82, 920, 118), gt_lines[2], False))
        specs.append(((30, 144, 720, 182), gt_lines[3], False))
        specs.append(((30, 196, 1140, 232), gt_lines[4], False))
        specs.append(((30, 232, 1140, 268), gt_lines[5], False))
        specs.append(((30, 548, 880, 592), gt_lines[6], False))
        specs.append(((46, 636, 700, 678), gt_lines[7], False))
        specs.append(((46, 680, 680, 720), gt_lines[8], False))
        return specs

    raise ValueError(f"Jenis dokumen tidak dikenal: {doc_type}")


def prepare_line_patch(
    img_gray: np.ndarray,
    bbox: tuple[int, int, int, int],
    invert: bool = False,
    normalize_contrast: bool = False,
    tilt_deg: float = 0.0,
    add_glare: bool = False,
    patch_seed: int = 0,
) -> np.ndarray:
    h_img, w_img = img_gray.shape[:2]
    x1, y1, x2, y2 = bbox
    x1 = max(0, x1)
    y1 = max(0, y1)
    x2 = min(w_img, x2)
    y2 = min(h_img, y2)

    crop = img_gray[y1:y2, x1:x2].copy()
    if invert:
        crop = 255 - crop

    if normalize_contrast:
        crop = cv2.normalize(crop, None, 0, 255, cv2.NORM_MINMAX)

    if add_glare:
        ch_g, cw_g = crop.shape[:2]
        rng_g = random.Random(patch_seed)
        # Simulasikan silau lampu / plastik laminasi + penurunan kontras ringan + artefak JPEG
        cx = rng_g.uniform(0.25, 0.75) * cw_g
        cy = rng_g.uniform(0.2, 0.8) * ch_g
        rx = max(12.0, cw_g * rng_g.uniform(0.18, 0.36))
        ry = max(8.0, ch_g * rng_g.uniform(0.45, 0.9))
        yy, xx = np.ogrid[:ch_g, :cw_g]
        glare_mask = np.exp(-(((xx - cx) / rx) ** 2 + ((yy - cy) / ry) ** 2))
        alpha_glare = rng_g.uniform(0.22, 0.38)
        crop_f = crop.astype(np.float32) * (1.0 - 0.15 * glare_mask) + (255.0 * alpha_glare * glare_mask)
        crop_u8 = np.clip(crop_f, 0, 255).astype(np.uint8)
        ok_enc, enc = cv2.imencode(".jpg", crop_u8, [int(cv2.IMWRITE_JPEG_QUALITY), rng_g.randint(58, 82)])
        if ok_enc:
            dec = cv2.imdecode(enc, cv2.IMREAD_GRAYSCALE)
            if dec is not None:
                crop = dec
        else:
            crop = crop_u8

    if abs(tilt_deg) > 0.05:
        ch, cw = crop.shape[:2]
        bg_val = int(np.percentile(crop, 90))
        rad = np.deg2rad(abs(tilt_deg))
        new_h = int(np.ceil(ch * np.cos(rad) + cw * np.sin(rad))) + 4
        new_w = int(np.ceil(cw * np.cos(rad) + ch * np.sin(rad))) + 4
        mat = cv2.getRotationMatrix2D((cw / 2.0, ch / 2.0), tilt_deg, 1.0)
        mat[0, 2] += (new_w - cw) / 2.0
        mat[1, 2] += (new_h - ch) / 2.0
        crop = cv2.warpAffine(
            crop,
            mat,
            (new_w, new_h),
            flags=cv2.INTER_CUBIC,
            borderMode=cv2.BORDER_CONSTANT,
            borderValue=bg_val,
        )

    # Upscale halus agar tinggi huruf ideal untuk LSTM Tesseract (~54-72 px sebelum padding)
    ch, cw = crop.shape[:2]
    if ch < 52:
        scale = max(1.35, 56.0 / max(1, ch))
        crop = cv2.resize(
            crop,
            (max(16, int(round(cw * scale))), max(16, int(round(ch * scale)))),
            interpolation=cv2.INTER_CUBIC,
        )

    pad_val = int(np.percentile(crop, 92))
    padded = cv2.copyMakeBorder(
        crop,
        top=12,
        bottom=12,
        left=16,
        right=16,
        borderType=cv2.BORDER_CONSTANT,
        value=min(255, max(220, pad_val)),
    )
    return padded


def build_tesstrain_lines(
    dataset_root: Path,
    output_dir: Path,
    splits: set[str],
    include_mild_tilt: bool = True,
    unicharset_path: Path | None = None,
    seed: int = 2026,
) -> dict[str, Any]:
    allowed_chars = load_allowed_unicharset(unicharset_path)
    gt_json_path = dataset_root / "ground_truth.json"
    manifest_csv_path = dataset_root / "dataset_manifest.csv"

    gt_data = json.loads(gt_json_path.read_text(encoding="utf-8"))
    manifest_rows: dict[tuple[str, str], Path] = {}
    if manifest_csv_path.exists():
        with open(manifest_csv_path, encoding="utf-8") as f:
            for row in csv.DictReader(f):
                manifest_rows[(row["source_id"], row["condition"])] = dataset_root / row["file"]

    output_dir.mkdir(parents=True, exist_ok=True)
    for old in output_dir.glob("*"):
        if old.is_file() and (old.suffix in {".png", ".txt"} or old.name == "line_manifest.csv"):
            old.unlink()

    rng = random.Random(seed)
    stats: dict[str, int] = {"train": 0, "val": 0, "test": 0, "docs_processed": 0, "skipped_unicharset": 0}
    manifest_out: list[dict[str, str]] = []

    for doc_idx, doc in enumerate(gt_data["documents"]):
        split = doc["split"]
        if split not in splits:
            continue

        gt_txt_path = dataset_root / doc["gt_txt_relpath"]
        gt_lines = gt_txt_path.read_text(encoding="utf-8").splitlines()
        specs = extract_specs_for_doc(doc, gt_lines)
        source_id = doc["source_id"]
        stats["docs_processed"] += 1

        # Siapkan sumber kondisi (baik, miringline, glare, buram, gelap, gelapnorm)
        cond_sources: list[tuple[str, Path, bool, float, bool]] = []
        baik_path = manifest_rows.get((source_id, "baik"), dataset_root / doc["image_relpath"])
        if baik_path.exists():
            cond_sources.append(("baik", baik_path, False, 0.0, False))
            if include_mild_tilt:
                tilt = round(rng.choice([-1, 1]) * rng.uniform(1.2, 2.3), 2)
                cond_sources.append(("miringline", baik_path, False, tilt, False))
            if doc_idx % 2 == 0:
                cond_sources.append(("glare", baik_path, False, 0.0, True))

        for aug_cond in ("buram", "gelap"):
            aug_path = manifest_rows.get((source_id, aug_cond))
            if aug_path and aug_path.exists():
                cond_sources.append((aug_cond, aug_path, False, 0.0, False))
                if aug_cond == "gelap":
                    cond_sources.append(("gelapnorm", aug_path, True, 0.0, False))

        cache_gray: dict[Path, np.ndarray] = {}
        for cond_label, img_path, norm_contrast, tilt_deg, use_glare in cond_sources:
            if img_path not in cache_gray:
                img = cv2.imread(str(img_path), cv2.IMREAD_GRAYSCALE)
                if img is None:
                    continue
                cache_gray[img_path] = img
            gray = cache_gray[img_path]

            for line_idx, (bbox, raw_text, invert) in enumerate(specs):
                gt_clean = normalize_gt_text(raw_text)
                if not gt_clean:
                    continue
                if allowed_chars is not None and any(ch not in allowed_chars for ch in gt_clean):
                    stats["skipped_unicharset"] += 1
                    continue

                stem = f"{split}__{source_id.lower()}__{cond_label}__l{line_idx:02d}"
                out_png = output_dir / f"{stem}.png"
                out_gt = output_dir / f"{stem}.gt.txt"

                patch = prepare_line_patch(
                    gray,
                    bbox=bbox,
                    invert=invert,
                    normalize_contrast=norm_contrast,
                    tilt_deg=tilt_deg,
                    add_glare=use_glare,
                    patch_seed=seed + doc_idx * 100 + line_idx,
                )
                Image.fromarray(patch).save(out_png, format="PNG", dpi=(300, 300))
                with open(out_gt, "w", encoding="utf-8", newline="\n") as gf:
                    gf.write(gt_clean + "\n")

                stats[split] = stats.get(split, 0) + 1
                manifest_out.append({
                    "stem": stem,
                    "split": split,
                    "source_id": source_id,
                    "document_type": doc["document_type"],
                    "condition": cond_label,
                    "gt_text": gt_clean,
                })

    with open(output_dir / "line_manifest.csv", "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(
            f,
            fieldnames=["stem", "split", "source_id", "document_type", "condition", "gt_text"],
        )
        writer.writeheader()
        writer.writerows(manifest_out)

    return stats


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Ekstrak potongan citra 1-baris & .gt.txt untuk pelatihan tesstrain (ketat train+val saja)."
    )
    parser.add_argument(
        "--dataset-root",
        default=str(Path(__file__).resolve().parent.parent / "dataset"),
        help="Path ke folder OCR/dataset.",
    )
    parser.add_argument(
        "--output-dir",
        required=True,
        help="Folder keluaran ground-truth untuk tesstrain (mis. /content/tesstrain/data/pindaimasa-ground-truth).",
    )
    parser.add_argument(
        "--splits",
        nargs="+",
        default=["train", "val"],
        choices=["train", "val"],
        help="Daftar split yang diizinkan untuk training/validasi (default: train val; test dikunci agar tidak bocor).",
    )
    parser.add_argument(
        "--no-mild-tilt",
        action="store_true",
        help="Nonaktifkan variasi miring ringan garis +/-2 derajat.",
    )
    parser.add_argument(
        "--unicharset",
        default="",
        help="Opsional: path .lstm-unicharset model dasar agar baris berkarakter asing otomatis dilewati.",
    )
    parser.add_argument("--seed", type=int, default=2026)
    args = parser.parse_args()

    unichar_arg = Path(args.unicharset) if args.unicharset.strip() else None
    stats = build_tesstrain_lines(
        dataset_root=Path(args.dataset_root),
        output_dir=Path(args.output_dir),
        splits=set(args.splits),
        include_mild_tilt=not args.no_mild_tilt,
        unicharset_path=unichar_arg,
        seed=args.seed,
    )
    print(
        f"✅ Selesai menyiapkan line-level ground truth di {args.output_dir}: "
        f"dokumen={stats['docs_processed']}, baris_train={stats['train']}, baris_val={stats['val']}, dilewati_unicharset={stats['skipped_unicharset']}"
    )


if __name__ == "__main__":
    main()
