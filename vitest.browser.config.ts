// Browser (WebGL) test of the Svelte preview. Fonts load from /fonts/, which Vite serves from this folder.
import { defineConfig } from 'vitest/config';
import { playwright } from '@vitest/browser-playwright';
import { svelte } from '@sveltejs/vite-plugin-svelte';

export default defineConfig({
	plugins: [svelte()],
	test: {
		expect: { requireAssertions: true },
		include: ['test/**/*.svelte.spec.ts'],
		browser: {
			enabled: true,
			provider: playwright(),
			instances: [{ browser: 'chromium', headless: true }]
		}
	}
});
