import json
import os
import re
from collections import defaultdict
import pymupdf

ROOT = "/Users/arbiter/Desktop/osym"
PDF_2026_2 = os.path.join(ROOT, "data/pdfs/2026_2")
PDF_2026_3 = os.path.join(ROOT, "data/pdfs/2026_3")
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


def norm_key(s, strip_sb=False):
    s = tr_upper(clean(s))
    s = re.sub(r"\s+", " ", s)
    if strip_sb:
        s = re.sub(r"^T\.C\.\s*SAĞLIK\s+BAKANLIĞI\s+", "", s)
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


def parse_tablo_2026_2(pdf_path, level):
    doc = pymupdf.open(pdf_path)
    records = []
    for page in doc:
        for tab in page.find_tables().tables:
            for row in tab.extract():
                if not row or not row[0]:
                    continue
                kod = clean(row[0])
                if not re.match(r"^\d{9}$", kod):
                    continue
                if level == "ortaogretim":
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


def parse_tablo_2026_3(pdf_path, level):
    doc = pymupdf.open(pdf_path)
    records = []
    for page in doc:
        for tab in page.find_tables().tables:
            for row in tab.extract():
                if not row or not row[0]:
                    continue
                kod = clean(row[0])
                if not re.match(r"^\d{9}$", kod):
                    continue
                # Columns: ÖSYM KODU, SB KODU, KURUM ADI, POZİSYON ÜNVANI, İL ADI, TEŞKİLAT, POZİSYON SAYISI, Nit1..NitN, AÇIKLAMALAR
                aciklama = clean(row[-1])
                nits = [clean(c) for c in row[7:-1] if clean(c) and re.match(r"^\d{4}$", clean(c))]
                istihdam = "SÖZLEŞMELİ PERSONEL (663/45-A)" if "45/A" in aciklama else "SÖZLEŞMELİ PERSONEL (657/4-B • 663/45-A)"
                rec = {
                    "level": level,
                    "kod": kod,
                    "sbb": clean(row[1]),
                    "kurum": clean(row[2]),
                    "istihdam": istihdam,
                    "unvan": clean(row[3]),
                    "il": clean(row[4]),
                    "ilce": "-",
                    "birim": "-",
                    "teskilat": clean(row[5]),
                    "sinif": "",
                    "derece": "",
                    "adet": parse_int(row[6]),
                    "nitelikler": nits,
                }
                if aciklama:
                    rec["aciklama"] = aciklama
                records.append(rec)
    return records


def parse_programs():
    programs = {"ortaogretim": [], "onlisans": [], "lisans": []}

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


def parse_nitelik_2026_2():
    nitelik = {}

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
                        }
                elif not code and last_code:
                    code = last_code
                else:
                    continue

                if alan_kod and re.match(r"^\d{4}$", alan_kod):
                    key = f"{alan_kod}:{dal_no}" if dal_no else f"{alan_kod}:*"
                    if key not in nitelik[code]["program_kodlari"]:
                        nitelik[code]["program_kodlari"].append(key)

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


