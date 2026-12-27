#!/usr/bin/env python3
"""Import the prompt library from a Google Docs JSON export into Pitcher presets.

Usage:
    python3 scripts/import_doc.py path/to/doc.json

The input is the JSON returned by the Google Docs API `documents.get` call
(with tabs). Each tab that holds a prompt becomes:

    src/presets/templates/<id>.md     the prompt body, with {{field}} placeholders
    src/presets/presets.generated.json  title, about text and input order per preset

Tabs are matched to preset ids through TAB_IDS below. Tabs that are empty or
not listed are skipped. Input lines are matched to field keys through
INPUT_KEYS; an input label the script does not know stops the import, so a
new field in the doc is never dropped silently.
"""

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TEMPLATES = ROOT / "src" / "presets" / "templates"
GENERATED = ROOT / "src" / "presets" / "presets.generated.json"

TAB_IDS = {
    "UX/UI Pitch | Audit": "ux-audit",
    "UX/UI Pitch | Website": "ux-redesign",
    "UX/UI Pitch | Audit and Recommendations": "ux-audit-recs",
    "360 Pitch": "pitch-360",
    "Social Media Pitch | Audit": "social-audit",
    "SEO Pitch | Audit (Semrush)": "seo-semrush",
    "SEO Pitch | Audit (No Semrush)": "seo-public",
}

INPUT_KEYS = {
    "Brand name": "brandName",
    "Website": "website",
    "Brand fonts": "brandFonts",
    "Competitors": "competitors",
    "Figma file": "figmaFile",
    "DO NOTs for this client": "doNots",
    "Pitch type": "pitchType",
    "Audience segments": "audienceSegments",
    "Brand guidelines and positioning document": "brandGuidelines",
    "Brand architecture or identity document": "brandArchitecture",
    "Final creatives": "finalCreatives",
    "Scope and commercials sheet": "scopeSheet",
    "Social handles": "socialHandles",
    "Goal and audience": "goalAudience",
    "Timeframe and data": "timeframeData",
    "Semrush data": "semrushData",
    "Market and locations": "marketLocations",
    "Priority categories or pages": "priorityCategories",
    "Analytics and tools access": "analyticsAccess",
}

# Input lines that are instructions, not fields: kept in the prompt as written.
LITERAL_INPUTS = ("Client pointers and additional information", "Attached files")

POINTERS_PLACEHOLDER = "[Paste the client pointers here, one per line]"


def paragraphs(content):
    """Yield (style, is_bullet, text) for every paragraph, tables flattened."""
    for el in content:
        if "paragraph" in el:
            p = el["paragraph"]
            style = p.get("paragraphStyle", {}).get("namedStyleType", "")
            text = "".join(
                e.get("textRun", {}).get("content", "") for e in p.get("elements", [])
            )
            yield style, "bullet" in p, text.rstrip("\n").replace("\u000b", "\n")
        elif "table" in el:
            for row in el["table"].get("tableRows", []):
                for cell in row.get("tableCells", []):
                    yield from paragraphs(cell.get("content", []))


def to_markdown(style, is_bullet, text):
    prefix = {"TITLE": "# ", "HEADING_1": "# ", "HEADING_2": "## ", "HEADING_3": "### "}.get(style, "")
    if is_bullet:
        prefix += "- "
    return prefix + text


def walk_tabs(tabs):
    for tab in tabs:
        yield tab
        yield from walk_tabs(tab.get("childTabs", []))


def section(lines, heading):
    """Lines under a '## heading' up to the next heading of level 1 or 2."""
    out, inside = [], False
    for line in lines:
        if re.match(r"^#{1,2} ", line):
            inside = line.strip("# ").strip() == heading
            continue
        if inside:
            out.append(line)
    return out


def import_tab(tab_id, title, lines):
    about = section(lines, "What it does")
    when = [l[2:] for l in section(lines, "When to use it") if l.startswith("- ")]
    gets = [l[2:] for l in section(lines, "What you get") if l.startswith("- ")]
    heading = next((l[2:].strip() for l in lines if l.startswith("# ")), title)

    start = next(i for i, l in enumerate(lines) if l.strip() == "## Task")
    body = [l for l in lines[start:] if l.strip() not in ("#", "")]

    inputs, in_inputs, out = [], False, []
    for line in body:
        if line.startswith("## "):
            in_inputs = line.strip() == "## Inputs"
            out.append("")
            out.append(line)
            continue
        if in_inputs and ":" in line:
            label, _, value = line.partition(":")
            label = label.strip()
            if label in LITERAL_INPUTS:
                out.append(line)
                continue
            if label not in INPUT_KEYS:
                sys.exit(f"{tab_id}: unknown input label {label!r}; add it to INPUT_KEYS")
            key = INPUT_KEYS[label]
            hint = re.sub(r"\s*-\s*optional\s*$", "", value.strip())
            hint = hint.strip().removeprefix("[").removesuffix("]")
            inputs.append({"key": key, "label": label, "hint": hint})
            out.append(f"{label}: {{{{{key}}}}}")
            continue
        out.append(line)

    text = "\n".join(out).strip() + "\n"
    if POINTERS_PLACEHOLDER not in text:
        sys.exit(f"{tab_id}: client pointers placeholder not found")
    text = text.replace(POINTERS_PLACEHOLDER, "{{clientPointers}}")
    text = text.replace("[Brand name]", "{{brandName}}")
    leftover = re.findall(r"\[[^\]\n]{3,}\]", text)
    if leftover:
        sys.exit(f"{tab_id}: placeholders left unmapped: {leftover}")

    (TEMPLATES / f"{tab_id}.md").write_text(text, encoding="utf-8")
    return {
        "id": tab_id,
        "docTab": title,
        "title": heading,
        "whatItDoes": " ".join(l.strip() for l in about if l.strip()),
        "whenToUse": when,
        "whatYouGet": gets,
        "inputs": inputs,
    }


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    data = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
    doc = data.get("content", data)
    TEMPLATES.mkdir(parents=True, exist_ok=True)

    presets = []
    for tab in walk_tabs(doc.get("tabs", [])):
        title = tab.get("tabProperties", {}).get("title", "")
        content = tab.get("documentTab", {}).get("body", {}).get("content", [])
        lines = [to_markdown(*p) for p in paragraphs(content)]
        if not any(l.strip() == "## Task" for l in lines):
            print(f"skip  {title!r}: no prompt in this tab")
            continue
        if title not in TAB_IDS:
            sys.exit(f"tab {title!r} has a prompt but no id; add it to TAB_IDS")
        presets.append(import_tab(TAB_IDS[title], title, lines))
        print(f"ok    {title!r} -> {TAB_IDS[title]}.md")

    GENERATED.write_text(json.dumps({"source": doc.get("title"), "presets": presets}, indent=2) + "\n", encoding="utf-8")
    print(f"wrote {GENERATED.relative_to(ROOT)} ({len(presets)} presets)")


if __name__ == "__main__":
    main()
