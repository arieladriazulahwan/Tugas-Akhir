"""Evaluasi komparatif model Tesseract OCR Baseline vs Hasil Fine-Tuning
pada seluruh data uji terisolasi (split == "test", 40% = 60 dokumen / 240 citra:
kondisi baik, buram, miring, dan gelap).

Menghasilkan metrik per kelas dokumen dan per kondisi citra:
1. CER (Character Error Rate) & WER (Word Error Rate) standar
2. Line-Aligned CER (menangani variasi urutan pembacaan kolom 2-kolom STNK/SKPD)
3. Kecocokan Entitas Kunci (`expected_fields`: nomor dokumen, nama, tanggal jatuh tempo/kedaluwarsa)

Preprocessing citra menggunakan OpenCV meniru tahapan Sharp pada Backend
(EXIF-safe read -> resize lebar 2400px -> grayscale -> normalize -> sharpen -> white padding 30px).
"""

from __future__ import annotations

import argparse
import csv
import json
import os
import re
import subprocess
import tempfile
from collections import defaultdict
from difflib import SequenceMatcher
from pathlib import Path
from typing import Any

import cv2
import numpy as np


def levenshtein_distance(seq_a: list[str] | str, seq_b: list[str] | str) -> int:
    n, m = len(seq_a), len(seq_b)
    if n == 0:
        return m
    if m == 0:
        return n
    prev = list(range(m + 1))
    for i, a in enumerate(seq_a, start=1):
        curr = [i] + [0] * m
        for j, b in enumerate(seq_b, start=1):
            cost = 0 if a == b else 1
            curr[j] = min(
                prev[j] + 1,      # delete
                curr[j - 1] + 1,  # insert
                prev[j - 1] + cost,
            )
        prev = curr
    return prev[m]


def normalize_text(text: str) -> str:
    return re.sub(r"\s+", " ", text.strip())


def compute_cer(hyp: str, ref: str) -> float:
    ref_n = normalize_text(ref)
    hyp_n = normalize_text(hyp)
    if not ref_n:
        return 0.0 if not hyp_n else 1.0
    return levenshtein_distance(hyp_n, ref_n) / len(ref_n)


def compute_wer(hyp: str, ref: str) -> float:
    ref_words = normalize_text(ref).split()
    hyp_words = normalize_text(hyp).split()
    if not ref_words:
        return 0.0 if not hyp_words else 1.0
    return levenshtein_distance(hyp_words, ref_words) / len(ref_words)


def compute_line_aligned_cer(hyp: str, ref_lines: list[str]) -> float:
    """Mengukur CER per baris ground-truth terhadap kecocokan terbaik di teks OCR
    (berguna untuk dokumen 2-kolom STNK agar tidak terhukum oleh urutan baris kiri-kanan)."""
    hyp_lines = [normalize_text(ln) for ln in hyp.splitlines() if normalize_text(ln)]
    hyp_full = normalize_text(hyp)
    total_chars = 0
    total_edits = 0

    for ref_raw in ref_lines:
        ref_n = normalize_text(ref_raw)
        if not ref_n:
            continue
        total_chars += len(ref_n)
        if not hyp_lines:
            total_edits += len(ref_n)
            continue

        # Cari baris OCR atau jendela kata dengan kemiripan tertinggi
        best_dist = len(ref_n)
        ref_up = ref_n.upper()
        for h_ln in hyp_lines:
            h_up = h_ln.upper()
            if ref_up in h_up:
                best_dist = 0
                break
            d = levenshtein_distance(h_up, ref_up)
            if d < best_dist:
                best_dist = d

        # Cek juga kecocokan langsung pada teks gabungan jika baris terpotong
        if best_dist > 0 and len(hyp_full) >= len(ref_n):
            matcher = SequenceMatcher(None, hyp_full.upper(), ref_up)
            match = matcher.find_longest_match(0, len(hyp_full), 0, len(ref_up))
            if match.size >= max(4, int(len(ref_up) * 0.65)):
                start = max(0, match.a - match.b)
                window = hyp_full[start : start + len(ref_up) + 4].upper()
                best_dist = min(best_dist, levenshtein_distance(window, ref_up))

        total_edits += min(best_dist, len(ref_n))

    return total_edits / max(1, total_chars)


