// Runs the device's drawing on a computer: checks it, and saves both screens as pictures.
// `make` in this folder builds and runs it.
#include <algorithm>
#include <cstdio>
#include <cstdlib>
#include <fstream>
#include <string>
#include <utility>
#include <vector>
#include "../src/screens.h"

namespace {

constexpr int64_t SECOND = 1000, MINUTE = 60 * SECOND;
const Shown SHOWN = {"Early music", "Viola", .8f};

using Picture = std::vector<Color>;

void check(bool right, const std::string& what) {
  std::printf("%s %s\n", right ? "ok  " : "FAIL", what.c_str());
  if (!right) std::exit(1);
}

Picture draw(const Session& session, int64_t now, const Shown& shown = SHOWN) {
  Picture picture(SIZE * SIZE, 0x1234);  // whatever was there before must not show
  Canvas canvas(picture.data());
  drawTimer(canvas, session, shown, now);
  return picture;
}

bool sameWithin(const Picture& a, const Picture& b, Area area) {
  for (int y = area.y; y < area.y + area.height; y++)
    for (int x = area.x; x < area.x + area.width; x++)
      if (a[y * SIZE + x] != b[y * SIZE + x]) return false;
  return true;
}

// Where there's anything but black, left to right.
std::pair<int, int> inked(const Picture& picture, Area area) {
  int left = SIZE, right = -1;
  for (int y = area.y; y < area.y + area.height; y++)
    for (int x = area.x; x < area.x + area.width; x++)
      if (picture[y * SIZE + x]) left = std::min(left, x), right = std::max(right, x);
  return {left, right};
}

void save(const Picture& picture, const std::string& path) {
  std::ofstream file(path, std::ios::binary);
  file << "P6 " << SIZE << " " << SIZE << " 255\n";
  for (Color c : picture) {
    const int red = c >> 11, green = c >> 5 & 63, blue = c & 31;
    const char bytes[] = {char(red << 3 | red >> 2), char(green << 2 | green >> 4), char(blue << 3 | blue >> 2)};
    file.write(bytes, 3);
  }
  check(file.good(), "saved " + path);
}

void checkSession() {
  Session session(1000 * MINUTE);
  int64_t now = 1000 * MINUTE;
  const int64_t played = session.played(now);
  check(played == 47 * MINUTE + 12 * SECOND, "the made-up session starts at 47:12");
  check(session.played(now += 10 * SECOND) == played + 10 * SECOND, "time counts while practicing");
  session.pauseOrResume(now);
  check(session.paused() && session.played(now + 4 * MINUTE) == played + 10 * SECOND, "time stands still in a break");
  check(session.breakSoFar(now + 4 * MINUTE) == 4 * MINUTE, "the break has its own time");
  session.pauseOrResume(now += 4 * MINUTE);
  check(!session.paused() && session.played(now + SECOND) == played + 11 * SECOND, "resuming goes on from there");
  check(session.breaks().size() == 2, "the staff has both breaks");
}

void checkDigits() {
  const int64_t start = 1000 * MINUTE;
  const Session session(start);
  // The hour and the colon, then the four places of minutes and seconds.
  const Area hour = {0, 90, 82, 85}, places[] = {{82, 90, 50, 85}, {132, 120, 50, 55}, {186, 80, 21, 45}, {207, 80, 21, 45}};
  const Picture first = draw(session, start);
  bool still = true, inPlace = true;
  for (int second = 0; second < 12 * 60; second++) {
    const Picture later = draw(session, start + second * SECOND);
    still &= sameWithin(first, later, hour);
    for (const Area& place : places) {
      const auto [left, right] = inked(later, place);
      // Half of what's left over is on each side. A 1 or a 7 isn't quite even.
      const int before = left - place.x, after = place.x + place.width - 1 - right;
      inPlace &= std::abs(before - after) <= 8;
    }
  }
  check(still, "the hour and the colon stay exactly the same for 12 minutes");
  check(inPlace, "every digit stays in the middle of its own place");

  Session stopped(start);
  stopped.pauseOrResume(start);
  const Picture paused = draw(stopped, start);
  const Area clock = {0, 82, 184, 94};
  const auto [left, right] = inked(first, clock);
  const auto [hollowLeft, hollowRight] = inked(paused, clock);
  check(std::abs(left - hollowLeft - 4.5) <= 1 && std::abs(hollowRight - right - 4.5) <= 1,
        "the clock is in the same place when paused, with its line just outside");
  int solid = 0, empty = 0;
  for (int y = clock.y; y < clock.y + clock.height; y++)
    for (int x = clock.x; x < clock.width; x++)
      if (first[y * SIZE + x] == rgb(0xf9c22b)) solid++, empty += !paused[y * SIZE + x];
  check(solid > 3000 && empty > solid * .97, "the inside of the digits is black when paused");
}

void checkSending() {
  const int64_t start = 1000 * MINUTE;
  Session session(start);
  Picture screen(SIZE * SIZE, 0);
  int64_t sent = 0;
  int most = 0;
  bool complete = true, clockUntouched = true, pencilInside = true;
  constexpr int FRAMES = 25 * 20;
  for (int frame = 0; frame < FRAMES; frame++) {
    const Picture next = draw(session, start + frame * 40);
    int pixels = 0;
    for (const Area& area : changedAreas(screen.data(), next.data())) {
      pixels += area.width * area.height;
      for (int y = area.y; y < area.y + area.height; y++)
        for (int x = area.x; x < area.x + area.width; x++) screen[y * SIZE + x] = next[y * SIZE + x];
      // For these 20 seconds the minutes don't change. The end of the pencil comes up to the digits' lowest edge.
      if (frame) clockUntouched &= area.y + area.height <= 90 || area.y >= 160 || area.x >= 184;
    }
    complete &= screen == next;
    pencilInside &= inked(next, {SIZE - 1, 160, 1, 80}).second < 0;
    if (frame) sent += pixels, most = std::max(most, pixels);
  }
  check(complete, "sending only what changed gives the whole picture");
  check(clockUntouched, "the big digits aren't sent again while they don't change");
  check(pencilInside, "the pencil stays on the screen while it writes");
  std::printf("     a picture sends %d%% of the screen, and at most %d%%\n",
              int(sent * 100 / (FRAMES - 1) / (SIZE * SIZE)), most * 100 / (SIZE * SIZE));
}

void checkNames() {
  const int64_t start = 1000 * MINUTE;
  const Session session(start);
  const Area beforeBattery = {0, 0, 204, 40}, gap = {193, 0, 11, 40}, beforePause = {149, 50, 14, 32};
  for (const char* name : {"Orchestral excerpts and études", "Ünaccömpanied Bäch for the viöla", "MMMMMMMMMMMMMMMMMMMM", "日本語"}) {
    const Picture picture = draw(session, start, {name, name, .1f});
    check(inked(picture, gap).second < 0 && inked(picture, beforePause).second < 0 && inked(picture, beforeBattery).second > 12, std::string("fits: ") + name);
  }
}

}  // namespace

int main(int count, char** arguments) {
  const std::string folder = count > 1 ? arguments[1] : ".";
  checkSession();
  checkDigits();
  checkSending();
  checkNames();

  // A moment when the pencil is in mid-movement. compare.mjs draws the design at the same one.
  const int64_t now = 700;
  Session session(now);
  save(draw(session, now), folder + "/practicing.ppm");
  session.pauseOrResume(now);
  const int64_t later = now + 4 * MINUTE;
  save(draw(session, later), folder + "/paused.ppm");
}