def parse_nitelik_2026_3():
    """Parse 2026_3/nitelikler.pdf (covers Ortaogretim, Onlisans, Lisans + 7332..7336)."""
    doc = pymupdf.open(os.path.join(PDF_2026_3, "nitelikler.pdf"))
    codes = {}
    for pno, page in enumerate(doc):
        for tab in page.find_tables().tables:
            rows = tab.extract()
            if not rows:
                continue
            header_txt = " ".join(clean(x) for r in rows[:2] for x in r)
            is_orta = "ALAN" in header_txt and "DAL" in header_txt
            is_onl = "ÖN LİSANS" in header_txt
            last_code = None
            for row in rows:
                if not row:
                    continue
                code = clean(row[0])
                desc = clean(row[1]) if len(row) > 1 else ""
                if not code and not desc:
                    continue
                if "NİTELİK" in code or "ORTAÖĞRETİM MEZUNLARI" in code or "ÖN LİSANS MEZUNLARI" in code or "ÖĞRENİM KOŞUL" in desc:
                    continue
                if re.match(r"^\d{4}$", code):
                    last_code = code
                    if code.startswith("7"):
                        tip = "ozel"
                        lvl = "lisans"
                    elif is_orta or code.startswith("2"):
                        tip = "ogrenim"
                        lvl = "ortaogretim"
                    elif is_onl or code.startswith("3"):
                        tip = "ogrenim"
                        lvl = "onlisans"
                    else:
                        tip = "ogrenim"
                        lvl = "lisans"
                    if code not in codes:
                        codes[code] = {
                            "kod": code,
                            "tip": tip,
                            "level": lvl,
                            "aciklama": desc,
                            "program_kodlari": [],
                        }
                elif not code and last_code:
                    code = last_code
                else:
                    continue

                if is_orta:
                    alan_kod = clean(row[2]) if len(row) > 2 else ""
                    dal_no = clean(row[3]) if len(row) > 3 else ""
                    if re.match(r"^\d{4}$", alan_kod):
                        key = f"{alan_kod}:{dal_no}" if dal_no else f"{alan_kod}:*"
                        if key not in codes[code]["program_kodlari"]:
                            codes[code]["program_kodlari"].append(key)
                else:
                    for c in row[2:]:
                        pk = clean(c)
                        if re.match(r"^\d{4}$", pk) and pk not in codes[code]["program_kodlari"]:
                            codes[code]["program_kodlari"].append(pk)
    return codes


def parse_ozel_kosullar_2026_2():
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

    gdoc = pymupdf.open(os.path.join(PDF_2026_2, "genel_bilgiler.pdf"))
    pages_text = []
    for i in range(6, 14):
        txt = gdoc[i].get_text("text")
        lines = txt.splitlines()
        if lines and clean(lines[0]).isdigit():
            lines = lines[1:]
        pages_text.append("\n".join(lines))
    full_text = "\n".join(pages_text)
    if "3. DİĞER HUSUSLAR" in full_text:
        full_text = full_text.split("3. DİĞER HUSUSLAR")[0]

    heading_re = re.compile(r"(?m)^2\.(\d+)\.\s+(.+?)(?=\n2\.\d+\.|\Z)", re.S)
    for m in heading_re.finditer(full_text):
        block = m.group(0).strip()
        lines = block.splitlines()
        body_start_idx = 1
        for idx, ln in enumerate(lines):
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
        codes = re.findall(r"\((\d{4})\)", head_text)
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
        ("2026/2", "2026_2"),
        ("2026/1", "2026_1"),
        ("2025/5", "2025_5"),
        ("2025/4", "2025_4"),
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


def build_score_index(prev_rows, term_filter, strip_sb=False):
    exact_idx = defaultdict(list)
    kurum_unvan_idx = defaultdict(list)
    il_unvan_idx = defaultdict(list)
    unvan_idx = defaultdict(list)

    for r in prev_rows:
        if r["term"] not in term_filter:
            continue
        lvl = r["level"]
        kn = norm_key(r["kurum"], strip_sb=strip_sb)
        iln = norm_key(r["il"])
        un = norm_key(r["unvan"])
        exact_idx[(lvl, kn, iln, un)].append(r)
        kurum_unvan_idx[(lvl, kn, un)].append(r)
        il_unvan_idx[(lvl, iln, un)].append(r)
        unvan_idx[(lvl, un)].append(r)

    return exact_idx, kurum_unvan_idx, il_unvan_idx, unvan_idx


def summarize_matches(rows, terms_order, max_entries=5):
    by_term = {}
    for term in terms_order:
        trows = [r for r in rows if r["term"] == term and r["min"] is not None]
        if not trows:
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
                        for r in empty_rows[:max_entries]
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
                for r in sorted(trows, key=lambda x: x["min"])[:max_entries]
            ],
        }
    return by_term


