import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const css = readFileSync(new URL('../public/styles.css', import.meta.url), 'utf8');

/** WCAG relative luminance of '#rrggbb'. */
function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

test('neighbouring levels of the year map can be told apart in both themes', () => {
  // Each level is set twice: light first, then dark.
  const levels = [0, 1, 2, 3, 4, 5].map((n) => [...css.matchAll(new RegExp(`--heat-${n}: (#[0-9a-f]{6});`, 'g'))].map((m) => m[1]));
  for (const [i, theme] of ['light', 'dark'].entries()) {
    const steps = levels.map((values) => {
      assert.equal(values.length, 2);
      return luminance(values[i]) + 0.05;
    });
    for (let n = 1; n < steps.length; n++) {
      // Always the same way: darker for more time in light mode, lighter in dark mode.
      const contrast = theme === 'light' ? steps[n - 1] / steps[n] : steps[n] / steps[n - 1];
      const least = n === 1 ? 1.4 : 1.25;
      assert.ok(contrast >= least, `${theme}: level ${n} is ${contrast.toFixed(2)} to 1 against level ${n - 1}, not ${least}`);
    }
  }
});
