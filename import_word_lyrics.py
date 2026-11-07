#!/usr/bin/env python3
"""
匯入教會 Word / PDF 歌詞 ZIP，產生：
  lyrics-db/catalog.json      完整歌詞（只由 _worker.js 在伺服器端讀取，不對外公開）
  lyrics-db/index.json        歌名 / 別名 / 拼音索引（模糊搜尋用，不含歌詞）
  lyrics-db/pinyin-map.json   常用字 → 拼音對照（同音搜尋用）
  lyrics-db/import-report.json  匯入統計與無法讀取的檔案

ZIP 位置：專案根目錄 CLC*.zip，或 lyrics-db/source/*.zip（取檔名排序最後者，檔名含日期即為最新）。
"""
from pathlib import Path
from zipfile import ZipFile
from collections import defaultdict
import glob
import hashlib
import io
import json
import os
import re
import subprocess
import tempfile
import unicodedata
import xml.etree.ElementTree as ET

try:
    from pypinyin import lazy_pinyin, pinyin, Style
except ImportError:
    raise SystemExit("缺少 pypinyin：請執行 python -m pip install pypinyin")

NS = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
OUT_DIR = Path(os.environ.get("LYRICS_OUT", "lyrics-db"))

# 與 _worker.js 的 VARIANTS 必須一致：搜尋時把常見異體字視為同一個字。
VARIANTS = {
    "祢": "你", "袮": "你", "妳": "你",
    "祂": "他", "她": "他", "牠": "他",
    "臺": "台", "裏": "裡", "着": "著", "爲": "為",
}


def find_archive():
    env = os.environ.get("LYRICS_ZIP")
    if env:
        return Path(env)
    found = [Path(p) for p in glob.glob("CLC*.zip") + glob.glob("lyrics-db/source/*.zip")]
    return sorted(found, key=lambda p: p.name)[-1] if found else None


def apply_variants(s):
    return "".join(VARIANTS.get(c, c) for c in s)


def key(s):
    s = apply_variants(unicodedata.normalize("NFKC", str(s)).lower())
    return re.sub(
        r"[\s​﻿【】〖〗《》「」『』()（）\[\].,，。！？?！:：、·•\-–]",
        "", s
    )


def word(data):
    with ZipFile(io.BytesIO(data)) as f:
        root = ET.fromstring(f.read("word/document.xml"))
    body = root.find(NS + "body")
    if body is None:
        return ""
    lines = []
    for p in body.iter(NS + "p"):
        text = []
        for n in p.iter():
            if n.tag == NS + "t":
                text.append(n.text or "")
            elif n.tag == NS + "tab":
                text.append(" ")
            elif n.tag in (NS + "br", NS + "cr"):
                text.append("\n")
        lines.append("".join(text).strip())
    return "\n".join(lines).strip()


def old_word(data):
    with tempfile.TemporaryDirectory() as td:
        original = Path(td) / "input.doc"
        original.write_bytes(data)
        try:
            p = subprocess.run(
                [
                    "libreoffice",
                    "-env:UserInstallation=file://" + td + "/profile",
                    "--headless", "--convert-to", "docx",
                    "--outdir", td, str(original)
                ],
                capture_output=True,
                timeout=45
            )
            converted = Path(td) / "input.docx"
            if p.returncode == 0 and converted.is_file():
                return word(converted.read_bytes())
        except (FileNotFoundError, subprocess.TimeoutExpired):
            pass

        for args in [
            ["antiword", "-m", "UTF-8", str(original)],
            ["antiword", str(original)]
        ]:
            try:
                p = subprocess.run(args, capture_output=True, timeout=30)
                if p.returncode == 0 and len(p.stdout) > 30:
                    return p.stdout.decode("utf8", "replace")
            except (FileNotFoundError, subprocess.TimeoutExpired):
                pass
    return ""


def pdf(data):
    import fitz
    with fitz.open(stream=data, filetype="pdf") as f:
        return "\n\n".join(p.get_text("text", sort=True) for p in f)