def attach_history(positions, prev_rows, terms_order, strip_sb=False, max_entries=5):
    exact_idx, kurum_unvan_idx, il_unvan_idx, unvan_idx = build_score_index(prev_rows, set(terms_order), strip_sb=strip_sb)
    m_exact = m_ku = m_ilu = m_u = 0
    for p in positions:
        lvl = p["level"]
        kn = norm_key(p["kurum"], strip_sb=strip_sb)
        iln = norm_key(p["il"])
        un = norm_key(p["unvan"])

        ex = exact_idx.get((lvl, kn, iln, un), [])
        ilu = il_unvan_idx.get((lvl, iln, un), [])
        if not ex and strip_sb and ilu:
            # Match e.g. "ADIYAMAN GÖLBAŞI İLÇE SAĞLIK MÜDÜRLÜĞÜ ..." against "ADIYAMAN GÖLBAŞI İLÇE SAĞLIK MÜDÜRLÜĞÜ"
            prefix = kn + " "
            ex = [r for r in ilu if norm_key(r["kurum"], strip_sb=True).startswith(prefix)]
        ku = kurum_unvan_idx.get((lvl, kn, un), [])
        unv = unvan_idx.get((lvl, un), [])

        if ex:
            m_exact += 1
        elif ku:
            m_ku += 1
        elif ilu:
            m_ilu += 1
        elif unv:
            m_u += 1

        hist = {}
        if ex:
            hist["exact"] = summarize_matches(ex, terms_order, max_entries=max_entries)
        if ku:
            hist["kurum_unvan"] = summarize_matches(ku, terms_order, max_entries=max_entries)
        if ilu:
            ilu_summary = {}
            for term in terms_order:
                trows = [r for r in ilu if r["term"] == term and r["min"] is not None]
                if trows:
                    mins = [r["min"] for r in trows]
                    maxs = [r["max"] for r in trows if r["max"] is not None]
                    ilu_summary[term] = {
                        "count": len(trows),
                        "kontenjan": sum(r["kontenjan"] for r in trows),
                        "min": round(min(mins), 5),
                        "max": round(max(maxs) if maxs else max(mins), 5),
                    }
            if ilu_summary:
                hist["il_unvan"] = ilu_summary
        if unv:
            u_summary = {}
            for term in terms_order:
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
    print(f"  matched exact: {m_exact}, kurum+unvan: {m_ku}, il+unvan: {m_ilu}, unvan_only: {m_u}, total: {len(positions)}")


