"""Read the 2025 workbook with openpyxl and print a Markdown review. No database connection."""
from collections import Counter, defaultdict
from dataclasses import dataclass
from pathlib import Path
import re
import unicodedata

from openpyxl import load_workbook


ROOT = Path(__file__).resolve().parent
SHEETS = ["Chemical ", "civil", "cse", "EE", "ECE", "ICE", "MECH", "MME", "PROD", "ARCH"]
CODE = re.compile(r"[A-Z]{2,6}\d{2,4}(?:-[A-Z])?")
HOSTS = {"HS": "Humanities and Social Sciences", "MA": "Mathematics", "PH": "Physics",
         "CH": "Chemistry", "CS": "Computer Science and Engineering", "CE": "Civil Engineering",
         "EE": "Electrical and Electronics Engineering", "ME": "Mechanical Engineering",
         "PR": "Production Engineering", "CL": "Chemical Engineering", "EC": "Electronics and Communication Engineering",
         "IC": "Instrumentation and Control Engineering", "MT": "Metallurgical and Materials Engineering",
         "EN": "Confirm unit responsible for energy/environment courses", "SW": "Confirm service-programme coordinator"}


def clean(value):
    return " ".join(str(value).split()) if value is not None else ""


def title_key(title):
    return clean(unicodedata.normalize("NFKC", title)).casefold()


@dataclass
class Row:
    sheet: str
    number: int
    code: str
    title: str
    credits: str
    category: str

    @property
    def ref(self):
        return f"{self.sheet.strip()}!{self.number}"


def section_category(text, previous):
    for pattern, category in [("open elective", "OE"), ("online courses", "OC"),
                              ("program(?:me)? elective", "PE"), ("programme core", "PC"),
                              ("minor", "MI"), ("honou?rs", "HO")]:
        if re.search(pattern, text, re.I):
            return category
    return previous


def read_rows():
    wb = load_workbook(ROOT / "data/2025 Syllabus.xlsx", read_only=True, data_only=True)
    assert wb.sheetnames == SHEETS, "Workbook layout changed; review sheets before using preview"
    raw, nonempty, coded, mech, notes = {}, {}, [], [], []
    skipped = defaultdict(list)
    for ws in wb:
        sheet = ws.title
        raw[sheet] = ws.max_row
        nonempty[sheet] = 0
        title_col = credit_col = category_col = None
        section = "Unspecified"
        for n, cells in enumerate(ws.values, 1):
            v = [clean(x) for x in cells]
            if not any(v):
                continue
            nonempty[sheet] += 1
            lower = [x.lower() for x in v]
            if any(x in lower for x in ("credits", "c")) and any(x in lower for x in ("course", "course title", "course name", "name of elective")):
                title_col = next(i for i,x in enumerate(lower) if x in ("course", "course title", "course name", "name of elective"))
                credit_col = lower.index("credits") if "credits" in lower else lower.index("c")
                category_col = lower.index("category") if "category" in lower else None
                continue
            if v[0] and (not any(v[1:]) or v[0].lower().startswith("semester")):
                section = section_category(v[0], section)
                continue
            if title_col is None:
                continue
            title = v[title_col]
            if title.lower().startswith("total") or v[0].lower().startswith("total"):
                continue
            if not v[credit_col]:
                if title and not any(x for i,x in enumerate(v) if i != title_col) and coded and coded[-1].sheet == sheet and coded[-1].number == n-1:
                    coded[-1].title += " " + title
                    notes.append(f"{sheet.strip()}!{n}: title continuation on preceding row")
                elif title and (v[0].isdigit() or v[title_col-1]):
                    skipped[sheet].append((n,title,"missing credits"))
                continue
            raw_code = v[title_col-1] if not (sheet=="MECH" and title_col==1) else ""
            code = re.sub(r"\s+", "", raw_code.upper()).rstrip("#*")
            category = v[category_col] if category_col is not None else section
            row = Row(sheet,n,code,title,v[credit_col],category or "Unspecified")
            if not title and not raw_code and not v[0]:
                continue  # Unlabelled section total in the credits column.
            if not title or not re.fullmatch(r"\d+(?:\.\d+)?", row.credits):
                skipped[sheet].append((n,title or raw_code,"missing title or nonnumeric credit")); continue
            if CODE.fullmatch(code):
                coded.append(row)
                if raw_code != code:
                    notes.append(f"{row.ref}: {raw_code} → {code}")
            elif sheet=="MECH" and title_col==1:
                mech.append(row)
            else:
                skipped[sheet].append((n,title,f"no single concrete code ({raw_code or 'blank'})"))
    wb.close()
    return raw, nonempty, coded, mech, notes, skipped


