# Practice Log on a Chain Captain

Software for the [M5Stack Chain Captain](https://docs.m5stack.com/en/chain/Chain_Captain), to time
practice from a music stand. The design is in issue #78.

**So far it only shows the practicing and paused screens, with made-up times**, to see whether they
can be read from a music stand. The number is solid while time counts and hollow while paused. OK pauses and resumes. The other keys do nothing, also NEXT beside
"Finish". It doesn't use Wi‑Fi, the server or sound, and it doesn't dim or sleep, so the battery
goes down until you turn it off: press the red key twice.

## Install it

You need a computer with Chrome or Edge, and a USB-C cable that carries data.

1. **Keep a copy of what's on the device now**, if you may want exactly that back. See
   "Put the original software back" below: it can only be done before installing.
2. **Download the software.** On GitHub, open **Actions → Device**, then the newest run with a green
   tick on the `main` branch. Under **Artifacts**, download `practice-log-device` and unzip it. You get
   `firmware.factory.bin`. GitHub deletes these after 90 days: **Run workflow** makes a new one.
3. **Connect the device.** Plug it in, then hold the red key until the green light on its side blinks.
4. **Open [Espressif's installer](https://espressif.github.io/esptool-js/)**, from the maker of the
   device's chip. Under **Program**, press **Connect** and choose the device, which is probably
   called "USB JTAG/serial debug unit".
5. Set **Flash Address** to `0x0`, choose `firmware.factory.bin` as the **File**, and press **Program**.
6. When it says it's done, unplug the device and press the red key once to turn it on. If the screen
   stays dark, press the red key twice to turn it off, then once more.

The file doesn't go through Practice Log's own site, which needs no extra permission for this.

## Put the original software back

**An exact copy**, made before installing. This needs [Python](https://www.python.org/downloads/).
With the device connected as in step 3, run:

```
pip install esptool
python -m esptool --chip esp32s3 read-flash 0 0x1000000 original.bin
```

The copy holds everything on the device, including any Wi‑Fi password you gave it, so keep it
to yourself. To put it back, follow steps 3 to 6 with `original.bin` instead.

**Without a copy**, look for Chain Captain on [M5Burner](https://burner.m5stack.com/), M5Stack's own
installer, which also runs in Chrome. The original software is called "User Demo". Its source is in
[M5Stack's repository](https://github.com/m5stack/M5Chain-Captain-UserDemo), with steps to build it.

The device can always be put in the state of step 3, whatever is on it, so a failed install can be
repeated.

## Build it

Needs Python 3.10 or later. The first time, it downloads its tools, which take about 6 GB of disk.

```
cd device
pip install platformio==6.2.0
pio run                     # makes .pio/build/chain-captain/firmware.factory.bin
pio run --target upload     # or straight to a connected device
```

`.github/workflows/device.yml` does the same for each change in this folder. `npm test` and the
Vercel build use nothing here.

## Check it without the device

```
make -C device/preview                 # needs a C++ compiler
node device/preview/compare.mjs        # needs Playwright with Chromium
```

The first runs the device's own drawing code on a computer. It checks that digits don't shift and that
only what changed is sent to the screen, and saves both screens in `preview/out/`. The second compares
them with the design's code, `preview/mockup.js`, and saves `compare.png`: the design, ours, and
the difference.

## Files

- `src/main.cpp`: the keys, the screen and the battery. The only file that needs the device.
- `src/screens.cpp`: what the screens look like.
- `src/session.cpp`: the made-up session.
- `src/canvas.cpp`: smooth shapes and letters, and finding what changed between two pictures.
- `src/fonts.cpp`: the app's two fonts as pictures of letters, made by `tools/make-fonts.py`.