def main():
    print("Parsing programs...")
    programs = parse_programs()
    for k, v in programs.items():
        print(f"  programs[{k}]: {len(v)}")

    print("Parsing 2026/2 nitelik & ozel kosullar...")
    nitelik_2 = parse_nitelik_2026_2()
    ozel_2 = parse_ozel_kosullar_2026_2()

    merged_codes_2 = {}
    for code, info in nitelik_2.items():
        merged_codes_2[code] = {
            "kod": code,
            "tip": "ogrenim",
            "level": info["level"],
            "aciklama": info["aciklama"],
            "program_kodlari": info["program_kodlari"],
        }
    for code, info in ozel_2.items():
        merged_codes_2[code] = {
            "kod": code,
            "tip": "ozel",
            "aciklama": info["ad"],
            "detay": info.get("detay", ""),
            "baslik": info.get("baslik", ""),
        }

    print("Parsing 2026/3 nitelikler...")
    codes_3_only = parse_nitelik_2026_3()
    merged_codes_3 = dict(merged_codes_2)
    merged_codes_3.update(codes_3_only)

    print("Parsing previous placement cutoff scores (all 6 terms)...")
    prev_rows = parse_prev_scores()
    print(f"  prev_rows total: {len(prev_rows)}")

    prev_out = os.path.join(OUT_DIR, "prev_scores.json")
    with open(prev_out, "w", encoding="utf-8") as f:
        json.dump(prev_rows, f, ensure_ascii=False)
    print(f"Saved {prev_out} ({os.path.getsize(prev_out) / (1024*1024):.2f} MB)")

    # Build KPSS-2026/2 dataset
    print("Parsing KPSS-2026/2 positions...")
    pos_2 = []
    for lvl, fname in [
        ("ortaogretim", "tablo1_ortaogretim.pdf"),
        ("onlisans", "tablo2_onlisans.pdf"),
        ("lisans", "tablo3_lisans.pdf"),
    ]:
        rows = parse_tablo_2026_2(os.path.join(PDF_2026_2, fname), lvl)
        print(f"  2026/2 {lvl}: {len(rows)} rows, adet={sum(r['adet'] for r in rows)}")
        pos_2.extend(rows)

    attach_history(pos_2, prev_rows, ["2026/1", "2025/2", "2025/1"], strip_sb=False, max_entries=5)
    missing_2 = sorted({c for p in pos_2 for c in p["nitelikler"]} - set(merged_codes_2))
    print(f"  2026/2 missing code descriptions: {missing_2}")

    ds_2 = {
        "meta": {
            "id": "2026_2",
            "donem": "KPSS-2026/2",
            "baslik": "Genel Merkezi Atama",
            "tercih_baslangic": "17 Aralık 2026 14:45",
            "tercih_bitis": "24 Aralık 2026 23:59",
            "gecmis_donemler": ["2026/1", "2025/2", "2025/1"],
            "toplam_kadro_satir": len(pos_2),
            "toplam_kontenjan": sum(p["adet"] for p in pos_2),
        },
        "positions": pos_2,
        "codes": merged_codes_2,
        "programs": programs,
    }
    out_2 = os.path.join(OUT_DIR, "kpss_2026_2.json")
    with open(out_2, "w", encoding="utf-8") as f:
        json.dump(ds_2, f, ensure_ascii=False)
    print(f"Saved {out_2} ({os.path.getsize(out_2) / (1024*1024):.2f} MB)")

    # Build KPSS-2026/3 dataset (Saglik Bakanligi)
    print("Parsing KPSS-2026/3 positions (Saglik Bakanligi)...")
    pos_3 = []
    for lvl, fname in [
        ("ortaogretim", "tablo1_ortaogretim.pdf"),
        ("onlisans", "tablo2_onlisans.pdf"),
        ("lisans", "tablo3_lisans.pdf"),
    ]:
        rows = parse_tablo_2026_3(os.path.join(PDF_2026_3, fname), lvl)
        print(f"  2026/3 {lvl}: {len(rows)} rows, adet={sum(r['adet'] for r in rows)}")
        pos_3.extend(rows)

    attach_history(pos_3, prev_rows, ["2025/5", "2025/4"], strip_sb=True, max_entries=3)
    used_3 = {c for p in pos_3 for c in p["nitelikler"]}
    missing_3 = sorted(used_3 - set(merged_codes_3))
    print(f"  2026/3 unique codes: {len(used_3)}, missing code descriptions: {missing_3}")

    ds_3 = {
        "meta": {
            "id": "2026_3",
            "donem": "KPSS-2026/3",
            "baslik": "Sağlık Bakanlığı Sözleşmeli Pozisyonları",
            "tercih_baslangic": "30 Aralık 2026",
            "tercih_bitis": "7 Ocak 2027 23:59",
            "gecmis_donemler": ["2025/5", "2025/4"],
            "toplam_kadro_satir": len(pos_3),
            "toplam_kontenjan": sum(p["adet"] for p in pos_3),
        },
        "positions": pos_3,
        "codes": merged_codes_3,
        "programs": programs,
    }
    out_3 = os.path.join(OUT_DIR, "kpss_2026_3.json")
    with open(out_3, "w", encoding="utf-8") as f:
        json.dump(ds_3, f, ensure_ascii=False)
    print(f"Saved {out_3} ({os.path.getsize(out_3) / (1024*1024):.2f} MB)")


if __name__ == "__main__":
    main()
