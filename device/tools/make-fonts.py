"""Draws the app's two fonts as pictures of letters for the device: src/fonts.cpp.

Only needed when a size, a weight or the set of letters changes. From device/:

    pip install fonttools brotli freetype-py uharfbuzz
    python tools/make-fonts.py
"""
import io
from pathlib import Path

import freetype
import uharfbuzz as hb
from fontTools.pens.recordingPen import RecordingPen
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

HERE = Path(__file__).resolve().parent
FONTS = HERE / "../../public/fonts"
CONDENSED = "sofia-sans-extra-condensed-latin-wght-normal.woff2"
TEXT = "sofia-sans-latin-wght-normal.woff2"

DIGITS = "0123456789"
# English and the accented letters of Western Europe, and the sign for a name that's cut short.
LETTERS = [chr(c) for c in [*range(0x20, 0x7F), *range(0xA0, 0x100)] if c != 0xAD] + ["…"]

# How far the line of a hollow digit goes outside the letter's edge, in pixels.
LINE = 4.5

# name, file, weight, size, letters, where a digit's middle falls between two pixels (or None), and
# whether it's hollow.
SETS = [
    ("clockFont", CONDENSED, 800, 118, DIGITS + ":", 0.0, False),
    ("hollowClockFont", CONDENSED, 800, 118, DIGITS + ":", 0.0, True),
    ("secondsFont", CONDENSED, 700, 48, DIGITS, 0.5, False),
    ("nameFont", CONDENSED, 700, 32, LETTERS, None, False),
    ("smallFont", TEXT, 600, 20, LETTERS, None, False),
]


def instance(file, weight):
    font = instantiateVariableFont(TTFont(FONTS / file), {"wght": weight})
    font.flavor = None
    out = io.BytesIO()
    font.save(out)
    return font, out.getvalue()


def kerning(data, size, letters):
    """How much closer or further apart a pair stands than its two widths say, in 1/64 pixels."""
    font = hb.Font(hb.Face(data))
    scale = size * 64 / font.face.upem

    def width(text, kern):
        buffer = hb.Buffer()
        buffer.add_str(text)
        buffer.guess_segment_properties()
        hb.shape(font, buffer, {"kern": kern, "liga": False})
        return sum(p.x_advance for p in buffer.glyph_positions)

    # Accented letters are left out: the pairs of plain letters are what shows.
    plain = [c for c in letters if "!" <= c <= "~"]
    pairs = {(a, b): round((width(a + b, True) - width(a + b, False)) * scale) for a in plain for b in plain}
    # Less than a quarter of a pixel can't be seen.
    return sorted((ord(a), ord(b), k) for (a, b), k in pairs.items() if abs(k) >= 16)


def picture(face, letter, shift, hollow):
    """The letter as rows of 0 to 255, with its left and top."""
    face.set_transform(freetype.Matrix(0x10000, 0, 0, 0x10000), freetype.Vector(shift, 0))
    face.load_char(letter, freetype.FT_LOAD_NO_HINTING | freetype.FT_LOAD_NO_BITMAP)

    def render(line):
        glyph = face.glyph.get_glyph()
        if line:
            stroker = freetype.Stroker()
            stroker.set(round(LINE * 64), freetype.FT_STROKER_LINECAP_ROUND, freetype.FT_STROKER_LINEJOIN_ROUND, 0)
            glyph.stroke(stroker, True)
        image = glyph.to_bitmap(freetype.FT_RENDER_MODE_NORMAL, 0)
        b = image.bitmap
        return [b.buffer[y * b.pitch : y * b.pitch + b.width] for y in range(b.rows)], image.left, image.top

    solid, left, top = render(False)
    if not hollow:
        return solid, left, top
    # The line runs along both sides of the edge. What's inside the letter is taken out again.
    ring, ringLeft, ringTop = render(True)
    for y, row in enumerate(solid):
        for x, inside in enumerate(row):
            at = ring[y + ringTop - top]
            at[x + left - ringLeft] = at[x + left - ringLeft] * (255 - inside) // 255
    return ring, ringLeft, ringTop


def draw(name, file, weight, size, letters, middle, hollow):
    _, data = instance(file, weight)
    face = freetype.Face(io.BytesIO(data))
    face.set_pixel_sizes(0, size)
    bits, glyphs = bytearray(), []
    for letter in sorted(letters):
        if not face.get_char_index(letter):
            raise SystemExit(f"{file} has no {letter!r}")
        face.set_transform(freetype.Matrix(0x10000, 0, 0, 0x10000), freetype.Vector(0, 0))
        face.load_char(letter, freetype.FT_LOAD_NO_HINTING)
        advance = face.glyph.linearHoriAdvance / 65536
        # A digit is drawn around its middle, so that it's as sharp as the font allows there.
        shift = 0 if middle is None else round((middle - advance / 2) * 64)
        rows, left, top = picture(face, letter, shift, hollow)
        start = len(bits)
        for values in rows:
            row = [(v * 15 + 127) // 255 for v in values]
            row += [0] * (len(row) % 2)
            bits.extend(a << 4 | b for a, b in zip(row[::2], row[1::2]))
        glyphs.append((ord(letter), start, len(rows[0]) if rows else 0, len(rows), left, top,
                       round(advance * 64)))
    kerns = [] if middle is not None else kerning(data, size, letters)

    lines = [f"// {file.split('-latin')[0]}, weight {weight}, {size}px{', hollow' if hollow else ''}: "
             f"{len(bits) + 12 * len(glyphs) + 6 * len(kerns)} bytes",
             f"static const uint8_t {name}Bits[] = {{"]
    lines += ["  " + ",".join(map(str, bits[i : i + 32])) + "," for i in range(0, len(bits), 32)]
    lines += ["};", f"static const Glyph {name}Glyphs[] = {{"]
    lines += ["  {" + ", ".join(map(str, g)) + "}," for g in glyphs]
    lines += ["};"]
    if kerns:
        lines += [f"static const Kern {name}Kerns[] = {{"]
        lines += ["  " + " ".join("{%d,%d,%d}," % k for k in kerns[i : i + 8]) for i in range(0, len(kerns), 8)]
        lines += ["};"]
    lines += [f"const Font {name} = {{{name}Bits, {name}Glyphs, {len(glyphs)}, "
              f"{name + 'Kerns' if kerns else 'nullptr'}, {len(kerns)}}};", ""]
    return lines


def outline_of_z():
    """The pencil's z's grow as they rise, so they're drawn from their outline."""
    font, _ = instance(CONDENSED, 700)
    pen = RecordingPen()
    font.getGlyphSet()["z"].draw(pen)
    em = font["head"].unitsPerEm
    # Its curves only round the corners, by a fifth of a pixel, so straight lines will do.
    points = [args[-1] for step, args in pen.value if step != "closePath"]
    return ["// The outline of a z, for a size of 1.",
            "const Point zOutline[] = {" + ", ".join(f"{{{x / em:.4f}f, {-y / em:.4f}f}}" for x, y in points) + "};",
            f"const int zPoints = {len(points)};"]


out = ["// Made by tools/make-fonts.py from the fonts in public/fonts. Don't edit it by hand.",
       "// Sofia Sans is under the license in public/fonts/LICENSE-SofiaSans.txt.",
       '#include "fonts.h"', ""]
for one in SETS:
    out += draw(*one)
out += outline_of_z()
(HERE / "../src/fonts.cpp").write_text("\n".join(out) + "\n")
print("\n".join(line for line in out if line.endswith("bytes")))
