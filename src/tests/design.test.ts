import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { defaultSettings, effectiveTheme } from '../domain/defaults.ts';

const css = readFileSync('src/styles/tokens.css', 'utf8');
const block = (from: string) => { const s = css.slice(css.indexOf(from)); return Object.fromEntries([...s.slice(0, s.indexOf('\n}')).matchAll(/--([a-z0-9-]+): (#[0-9A-F]{6})/g)].map((m) => [m[1]!, m[2]!])); };
const light = block(':root {'), dark = block(":root[data-theme='dark'] {");
const lum = (hex: string) => { const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!; };
const contrast = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x! + 0.05) / (y! + 0.05); };
const TEXT: [string, string][] = [
  ...['background', 'surface', 'surface-secondary'].flatMap((bg) => ['text', 'text-secondary', 'primary', 'accent-strong', 'success', 'danger'].map((fg) => [fg, bg] as [string, string])),
  ['on-primary', 'primary'], ['on-primary', 'primary-hover'], ['primary', 'primary-soft'], ['success', 'primary-soft'], ['text', 'primary-soft'], ['text-secondary', 'primary-soft'], ['accent-strong', 'accent-soft'], ['text', 'accent-soft'], ['warning-text', 'gold-soft'], ['text', 'gold-soft'], ['warning', 'surface'], ['warning', 'background'],
];
const SHAPES: [string, string][] = ['background', 'surface'].flatMap((bg) => ['border-strong', 'accent', 'focus', 'series-1', 'series-2', 'figure-a', 'figure-b', 'figure-c'].map((fg) => [fg, bg] as [string, string]));

describe('design tokens', () => {
  it('uses exactly the agreed light palette', () => {
    expect(light).toMatchObject({ background: '#FAF8F0', surface: '#FFFEFA', 'surface-secondary': '#EEEBDC', primary: '#254D39', 'primary-hover': '#1C3D2C', 'primary-soft': '#DDE8D5', accent: '#D96C36', 'accent-strong': '#994623', 'accent-soft': '#F5DEC8', gold: '#F2C66D', 'gold-soft': '#F3E6C9', sage: '#829C74', text: '#292E27', 'text-secondary': '#62675D', border: '#E0DDD0', success: '#346B47', warning: '#916019', danger: '#A43E32' });
  });
  it('defines the same names for the dark theme', () => expect(Object.keys(dark).sort()).toEqual(Object.keys(light).sort()));
  for (const [name, theme] of [['light', light], ['dark', dark]] as const) {
    it(`keeps text readable in the ${name} theme (4.5:1)`, () => expect(TEXT.map(([f, b]) => [f, b, Number(contrast(theme[f]!, theme[b]!).toFixed(2))]).filter((x) => (x[2] as number) < 4.5)).toEqual([]));
    it(`keeps controls and figures distinguishable in the ${name} theme (3:1)`, () => expect(SHAPES.map(([f, b]) => [f, b, Number(contrast(theme[f]!, theme[b]!).toFixed(2))]).filter((x) => (x[2] as number) < 3)).toEqual([]));
  }
  it('keeps colours out of the other style sheets and components', () => {
    const files = [...readdirSync('src/styles').filter((f) => f !== 'tokens.css').map((f) => `src/styles/${f}`), ...readdirSync('src', { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.tsx')).map((f) => `src/${f}`)];
    for (const f of files) expect(readFileSync(f, 'utf8').replace(/@media print \{[\s\S]*?\n\}/g, '').match(/#[0-9a-fA-F]{6}\b|#(?:fff|000)\b(?!')/g) ?? [], f).toEqual([]);
  });
});
describe('theme', () => {
  it('is light for new learners and ignores the default stored by earlier versions', () => {
    expect(effectiveTheme(defaultSettings())).toBe('light');
    expect(effectiveTheme({ theme: 'system', themeSetAt: '' })).toBe('light');
    expect(effectiveTheme({ theme: 'system', themeSetAt: '2027-01-01T00:00:00Z' })).toBe('system');
    expect(effectiveTheme({ theme: 'dark', themeSetAt: '' })).toBe('dark');
  });
});
