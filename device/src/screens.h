// The device's screens, as designed in issue #78. preview/mockup.js is the design's own code.
#pragma once
#include "canvas.h"
#include "session.h"

struct Shown {
  const char* journal;
  const char* instrument;
  float battery;  // 0 to 1
};

// `now` also moves the pencil.
void drawTimer(Canvas& canvas, const Session& session, const Shown& shown, int64_t now);
