#include "canvas.h"
#include <algorithm>
#include <cmath>

namespace {

constexpr float PI = 3.14159265f;

// The next letter of UTF-8 text, or 0 at its end.
uint16_t nextLetter(const char*& text) {
  const uint8_t first = *text;
  if (!first) return 0;
  text++;
  const int more = first >= 0xF0 ? 3 : first >= 0xE0 ? 2 : first >= 0xC0 ? 1 : 0;
  uint32_t letter = more ? first & (0x3F >> more) : first;
  for (int i = 0; i < more && (*text & 0xC0) == 0x80; i++) letter = letter << 6 | (*text++ & 0x3F);
  return letter > 0xFFFF ? '?' : letter;
}

const Glyph* find(const Font& font, uint16_t letter) {
  const Glyph* end = font.glyphs + font.count;
  const Glyph* found = std::lower_bound(font.glyphs, end, letter,
                                        [](const Glyph& glyph, uint16_t wanted) { return glyph.letter < wanted; });
  return found != end && found->letter == letter ? found : nullptr;
}

int kern(const Font& font, uint16_t first, uint16_t second) {
  const Kern* end = font.kerns + font.kernCount;
  const Kern* found = std::lower_bound(font.kerns, end, first << 8 | second, [](const Kern& pair, int wanted) {
    return (pair.first << 8 | pair.second) < wanted;
  });
  return found != end && found->first == first && found->second == second ? found->by : 0;
}

// Calls `each` with every glyph and how far along it starts. Returns the width of it all.
template <typename Each>
float layOut(const char* text, const Font& font, Each each) {
  int along = 0;  // in 1/64 pixels
  uint16_t before = 0;
  while (uint16_t letter = nextLetter(text)) {
    const Glyph* glyph = find(font, letter);
    if (!glyph) glyph = find(font, letter = '?');
    if (!glyph) continue;
    if (before && before < 128 && letter < 128) along += kern(font, before, letter);
    each(*glyph, along / 64.f);
    along += glyph->advance;
    before = letter;
  }
  return along / 64.f;
}

}  // namespace

void Canvas::clear(Color color) { std::fill(pixels, pixels + SIZE * SIZE, color); }

void Canvas::moveTo(float x, float y, float angle) {
  originX = x;
  originY = y;
  cosine = std::cos(angle);
  sine = std::sin(angle);
}

void Canvas::blend(int x, int y, Color color, int strength) {
  Color& pixel = pixels[y * SIZE + x];
  if (strength >= 256) {
    pixel = color;
    return;
  }
  const auto mix = [&](int shift, int mask) {
    const int from = pixel >> shift & mask, to = color >> shift & mask;
    return (from * 256 + (to - from) * strength + 128) >> 8 << shift;
  };
  pixel = mix(11, 31) | mix(5, 63) | mix(0, 31);
}

// Each pixel gets as much color as the shape covers of it. `cover` holds, for one row, how much
// the covered part changes from one pixel to the next.
void Canvas::polygon(const Point* points, int count, Color color, float strength) {
  std::vector<Point> placed(count);
  float top = SIZE, bottom = 0;
  for (int i = 0; i < count; i++) {
    const Point p = points[i];
    placed[i] = {originX + p.x * cosine - p.y * sine, originY + p.x * sine + p.y * cosine};
    top = std::min(top, placed[i].y);
    bottom = std::max(bottom, placed[i].y);
  }
  float cover[SIZE + 2];
  const int lastRow = std::min(SIZE, int(std::ceil(bottom)));
  for (int row = std::max(0, int(std::floor(top))); row < lastRow; row++) {
    std::fill(cover, cover + SIZE + 2, 0.f);
    int left = SIZE, right = 0;
    for (int i = 0; i < count; i++) {
      Point a = placed[i], b = placed[(i + 1) % count];
      if (a.y == b.y) continue;
      const float direction = a.y < b.y ? 1 : -1;
      if (a.y > b.y) std::swap(a, b);
      const float from = std::max(a.y, float(row)), to = std::min(b.y, row + 1.f);
      if (from >= to) continue;
      const float slope = (b.x - a.x) / (b.y - a.y);
      const auto inside = [](float x) { return std::min(std::max(x, 0.f), float(SIZE)); };
      float x0 = inside(a.x + (from - a.y) * slope), x1 = inside(a.x + (to - a.y) * slope);
      if (x0 > x1) std::swap(x0, x1);
      const float height = (to - from) * direction;
      const int first = int(x0), last = int(x1);
      left = std::min(left, first);
      right = std::max(right, last);
      if (first == last) {
        const float middle = (x0 + x1) / 2 - first;
        cover[first] += height * (1 - middle);
        cover[first + 1] += height * middle;
        continue;
      }
      // The edge crosses several pixels of this row: share its height between them.
      for (int x = first; x <= last; x++) {
        const float start = std::max(x0, float(x)), end = std::min(x1, x + 1.f);
        const float part = height * (end - start) / (x1 - x0);
        const float middle = (start + end) / 2 - x;
        cover[x] += part * (1 - middle);
        cover[x + 1] += part * middle;
      }
    }
    float covered = 0;
    for (int x = left; x <= right && x < SIZE; x++) {
      covered += cover[x];
      const int amount = int(std::min(std::fabs(covered), 1.f) * strength * 256 + .5f);
      if (amount > 0) blend(x, row, color, amount);
    }
  }
}

