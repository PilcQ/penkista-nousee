"""Tekee fontin suomen-lippu.woff2, jossa on vain Suomen lippu (🇫🇮).

Windowsissa ei ole lippuemojeja, joten ilman tätä lipun tilalla näkyvät kirjaimet FI. Lippu on oma piirros
Suomen lipun mitoilla (18 × 11, risti 3 leveä) ja väreillä.

Aja: pip install fonttools brotli && python3 vendor/fontit/suomen-lippu.py
"""
from pathlib import Path

from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen

UNIT = 62                       # lipun mittayksikkö fontin yksiköinä (1000 / em)
WIDTH, HEIGHT = 18 * UNIT, 11 * UNIT
LEFT, BOTTOM, EDGE = 60, 10, 22  # reunus erottaa valkoisen lipun valkoisesta taustasta
COLORS = [(0xB4 / 255, 0xBE / 255, 0xCB / 255, 1), (1, 1, 1, 1), (0, 0x2F / 255, 0x6C / 255, 1)]


def shape(*boxes):
    pen = TTGlyphPen(None)
    for x0, y0, x1, y1 in boxes:
        pen.moveTo((x0, y0))
        for point in ((x0, y1), (x1, y1), (x1, y0)):
            pen.lineTo(point)
        pen.closePath()
    return pen.glyph()


def box(x0, y0, x1, y1):
    """Laatikko lipun mittayksiköissä vasemmasta alakulmasta."""
    return LEFT + x0 * UNIT, BOTTOM + y0 * UNIT, LEFT + x1 * UNIT, BOTTOM + y1 * UNIT


edge = shape((LEFT - EDGE, BOTTOM - EDGE, LEFT + WIDTH + EDGE, BOTTOM + HEIGHT + EDGE))
glyphs = {
    '.notdef': shape(), 'F': shape(), 'I': shape(), 'flag': edge, 'edge': edge,
    'field': shape(box(0, 0, 18, 11)),
    'cross': shape(box(5, 0, 8, 11), box(0, 4, 5, 7), box(8, 4, 18, 7)),
}
advance = WIDTH + 2 * LEFT

font = FontBuilder(1000, isTTF=True)
font.setupGlyphOrder(list(glyphs))
font.setupCharacterMap({0x1F1EB: 'F', 0x1F1EE: 'I'})
font.setupGlyf(glyphs)
font.setupHorizontalMetrics({name: (advance, 0) for name in glyphs})
font.setupHorizontalHeader(ascent=950, descent=-250)
font.setupNameTable({'familyName': 'Suomen lippu', 'styleName': 'Regular'})
font.setupOS2(sTypoAscender=950, sTypoDescender=-250, usWinAscent=950, usWinDescent=250)
font.setupPost()
font.setupCOLR({'flag': [('edge', 0), ('field', 1), ('cross', 2)]}, version=0)
font.setupCPAL([COLORS])
font.addOpenTypeFeatures('feature ccmp { sub F I by flag; } ccmp;')
font.font.flavor = 'woff2'
font.save(Path(__file__).with_name('suomen-lippu.woff2'))