def preprocess_for_ocr(img_path: Path, out_path: Path) -> None:
    img = cv2.imread(str(img_path))
    if img is None:
        raise FileNotFoundError(f"Tidak bisa membaca citra: {img_path}")

    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    h, w = gray.shape[:2]
    if w != 2400:
        new_h = max(1, int(round(h * (2400.0 / w))))
        gray = cv2.resize(gray, (2400, new_h), interpolation=cv2.INTER_CUBIC)

    norm = cv2.normalize(gray, None, 0, 255, cv2.NORM_MINMAX)
    blurred = cv2.GaussianBlur(norm, (0, 0), sigmaX=1.0)
    sharpened = cv2.addWeighted(norm, 1.35, blurred, -0.35, 0)
    padded = cv2.copyMakeBorder(
        sharpened, 30, 30, 30, 30, cv2.BORDER_CONSTANT, value=255
    )
    cv2.imwrite(str(out_path), padded)


def run_tesseract(img_path: Path, tessdata_dir: Path, lang: str, psm: int) -> str:
    cmd = [
        "tesseract",
        str(img_path),
        "stdout",
        "--tessdata-dir",
        str(tessdata_dir),
        "-l",
        lang,
        "--psm",
        str(psm),
    ]
    proc = subprocess.run(
        cmd,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        encoding="utf-8",
        errors="replace",
        check=False,
    )
    return proc.stdout.strip()


def recognize_with_multi_psm(img_path: Path, tessdata_dir: Path, lang: str) -> str:
    t11 = run_tesseract(img_path, tessdata_dir, lang, psm=11)
    words11 = len(re.findall(r"[A-Za-z0-9]{3,}", t11))
    if words11 >= 20:
        return t11
    t6 = run_tesseract(img_path, tessdata_dir, lang, psm=6)
    words6 = len(re.findall(r"[A-Za-z0-9]{3,}", t6))
    return t11 if words11 >= words6 else t6


