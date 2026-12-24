"""Laskee compare.js:n FINNISH_NORMS-luvut OpenPowerliftingin avoimesta datasta (public domain).

Käyttö:
  git clone --depth 1 https://gitlab.com/openpowerlifting/opl-data.git
  python3 tools/suomalaiset-kisanostajat.py opl-data

Mukana ovat Suomessa vuodesta 2012 alkaen käydyt kisat (SVNL, WPC, GPA), ilman varusteita tehdyt hyväksytyt
penkkitulokset ja suomalaiset nostajat, sekä pelkkä penkki että voimanosto. Jokaiselta nostajalta lasketaan
yksi tulos ikäryhmää kohti: paras omaan painoon nähden. Hylätyt suoritukset ja vammaispenkki ovat poissa.

Painava nostaa enemmän kiloja mutta vähemmän omaan painoonsa nähden. Siksi rajat ovat muotoa
kerroin * oma paino ^ eksponentti, ja eksponentti sovitetaan ryhmän omista tuloksista.
"""
import csv
import math
import sys
from pathlib import Path

FEDERATIONS = ('svnl', 'wpc-finland', 'gpa-finland', 'finland-ua')
GROUPS = [(12, 17), (18, 35), (36, 59), (60, 79)]
PERCENTILES = (.10, .25, .50, .75, .90)
REFERENCE = {'M': 85, 'F': 65}   # kerroin ilmoitetaan kiloina tämän painoiselle


def read(path):
    with open(path, encoding='utf8') as f:
        return list(csv.DictReader(f))


def number(text):
    try:
        return float(text)
    except (TypeError, ValueError):
        return 0.0


def results(root):
    for federation in FEDERATIONS:
        for path in sorted((root / 'meet-data' / federation).rglob('entries.csv')):
            meet = read(path.with_name('meet.csv'))[0]
            year = int(meet['Date'][:4])
            if meet['MeetCountry'] != 'Finland' or year < 2012:
                continue
            for r in read(path):
                bench, weight = number(r.get('Best3BenchKg')), number(r.get('BodyweightKg'))
                born = (r.get('BirthYear') or (r.get('BirthDate') or '')[:4])
                age = year - int(born) if born else int(number(r.get('Age')))
                if (r['Equipment'] == 'Raw' and 'B' in r['Event'] and r['Sex'] in REFERENCE
                        and r.get('Country', '') in ('', 'Finland') and r.get('Division') != 'Paralympics'
                        and ((r.get('Place') or '').isdigit() or r.get('Place') == 'G')
                        and bench > 0 and weight > 0 and age):
                    yield r['Name'], r['Sex'], age, weight, bench


def quantile(values, p):
    values = sorted(values)
    i = (len(values) - 1) * p
    low = int(i)
    high = min(low + 1, len(values) - 1)
    return values[low] + (values[high] - values[low]) * (i - low)


def main():
    rows = list(results(Path(sys.argv[1])))
    print('nostajia yhteensä', len({r[0] for r in rows}))
    for sex in REFERENCE:
        for low, high in GROUPS:
            best = {}
            for name, s, age, weight, bench in rows:
                if s == sex and low <= age <= high and bench / weight > best.get(name, (0, 1))[0] / best.get(name, (0, 1))[1]:
                    best[name] = (bench, weight)
            logs = [(math.log(w), math.log(b)) for b, w in best.values()]
            mx, my = (sum(v) / len(logs) for v in zip(*logs))
            exponent = round(sum((x - mx) * (y - my) for x, y in logs) / sum((x - mx) ** 2 for x, _ in logs), 2)
            limits = [round(quantile([b * (REFERENCE[sex] / w) ** exponent for b, w in best.values()], p), 1) for p in PERCENTILES]
            print(sex, f'{low}-{high}', 'nostajia', len(best), 'eksponentti', exponent, limits,
                  'painot', [round(quantile([w for _, w in best.values()], p)) for p in (0.02, .5, .98)])


main()
