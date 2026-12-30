// Shows the practicing screen on an M5Stack Chain Captain, with made-up times.
// OK pauses and resumes. The other keys do nothing yet.
#include <M5Unified.h>
#include <algorithm>
#include "screens.h"

namespace {
constexpr uint32_t FRAME = 40;  // 25 pictures a second
constexpr uint32_t BATTERY_CHECK = 30 * 1000;

Color* shown;  // what's on the screen
Color* next;
Session* session;
float battery = 0;

int64_t now() { return esp_timer_get_time() / 1000; }

Color* newPicture() {
  auto* pixels = static_cast<Color*>(ps_calloc(SIZE * SIZE, sizeof(Color)));
  if (!pixels) {
    Serial.println("Not enough memory for a picture of the screen");
    abort();
  }
  return pixels;
}

// Draws off the screen and sends only what changed. The screen is never cleared, so it doesn't flicker.
void show() {
  Canvas canvas(next);
  drawTimer(canvas, *session, {"Early music", "Viola", battery}, now());
  M5.Display.startWrite();
  for (const Area& area : changedAreas(shown, next)) {
    M5.Display.setClipRect(area.x, area.y, area.width, area.height);
    M5.Display.pushImage(0, 0, SIZE, SIZE, reinterpret_cast<const lgfx::rgb565_t*>(next));
  }
  M5.Display.clearClipRect();
  M5.Display.endWrite();
  std::swap(shown, next);
}
}  // namespace

void setup() {
  Serial.begin(115200);
  auto config = M5.config();
  config.internal_mic = config.internal_spk = config.internal_imu = false;
  M5.begin(config);
  M5.Display.fillScreen(TFT_BLACK);
  M5.Display.setBrightness(255);
  shown = newPicture();  // black, like the screen
  next = newPicture();
  session = new Session(now());
}

void loop() {
  static uint32_t drawn = 0, checked = 0;
  M5.update();
  const bool pressed = M5.BtnA.wasPressed();  // OK
  if (pressed) session->pauseOrResume(now());
  if (!checked || millis() - checked >= BATTERY_CHECK) {
    checked = millis();
    battery = std::max<int>(0, M5.Power.getBatteryLevel()) / 100.f;  // empty if it can't be read
  }
  if (pressed || millis() - drawn >= FRAME) {
    drawn = millis();
    show();
  }
  delay(2);
}
