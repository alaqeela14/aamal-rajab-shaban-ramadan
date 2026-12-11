#!/usr/bin/env python3
"""Fetch the official Hijri date displayed on alshirazi.org and save it locally."""
import json
import re
import urllib.request
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path

SOURCE_URL = "https://alshirazi.org/?langs=AR"
OUTPUT = Path("hijri-date.json")
DIGITS = str.maketrans("٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹", "01234567890123456789")

MONTHS = {
    "محرم": 1,
    "صفر": 2,
    "ربيع الأول": 3, "ربيع الاول": 3,
    "ربيع الثاني": 4, "ربيع الآخر": 4, "ربيع الاخر": 4,
    "جمادى الأولى": 5, "جمادى الاولى": 5,
    "جمادى الثانية": 6, "جمادى الآخرة": 6, "جمادى الاخرة": 6,
    "رجب": 7,
    "شعبان": 8,
    "رمضان": 9,
    "شوال": 10,
    "ذو القعدة": 11,
    "ذو الحجة": 12,
}

class DateSpanParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.span_depth = 0
        self.current = []
        self.values = []

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag.lower() == "span":
            classes = (attrs.get("class") or "").split()
            if self.span_depth == 0 and "date-part-cente" in classes:
                self.span_depth = 1
                self.current = []
            elif self.span_depth:
                self.span_depth += 1

    def handle_endtag(self, tag):
        if tag.lower() == "span" and self.span_depth:
            self.span_depth -= 1
            if self.span_depth == 0:
                value = " ".join(" ".join(self.current).split())
                if value:
                    self.values.append(value)
                self.current = []

    def handle_data(self, data):
        if self.span_depth:
            self.current.append(data)

def parse_date(text):
    text = text.translate(DIGITS)
    match = re.search(r"(\\d{1,2})\\s+(.+?)\\s+(\\d{4})", text)
    if not match:
        return None
    day = int(match.group(1))
    month_text = match.group(2).strip()
    year = int(match.group(3))
    month = next((number for name, number in MONTHS.items() if name in month_text), None)
    if month is None or not (1 <= day <= 30) or year < 1:
        return None
    return {
        "day": day,
        "month": month,
        "year": year,
        "monthName": month_text,
        "displayText": text,
        "source": SOURCE_URL,
        "fetchedAt": datetime.now(timezone.utc).isoformat(),
    }

def main():
    request = urllib.request.Request(
        SOURCE_URL,
        headers={"User-Agent": "AamalAshhurDateFetcher/1.0 (GitHub Actions; respectful periodic fetch)"},
    )
    with urllib.request.urlopen(request, timeout=25) as response:
        if response.status != 200:
            raise RuntimeError(f"Official site returned HTTP {response.status}")
        html = response.read().decode("utf-8", errors="replace")

    parser = DateSpanParser()
    parser.feed(html)
    parsed = next((item for value in parser.values if (item := parse_date(value))), None)
    if not parsed:
        raise RuntimeError("Could not find a valid date in span.date-part-cente; preserving the previous date file.")

    OUTPUT.write_text(json.dumps(parsed, ensure_ascii=False, indent=2) + "\\n", encoding="utf-8")
    print(f"Official Hijri date saved: {parsed['displayText']}")

if __name__ == "__main__":
    main()
