#!/usr/bin/env python3
"""
Clean Web JSON exporter for KanzulImanWA (quran.abswer.com).
Deletes all legacy JSON files under data/ and exports verified v15 database content.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import sqlite3
from collections import defaultdict
from pathlib import Path

PUA_REPLACEMENTS = (
    ("\uf664", "نْثٰی"),
    ("\uf667", "للّٰٓـِٔیْ"),
    ("\uf65e", "نْ"),
    ("\uf655", "ُ"),
    ("\uf694", "ِ"),
    ("\uf61f", "ا"),
    ("\uf64b\u06e2", "\u06e2"),
    ("\uf64b", ""),
)
PUA_MEEM = ("\uf65d", "\uf64a", "\uf66d", "\uf65b", "\uf66a", "\uf66b")
PUA_STRIP = (
    "\uf651", "\uf662", "\uf663", "\uf63e", "\uf64f", "\uf653",
    "\uf654", "\uf657", "\uf658", "\uf666", "\uf697", "\uf699",
)
WAQF_CLUSTERS = (
    ("ۖۗۚ", " ۚ "), ("ۖۗ", " ۖ "), ("ۖۚ", " ۚ "), ("ۚۖ", " ۚ "),
    ("ۙۗؕ", " ؕ "), ("ۙۗ", " ۗ "), ("ۙۚ", " ۚ "), ("ؕۚ", " ؕ "),
    ("ؕۘ", " ؕ "), ("۟ۚ", " ۚ "), ("ۗۚ", " ۗ "), ("ۛۛ", " ۛ "),
)


def sanitize_arabic(raw: str | None) -> str:
    if not raw:
        return ""
    text = raw
    text = re.sub(r"١\s*\uf61f", "ا", text)
    for src, dst in PUA_REPLACEMENTS:
        text = text.replace(src, dst)
    for code in PUA_MEEM:
        text = text.replace(code, "\u06e2")
    for code in PUA_STRIP:
        text = text.replace(code, "")
    text = re.sub(r"[\uE000-\uF8FF]", "", text)
    text = re.sub(r"([^\s])\s*[—–]+\s*", r"\1 ", text)
    text = text.replace("—", " ").replace("–", " ")
    text = re.sub(r"[\u0615\u06d6-\u06dc\u06df\u06e0]*\u06db[\u0615\u06d6-\u06dc\u06df\u06e0]*", " ۛ ", text)
    text = re.sub(r"(\S)\u06db", r"\1 ۛ", text)
    text = re.sub(r"\u06db(\S)", r"ۛ \1", text)
    for src, dst in WAQF_CLUSTERS:
        text = text.replace(src, dst)
    text = re.sub(r"(\S)([\u06D6-\u06DC])", r"\1 \2", text)
    text = re.sub(r"([\u06D6-\u06DC])(\S)", r"\1 \2", text)
    return re.sub(r"[ \t]+", " ", text).strip()


def resolve_default_db() -> Path:
    appdata = os.environ.get("APPDATA", "")
    candidates = [
        Path(appdata) / "KanzulIman" / "kanzuliman_v15.db",
        Path(__file__).resolve().parents[2] / "KanzulIman" / "ReserveData" / "kanzuliman.db",
    ]
    for p in candidates:
        if p.exists():
            return p
    raise FileNotFoundError(f"Could not find v15 SQLite DB in {candidates}")


def write_json(path: Path, payload: object) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, separators=(",", ":"))


def dict_rows(cur: sqlite3.Cursor, sql: str) -> list[dict]:
    cur.execute(sql)
    cols = [d[0] for d in cur.description]
    return [dict(zip(cols, row)) for row in cur.fetchall()]


def export_all(db_path: Path, project_root: Path) -> None:
    data_dir = project_root / "data"
    surah_dir = data_dir / "surah"

    # Completely purge legacy data folder so stale JSONs cannot linger
    if data_dir.exists():
        shutil.rmtree(data_dir)
    surah_dir.mkdir(parents=True, exist_ok=True)

    conn = sqlite3.connect(f"file:{db_path}?mode=ro", uri=True)
    cur = conn.cursor()

    suras = dict_rows(cur, "SELECT * FROM suras ORDER BY sura_index ASC")
    sura_map = {s["sura_index"]: s for s in suras}
    write_json(data_dir / "suras.json", suras)

    paras = dict_rows(cur, "SELECT * FROM paras ORDER BY para_no ASC")
    write_json(data_dir / "paras.json", paras)

    manzils = dict_rows(cur, "SELECT * FROM manzils ORDER BY manzil_no ASC")
    write_json(data_dir / "manzils.json", manzils)

    online = dict_rows(cur, "SELECT * FROM online ORDER BY id ASC")
    write_json(data_dir / "online_tafsirs.json", online)

    roots = dict_rows(cur, "SELECT * FROM quran_roots ORDER BY id ASC")
    write_json(data_dir / "roots.json", roots)

    about = dict_rows(cur, "SELECT * FROM about ORDER BY id ASC")
    write_json(data_dir / "about.json", about)

    # Enrich sajdahs with ayat Arabic + 4-lang translations and aya_no alias
    sajdahs = dict_rows(
        cur,
        """
        SELECT s.*, a.text AS ar_raw,
               tr.translation_bn AS tr_bn, tr.translation_ur AS tr_ur,
               tr.translation_en AS tr_en, tr.translation_hi AS tr_hi
        FROM sajdahs s
        LEFT JOIN ayat a ON s.sura_index = a.sura_index AND s.aya_index = a.aya_index
        LEFT JOIN translations tr ON s.sura_index = tr.sura_index AND s.aya_index = tr.aya_index
        ORDER BY s.sajdah_no ASC
        """,
    )
    for s in sajdahs:
        s["aya_no"] = s["aya_index"]
        s["ar"] = sanitize_arabic(s.pop("ar_raw", ""))
    write_json(data_dir / "sajdahs.json", sajdahs)

    # Bismillah Tafsir (sura 1, aya 0 or fallback 1)
    cur.execute(
        """
        SELECT tafsir_ur, tafsir_bn, tafsir_en, tafsir_hi
        FROM tafsir WHERE sura_index = 1 AND aya_index IN (0, 1)
        ORDER BY aya_index ASC LIMIT 1
        """
    )
    bism_row = cur.fetchone()
    bismillah_tafsir = (
        {
            "tf_ur": bism_row[0] or "",
            "tf_bn": bism_row[1] or "",
            "tf_en": bism_row[2] or "",
            "tf_hi": bism_row[3] or "",
        }
        if bism_row
        else None
    )

    verses_by_surah: dict[int, list[dict]] = defaultdict(list)
    search_index: list[list] = []
    concise_ayat_locs: list[list[int]] = []
    pages_15: dict[str, list[int]] = defaultdict(list)
    pages_16: dict[str, list[int]] = defaultdict(list)
    pages_mad: dict[str, list[int]] = defaultdict(list)

    cur.execute(
        """
        SELECT
            a.sura_index, a.aya_index, a.text, a.[end], a.is_sajdah, a.sajdah_no,
            a.is_sajda_hanafi, a.sajda_hanafi_no,
            a.juz_number, a.ruku_para, a.ruku_surah, a.ruku_ayat_no,
            a.page_madinah, a.page_15line, a.page_16line,
            tr.translation_bn, tr.translation_ur, tr.translation_en, tr.translation_hi,
            tf.tafsir_bn, tf.tafsir_ur, tf.tafsir_en, tf.tafsir_hi,
            tl.transliteration_bn, tl.transliteration_en, tl.transliteration_hi,
            an.context_bn, an.context_ur, an.context_en, an.context_hi
        FROM ayat a
        LEFT JOIN translations tr ON a.sura_index = tr.sura_index AND a.aya_index = tr.aya_index
        LEFT JOIN tafsir tf ON a.sura_index = tf.sura_index AND a.aya_index = tf.aya_index
        LEFT JOIN transliteration tl ON a.sura_index = tl.sura_index AND a.aya_index = tl.aya_index
        LEFT JOIN asbab_nuzul an ON a.sura_index = an.sura_index AND a.aya_index = an.aya_index
        WHERE a.aya_index > 0
        ORDER BY a.sura_index ASC, a.aya_index ASC
        """
    )

    for row in cur.fetchall():
        (
            sura_idx, aya_idx, ar_raw, end_marker, is_sajdah, sajdah_no,
            is_sajda_hanafi, sajda_hanafi_no,
            juz_no, ruku_para, ruku_surah, ruku_ayat_no,
            p_mad, p_15, p_16,
            tr_bn, tr_ur, tr_en, tr_hi,
            tf_bn, tf_ur, tf_en, tf_hi,
            trnl_bn, trnl_en, trnl_hi,
            asb_bn, asb_ur, asb_en, asb_hi,
        ) = row

        ar = sanitize_arabic(ar_raw)
        if 1 <= len(ar) <= 280:
            concise_ayat_locs.append([sura_idx, aya_idx])

        for p_map, p_val in ((pages_15, p_15), (pages_16, p_16), (pages_mad, p_mad)):
            key = str(int(p_val or 1))
            if not p_map[key] or p_map[key][-1] != sura_idx:
                p_map[key].append(sura_idx)

        verses_by_surah[sura_idx].append(
            {
                "aya": aya_idx,
                "ar": ar,
                "end": end_marker or "",
                "is_sajdah": bool(is_sajdah),
                "sajdah_no": sajdah_no or 0,
                "is_sajda_hanafi": bool(is_sajda_hanafi),
                "sajda_hanafi_no": sajda_hanafi_no or 0,
                "juz_number": juz_no or 1,
                "ruku_para": ruku_para or 1,
                "ruku_surah": ruku_surah or 1,
                "ruku_ayat_no": ruku_ayat_no or 0,
                "page_madinah": p_mad or 1,
                "page_15line": p_15 or 1,
                "page_16line": p_16 or 1,
                "tr_bn": tr_bn or "",
                "tr_ur": tr_ur or "",
                "tr_en": tr_en or "",
                "tr_hi": tr_hi or "",
                "tf_bn": tf_bn or "",
                "tf_ur": tf_ur or "",
                "tf_en": tf_en or "",
                "tf_hi": tf_hi or "",
                "trnl_bn": trnl_bn or "",
                "trnl_en": trnl_en or "",
                "trnl_hi": trnl_hi or "",
                "asb_bn": asb_bn or "",
                "asb_ur": asb_ur or "",
                "asb_en": asb_en or "",
                "asb_hi": asb_hi or "",
            }
        )

        search_index.append([
            sura_idx,
            aya_idx,
            ar,
            tr_bn or "",
            tr_ur or "",
            tr_en or "",
            tr_hi or "",
        ])

    for s_idx in range(1, 115):
        payload: dict = {
            "sura": sura_map[s_idx],
            "verses": verses_by_surah[s_idx],
        }
        if s_idx == 1 and bismillah_tafsir:
            payload["bismillah_tafsir"] = bismillah_tafsir
        write_json(surah_dir / f"{s_idx}.json", payload)

    mushaf_pages = {
        "layouts": {
            "15line": {"maxPage": max((int(k) for k in pages_15), default=611), "pages": pages_15},
            "16line": {"maxPage": max((int(k) for k in pages_16), default=548), "pages": pages_16},
            "madinah": {"maxPage": max((int(k) for k in pages_mad), default=604), "pages": pages_mad},
        },
        "concise": concise_ayat_locs,
    }
    write_json(data_dir / "mushaf_pages.json", mushaf_pages)
    write_json(data_dir / "search_index.json", search_index)
    conn.close()

    # Strict post-export integrity gate
    assert len(suras) == 114, f"Expected 114 suras, got {len(suras)}"
    assert len(paras) == 30, f"Expected 30 paras, got {len(paras)}"
    assert len(manzils) == 7, f"Expected 7 manzils, got {len(manzils)}"
    assert len(sajdahs) == 14 and all(s["ar"] and s["tr_bn"] and s["aya_no"] > 0 for s in sajdahs)
    assert len(online) == 14 and all(o["database_name"] != "ur_maarif.db" for o in online)
    assert len(about) == 41, f"Expected 41 about articles, got {len(about)}"
    assert len(roots) == 1662, f"Expected 1662 roots, got {len(roots)}"
    r170 = next(r for r in roots if r["id"] == 170)
    r1580 = next(r for r in roots if r["id"] == 1580)
    assert r170["occurrences"] == 382, f"Expected root 170 occ=382, got {r170['occurrences']}"
    assert r1580["occurrences"] == 215, f"Expected root 1580 occ=215, got {r1580['occurrences']}"
    total_verses = sum(len(v) for v in verses_by_surah.values())
    assert total_verses == 6236, f"Expected 6236 ayats, got {total_verses}"
    assert len(verses_by_surah[1]) == 7
    assert verses_by_surah[1][0]["tr_bn"].startswith("সব প্রশংসা"), "Surah Fatiha 1:1 alignment mismatch"
    assert all(v["trnl_hi"] for s in verses_by_surah.values() for v in s), "Missing Hindi transliteration"
    assert len(concise_ayat_locs) > 5000
    print(f"EXPORT_VERIFIED: db={db_path}, suras=114, ayats={total_verses}, concise={len(concise_ayat_locs)}, roots=1662 (170={r170['occurrences']}, 1580={r1580['occurrences']}), about={len(about)}, sajdahs=14, online={len(online)}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--db", type=Path, default=None)
    parser.add_argument("--root", type=Path, default=Path(__file__).resolve().parents[1])
    args = parser.parse_args()
    db_file = args.db or resolve_default_db()
    export_all(db_file, args.root)
