import json
import os
import re
from collections import defaultdict
import pymupdf

ROOT = "/Users/arbiter/Desktop/osym"
PDF_2026_2 = os.path.join(ROOT, "data/pdfs/2026_2")
PDF_PREV = os.path.join(ROOT, "data/pdfs/prev")
OUT_DIR = os.path.join(ROOT, "data/json")
os.makedirs(OUT_DIR, exist_ok=True)


def clean(s):
    if s is None:
        return ""
    return " ".join(str(s).replace("\xa0", " ").split()).strip()


def tr_upper(s):
    return (
        s.replace("i", "İ")
        .replace("ı", "I")
        .replace("ğ", "Ğ")
        .replace("ü", "Ü")
        .replace("ş", "Ş")
        .replace("ö", "Ö")
        .replace("ç", "Ç")
        .upper()
    )


def norm_key(s):
    s = tr_upper(clean(s))
    s = re.sub(r"\s+", " ", s)
    return s


def parse_float(s):
    s = clean(s).replace(",", ".")
    if not s or s in ("-", "--", "BOŞ"):
        return None
    try:
        return float(s)
    except ValueError:
        return None


def parse_int(s):
    s = clean(s)
    try:
        return int(s)
    except ValueError:
        return 0


def parse_tablo(pdf_path, level):
    doc = pymupdf.open(pdf_path)
    records = []
    for pno, page in enumerate(doc):
        tabs = page.find_tables()
        for tab in tabs.tables:
            for row in tab.extract():
                if not row or not row[0]:
                    continue
                kod = clean(row[0])
                if not re.match(r"^\d{9}$", kod):
                    continue
                if level == "ortaogretim":
                    # ['ÖSYM KODU', 'SBB KAYIT NO', 'KURUM ADI', 'İSTİHDAM ŞEKLİ', 'KADRO-ÜNVANI', 'İL', 'İLÇE', 'TEŞKİLAT', 'HİZMET SINIFI', 'DERECE', 'ADET', 'Nit1', ...]
                    rec = {
                        "level": level,
                        "kod": kod,
                        "sbb": clean(row[1]),
                        "kurum": clean(row[2]),
                        "istihdam": clean(row[3]),
                        "unvan": clean(row[4]),
                        "il": clean(row[5]),
                        "ilce": clean(row[6]),
                        "birim": "-",
                        "teskilat": clean(row[7]),
                        "sinif": clean(row[8]),
                        "derece": clean(row[9]),
                        "adet": parse_int(row[10]),
                        "nitelikler": [clean(c) for c in row[11:] if clean(c)],
                    }
                else:
                    # ['ÖSYM KODU', 'SBB KAYIT NO', 'KURUM ADI', 'İSTİHDAM ŞEKLİ', 'KADRO-ÜNVANI', 'İL', 'İLÇE', 'BİRİM ADI', 'TEŞKİLAT', 'HİZMET SINIFI', 'DERECE', 'ADET', 'Nit1', ...]
                    rec = {
                        "level": level,
                        "kod": kod,
                        "sbb": clean(row[1]),
                        "kurum": clean(row[2]),
                        "istihdam": clean(row[3]),
                        "unvan": clean(row[4]),
                        "il": clean(row[5]),
                        "ilce": clean(row[6]),
                        "birim": clean(row[7]) or "-",
                        "teskilat": clean(row[8]),
                        "sinif": clean(row[9]),
                        "derece": clean(row[10]),
                        "adet": parse_int(row[11]),
                        "nitelikler": [clean(c) for c in row[12:] if clean(c)],
                    }
                records.append(rec)
    return records


