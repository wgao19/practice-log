#include "session.h"

namespace {
constexpr int64_t SECOND = 1000, MINUTE = 60 * SECOND;
constexpr int64_t PLAYED = 47 * MINUTE + 12 * SECOND;
constexpr Break EARLIER = {17 * MINUTE, 23 * MINUTE};
}  // namespace

Session::Session(int64_t now) : startedAt(now - PLAYED - (EARLIER.to - EARLIER.from)), finished{EARLIER} {}

void Session::pauseOrResume(int64_t now) {
  if (paused()) {
    finished.push_back({pausedAt, elapsed(now)});
    pausedAt = -1;
  } else {
    pausedAt = elapsed(now);
  }
}

int64_t Session::played(int64_t now) const {
  int64_t total = paused() ? pausedAt : elapsed(now);
  for (const Break& one : finished) total -= one.to - one.from;
  return total;
}

int64_t Session::breakSoFar(int64_t now) const { return paused() ? elapsed(now) - pausedAt : 0; }
