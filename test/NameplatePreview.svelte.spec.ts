import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { NameplatePreview } from '../src/lib/svelte/index.js';
import type { PlateFit } from '../src/lib/index.js';

// The preview draws from the shared geometry module (src/lib/geometry.ts); this checks
// it still mounts, builds a plate, reports width and snapshots in a real browser with WebGL.
describe('NameplatePreview', () => {
	it('builds a plate, reports the 300 mm warning, and snapshots', async () => {
		const host = document.createElement('div');
		host.style.cssText = 'width: 600px; height: 300px';
		document.body.appendChild(host);

		const tooWide: boolean[] = [];
		let snapshot: (() => string) | null = null;
		const props = {
			text: 'Hello',
			font: 'Lobster',
			colorHex: '#d94f4f',
			onTooWide: (w: boolean) => tooWide.push(w),
			onSnapshotReady: (fn: () => string) => (snapshot = fn)
		};
		const { rerender } = render(NameplatePreview, { target: host, props });

		await expect.poll(() => tooWide.length, { timeout: 10000 }).toBeGreaterThan(0);
		expect(tooWide.at(-1)).toBe(false);

		await rerender({ ...props, text: 'Mr. Example', font: 'Roboto' });
		await expect.poll(() => tooWide.at(-1), { timeout: 10000 }).toBe(true);

		expect(snapshot).not.toBeNull();
		const url = snapshot!();
		expect(url.startsWith('data:image/')).toBe(true);
		// the plate is actually drawn: a good share of pixels differ from the background corner
		const img = new Image();
		img.src = url;
		await img.decode();
		const c = document.createElement('canvas');
		c.width = img.width;
		c.height = img.height;
		const ctx = c.getContext('2d')!;
		ctx.drawImage(img, 0, 0);
		const px = ctx.getImageData(0, 0, c.width, c.height).data;
		let drawn = 0;
		for (let i = 0; i < px.length; i += 4) {
			const d = Math.abs(px[i] - px[0]) + Math.abs(px[i + 1] - px[1]) + Math.abs(px[i + 2] - px[2]);
			if (d > 30) drawn++;
		}
		expect(drawn / (px.length / 4)).toBeGreaterThan(0.02);
		expect(host.querySelector('canvas')).not.toBeNull();
	});

	it('reports the print fit under the plate limits', async () => {
		const host = document.createElement('div');
		host.style.cssText = 'width: 600px; height: 300px';
		document.body.appendChild(host);
		const fits: (PlateFit | null)[] = [];
		const props = { text: 'Nyree', font: 'Lobster', colorHex: '#d94f4f', onFit: (f: PlateFit | null) => fits.push(f) };
		const { rerender } = render(NameplatePreview, { target: host, props });
		await expect.poll(() => fits.length, { timeout: 10000 }).toBeGreaterThan(0);
		const ok = fits.at(-1)!;
		expect(ok.ok).toBe(true);
		if (ok.ok) expect(ok.mm[1]).toBeLessThanOrEqual(63.5 + 1e-6);

		await rerender({ ...props, text: 'WWWWWWWWWWWWWWWWWWWW' });
		await expect.poll(() => fits.at(-1)?.ok, { timeout: 10000 }).toBe(false);

		await rerender({ ...props, text: '' });
		await expect.poll(() => fits.at(-1), { timeout: 10000 }).toBeNull();
	});
});