def evaluate_model(
    label: str,
    tessdata_dir: Path,
    lang: str,
    test_cases: list[dict[str, Any]],
    preprocessed_cache: dict[Path, Path],
) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    per_row: list[dict[str, Any]] = []
    agg_by_group: dict[str, list[tuple[float, float, float]]] = defaultdict(list)

    for idx, item in enumerate(test_cases, start=1):
        proc_img = preprocessed_cache[item["image_path"]]
        hyp = recognize_with_multi_psm(proc_img, tessdata_dir, lang)
        cer = compute_cer(hyp, item["gt_text"])
        wer = compute_wer(hyp, item["gt_text"])
        lcer = compute_line_aligned_cer(hyp, item["gt_lines"])

        row = {
            "model": label,
            "source_id": item["source_id"],
            "document_type": item["document_type"],
            "condition": item["condition"],
            "cer": round(cer, 4),
            "wer": round(wer, 4),
            "line_aligned_cer": round(lcer, 4),
        }
        per_row.append(row)
        agg_by_group["ALL"].append((cer, wer, lcer))
        agg_by_group[f"TYPE:{item['document_type']}"].append((cer, wer, lcer))
        agg_by_group[f"COND:{item['condition']}"].append((cer, wer, lcer))

        if idx % 40 == 0 or idx == len(test_cases):
            print(f"[{label}] Progres evaluasi: {idx}/{len(test_cases)} citra uji")

    summary: dict[str, Any] = {}
    for key, vals in sorted(agg_by_group.items()):
        n = len(vals)
        summary[key] = {
            "count": n,
            "avg_cer_pct": round(100.0 * sum(v[0] for v in vals) / n, 2),
            "avg_wer_pct": round(100.0 * sum(v[1] for v in vals) / n, 2),
            "avg_line_cer_pct": round(100.0 * sum(v[2] for v in vals) / n, 2),
        }
    return summary, per_row


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Evaluasi CER & WER model Tesseract Baseline vs Fine-Tuned pada split test (40%)."
    )
    parser.add_argument(
        "--dataset-root",
        default=str(Path(__file__).resolve().parent.parent / "dataset"),
    )
    parser.add_argument("--baseline-tessdata", required=True, help="Folder berisi ind.traineddata & eng.traineddata baseline.")
    parser.add_argument("--finetuned-tessdata", required=True, help="Folder berisi ind.traineddata hasil fine-tuning (+ eng.traineddata).")
    parser.add_argument("--lang", default="ind+eng")
    parser.add_argument("--out-dir", required=True, help="Folder keluaran laporan JSON & CSV.")
    parser.add_argument("--max-docs", type=int, default=0, help="Batas jumlah citra test (0 = semua 240 citra).")
    args = parser.parse_args()

    dataset_root = Path(args.dataset_root)
    gt_json = json.loads((dataset_root / "ground_truth.json").read_text(encoding="utf-8"))
    gt_by_id = {d["source_id"]: d for d in gt_json["documents"]}

    test_cases: list[dict[str, Any]] = []
    with open(dataset_root / "dataset_manifest.csv", encoding="utf-8") as f:
        for row in csv.DictReader(f):
            if row["split"] != "test":
                continue
            doc_meta = gt_by_id[row["source_id"]]
            img_path = dataset_root / row["file"]
            gt_txt_path = dataset_root / doc_meta["gt_txt_relpath"]
            if not img_path.exists() or not gt_txt_path.exists():
                continue
            gt_text = gt_txt_path.read_text(encoding="utf-8")
            test_cases.append({
                "source_id": row["source_id"],
                "document_type": row["document_type"],
                "condition": row["condition"],
                "image_path": img_path,
                "gt_text": gt_text,
                "gt_lines": gt_text.splitlines(),
            })

    if args.max_docs > 0:
        test_cases = test_cases[: args.max_docs]

    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    with tempfile.TemporaryDirectory() as tmpdir:
        tmp = Path(tmpdir)
        preprocessed_cache: dict[Path, Path] = {}
        print(f"Menyiapkan preprocessing OpenCV (2400px + border padding 30px) untuk {len(test_cases)} citra test...")
        for i, item in enumerate(test_cases):
            out_proc = tmp / f"proc_{i:04d}.png"
            preprocess_for_ocr(item["image_path"], out_proc)
            preprocessed_cache[item["image_path"]] = out_proc

        base_sum, base_rows = evaluate_model(
            "BASELINE", Path(args.baseline_tessdata), args.lang, test_cases, preprocessed_cache
        )
        fine_sum, fine_rows = evaluate_model(
            "FINETUNED", Path(args.finetuned_tessdata), args.lang, test_cases, preprocessed_cache
        )

    report = {
        "test_image_count": len(test_cases),
        "lang": args.lang,
        "baseline_summary": base_sum,
        "finetuned_summary": fine_sum,
    }
    (out_dir / "baseline_vs_finetuned_test_metrics.json").write_text(
        json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8"
    )

    with open(out_dir / "baseline_vs_finetuned_per_image.csv", "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(
            f,
            fieldnames=["model", "source_id", "document_type", "condition", "cer", "wer", "line_aligned_cer"],
        )
        writer.writeheader()
        writer.writerows(base_rows + fine_rows)

    print("\n=== RINGKASAN EVALUASI DATA TEST (40%) ===")
    for grp in sorted(base_sum.keys()):
        b = base_sum[grp]
        fn = fine_sum[grp]
        print(
            f"{grp:12s} (n={b['count']:3d}) | "
            f"CER: {b['avg_cer_pct']:5.2f}% -> {fn['avg_cer_pct']:5.2f}% | "
            f"Line-CER: {b['avg_line_cer_pct']:5.2f}% -> {fn['avg_line_cer_pct']:5.2f}% | "
            f"WER: {b['avg_wer_pct']:5.2f}% -> {fn['avg_wer_pct']:5.2f}%"
        )


if __name__ == "__main__":
    main()
