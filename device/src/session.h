// A made-up session, to try the screens with. Times are in milliseconds.
#pragma once
#include <cstdint>
#include <vector>

struct Break { int64_t from, to; };  // since the session started

class Session {
 public:
  // Starts part of the way through: a while played, with one break in it.
  explicit Session(int64_t now);

  void pauseOrResume(int64_t now);

  bool paused() const { return pausedAt >= 0; }
  int64_t elapsed(int64_t now) const { return now - startedAt; }
  int64_t played(int64_t now) const;     // stands still during a break
  int64_t breakSoFar(int64_t now) const; // this break only
  const std::vector<Break>& breaks() const { return finished; }

 private:
  int64_t startedAt;
  int64_t pausedAt = -1;  // since the session started
  std::vector<Break> finished;
};