def parse_programs():
    programs = {"ortaogretim": [], "onlisans": [], "lisans": []}

    # Ortaogretim: Alan Kod, Alan Adı, Dal Kod, Dal Adı
    doc = pymupdf.open(os.path.join(PDF_2026_2, "program_ortaogretim.pdf"))
    seen = set()
    for page in doc:
        for tab in page.find_tables().tables:
            for row in tab.extract():
                if not row or not row[0]:
                    continue
                ak = clean(row[0])
                if not re.match(r"^\d{4}$", ak):
                    continue
                aa = clean(row[1])
                dk = clean(row[2])
                da = clean(row[3])
                key = f"{ak}:{dk}"
                if key not in seen:
                    seen.add(key)
                    programs["ortaogretim"].append({
                        "kod": key,
                        "alan_kod": ak,
                        "alan_ad": aa,
                        "dal_kod": dk,
                        "dal_ad": da,
                        "ad": f"{aa}" + (f" - {da}" if da and da != "DALI YOK" else ""),
                    })

    for lvl, fname in [("onlisans", "program_onlisans.pdf"), ("lisans", "program_lisans.pdf")]:
        doc = pymupdf.open(os.path.join(PDF_2026_2, fname))
        seen = set()
        for page in doc:
            for tab in page.find_tables().tables:
                for row in tab.extract():
                    if not row or not row[0]:
                        continue
                    kod = clean(row[0])
                    if not re.match(r"^\d{4}$", kod):
                        continue
                    ad = clean(row[1])
                    if kod not in seen:
                        seen.add(kod)
                        programs[lvl].append({"kod": kod, "ad": ad})
    return programs


def parse_nitelik():
    nitelik = {}

    # Ortaogretim
    doc = pymupdf.open(os.path.join(PDF_2026_2, "nitelik_ortaogretim.pdf"))
    last_code = None
    for page in doc:
        for tab in page.find_tables().tables:
            for row in tab.extract():
                if not row:
                    continue
                code = clean(row[0])
                desc = clean(row[1]) if len(row) > 1 else ""
                alan_kod = clean(row[2]) if len(row) > 2 else ""
                dal_no = clean(row[3]) if len(row) > 3 else ""
                alan_dal = clean(row[4]) if len(row) > 4 else ""
                if code == "NİTELİK KODU" or "ÖĞRENİM" in desc:
                    continue
                if re.match(r"^\d{4}$", code):
                    last_code = code
                    if code not in nitelik:
                        nitelik[code] = {
                            "kod": code,
                            "level": "ortaogretim",
                            "aciklama": desc,
                            "program_kodlari": [],
                            "alan_dallar": [],
                        }
                elif not code and last_code:
                    code = last_code
                else:
                    continue

                if alan_kod and re.match(r"^\d{4}$", alan_kod):
                    key = f"{alan_kod}:{dal_no}" if dal_no else f"{alan_kod}:*"
                    if key not in nitelik[code]["program_kodlari"]:
                        nitelik[code]["program_kodlari"].append(key)
                    if alan_dal:
                        nitelik[code]["alan_dallar"].append({
                            "alan_kod": alan_kod,
                            "dal_no": dal_no,
                            "ad": alan_dal,
                        })

    # Onlisans & Lisans
    for lvl, fname in [("onlisans", "nitelik_onlisans.pdf"), ("lisans", "nitelik_lisans.pdf")]:
        doc = pymupdf.open(os.path.join(PDF_2026_2, fname))
        last_code = None
        for page in doc:
            for tab in page.find_tables().tables:
                for row in tab.extract():
                    if not row:
                        continue
                    code = clean(row[0])
                    desc = clean(row[1]) if len(row) > 1 else ""
                    if "NİTELİK" in code or "Mezuniyet" in desc or "ÖĞRENİM" in desc:
                        continue
                    if re.match(r"^\d{4}$", code):
                        last_code = code
                        if code not in nitelik:
                            nitelik[code] = {
                                "kod": code,
                                "level": lvl,
                                "aciklama": desc,
                                "program_kodlari": [],
                            }
                    elif not code and last_code:
                        code = last_code
                    else:
                        continue

                    for c in row[2:]:
                        pk = clean(c)
                        if re.match(r"^\d{4}$", pk) and pk not in nitelik[code]["program_kodlari"]:
                            nitelik[code]["program_kodlari"].append(pk)
    return nitelik


