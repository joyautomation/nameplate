import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { NameplatePreview } from '../src/lib/svelte/index.js';
import type { PreviewFit } from '../src/lib/index.js';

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
		const fits: (PreviewFit | null)[] = [];
		const props = {
			text: 'Nyree',
			font: 'Lobster',
			colorHex: '#d94f4f',
			onFit: (f: PreviewFit | null) => fits.push(f)
		};
		const { rerender } = render(NameplatePreview, { target: host, props });
		await expect.poll(() => fits.length, { timeout: 10000 }).toBeGreaterThan(0);
		expect(fits.at(-1)).toMatchObject({ ok: true, shortLetters: false });
		expect(fits.at(-1)!.letterMm).toBeGreaterThan(25.4);

		// 20 W's are far over 15 in at site size: shrunk to 381 mm, not refused; the capitals print short
		await rerender({ ...props, text: 'WWWWWWWWWWWWWWWWWWWW' });
		await expect.poll(() => fits.at(-1)?.mm[0], { timeout: 10000 }).toBeCloseTo(381, 6);
		expect(fits.at(-1)).toMatchObject({ reason: 'max length', shortLetters: true });

		// too tall for the bed at 15 in (refused by v0.3.0): shrunk until it fits, with the warning
		await rerender({ ...props, text: 'Happy Birthday!!', font: 'Pacifico' });
		await expect.poll(() => fits.at(-1)?.reason, { timeout: 10000 }).toBe('too tall');
		expect(fits.at(-1)).toMatchObject({ ok: true, shortLetters: true });
		expect(fits.at(-1)!.mm[0]).toBeLessThan(381);

		await rerender({ ...props, text: '' });
		await expect.poll(() => fits.at(-1), { timeout: 10000 }).toBeNull();
	});

	it('draws the plate as printed (a short word 1.5x longer), and not when asPrinted is false', async () => {
		/** Width in pixels of what is drawn, in a snapshot. */
		async function drawnWidth(snapshot: () => string) {
			const img = new Image();
			img.src = snapshot();
			await img.decode();
			const c = document.createElement('canvas');
			c.width = img.width;
			c.height = img.height;
			const ctx = c.getContext('2d')!;
			ctx.drawImage(img, 0, 0);
			const px = ctx.getImageData(0, 0, c.width, c.height).data;
			let lo = c.width,
				hi = -1;
			for (let y = 0; y < c.height; y++)
				for (let x = 0; x < c.width; x++) {
					const i = (y * c.width + x) * 4;
					if (Math.abs(px[i] - px[0]) + Math.abs(px[i + 1] - px[1]) + Math.abs(px[i + 2] - px[2]) > 30) {
						lo = Math.min(lo, x);
						hi = Math.max(hi, x);
					}
				}
			return hi - lo;
		}
		async function mount(asPrinted: boolean) {
			const host = document.createElement('div');
			host.style.cssText = 'width: 800px; height: 400px';
			document.body.appendChild(host);
			const fits: (PreviewFit | null)[] = [];
			let snapshot: (() => string) | null = null;
			render(NameplatePreview, {
				target: host,
				props: {
					text: 'Al',
					font: 'Roboto',
					colorHex: '#d94f4f',
					asPrinted,
					onFit: (f: PreviewFit | null) => fits.push(f),
					onSnapshotReady: (fn: () => string) => (snapshot = fn)
				}
			});
			await expect.poll(() => fits.length, { timeout: 10000 }).toBeGreaterThan(0);
			const fit = fits.at(-1)!;
			expect(fit).toMatchObject({ ok: true, scale: 1.5, reason: 'short word' });
			return drawnWidth(snapshot!);
		}
		const site = await mount(false);
		const printed = await mount(true);
		expect(site).toBeGreaterThan(20);
		expect(printed / site).toBeGreaterThan(1.35);
		expect(printed / site).toBeLessThan(1.65);
	});

	it('exports the STL at site size even while drawing the plate as printed', async () => {
		/** x extent of an ASCII STL. */
		const xExtent = (stl: string) => {
			const xs = [...stl.matchAll(/vertex\s+(\S+)/g)].map((m) => Number(m[1]));
			return Math.max(...xs) - Math.min(...xs);
		};
		async function exported(asPrinted: boolean) {
			let written = '';
			// eslint-disable-next-line @typescript-eslint/no-explicit-any
			(window as any).showSaveFilePicker = async () => ({
				createWritable: async () => ({
					write: async (b: Blob) => (written = await b.text()),
					close: async () => {}
				})
			});
			const host = document.createElement('div');
			host.style.cssText = 'width: 600px; height: 300px';
			document.body.appendChild(host);
			const fits: (PreviewFit | null)[] = [];
			let exportFn: (() => Promise<void>) | null = null;
			render(NameplatePreview, {
				target: host,
				props: {
					text: 'Al',
					font: 'Roboto',
					colorHex: '#d94f4f',
					asPrinted,
					onFit: (f: PreviewFit | null) => fits.push(f),
					onExportSTL: (fn: () => Promise<void>) => (exportFn = fn)
				}
			});
			await expect.poll(() => fits.length, { timeout: 10000 }).toBeGreaterThan(0);
			expect(fits.at(-1)).toMatchObject({ ok: true, scale: 1.5 });
			await exportFn!();
			// eslint-disable-next-line @typescript-eslint/no-explicit-any
			delete (window as any).showSaveFilePicker;
			return xExtent(written);
		}
		const site = await exported(false);
		const printed = await exported(true);
		expect(site).toBeGreaterThan(0);
		expect(printed).toBeCloseTo(site, 6);
	});
});