void Canvas::box(float x, float y, float width, float height, Color color, Corners corners) {
  std::vector<Point> points;
  const auto corner = [&](float cornerX, float cornerY, float inX, float inY, float radius, float from) {
    if (radius <= 0) {
      points.push_back({cornerX, cornerY});
      return;
    }
    constexpr int STEPS = 6;
    for (int i = 0; i <= STEPS; i++) {
      const float angle = from + PI / 2 * i / STEPS;
      points.push_back({cornerX + inX * radius + std::cos(angle) * radius,
                        cornerY + inY * radius + std::sin(angle) * radius});
    }
  };
  corner(x, y, 1, 1, corners.topLeft, PI);
  corner(x + width, y, -1, 1, corners.topRight, -PI / 2);
  corner(x + width, y + height, -1, -1, corners.bottomRight, 0);
  corner(x, y + height, 1, -1, corners.bottomLeft, PI / 2);
  polygon(points.data(), points.size(), color);
}

void Canvas::disc(float x, float y, float radius, Color color) {
  constexpr int STEPS = 20;
  Point points[STEPS];
  for (int i = 0; i < STEPS; i++) {
    const float angle = 2 * PI * i / STEPS;
    points[i] = {x + std::cos(angle) * radius, y + std::sin(angle) * radius};
  }
  polygon(points, STEPS, color);
}

void Canvas::arc(float x, float y, float radius, float from, float to, float width, Color color) {
  constexpr int STEPS = 12, END = 6;
  std::vector<Point> points;
  const auto add = [&](float centerX, float centerY, float r, float angle) {
    points.push_back({centerX + std::cos(angle) * r, centerY + std::sin(angle) * r});
  };
  const auto along = [&](int i) { return from + (to - from) * i / STEPS; };
  for (int i = 0; i <= STEPS; i++) add(x, y, radius + width / 2, along(i));
  const float toX = x + std::cos(to) * radius, toY = y + std::sin(to) * radius;
  for (int i = 1; i < END; i++) add(toX, toY, width / 2, to + PI * i / END);
  for (int i = STEPS; i >= 0; i--) add(x, y, radius - width / 2, along(i));
  const float fromX = x + std::cos(from) * radius, fromY = y + std::sin(from) * radius;
  for (int i = 1; i < END; i++) add(fromX, fromY, width / 2, from + PI + PI * i / END);
  polygon(points.data(), points.size(), color);
}

void Canvas::text(const char* text, float x, int y, const Font& font, Color color) {
  layOut(text, font, [&](const Glyph& glyph, float along) {
    const int left = int(std::floor(x + along + .5f)) + glyph.left, top = y - glyph.top;
    const uint8_t* row = font.bits + glyph.start;
    for (int j = 0; j < glyph.height; j++, row += (glyph.width + 1) / 2) {
      if (top + j < 0 || top + j >= SIZE) continue;
      for (int i = 0; i < glyph.width; i++) {
        const int strength = i % 2 ? row[i / 2] & 15 : row[i / 2] >> 4;
        if (strength && left + i >= 0 && left + i < SIZE) blend(left + i, top + j, color, (strength * 256 + 7) / 15);
      }
    }
  });
}

float Canvas::widthOf(const char* text, const Font& font) {
  return layOut(text, font, [](const Glyph&, float) {});
}

std::vector<Area> changedAreas(const Color* before, const Color* after) {
  constexpr int GAP = 4;  // rows closer than this are sent together
  std::vector<Area> areas;
  int same = GAP;
  for (int y = 0; y < SIZE; y++, before += SIZE, after += SIZE) {
    int left = 0, right = SIZE;
    while (left < SIZE && before[left] == after[left]) left++;
    if (left == SIZE) {
      same++;
      continue;
    }
    while (before[right - 1] == after[right - 1]) right--;
    if (same >= GAP) areas.push_back({left, y, right - left, 1});
    Area& area = areas.back();
    right = std::max(right, area.x + area.width);
    area.x = std::min(area.x, left);
    area.width = right - area.x;
    area.height = y + 1 - area.y;
    same = 0;
  }
  return areas;
}