def parse_ozel_kosullar():
    ozel = {}
    doc = pymupdf.open(os.path.join(PDF_2026_2, "ozel_kosullar.pdf"))
    for page in doc:
        for tab in page.find_tables().tables:
            for row in tab.extract():
                if not row or len(row) < 2:
                    continue
                kod = clean(row[0])
                ad = clean(row[1])
                if re.match(r"^\d{4}$", kod):
                    ozel[kod] = {"kod": kod, "ad": ad, "detay": ""}

    # Extract detailed 2.x sections from genel_bilgiler.pdf
    gdoc = pymupdf.open(os.path.join(PDF_2026_2, "genel_bilgiler.pdf"))
    pages_text = []
    for i in range(6, 14):
        txt = gdoc[i].get_text("text")
        # remove leading page number line
        lines = txt.splitlines()
        if lines and clean(lines[0]).isdigit():
            lines = lines[1:]
        pages_text.append("\n".join(lines))
    full_text = "\n".join(pages_text)
    # Trim at "3. DİĞER HUSUSLAR"
    if "3. DİĞER HUSUSLAR" in full_text:
        full_text = full_text.split("3. DİĞER HUSUSLAR")[0]

    # Split by headings like "2.1. APRON MEMURU (7321)" or "2.13. ... (7303) - ... (7304)" or "2.20. ...\n(7327)"
    heading_re = re.compile(r"(?m)^2\.(\d+)\.\s+(.+?)(?=\n2\.\d+\.|\Z)", re.S)
    for m in heading_re.finditer(full_text):
        block = m.group(0).strip()
        first_part = block.split("\n", 2)
        # Find codes in the heading (first ~2 lines)
        head_lines = []
        body_start_idx = 0
        lines = block.splitlines()
        body_start_idx = 1
        for idx, ln in enumerate(lines):
            # Heading continues while next line starts with "(" or is short uppercase ending in (dddd)
            if idx == 0:
                body_start_idx = 1
                if not re.search(r"\(\d{4}\)\s*$", ln):
                    continue
                if idx + 1 < len(lines) and re.search(r"\(\d{4}\)\s*$", lines[idx + 1]):
                    continue
                break
            elif idx <= 2 and (re.search(r"\(\d{4}\)", ln) or ln.strip().endswith("-")):
                body_start_idx = idx + 1
                if re.search(r"\(\d{4}\)\s*$", ln):
                    break
            else:
                body_start_idx = idx
                break
        head_text = " ".join(clean(x) for x in lines[:body_start_idx])
        raw_body = "\n".join(lines[body_start_idx:]).strip()
        # Clean up awkward narrow-column PDF line wraps (e.g. 2.4 c) / g)) while keeping paragraph/bullet breaks
        body_lines = [clean(x) for x in raw_body.splitlines()]
        paragraphs = []
        buf = []
        for bl in body_lines:
            if not bl:
                if buf:
                    paragraphs.append(" ".join(buf))
                    buf = []
            elif re.match(r"^([a-zçğıöşü]\)|[0-9]+\.)", bl):
                if buf:
                    paragraphs.append(" ".join(buf))
                    buf = []
                buf.append(bl)
            else:
                buf.append(bl)
        if buf:
            paragraphs.append(" ".join(buf))
        body_text = "\n\n".join(paragraphs)
        # normalize soft wraps inside paragraphs while keeping line breaks for a), b), c)
        codes = re.findall(r"\((\d{4})\)", head_text)
        # also check 6262 in 2.4 Destek Personeli
        if "7348" in codes and "6262" in block:
            codes.append("6262")
        for c in codes:
            if c not in ozel:
                ozel[c] = {"kod": c, "ad": head_text, "detay": body_text}
            else:
                ozel[c]["detay"] = body_text
                ozel[c]["baslik"] = head_text

    return ozel


