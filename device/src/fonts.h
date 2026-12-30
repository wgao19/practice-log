// The app's fonts, as pictures of letters. tools/make-fonts.py makes them.
#pragma once
#include <cstdint>

struct Point { float x, y; };

struct Glyph {
  uint16_t letter;     // Unicode
  uint32_t start;      // where its picture starts, two pixels to a byte
  uint8_t width, height;
  int8_t left, top;    // from the pen's place on the line
  uint16_t advance;    // how far the pen moves, in 1/64 pixels
};

struct Kern { uint8_t first, second; int16_t by; };  // in 1/64 pixels

struct Font {
  const uint8_t* bits;
  const Glyph* glyphs;  // sorted by letter
  int count;
  const Kern* kerns;    // sorted by both letters
  int kernCount;
};

// Digits are drawn around the middle of their place, so nothing shifts as time passes.
extern const Font clockFont;        // digits and a colon
extern const Font hollowClockFont;  // the same, as a line around each
extern const Font secondsFont;      // digits
extern const Font nameFont;
extern const Font smallFont;

extern const Point zOutline[];
extern const int zPoints;
