import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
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
		// The camera frames whatever it is given, so pixels do not show the scale: read it off the plate's group.
		const add = vi.spyOn(THREE.Scene.prototype, 'add');
		async function mount(asPrinted: boolean) {
			add.mockClear();
			const fits: (PreviewFit | null)[] = [];
			render(NameplatePreview, {
				text: 'Al',
				font: 'Roboto',
				colorHex: '#d94f4f',
				asPrinted,
				onFit: (f: PreviewFit | null) => fits.push(f)
			});
			await expect.poll(() => fits.length, { timeout: 10000 }).toBeGreaterThan(0);
			expect(fits.at(-1)).toMatchObject({ ok: true, scale: 1.5, reason: 'short word' });
			const plate = add.mock.calls.flat().find((o) => o instanceof THREE.Group)!;
			await expect.poll(() => plate.children.length, { timeout: 10000 }).toBeGreaterThan(0);
			return plate.scale.toArray();
		}
		expect(await mount(false)).toEqual([1, 1, 1]);
		expect(await mount(true)).toEqual([1.5, 1.5, 1]);
		add.mockRestore();
	});

	it('builds a translucent plate from see-through material, and only one after quick changes', async () => {
		const add = vi.spyOn(THREE.Scene.prototype, 'add');
		const props = { text: 'Al', font: 'Roboto', colorHex: '#d94f4f', translucent: true };
		const { rerender } = render(NameplatePreview, props);
		const plate = add.mock.calls.flat().find((o) => o instanceof THREE.Group)!;
		// Changed again before the first font has loaded: the overtaken build must add nothing.
		await rerender({ ...props, font: 'Lobster' });
		await expect.poll(() => plate.children.length, { timeout: 10000 }).toBe(2);
		await new Promise((r) => setTimeout(r, 500));
		expect(plate.children.length).toBe(2);
		const mesh = plate.children.find((o) => o instanceof THREE.Mesh) as THREE.Mesh;
		expect(mesh.material).toBeInstanceOf(THREE.MeshPhysicalMaterial);
		add.mockRestore();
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