def parse_prev_scores():
    terms = [
        ("2026/1", "2026_1"),
        ("2025/2", "2025_2"),
        ("2025/1", "2025_1"),
    ]
    levels = ["ortaogretim", "onlisans", "lisans"]
    all_rows = []
    for label, prefix in terms:
        for lvl in levels:
            path = os.path.join(PDF_PREV, f"{prefix}_{lvl}.pdf")
            if not os.path.exists(path):
                continue
            doc = pymupdf.open(path)
            for page in doc:
                for tab in page.find_tables().tables:
                    for row in tab.extract():
                        if not row or not row[0]:
                            continue
                        pk = clean(row[0])
                        if not re.match(r"^\d{9}$", pk):
                            continue
                        prog_ad = clean(row[1])
                        parts = [p.strip() for p in prog_ad.split("/")]
                        kurum = parts[0] if len(parts) > 0 else prog_ad
                        il = parts[1] if len(parts) > 1 else ""
                        teskilat = parts[-1] if len(parts) > 2 else ""
                        unvan = clean(row[2])
                        kont = parse_int(row[3])
                        yerl = parse_int(row[4])
                        bos = parse_int(row[5])
                        min_p = parse_float(row[6])
                        max_p = parse_float(row[7])
                        all_rows.append({
                            "term": label,
                            "level": lvl,
                            "kod": pk,
                            "program_ad": prog_ad,
                            "kurum": kurum,
                            "il": il,
                            "teskilat": teskilat,
                            "unvan": unvan,
                            "kontenjan": kont,
                            "yerlesen": yerl,
                            "bos": bos,
                            "min": min_p,
                            "max": max_p,
                        })
    return all_rows


def build_score_index(prev_rows):
    # Index by (level, kurum_norm, il_norm, unvan_norm)
    exact_idx = defaultdict(list)
    kurum_unvan_idx = defaultdict(list)
    unvan_idx = defaultdict(list)

    for r in prev_rows:
        lvl = r["level"]
        kn = norm_key(r["kurum"])
        iln = norm_key(r["il"])
        un = norm_key(r["unvan"])
        exact_idx[(lvl, kn, iln, un)].append(r)
        kurum_unvan_idx[(lvl, kn, un)].append(r)
        unvan_idx[(lvl, un)].append(r)

    return exact_idx, kurum_unvan_idx, unvan_idx


def summarize_matches(rows):
    # Group by term
    by_term = {}
    for term in ["2026/1", "2025/2", "2025/1"]:
        trows = [r for r in rows if r["term"] == term and r["min"] is not None]
        if not trows:
            # check if there were empty quota rows
            empty_rows = [r for r in rows if r["term"] == term]
            if empty_rows:
                by_term[term] = {
                    "count": len(empty_rows),
                    "kontenjan": sum(r["kontenjan"] for r in empty_rows),
                    "bos": sum(r["bos"] for r in empty_rows),
                    "min": None,
                    "max": None,
                    "entries": [
                        {
                            "il": r["il"],
                            "kurum": r["kurum"],
                            "kont": r["kontenjan"],
                            "bos": r["bos"],
                            "min": r["min"],
                            "max": r["max"],
                        }
                        for r in empty_rows[:5]
                    ],
                }
            continue
        mins = [r["min"] for r in trows]
        maxs = [r["max"] for r in trows if r["max"] is not None]
        by_term[term] = {
            "count": len(trows),
            "kontenjan": sum(r["kontenjan"] for r in trows),
            "bos": sum(r["bos"] for r in trows),
            "min": round(min(mins), 5),
            "max": round(max(maxs) if maxs else max(mins), 5),
            "entries": [
                {
                    "il": r["il"],
                    "kurum": r["kurum"],
                    "kont": r["kontenjan"],
                    "bos": r["bos"],
                    "min": r["min"],
                    "max": r["max"],
                }
                for r in sorted(trows, key=lambda x: x["min"])[:6]
            ],
        }
    return by_term


