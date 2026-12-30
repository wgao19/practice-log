// Compares our screens with the design's own code, pixel by pixel, at 240×240.
// Run `make` first. Needs Playwright with Chromium. Saves out/compare.png: design, ours, difference.
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const here = (path) => new URL(path, import.meta.url);
const { chromium } = createRequire(import.meta.url)('playwright');
const base64 = (path) => readFileSync(here(path)).toString('base64');
const font = (family, file) => `@font-face { font-family: ${family}; font-weight: 100 900;
  src: url(data:font/woff2;base64,${base64(`../../public/fonts/${file}`)}) }`;

// What preview.cpp drew: 47:12 played, after a break from minute 17 to 23, 0.7 seconds after
// turning on. The paused screen is 4 minutes later.
const elapsed = 53.2, whole = elapsed * 1.25;
const both = { journal: 'Early music', instrument: 'Viola', bat: 0.8, secs: 47 * 60 + 12 };
const screens = [
  { name: 'practicing', ...both, state: 'run', t: 0.7, frac: elapsed / whole, parts: [[17 / whole, 23 / whole]] },
  { name: 'paused', ...both, state: 'pause', t: 240.7, rest: 240 },
];

const browser = await chromium.launch();
const page = await browser.newPage();
await page.setContent(`<style>
  ${font('XC', 'sofia-sans-extra-condensed-latin-wght-normal.woff2')}
  ${font('Sans', 'sofia-sans-latin-wght-normal.woff2')}</style>`);
await page.addScriptTag({ content: `${readFileSync(here('mockup.js'), 'utf8')}; window.draw = draw;` });

const result = await page.evaluate(async ({ screens, ours }) => {
  await Promise.all(['800 118px XC', '700 48px XC', '600 20px Sans'].map((f) => document.fonts.load(f)));
  const canvas = (width, height) => Object.assign(document.createElement('canvas'), { width, height });
  const sheet = canvas(3 * 490 - 10, screens.length * 490 - 10), paper = sheet.getContext('2d');
  paper.fillStyle = '#777';
  paper.fillRect(0, 0, sheet.width, sheet.height);
  paper.imageSmoothingEnabled = false;

  const numbers = screens.map((screen, row) => {
    const design = canvas(240, 240), device = canvas(240, 240), difference = canvas(240, 240);
    draw(design, screen);
    const wanted = design.getContext('2d').getImageData(0, 0, 240, 240);
    const got = new ImageData(240, 240), diff = new ImageData(240, 240);
    const bytes = Uint8Array.from(atob(ours[row]), (c) => c.charCodeAt(0)).slice(-240 * 240 * 3);
    let slight = 0, clear = 0, total = 0;
    for (let i = 0; i < 240 * 240; i++) {
      let most = 0;
      for (let c = 0; c < 3; c++) {
        got.data[i * 4 + c] = bytes[i * 3 + c];
        const by = Math.abs(bytes[i * 3 + c] - wanted.data[i * 4 + c]);
        diff.data[i * 4 + c] = by;
        most = Math.max(most, by);
        total += by;
      }
      got.data[i * 4 + 3] = diff.data[i * 4 + 3] = 255;
      if (most > 16) slight++;
      if (most > 96) clear++;
    }
    device.getContext('2d').putImageData(got, 0, 0);
    difference.getContext('2d').putImageData(diff, 0, 0);
    [design, device, difference].forEach((c, i) => paper.drawImage(c, i * 490, row * 490, 480, 480));
    const percent = (n) => `${(n / 576).toFixed(2)}%`;
    return `${screen.name}: ${percent(slight)} of pixels differ by more than 16 of 255, ${percent(clear)} by more `
      + `than 96. On average ${(total / 172800).toFixed(2)}.`;
  });
  return { numbers, png: sheet.toDataURL().split(',')[1] };
}, { screens, ours: screens.map(({ name }) => base64(`out/${name}.ppm`)) });

await browser.close();
writeFileSync(here('out/compare.png'), Buffer.from(result.png, 'base64'));
console.log(result.numbers.join('\n'));