def clean(s):
    s = s.replace("\r\n", "\n").replace("\r", "\n")
    s = s.replace("\v", "\n").replace("\xa0", " ")
    lines = []

    for t in s.split("\n"):
        if (
            len(t.strip()) >= 30 and
            sum(c.isalnum() for c in t) < 0.17 * len(t.strip())
        ):
            continue

        m = re.match(
            r"^\s*[（(]\s*(C|B|V\s*[1-9]?)\s*[)）]\s*(.*)$",
            t, re.I
        )

        if m:
            label = m.group(1).upper().replace(" ", "")
            heading = (
                "Chorus" if label == "C"
                else "Bridge" if label == "B"
                else "Verse" + (" " + label[1:] if len(label) > 1 else "")
            )
            if lines and lines[-1].strip():
                lines.append("")
            lines.append(heading)
            if m.group(2).strip():
                lines.append(m.group(2).strip())
        else:
            lines.append(t.rstrip())

    return re.sub(r"\n{4,}", "\n\n\n", "\n".join(lines)).strip()


def title_from_file(name):
    """去掉副檔名、(1) 重複標記、A3/A4 等尺寸尾碼與開頭編號。"""
    name = Path(name).name.strip()
    is_copy = False
    # 副檔名與 (1) 可能交錯出現（如「歌名.doc_(1).docx」），反覆處理到不再變化。
    for _ in range(8):
        before = name
        name = re.sub(
            r"(?i)(?:\.(?:docx_|docx|doc_|doc|pdf|ai)|\s+docx)\s*$", "", name
        ).strip()
        m = re.search(r"\s*[（(]\s*\d+\s*[)）]\s*$", name)
        if m:
            is_copy = True
            name = name[:m.start()].strip()
        if name == before:
            break

    name = re.sub(r"\s*[-（(]\s*A[234]\s*[)）]?\s*$", "", name, flags=re.I)
    name = re.sub(
        r"^\s*(?:\d{1,4}[.)．、\-_ ]+|No[. ]*\d+[-_. ]+)", "", name, flags=re.I
    )
    name = re.sub(r"^【(.*?)】$", r"\1", name).strip()
    return name, is_copy


def title_aliases(title):
    """從歌名自動產生別名：「歌名-專輯」取前後段、括號內外、斜線分段。"""
    out = []
    for part in re.split(r"\s*[-－–—]\s*", title):
        out.append(part)
    inner = re.findall(r"[（(]([^)）]+)[)）]", title)
    out.extend(inner)
    out.append(re.sub(r"\s*[（(][^)）]*[)）]\s*", "", title))
    for part in list(out):
        out.extend(re.split(r"\s*[/／]\s*", part))
    return out


def unique_aliases(title, candidates):
    seen = {key(title)}
    result = []
    for c in candidates:
        c = str(c).strip()
        k = key(c)
        if len(k) >= 2 and k not in seen:
            seen.add(k)
            result.append(c)
    return result


def py_string(name):
    """歌名 → 無聲調拼音（以空白分隔；非中文詞保留原樣小寫）。"""
    s = apply_variants(unicodedata.normalize("NFKC", name).lower())
    s = re.sub(r"[^\w\s]|_", " ", s)
    parts = lazy_pinyin(s, style=Style.NORMAL, errors=lambda x: [x])
    tokens = []
    for p in parts:
        tokens.extend(p.split())
    return " ".join(tokens)


def build_pinyin_map():
    """常用字（Big5 繁體 + GB2312 簡體）→ 無聲調拼音，破音字以逗號分隔。"""
    result = {}
    for cp in range(0x4E00, 0xA000):
        ch = chr(cp)
        try:
            ch.encode("big5")
        except UnicodeEncodeError:
            try:
                ch.encode("gb2312")
            except UnicodeEncodeError:
                continue
        readings = pinyin(ch, style=Style.NORMAL, heteronym=True, errors="ignore")
        values = []
        for r in (readings[0] if readings else []):
            if r and r not in values:
                values.append(r)
        if values:
            result[ch] = ",".join(values)
    # 異體字沿用標準字的拼音（例如「祢」讀成「你」）。
    for variant, target in VARIANTS.items():
        if target in result:
            result[variant] = result[target]
    return result


