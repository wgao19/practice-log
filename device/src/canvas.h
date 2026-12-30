// Draws smooth shapes and letters into memory, in the screen's own colors.
// Nothing here needs the device, so the same code draws the pictures in preview/.
#pragma once
#include <cstdint>
#include <vector>
#include "fonts.h"

constexpr int SIZE = 240;
using Color = uint16_t;  // RGB565

constexpr Color rgb(uint32_t hex) {
  return ((hex >> 8) & 0xF800) | ((hex >> 5) & 0x07E0) | ((hex >> 3) & 0x001F);
}

struct Corners { float topLeft, topRight, bottomRight, bottomLeft; };

struct Area { int x, y, width, height; };

class Canvas {
 public:
  explicit Canvas(Color* pixels) : pixels(pixels) {}

  void clear(Color color);

  // Everything but text() is drawn from this point and at this angle, until reset().
  void moveTo(float x, float y, float angle = 0);
  void reset() { moveTo(0, 0); }

  void polygon(const Point* points, int count, Color color, float strength = 1);
  void box(float x, float y, float width, float height, Color color, Corners corners = {0, 0, 0, 0});
  void disc(float x, float y, float radius, Color color);
  // Part of a circle, as a line with round ends.
  void arc(float x, float y, float radius, float from, float to, float width, Color color);

  // Text is UTF-8, and `y` is the line it stands on.
  void text(const char* text, float x, int y, const Font& font, Color color);
  static float widthOf(const char* text, const Font& font);

 private:
  Color* pixels;
  float originX = 0, originY = 0, cosine = 1, sine = 0;

  void blend(int x, int y, Color color, int strength);  // 0 to 256
};

// The parts of the screen that differ between two pictures, so that only those are sent.
std::vector<Area> changedAreas(const Color* before, const Color* after);
