#include "screens.h"
#include <algorithm>
#include <cmath>
#include <cstdio>
#include <string>

namespace {

constexpr Color BLACK = rgb(0x000000), WHITE = rgb(0xffffff), GREY = rgb(0xa9b0b8), LINE = rgb(0x353a40);
constexpr Color YELLOW = rgb(0xf9c22b), PINK = rgb(0xff9d94), MINT = rgb(0x7fd3ab), BLUE = rgb(0x5cabf5);
constexpr Color INK = rgb(0x17191c);
// Only for the pencil.
constexpr Color YELLOW_LIGHT = rgb(0xffd765), YELLOW_DARK = rgb(0xdea014), WOOD = rgb(0xefd0a4);
constexpr Color LEAD = rgb(0x6b747d), ERASER = rgb(0xee9f94), BAND = rgb(0x2f9a74);

constexpr float PI = 3.14159265f;

// How far down the side of the screen each key is.
constexpr int OK_KEY = 65, FINISH_LABEL = 204;

constexpr int64_t MINUTE = 60 * 1000;

std::string cutToFit(std::string text, const Font& font, float width) {
  if (Canvas::widthOf(text.c_str(), font) <= width) return text;
  while (!text.empty()) {
    // Take off one whole letter, also one that's several bytes long, and any space before it.
    while ((text.back() & 0xC0) == 0x80) text.pop_back();
    text.pop_back();
    while (!text.empty() && text.back() == ' ') text.pop_back();
    if (Canvas::widthOf((text + "…").c_str(), font) <= width) break;
  }
  return text + "…";
}

std::string inWords(int64_t ms) {
  const int minutes = ms / MINUTE, hours = minutes / 60;
  if (!hours) return std::to_string(minutes) + " min";
  return std::to_string(hours) + " h" + (minutes % 60 ? " " + std::to_string(minutes % 60) + " min" : "");
}

// One digit, around the middle of its place.
void digit(Canvas& canvas, char value, float middle, int y, const Font& font, Color color) {
  const char text[] = {value, 0};
  canvas.text(text, std::floor(middle), y, font, color);
}

// A label touches the edge of the screen beside its key.
void label(Canvas& canvas, int middle, const char* words, Color ground, Color ink) {
  const float wide = Canvas::widthOf(words, smallFont), width = std::max(34.f, wide + 22);
  canvas.box(SIZE - width, middle - 16, width, 32, ground, {4, 0, 0, 4});
  canvas.text(words, SIZE - width / 2 - wide / 2, middle + 7, smallFont, ink);
}

void battery(Canvas& canvas, float level) {
  canvas.box(204, 16, 22, 13, GREY, {3, 3, 3, 3});
  canvas.box(226, 20, 3, 5, GREY, {1, 1, 1, 1});
  canvas.box(206, 18, 18, 9, BLACK, {1, 1, 1, 1});
  if (level > 0) canvas.box(207, 19, 16 * level, 7, level < .2f ? PINK : WHITE, {1, 1, 1, 1});
}

// The point is at (0, 0) and the body runs to the left.
void pencil(Canvas& canvas, float length, float height, bool asleep) {
  const float part = height / 2, cone = height * .95f, third = height / 3;
  const float left = -length, body = left + 2 * part;
  canvas.box(left, -height / 2, part + 1, height, ERASER, {height * .28f, 0, 0, height * .28f});
  canvas.box(left + part, -height / 2, part, height, BAND);
  canvas.box(left + part * 1.4f, -height / 2, part * .2f, height, YELLOW);
  canvas.box(body, -height / 2, -cone - body + .5f, height, YELLOW);
  canvas.box(body, -height / 2, -cone - body + .5f, third, YELLOW_LIGHT);
  canvas.box(body, height / 2 - third, -cone - body + .5f, third, YELLOW_DARK);
  const Point wood[] = {{-cone, -height / 2}, {0, 0}, {-cone, height / 2}};
  canvas.polygon(wood, 3, WOOD);
  const Point lead[] = {{-cone * .36f, -height * .18f}, {0, 0}, {-cone * .36f, height * .18f}};
  canvas.polygon(lead, 3, LEAD);

  const float face = -cone - height * .42f, thin = height * .1f;
  for (const int side : {-1, 1}) {
    const float eye = side * height * .22f;
    if (asleep) canvas.arc(face, eye, thin, -PI / 2, PI / 2, thin, INK);
    else canvas.disc(face, eye, thin, INK);
  }
  if (!asleep) canvas.arc(face + height * .18f, 0, height * .11f, -1.1f, 1.1f, thin, INK);
}

// Three z's that rise from the sleeping pencil, and fade in and out.
void snores(Canvas& canvas, float x, float y, float time) {
  for (int i = 0; i < 3; i++) {
    const float place = std::fmod(time * .35f + i / 3.f, 1.f), size = 14 + place * 8;
    Point points[32];
    for (int p = 0; p < zPoints; p++) points[p] = {zOutline[p].x * size, zOutline[p].y * size};
    canvas.moveTo(x + place * 22, y - place * 8);
    canvas.polygon(points, zPoints, PINK, std::sin(place * PI));
  }
  canvas.reset();
}

// The session so far, as in the app (public/js/staff.js), with more room ahead: the pencil leans
// that way, and must stay on the screen. Returns where it writes.
float staff(Canvas& canvas, const Session& session, int64_t now) {
  constexpr int LEFT = 12, TOP = 198, WIDTH = SIZE - 2 * LEFT, GAP = 6;
  const float elapsed = session.elapsed(now), whole = std::max(30.f * MINUTE, elapsed * 1.25f);
  const auto at = [&](float ms) { return LEFT + WIDTH * ms / whole; };
  for (int i = 0; i < 5; i++) {
    canvas.box(LEFT, TOP + i * GAP, WIDTH, 1, LINE);
    canvas.box(LEFT, TOP + i * GAP, at(elapsed) - LEFT, 1.5f, YELLOW);
  }
  for (const Break& one : session.breaks()) {
    const float from = at(one.from), to = at(one.to), width = to - from;
    canvas.box(from, TOP - 1, width, 28, BLACK);
    for (int i = 0; i < 5; i++) canvas.box(from, TOP + i * GAP, width, 1, LINE);
    if (width < 8) continue;  // too short for a rest, so it's a gap
    canvas.box(from + 2, TOP + 10, width - 4, 5, PINK);
    canvas.box(from, TOP + 6, 2, 13, PINK);
    canvas.box(to - 2, TOP + 6, 2, 13, PINK);
  }
  canvas.box(LEFT, TOP - 1, 3, 27, YELLOW);
  return at(elapsed);
}

}  // namespace

