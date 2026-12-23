<script lang="ts">
	import { onMount } from 'svelte';
	import * as THREE from 'three';
	import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
	import { STLExporter } from 'three/examples/jsm/exporters/STLExporter.js';
	import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
	import * as opentype from 'opentype.js';
	import { buildNameplate, nameplateSizeMm, NAMEPLATE_FONTS } from '../geometry.js';
	import { letterHeightMm, plateFit, shortLetters, type PlateLimits, type PreviewFit } from '../limits.js';
	import type { Bed } from '../fit.js';

	import '@fontsource/lobster';
	import '@fontsource/permanent-marker';
	import '@fontsource/pacifico';
	import '@fontsource/mochiy-pop-one';
	import '@fontsource/creepster';
	import '@fontsource/dancing-script';
	import '@fontsource/roboto';
	import '@fontsource/bangers';

	let {
		text = 'something',
		font = 'Pacifico',
		colorHex = '#5b9bd5',
		roughness = 0.4,
		translucent = false,
		onExportSTL,
		onSnapshotReady,
		onTooWide,
		onFit,
		limits,
		bed,
		asPrinted,
		fontUrl = (file: string) => `/fonts/${file}`
	}: {
		text: string;
		font: string;
		colorHex: string;
		roughness?: number;
		/** Draw the plate as see-through filament tinted colorHex, in front of a light striped backdrop (on the dark
		 *  one a see-through plate would only look dark). */
		translucent?: boolean;
		onExportSTL?: (exportFn: () => Promise<void>) => void;
		onSnapshotReady?: (snapshotFn: () => string) => void;
		/** Site size over MAX_WIDTH_MM (300 mm): the older rule, kept for callers that have not moved to onFit. */
		onTooWide?: (tooWide: boolean) => void;
		/** The plate's print fit under `limits` on `bed` (plateFit) with its printed letter height and whether the
		 *  designer should warn (shortLetters), after every rebuild; null for empty text. */
		onFit?: (fit: PreviewFit | null) => void;
		limits?: PlateLimits;
		bed?: Bed;
		/** Draw the plate as printed: length and height scaled by the print fit, depth kept at 1 in. Default: on when
		 *  onFit is given. Only the drawing (and the snapshot) changes; exportSTL still writes the site-size plate. */
		asPrinted?: boolean;
		/** URL the browser fetches a font file from (a value of NAMEPLATE_FONTS). The app serves the files in
		 *  this package's fonts/ folder; the default expects them at /fonts/. */
		fontUrl?: (file: string) => string;
	} = $props();

	let container: HTMLDivElement;
	let updateSceneFn: (() => void) | null = null;
	let updateMaterialFn: (() => void) | null = null;

	// Reactively trigger full scene rebuild when text/font change
	$effect(() => {
		text;
		font;
		translucent; // another kind of material and backdrop: rebuilt
		if (updateSceneFn) {
			updateSceneFn();
		}
	});

	// Reactively update just materials when color/roughness change
	$effect(() => {
		colorHex;
		roughness;
		if (updateMaterialFn) {
			// (translucent is handled by the rebuild above)
			updateMaterialFn();
		}
	});

	const fonts: Record<string, { path: string }> = Object.fromEntries(
		Object.entries(NAMEPLATE_FONTS).map(([name, file]) => [name, { path: fontUrl(file) }])
	);

	// Create ridge normal map once at startup (not per-material)
	let ridgeNormalMap: THREE.Texture | null = null;

	onMount(() => {
		const scene = new THREE.Scene();
		scene.background = new THREE.Color(0x222222);

		const aspect = container.clientWidth / container.clientHeight;
		const perspectiveCamera = new THREE.PerspectiveCamera(75, aspect, 0.1, 1000);
		perspectiveCamera.position.set(0, 0, 3.5);

		const renderer = new THREE.WebGLRenderer({ antialias: true });
		renderer.setSize(container.clientWidth, container.clientHeight);
		renderer.toneMapping = THREE.ACESFilmicToneMapping;
		renderer.toneMappingExposure = 0.7;
		container.appendChild(renderer.domElement);

		// Studio environment map for realistic PBR reflections
		const pmremGenerator = new THREE.PMREMGenerator(renderer);
		const envTexture = pmremGenerator.fromScene(new RoomEnvironment()).texture;
		scene.environment = envTexture;
		scene.environmentIntensity = 0.5;
		pmremGenerator.dispose();

		const controls = new OrbitControls(perspectiveCamera, renderer.domElement);
		controls.enableDamping = true;

		// Three-point lighting
		const keyLight = new THREE.DirectionalLight(0xffffff, 1.5);
		keyLight.position.set(3, 4, 3);
		scene.add(keyLight);

		const fillLight = new THREE.DirectionalLight(0xffffff, 0.7);
		fillLight.position.set(-2, 2, 1);
		scene.add(fillLight);

		const rimLight = new THREE.DirectionalLight(0xccddff, 0.5);
		rimLight.position.set(-4, 1, -5);
		scene.add(rimLight);

		const ambientLight = new THREE.AmbientLight(0xffffff, 0.5);
		scene.add(ambientLight);

		// Holds text and base; scaled (x, y only) to the printed size when asPrinted. exportSTL clones the children,
		// not this group, so the export keeps site size.
		const plateGroup = new THREE.Group();
		scene.add(plateGroup);
		let textGroup: THREE.Group | null = null;
		let nameplateMesh: THREE.Mesh | null = null;
		let currentFont: any = null;
		let loadedFontName: string | null = null;
		let activeMaterials: THREE.MeshStandardMaterial[] = [];

		async function loadFont(fontName: string): Promise<any> {
			if (loadedFontName === fontName && currentFont) {
				return currentFont;
			}
			const fontConfig = fonts[fontName];
			if (!fontConfig) return null;
			try {
				const response = await fetch(fontConfig.path);
				const buffer = await response.arrayBuffer();
				currentFont = opentype.parse(buffer);
				loadedFontName = fontName;
				return currentFont;
			} catch (error) {
				console.error('Failed to load font:', error);
				return null;
			}
		}

		function ensureRidgeNormalMap(): THREE.Texture {
			if (ridgeNormalMap) return ridgeNormalMap;

			const canvas = document.createElement('canvas');
			canvas.width = 1024;
			canvas.height = 1024;
			const ctx = canvas.getContext('2d')!;

			const imageData = ctx.createImageData(1024, 1024);
			const data = imageData.data;

			const numRidges = 127;

			for (let y = 0; y < 1024; y++) {
				for (let x = 0; x < 1024; x++) {
					const idx = (y * 1024 + x) * 4;
					const ridgePhase = (y / 1024) * numRidges * Math.PI * 2;
					const ridgeIntensity = Math.sin(ridgePhase);
					data[idx] = Math.round(128 + ridgeIntensity * 100);
					data[idx + 1] = 128;
					data[idx + 2] = 200;
					data[idx + 3] = 255;
				}
			}

			ctx.putImageData(imageData, 0, 0);

			const texture = new THREE.CanvasTexture(canvas);
			texture.magFilter = THREE.LinearFilter;
			texture.minFilter = THREE.LinearMipMapLinearFilter;
			texture.wrapS = THREE.RepeatWrapping;
			texture.wrapT = THREE.RepeatWrapping;
			texture.repeat.set(2.5, 2.5);

			ridgeNormalMap = texture;
			return texture;
		}

		function remapUVsForRidges(geometry: THREE.BufferGeometry) {
			const normalAttr = geometry.attributes.normal;
			const posAttr = geometry.attributes.position;
			const uvAttr = geometry.attributes.uv;

			for (let i = 0; i < uvAttr.count; i++) {
				const nz = Math.abs(normalAttr.getZ(i));
				const x = posAttr.getX(i);

				if (nz > 0.5) {
					uvAttr.setXY(i, x, 0);
				} else {
					const y = posAttr.getY(i);
					const z = posAttr.getZ(i);
					uvAttr.setXY(i, y, z);
				}
			}
			uvAttr.needsUpdate = true;
		}

		/** Light diagonal stripes: something to see through the plate. */
		let stripes: THREE.Texture | null = null;
		function ensureStripes(): THREE.Texture {
			if (stripes) return stripes;
			const canvas = document.createElement('canvas');
			canvas.width = canvas.height = 512;
			const ctx = canvas.getContext('2d')!;
			ctx.fillStyle = '#f4f2ee';
			ctx.fillRect(0, 0, 512, 512);
			ctx.strokeStyle = '#d3cfc7';
			ctx.lineWidth = 16;
			for (let x = -512; x <= 512; x += 64) {
				ctx.beginPath();
				ctx.moveTo(x, 0);
				ctx.lineTo(x + 512, 512);
				ctx.stroke();
			}
			stripes = new THREE.CanvasTexture(canvas);
			stripes.colorSpace = THREE.SRGBColorSpace;
			return stripes;
		}

		function tint(material: THREE.MeshPhysicalMaterial) {
			// The filament colour tints what passes through; a paler surface colour keeps the plate from going opaque.
			material.attenuationColor.set(colorHex);
			material.color.set(colorHex).lerp(new THREE.Color(0xffffff), 0.45);
		}

		function createMaterial(): THREE.MeshStandardMaterial {
			const normalMap = ensureRidgeNormalMap();
			if (translucent) {
				const material = new THREE.MeshPhysicalMaterial({
					transmission: 0.92,
					thickness: 0.6,
					attenuationDistance: 0.7,
					ior: 1.46,
					roughness: 0.22,
					metalness: 0,
					normalMap,
					normalScale: new THREE.Vector2(0.6, 0.6)
				});
				tint(material);
				return material;
			}

			const blendFactor = roughness;
			const metalness = 0.5 * (1 - blendFactor);
			const roughnessValue = 0.15 + (0.5 - 0.15) * blendFactor;

			return new THREE.MeshStandardMaterial({
				color: new THREE.Color(colorHex),
				metalness,
				roughness: roughnessValue,
				normalMap,
				normalScale: new THREE.Vector2(2.5, 2.5)
			});
		}

		function updateMaterials() {
			const blendFactor = roughness;
			const metalness = 0.5 * (1 - blendFactor);
			const roughnessValue = 0.15 + (0.5 - 0.15) * blendFactor;
			const newColor = new THREE.Color(colorHex);

			for (const mat of activeMaterials) {
				if (mat instanceof THREE.MeshPhysicalMaterial) {
					tint(mat);
					continue;
				}
				mat.color.copy(newColor);
				mat.metalness = metalness;
				mat.roughness = roughnessValue;
				mat.needsUpdate = true;
			}
		}

		async function updateScene() {
			if (textGroup) {
				plateGroup.remove(textGroup);
				textGroup = null;
			}
			if (nameplateMesh) {
				plateGroup.remove(nameplateMesh);
				nameplateMesh = null;
			}
			activeMaterials = [];
			scene.background = translucent ? ensureStripes() : new THREE.Color(0x222222);

			if (!text) {
				onTooWide?.(false);
				onFit?.(null);
				return;
			}

			const otFont = await loadFont(font);
			if (!otFont) return;

			const plate = buildNameplate(otFont, text);
			if (!plate) return;
			onTooWide?.(plate.tooWide);
			let printScale = 1;
			if (onFit || asPrinted) {
				const size = nameplateSizeMm(plate);
				const fit = plateFit(size.x, size.y, { limits, bed });
				const letterMm = letterHeightMm(otFont, fit.scale);
				onFit?.({ ...fit, letterMm, shortLetters: shortLetters(fit, letterMm) });
				if (asPrinted ?? !!onFit) printScale = fit.scale;
			}
			plateGroup.scale.set(printScale, printScale, 1);

			const textMaterial = createMaterial();
			activeMaterials.push(textMaterial);
			textGroup = new THREE.Group();
			for (const geometry of [plate.text, ...plate.supports]) {
				remapUVsForRidges(geometry);
				textGroup.add(new THREE.Mesh(geometry, textMaterial));
			}
			plateGroup.add(textGroup);

			remapUVsForRidges(plate.base);
			const baseMaterial = createMaterial();
			activeMaterials.push(baseMaterial);
			nameplateMesh = new THREE.Mesh(plate.base, baseMaterial);
			plateGroup.add(nameplateMesh);
		}

		updateScene();

		// Animation loop
		function animate() {
			requestAnimationFrame(animate);
			controls.update();
			renderer.render(scene, perspectiveCamera);
		}
		animate();

		// Handle resize
		function handleResize() {
			const newAspect = container.clientWidth / container.clientHeight;
			perspectiveCamera.aspect = newAspect;
			perspectiveCamera.updateProjectionMatrix();
			renderer.setSize(container.clientWidth, container.clientHeight);
		}
		window.addEventListener('resize', handleResize);

		// Resize observer for container size changes
		const resizeObserver = new ResizeObserver(() => {
			handleResize();
		});
		resizeObserver.observe(container);

		// STL Export function
		async function exportSTL() {
			const exportGroup = new THREE.Group();

			if (textGroup) {
				exportGroup.add(textGroup.clone());
			}
			if (nameplateMesh) {
				exportGroup.add(nameplateMesh.clone());
			}

			if (exportGroup.children.length === 0) {
				alert('No geometry to export');
				return;
			}

			// Clones carry the scene's world matrices (plateGroup's print scale): recompute them from exportGroup.
			exportGroup.updateMatrixWorld(true);
			const exporter = new STLExporter();
			const stlString = exporter.parse(exportGroup, { binary: false });
			const blob = new Blob([stlString], { type: 'application/octet-stream' });

			if ('showSaveFilePicker' in window) {
				try {
					const handle = await (window as any).showSaveFilePicker({
						suggestedName: `${text || 'nameplate'}.stl`,
						types: [
							{
								description: 'STL File',
								accept: { 'application/octet-stream': ['.stl'] }
							}
						]
					});
					const writable = await handle.createWritable();
					await writable.write(blob);
					await writable.close();
				} catch (err: any) {
					if (err.name !== 'AbortError') {
						console.error('Export failed:', err);
					}
				}
			} else {
				const url = URL.createObjectURL(blob);
				const a = document.createElement('a');
				a.href = url;
				a.download = `${text || 'nameplate'}.stl`;
				a.click();
				URL.revokeObjectURL(url);
			}
		}

		// Snapshot: render one frame and return as data URL
		function getSnapshot(): string {
			renderer.render(scene, perspectiveCamera);
			return renderer.domElement.toDataURL('image/webp', 0.8);
		}

		// Expose export function to parent
		if (onExportSTL) {
			onExportSTL(exportSTL);
		}

		// Expose snapshot function to parent
		if (onSnapshotReady) {
			onSnapshotReady(getSnapshot);
		}

		// Expose functions for $effect reactivity
		updateSceneFn = updateScene;
		updateMaterialFn = updateMaterials;

		return () => {
			updateSceneFn = null;
			updateMaterialFn = null;
			window.removeEventListener('resize', handleResize);
			resizeObserver.disconnect();
			renderer.dispose();
			controls.dispose();
		};
	});
</script>

<div class="nameplate-viewport" bind:this={container}></div>

<style>
	.nameplate-viewport {
		width: 100%;
		height: 100%;
	}
</style>