def main():
    raw, nonempty, coded, mech, notes, skipped = read_rows()
    index = defaultdict(lambda: defaultdict(list))
    for r in coded:
        if r.sheet=="MECH" or r.category.upper()=="GIR":
            index[title_key(r.title)][r.code].append(r.ref)
    resolutions = []
    for r in mech:
        candidates = index.get(title_key(r.title), {})
        if re.sub(r"\s+", "", r.title.upper()) == "NSS/NCC/NSO":
            status = "uncoded activity choice"
            skipped[r.sheet].append((r.number,r.title,status))
        elif len(candidates)==1:
            r.code = next(iter(candidates))
            coded.append(r)
            status = "exact"
        else:
            status = "ambiguous" if candidates else "unresolved"
            skipped[r.sheet].append((r.number,r.title,status))
        evidence = "; ".join(f"{k} ({', '.join(refs)})" for k,refs in sorted(candidates.items()))
        resolutions.append((status,f"{r.ref}: {r.title} — {status} {evidence}".rstrip()))

    groups = defaultdict(list)
    for r in coded:
        groups[r.code].append(r)
    shared = {k:v for k,v in groups.items() if len({r.sheet for r in v})>1}
    print("# 2025 curriculum — read-only preview\n")
    print("Raw includes header, total and formatted blank rows. Verified here means a concrete code, title and numeric credits (including zero), or a unique exact MECH title match; it does not signify academic approval. Category counts are distinct codes per category and may overlap. Workbook department tabs show curriculum participation, not ownership.\n")
    print("| Sheet | Raw | Nonblank | Accepted occurrences | Unique codes | Skipped candidates | Category counts |\n|---|---:|---:|---:|---:|---:|---|")
    for sheet in SHEETS:
        rows=[r for r in coded if r.sheet==sheet]
        cats=Counter(cat for cat,code in {(r.category,r.code) for r in rows})
        print(f"| `{sheet}` | {raw[sheet]} | {nonempty[sheet]} | {len(rows)} | {len({r.code for r in rows})} | {len(skipped[sheet])} | "+", ".join(f"{k}: {v}" for k,v in sorted(cats.items()))+" |")
    print(f"\nDistinct codes across workbook: **{len(groups)}**. Shared across sheets: **{len(shared)}**.")
    print("\n## Shared codes and ownership proposals\n")
    for code,rows in sorted(shared.items()):
        variants=defaultdict(list)
        for r in rows:
            variants[r.title,r.credits].append(r.ref)
        print(f"- **{code}** — proposed host: {HOSTS.get(code[:2],'Confirm host')} (prefix inference). "+"; ".join(f"{t} [{c} credits]: {', '.join(refs)}" for (t,c),refs in variants.items()))
    print("\nThe workbook supplies curriculum participation rather than an explicit owning-department field. Proposed hosts above require approval; do not create a new department automatically.")
    print("\nCross-sheet credit disagreements:", sum(len({float(r.credits) for r in rows}) > 1 and
          any(a.sheet != b.sheet and float(a.credits) != float(b.credits) for a in rows for b in rows)
          for rows in shared.values()))
    print("\n## Credit conflicts (includes repeated codes within one sheet)\n")
    for code,rows in sorted(groups.items()):
        if len({float(r.credits) for r in rows})>1:
            print(f"- {code}: "+", ".join(f"{r.ref} = {r.credits}" for r in rows))
    print("\n## MECH semester rows\n")
    print(dict(Counter(k for k,_ in resolutions)))
    for _,line in resolutions: print("-",line)
    print("\n## Skipped placeholders and other rows requiring review\n")
    for sheet in SHEETS:
        for n,title,reason in skipped[sheet]:print(f"- {sheet.strip()}!{n}: {title} — {reason}")
    print("\n## Demo codes compared with seed.ts\n")
    seed=(ROOT/"seed.ts").read_text(encoding="utf8")
    for code in ["CS301","CS302","CS303","EC301","ME301"]:
        match=re.search(r"create:\s*\{\s*code: '"+code+r"',\s*title: '([^']+)',\s*credits: (\d+),\s*departmentId: (\w+)",seed)
        if not match: raise ValueError("Seed layout changed: "+code)
        print(f"- {code}: {', '.join(match.groups())} — "+("; ".join(f"{r.ref}: {r.title}, {r.credits} credits" for r in groups[code]) or "no workbook code collision"))
    print("\n## Normalizations and title continuations\n")
    for note in notes: print("-",note)


if __name__ == "__main__":
    main()
