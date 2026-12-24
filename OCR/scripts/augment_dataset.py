"""Skrip augmentasi citra dataset dokumen resmi (SIM, STNK, SPPT PBB-P2) untuk menghasilkan variasi terukur:
1. Buram (Gaussian Blur sigma 1.5 - 3.0 & opsional Motion Blur)
2. Miring (Rotasi 2D 10 - 25 derajat atau Distorsi Perspektif 3D)
3. Gelap / Pencahayaan Redup (Gamma correction gamma 2.0 - 3.0 + shadow gradient + sensor noise)

Digunakan pada dataset pengujian/pelatihan dengan aturan source-item split (semua variasi
dari satu dokumen sumber tetap berada pada kelompok data yang sama untuk mencegah data leakage).
"""

from __future__ import annotations

import argparse
import csv
import math
import os
import random
from pathlib import Path

import cv2
import numpy as np


def apply_blur(image: np.ndarray, sigma: float = 2.0, motion: bool = False) -> np.ndarray:
    """Menerapkan kekaburan Gaussian terkontrol dan opsional motion blur."""
    blurred = cv2.GaussianBlur(image, (0, 0), sigmaX=sigma, sigmaY=sigma)
    if motion:
        ksize = 9
        kernel = np.zeros((ksize, ksize), dtype=np.float32)
        kernel[ksize // 2, :] = 1.0 / ksize
        blurred = cv2.filter2D(blurred, -1, kernel)
    return blurred


def apply_tilt(
    image: np.ndarray,
    angle_deg: float = 15.0,
    perspective: bool = True,
    seed: int = 42,
) -> np.ndarray:
    """Menerapkan kemiringan sudut 10-25 derajat (rotasi 2D + opsional distorsi perspektif)."""
    h, w = image.shape[:2]
    rng = random.Random(seed)

    # Rotasi 2D dengan perluasan kanvas agar teks tepi tidak terpotong
    center = (w / 2.0, h / 2.0)
    mat = cv2.getRotationMatrix2D(center, angle_deg, 1.0)
    cos_a = abs(mat[0, 0])
    sin_a = abs(mat[0, 1])
    new_w = int((h * sin_a) + (w * cos_a))
    new_h = int((h * cos_a) + (w * sin_a))
    mat[0, 2] += (new_w / 2.0) - center[0]
    mat[1, 2] += (new_h / 2.0) - center[1]

    rotated = cv2.warpAffine(
        image,
        mat,
        (new_w, new_h),
        flags=cv2.INTER_CUBIC,
        borderMode=cv2.BORDER_CONSTANT,
        borderValue=(220, 220, 220),
    )

    if not perspective:
        return rotated

    rh, rw = rotated.shape[:2]
    inset_x = int(rw * rng.uniform(0.05, 0.12))
    inset_y = int(rh * rng.uniform(0.02, 0.06))
    src_pts = np.float32([[0, 0], [rw - 1, 0], [rw - 1, rh - 1], [0, rh - 1]])
    dst_pts = np.float32([
        [inset_x, inset_y],
        [rw - 1 - inset_x, 0],
        [rw - 1, rh - 1],
        [0, rh - 1 - inset_y],
    ])
    p_mat = cv2.getPerspectiveTransform(src_pts, dst_pts)
    return cv2.warpPerspective(
        rotated,
        p_mat,
        (rw, rh),
        flags=cv2.INTER_CUBIC,
        borderMode=cv2.BORDER_CONSTANT,
        borderValue=(220, 220, 220),
    )


def apply_low_light(
    image: np.ndarray,
    gamma: float = 2.4,
    alpha: float = 0.55,
    noise_std: float = 8.0,
    add_shadow: bool = True,
    seed: int = 42,
) -> np.ndarray:
    """Mengubah citra menjadi pencahayaan redup/gelap + bayangan parsial + noise sensor."""
    norm = image.astype(np.float32) / 255.0
    darkened = np.power(np.clip(norm, 0.0, 1.0), gamma) * alpha

    if add_shadow:
        h, w = image.shape[:2]
        grad_x = np.linspace(0.45, 1.0, w, dtype=np.float32)
        shadow_mask = np.tile(grad_x, (h, 1))[:, :, None]
        darkened = darkened * shadow_mask

    rng = np.random.default_rng(seed)
    noise = rng.normal(0.0, noise_std / 255.0, darkened.shape).astype(np.float32)
    out = np.clip((darkened + noise) * 255.0, 0, 255).astype(np.uint8)
    return out


def process_directory(input_dir: Path, output_dir: Path, seed: int = 42) -> list[dict]:
    """Memproses seluruh gambar bersih di input_dir menjadi 4 kondisi (baik, buram, miring, gelap)."""
    extensions = {".png", ".jpg", ".jpeg", ".bmp", ".webp"}
    files = sorted([p for p in input_dir.rglob("*") if p.suffix.lower() in extensions])
    records: list[dict] = []

    for idx, src_path in enumerate(files):
        img = cv2.imread(str(src_path))
        if img is None:
            continue

        rel = src_path.relative_to(input_dir)
        stem = rel.stem
        parent_rel = rel.parent

        rng = random.Random(seed + idx)
        sigma = round(rng.uniform(1.5, 3.0), 2)
        angle = round(rng.choice([-1, 1]) * rng.uniform(10.0, 25.0), 2)
        gamma = round(rng.uniform(2.1, 2.8), 2)

        variants = {
            "baik": (img, "original"),
            "buram": (apply_blur(img, sigma=sigma, motion=(idx % 2 == 1)), f"gaussian_sigma={sigma}"),
            "miring": (apply_tilt(img, angle_deg=angle, perspective=True, seed=seed + idx), f"tilt_deg={angle}"),
            "gelap": (apply_low_light(img, gamma=gamma, seed=seed + idx), f"gamma={gamma}"),
        }

        for cond, (out_img, param_desc) in variants.items():
            cond_dir = output_dir / cond / parent_rel
            cond_dir.mkdir(parents=True, exist_ok=True)
            out_path = cond_dir / f"{stem}_{cond}.png"
            cv2.imwrite(str(out_path), out_img)
            records.append({
                "source_file": str(rel),
                "condition": cond,
                "output_file": str(out_path.relative_to(output_dir)),
                "parameters": param_desc,
            })

    if records:
        manifest_path = output_dir / "augmentation_manifest.csv"
        with open(manifest_path, "w", newline="", encoding="utf-8") as f:
            writer = csv.DictWriter(f, fieldnames=["source_file", "condition", "output_file", "parameters"])
            writer.writeheader()
            writer.writerows(records)

    return records


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Augmentasi dataset citra dokumen resmi (SIM, STNK, SPPT PBB-P2) ke kondisi baik, buram, miring, dan gelap."
    )
    parser.add_argument("--input", required=True, help="Direktori gambar bersih (Kondisi Baik).")
    parser.add_argument("--output", required=True, help="Direktori keluaran hasil augmentasi.")
    parser.add_argument("--seed", type=int, default=42, help="Seed acak untuk reprodusibilitas.")
    args = parser.parse_args()

    records = process_directory(Path(args.input), Path(args.output), seed=args.seed)
    print(f"Selesai memproses {len(records)} citra ke {args.output}")


if __name__ == "__main__":
    main()