void drawTimer(Canvas& canvas, const Session& session, const Shown& shown, int64_t now) {
  const bool paused = session.paused();
  const float time = (now % (1000 * 1000)) / 1000.f;  // kept small, so that it stays exact

  canvas.reset();
  canvas.clear(BLACK);
  canvas.text(cutToFit(shown.journal, nameFont, 180).c_str(), 12, 33, nameFont, MINT);
  battery(canvas, shown.battery);
  canvas.text(paused ? "Paused" : shown.type, 12, 72, smallFont, paused ? PINK : GREY);
  label(canvas, OK_KEY, paused ? "Resume" : "Pause", paused ? YELLOW : PINK, INK);

  // Every digit has its own place, the same while playing and paused.
  const int seconds = session.played(now) / 1000;
  char clock[16];
  std::snprintf(clock, sizeof clock, "%d:%02d", seconds / 3600, seconds / 60 % 60);
  float x = 8;
  for (const char* c = clock; *c; c++) {
    const int width = *c == ':' ? 24 : 50;
    digit(canvas, *c, x + width / 2, *c == ':' ? 162 : 168, clockFont, paused ? PINK : YELLOW);
    x += width;
  }
  std::snprintf(clock, sizeof clock, "%02d", seconds % 60);
  for (int i = 0; i < 2; i++) digit(canvas, clock[i], x + 4 + 21 * i + 10.5f, 119, secondsFont, paused ? GREY : WHITE);

  if (paused) {
    label(canvas, FINISH_LABEL, "Finish", BLUE, INK);
    canvas.text(("Break " + inWords(session.breakSoFar(now))).c_str(), 12, 195, smallFont, PINK);
    canvas.moveTo(80, 222);
    pencil(canvas, 64, 18, true);
    snores(canvas, 90, 229, time);
  } else {
    const float writing = staff(canvas, session, now);
    canvas.moveTo(writing + 1, 222 - (1 + std::sin(time * 7)) * 4, PI - .95f + std::sin(time * 3.5f) * .05f);
    pencil(canvas, 54, 17, false);
    canvas.reset();
  }
}
