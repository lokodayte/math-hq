import type { Page } from '@playwright/test';

/**
 * WCAG checks that can be measured in the finished page: names, headings, ids, target size and text contrast.
 * They do not replace a person using a screen reader.
 */
export const auditPage = (page: Page): Promise<string[]> => page.evaluate(() => {
  const out: string[] = [], seen = (e: Element) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && !e.closest('[aria-hidden=true], [inert]') && (e as HTMLElement).checkVisibility({ opacityProperty: true }); };
  const where = (e: Element) => `<${e.tagName.toLowerCase()} class="${e.getAttribute('class') ?? ''}"> ${(e.textContent ?? '').trim().slice(0, 30)}`;
  const text = (e: Element | null): string => { if (!e) return ''; const c = e.cloneNode(true) as Element; c.querySelectorAll('[aria-hidden=true]').forEach((x) => x.remove()); return (c.textContent ?? '').trim() || (e.querySelector('[role=img][aria-label]')?.getAttribute('aria-label') ?? ''); };
  const name = (e: Element) => e.getAttribute('aria-label') || (e.getAttribute('aria-labelledby') ?? '').split(' ').map((id) => text(document.getElementById(id))).join('') || [...((e as HTMLInputElement).labels ?? [])].map(text).join('') || (/^(INPUT|SELECT|TEXTAREA)$/.test(e.tagName) ? '' : text(e)) || e.getAttribute('title') || '';
  for (const e of document.querySelectorAll('a[href], button, input, select, textarea, summary, [role=slider], [role=button], [role=img], [tabindex="0"]')) if (seen(e) && !name(e)) out.push(`no name: ${where(e)}`);
  const ids = [...document.querySelectorAll('[id]')].map((e) => e.id); for (const id of new Set(ids.filter((x, i) => ids.indexOf(x) !== i))) out.push(`repeated id: ${id}`);
  const heads = [...document.querySelectorAll('h1, h2, h3, h4, h5')].filter(seen).map((e) => Number(e.tagName[1])); if (heads.filter((h) => h === 1).length !== 1) out.push(`h1 count: ${heads.filter((h) => h === 1).length}`);
  // Topics on the zoomed-out map are exempt: the same page offers them as a list and at full size after zooming in (2.5.8, equivalent control).
  for (const e of document.querySelectorAll('button, .btn, select, input:not([type=radio]):not([type=checkbox]):not([type=file]), [role=slider]')) { if (!seen(e)) continue; const r = e.getBoundingClientRect(); if (r.width < 24 || r.height < 24) if (!e.matches('.link, .sr-only, input[type=range], .map-node')) out.push(`small target ${Math.round(r.width)}x${Math.round(r.height)}: ${where(e)}`); }
  // Contrast is measured only where the background is a plain colour; text over a drawing is checked by eye.
  const parse = (c: string) => { const m = c.match(/[\d.]+/g)!.map(Number); return { rgb: m.slice(0, 3), a: m[3] ?? 1 }; }, lum = (c: number[]) => { const v = c.map((x) => x / 255).map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)); return 0.2126 * v[0]! + 0.7152 * v[1]! + 0.0722 * v[2]!; };
  const back = (e: Element | null): number[] | null => { for (let x = e; x; x = x.parentElement) { const s = getComputedStyle(x); if (s.backgroundImage !== 'none' || Number(s.opacity) < 1) return null; if (!/^rgb/.test(s.backgroundColor)) return null; const c = parse(s.backgroundColor); if (c.a === 1) return c.rgb; if (c.a > 0) return null; } return [255, 255, 255]; };
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), done = new Set<Element>();
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const e = n.parentElement!; if (!n.nodeValue!.trim() || done.has(e) || e.closest('svg, script, style, [aria-disabled=true], :disabled') || !seen(e)) continue; done.add(e);
    const s = getComputedStyle(e), fg = parse(s.color), bg = back(e); if (!bg || fg.a < 1 || !/^rgb/.test(s.color)) continue;
    const [a, b] = [lum(fg.rgb), lum(bg)].sort((p, q) => q - p), k = (a! + 0.05) / (b! + 0.05), size = parseFloat(s.fontSize), big = size >= 24 || (size >= 18.66 && Number(s.fontWeight) >= 700);
    if (k < (big ? 3 : 4.5) - 0.01) out.push(`contrast ${k.toFixed(2)}: ${where(e)}`);
  }
  return [...new Set(out)];
});
