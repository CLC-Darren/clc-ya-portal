
from pathlib import Path
from zipfile import ZipFile
from collections import defaultdict
import io
import json
import re
import hashlib
import unicodedata
import xml.etree.ElementTree as ET
import subprocess
import tempfile
import datetime

ARCHIVE = Path("CLC 歌詞 20261107.zip")
OUTPUT = Path("lyrics-db/catalog.json")
NS = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"

def key(s):
    s = unicodedata.normalize("NFKC", str(s)).lower()
    return re.sub(
        r"[\s\u200b\ufeff【】〖〗《》「」『』()（）\[\].,，。！？?！:：、·•\-–]",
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
                p = subprocess.run(
                    args, capture_output=True, timeout=30
                )
                if p.returncode == 0 and len(p.stdout) > 30:
                    return p.stdout.decode("utf8", "replace")
            except (FileNotFoundError, subprocess.TimeoutExpired):
                pass
    return ""

def pdf(data):
    import fitz
    with fitz.open(stream=data, filetype="pdf") as f:
        return "\n\n".join(
            p.get_text("text", sort=True) for p in f
        )

def clean(s):
    s = s.replace("\r\n", "\n").replace("\r", "\n")
    s = s.replace("\v", "\n").replace("\xa0", " ")
    lines = []

    for t in s.split("\n"):
        if (
            len(t.strip()) >= 30 and
            sum(c.isalnum() for c in t) <
            0.17 * len(t.strip())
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
                else "Verse" + (
                    " " + label[1:] if len(label) > 1 else ""
                )
            )
            if lines and lines[-1].strip():
                lines.append("")
            lines.append(heading)
            if m.group(2).strip():
                lines.append(m.group(2).strip())
        else:
            lines.append(t.rstrip())

    return re.sub(
        r"\n{4,}", "\n\n\n", "\n".join(lines)
    ).strip()

def title_from_file(name):
    name = Path(name).name.strip()
    for i in range(4):
        nxt = re.sub(
            r"(?i)(?:\.(?:docx_|docx|doc_|doc|pdf|ai)|\s+docx)\s*$",
            "", name
        ).strip()
        if nxt == name:
            break
        name = nxt

    is_copy = bool(re.search(r"\(\s*\d+\s*\)$", name))
    name = re.sub(r"\s*[（(]\s*\d+\s*[)）]\s*$", "", name)
    name = re.sub(
        r"\s*[-（(]\s*A[234]\s*[)）]?\s*$",
        "", name, flags=re.I
    )
    name = re.sub(
        r"^\s*(?:\d{1,4}[.)．、\-_ ]+|No[. ]*\d+[-_. ]+)",
        "", name, flags=re.I
    )
    name = re.sub(r"^【(.*?)】$", r"\1", name).strip()
    return name, is_copy

if not ARCHIVE.exists():
    raise SystemExit(f"Please upload {ARCHIVE}")

records = []
unreadable = []

with ZipFile(ARCHIVE) as z:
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

            if (
                len(text) < 25 or
                len([
                    x for x in text.splitlines()
                    if len(x.strip()) >= 3
                ]) < 2
            ):
                raise ValueError("No extractable lyrics")

            title, copy = title_from_file(filename)
            if not key(title):
                raise ValueError("Invalid title")

            embedded = re.match(
                r"^[【《〈<\[](.*?)[】》〉>\]]\s*$",
                text.splitlines()[0].strip()
            )
            extra = (
                embedded.group(1).strip()
                if embedded else None
            )
            aliases = (
                [] if not extra or key(extra) == key(title)
                else [extra]
            )

            id = hashlib.sha256(
                unicodedata.normalize(
                    "NFKC", filename
                ).encode()
            ).hexdigest()[:24]

            score = {
                ".docx": 100,
                ".docx_": 93,
                ".doc": 80,
                ".pdf": 65,
                ".ai": 55
            }[ext] + (0 if not copy else -25)

            records.append(dict(
                id=id,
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
    group.sort(
        key=lambda x: (
            -x["import_priority"], x["source_path"]
        )
    )
    group[0]["preferred"] = True

OUTPUT.parent.mkdir(exist_ok=True, parents=True)

catalog = {
    "schema_version": 1,
    "catalog_version": datetime.datetime.now(
        datetime.timezone.utc
    ).isoformat(),
    "songs": sorted(
        records,
        key=lambda x: (
            key(x["title"]),
            -x["import_priority"],
            x["id"]
        )
    )
}

OUTPUT.write_text(
    json.dumps(
        catalog,
        ensure_ascii=False,
        separators=(",", ":")
    ) + "\n",
    encoding="utf-8"
)

print(
    "匯入", len(records), "份；不同歌名",
    len(groups), "首；無法讀取",
    len(unreadable), "份"
)

for name, error in unreadable:
    print("未匯入", name, error)
