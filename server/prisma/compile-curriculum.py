"""Compile the reviewed workbook to a portable seed manifest. Requires openpyxl."""
import hashlib
import json
import re
import runpy
from collections import defaultdict
from pathlib import Path
from openpyxl import load_workbook

ROOT = Path(__file__).resolve().parent
source = ROOT / "data/2025 Syllabus.xlsx"
parser = runpy.run_path(str(ROOT / "preview-syllabus.py"))
_, _, rows, mechanical, _, skipped = parser["read_rows"]()
clean = parser["clean"]
key = parser["title_key"]
romans = "I II III IV V VI VII VIII IX X".split()
overrides = {15: "CSIR12", 20: "SWIR11", 27: "MEPC15", 47: "HSIR14", 58: "HSIR14"}
departments = dict(zip(parser["SHEETS"], "CL CE CSE EE ECE ICE MECH MME PROD ARCH".split()))
hosts = dict(zip("CL CE CS EE EC IC ME MT PR AR MA PH CH HS SW EN".split(),
                 "CL CE CSE EE ECE ICE MECH MME PROD ARCH MA PH CH HSS SW CL".split()))
warnings = []
index = defaultdict(set)
for r in rows:
    if r.sheet == "MECH" or r.category == "GIR":
        index[key(r.title)].add(r.code)
inferred = set()
for r in mechanical:
    options = index[key(r.title)]
    if r.number in overrides:
        r.code = overrides[r.number]
    elif len(options) == 1 and not re.search(r"branch specific|laboratory.*[ivx]|industrial lecture|project work|internship|comprehensive viva|elective", r.title, re.I):
        r.code = next(iter(options))
    else:
        warnings.append(f"{r.ref}: skipped uncoded slot: {r.title}")
        continue
    inferred.add((r.sheet,r.number))
    rows.append(r)

context = {}
wb = load_workbook(source, read_only=True, data_only=True)
for sheet in wb:
    semester = None
    alternate = False
    pre = None
    for n,cells in enumerate(sheet.values,1):
        fields = [clean(x) for x in cells]
        heading = next((x for x in fields if re.match(r"^semester\s+(?:[IVX]+|\d+)\b",x,re.I)),None)
        if heading:
            token = heading.split()[1].upper()
            semester = int(token) if token.isdigit() else romans.index(token)+1
            alternate = "exit" in heading.lower()
        # These four sheets omit the heading for the term table between III and V.
        if (sheet.title,n) in {("Chemical ",37),("cse",37),("ECE",37),("MECH",35)}:
            semester = 4
        for i,x in enumerate(fields):
            if x.lower().startswith("pre") and "credit" in " ".join(fields).lower():
                pre = i
                semester = None
                alternate = False
        prereq = fields[pre] if pre is not None else ""
        context[sheet.title,n] = (semester,alternate,None if prereq.upper() in ("", "NONE","NIL","-","NA") else prereq)
wb.close()
courses, entries = {}, {}
# Primary rows precede alternative paths. Prefer explicitly coded sources for canonical titles.
rows.sort(key=lambda r:(context[r.sheet,r.number][1], (r.sheet,r.number) in inferred))
for r in rows:
    if r.sheet=="cse" and r.number in (91,92,93):
        warnings.append(f"{r.ref}: quarantined misnumbered exit entry {r.code}: {r.title}")
        continue
    sem, alt, pre = context[r.sheet,r.number]
    dept = departments[r.sheet]
    title = re.sub(r"^(?:Programme Core|Laboratory)\s*[-–]?\s*[IVX\d]+\s*/\s*", "", r.title, flags=re.I)
    course = dict(code=r.code,title="Computer Architecture" if r.code=="CSPC51" else title,
                  credits=int(r.credits),host=hosts.get(r.code[:2],dept))
    if r.code in courses and course["credits"] != courses[r.code]["credits"]:
        raise ValueError(f"Unresolved credit conflict at {r.ref}")
    courses.setdefault(r.code,course)
    item = entries.setdefault((dept,r.code),dict(department=dept,code=r.code,category=r.category.replace("BS & AE","BS_AE"),
                                               recommendedSemester=sem, prerequisites=pre))
    if not item["prerequisites"] and pre:
        item["prerequisites"] = pre
    if not alt and item["recommendedSemester"] is None and sem:
        item["recommendedSemester"] = sem
for sheet, items in skipped.items():
    warnings.extend(f"{sheet.strip()}!{n}: skipped {title} ({reason})" for n,title,reason in items)
manifest=dict(sha256=hashlib.sha256(source.read_bytes()).hexdigest(),courses=list(courses.values()),entries=list(entries.values()),warnings=warnings)
(ROOT/"data/curriculum-2025.json").write_text(json.dumps(manifest,ensure_ascii=False,indent=1)+"\n",encoding="utf8")
print(len(courses),"courses;",len(entries),"programme entries;",len(warnings),"review messages")