def main():
    archive = find_archive()
    if not archive or not archive.exists():
        raise SystemExit("找不到歌詞 ZIP：請把 CLC*.zip 放在專案根目錄或 lyrics-db/source/")
    print("使用 ZIP：", archive)

    records = []
    unreadable = []

    with ZipFile(archive) as z:
        for item in z.infolist():
            filename = item.filename
            if (
                item.is_dir() or
                filename.startswith("__MACOSX/") or
                Path(filename).name.startswith(("~$", "._"))
            ):
                continue

            ext = Path(filename).suffix.lower()
            if ext not in (".docx", ".docx_", ".doc", ".pdf", ".ai"):
                continue

            try:
                if item.file_size > 15_000_000:
                    raise ValueError("Too large")

                raw = z.read(item)
                text = (
                    word(raw) if ext in (".docx", ".docx_")
                    else old_word(raw) if ext == ".doc"
                    else pdf(raw)
                )
                text = clean(text)

                title, copy = title_from_file(filename)
                if not key(title):
                    raise ValueError("Invalid title")

                # 檔案第一行常是【歌名】：當作別名，並從歌詞本文移除（避免印出重複標題）。
                lines = text.splitlines()
                extra = None
                if lines:
                    embedded = re.match(r"^[【《〈<\[](.*?)[】》〉>\]]\s*$", lines[0].strip())
                    if embedded:
                        extra = embedded.group(1).strip()
                        text = "\n".join(lines[1:]).strip()

                if (
                    len(text) < 25 or
                    len([x for x in text.splitlines() if len(x.strip()) >= 3]) < 2
                ):
                    raise ValueError("No extractable lyrics")

                candidates = ([extra] if extra else []) + title_aliases(title)
                aliases = unique_aliases(title, candidates)

                rid = hashlib.sha256(
                    unicodedata.normalize("NFKC", filename).encode()
                ).hexdigest()[:24]

                score = {
                    ".docx": 100, ".docx_": 93, ".doc": 80, ".pdf": 65, ".ai": 55
                }[ext] + (0 if not copy else -25)

                records.append(dict(
                    id=rid,
                    title=title,
                    lyrics=text,
                    aliases=aliases,
                    category=Path(filename).parent.name,
                    source_filename=Path(filename).name,
                    source_path=filename,
                    source_format=ext,
                    schema_version=1,
                    active=True,
                    preferred=False,
                    import_priority=score,
                    rights_status="review_required"
                ))
            except Exception as e:
                unreadable.append([filename, str(e)])

    groups = defaultdict(list)
    for record in records:
        groups[key(record["title"])].append(record)

    for group in groups.values():
        group.sort(key=lambda x: (-x["import_priority"], x["source_path"]))
        group[0]["preferred"] = True

    songs = sorted(
        records,
        key=lambda x: (key(x["title"]), -x["import_priority"], x["id"])
    )
    version = hashlib.sha256(
        json.dumps(songs, ensure_ascii=False, sort_keys=True).encode()
    ).hexdigest()[:16]

    # 搜尋索引：每個歌名只放「首選版本」，別名合併同名重複檔案的別名。
    index_songs = []
    for group in sorted(groups.values(), key=lambda g: key(g[0]["title"])):
        head = group[0]
        names = [head["title"]]
        seen = {key(head["title"])}
        for member in group:
            for a in member["aliases"]:
                if key(a) not in seen:
                    seen.add(key(a))
                    names.append(a)
        index_songs.append({
            "i": head["id"],
            "n": names,
            "c": head["category"],
            "p": [py_string(n) for n in names],
        })

    OUT_DIR.mkdir(exist_ok=True, parents=True)
    dump = lambda obj: json.dumps(obj, ensure_ascii=False, separators=(",", ":")) + "\n"

    (OUT_DIR / "catalog.json").write_text(
        dump({"schema_version": 1, "catalog_version": version, "songs": songs}),
        encoding="utf-8"
    )
    (OUT_DIR / "index.json").write_text(
        dump({"schema_version": 1, "version": version, "songs": index_songs}),
        encoding="utf-8"
    )
    (OUT_DIR / "pinyin-map.json").write_text(
        dump({"schema_version": 1, "map": build_pinyin_map()}),
        encoding="utf-8"
    )
    (OUT_DIR / "import-report.json").write_text(
        json.dumps({
            "archive": archive.name,
            "imported_files": len(records),
            "distinct_titles": len(groups),
            "unreadable": [{"file": n, "reason": e} for n, e in unreadable],
        }, ensure_ascii=False, indent=1) + "\n",
        encoding="utf-8"
    )

    print("匯入", len(records), "份；不同歌名", len(groups), "首；無法讀取", len(unreadable), "份")
    for name, error in unreadable:
        print("未匯入", name, error)


if __name__ == "__main__":
    main()