def main():
    print("Parsing programs...")
    programs = parse_programs()
    for k, v in programs.items():
        print(f"  programs[{k}]: {len(v)}")

    print("Parsing nitelik codes...")
    nitelik = parse_nitelik()
    print(f"  nitelik total: {len(nitelik)}")

    print("Parsing ozel kosullar...")
    ozel = parse_ozel_kosullar()
    print(f"  ozel total: {len(ozel)}")

    print("Parsing 2026/2 positions...")
    positions = []
    for lvl, fname in [
        ("ortaogretim", "tablo1_ortaogretim.pdf"),
        ("onlisans", "tablo2_onlisans.pdf"),
        ("lisans", "tablo3_lisans.pdf"),
    ]:
        rows = parse_tablo(os.path.join(PDF_2026_2, fname), lvl)
        print(f"  {lvl}: {len(rows)} positions, total adet={sum(r['adet'] for r in rows)}")
        positions.extend(rows)

    print("Parsing previous placement cutoff scores...")
    prev_rows = parse_prev_scores()
    print(f"  prev_rows total: {len(prev_rows)}")

    exact_idx, kurum_unvan_idx, unvan_idx = build_score_index(prev_rows)

    # Check missing nitelik/ozel codes
    all_codes = set()
    for p in positions:
        all_codes.update(p["nitelikler"])

    merged_codes = {}
    for code, info in nitelik.items():
        merged_codes[code] = {
            "kod": code,
            "tip": "ogrenim",
            "level": info["level"],
            "aciklama": info["aciklama"],
            "program_kodlari": info["program_kodlari"],
        }
    for code, info in ozel.items():
        merged_codes[code] = {
            "kod": code,
            "tip": "ozel",
            "aciklama": info["ad"],
            "detay": info.get("detay", ""),
            "baslik": info.get("baslik", ""),
        }

    missing = sorted(c for c in all_codes if c not in merged_codes)
    print(f"  unique codes in tablo1-3: {len(all_codes)}, missing descriptions: {missing}")

    # Attach historical cutoff summary to each position
    matched_exact = 0
    matched_ku = 0
    matched_u = 0
    for p in positions:
        lvl = p["level"]
        kn = norm_key(p["kurum"])
        iln = norm_key(p["il"])
        un = norm_key(p["unvan"])

        ex = exact_idx.get((lvl, kn, iln, un), [])
        ku = kurum_unvan_idx.get((lvl, kn, un), [])
        unv = unvan_idx.get((lvl, un), [])

        if ex:
            matched_exact += 1
        elif ku:
            matched_ku += 1
        elif unv:
            matched_u += 1

        # Build compact history object
        hist = {}
        if ex:
            hist["exact"] = summarize_matches(ex)
        if ku:
            hist["kurum_unvan"] = summarize_matches(ku)
        if unv:
            # Summarize national stats for this unvan per term
            u_summary = {}
            for term in ["2026/1", "2025/2", "2025/1"]:
                trows = [r for r in unv if r["term"] == term and r["min"] is not None]
                if trows:
                    mins = [r["min"] for r in trows]
                    u_summary[term] = {
                        "count": len(trows),
                        "min": round(min(mins), 5),
                        "max": round(max(mins), 5),
                    }
            if u_summary:
                hist["unvan_genel"] = u_summary
        p["gecmis"] = hist

    print(f"  matched exact(kurum+il+unvan): {matched_exact}, kurum+unvan: {matched_ku}, unvan_only: {matched_u}, total: {len(positions)}")

    dataset = {
        "meta": {
            "donem": "KPSS-2026/2",
            "tercih_baslangic": "17 Aralık 2026 14:45",
            "tercih_bitis": "24 Aralık 2026 23:59",
            "toplam_kadro_satir": len(positions),
            "toplam_kontenjan": sum(p["adet"] for p in positions),
        },
        "positions": positions,
        "codes": merged_codes,
        "programs": programs,
    }

    out_path = os.path.join(OUT_DIR, "kpss_2026_2.json")
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(dataset, f, ensure_ascii=False)
    print(f"Saved {out_path} ({os.path.getsize(out_path) / (1024*1024):.2f} MB)")

    # Also save prev_rows separately for detailed historical search
    prev_out = os.path.join(OUT_DIR, "prev_scores.json")
    with open(prev_out, "w", encoding="utf-8") as f:
        json.dump(prev_rows, f, ensure_ascii=False)
    print(f"Saved {prev_out} ({os.path.getsize(prev_out) / (1024*1024):.2f} MB)")


if __name__ == "__main__":
    main()
