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
		fontUrl = (file: string) => `/fonts/${file}`,
		woodUrl
	}: {
		text: string;
		font: string;
		colorHex: string;
		roughness?: number;
		/** Draw the plate as see-through filament tinted colorHex: the table shows through it. */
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
		/** The table's picture, if not the package's own oak. */
		woodUrl?: string;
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
		scene.background = new THREE.Color(0xb8a387); // the table's colour, should the camera see past it

		const aspect = container.clientWidth / container.clientHeight;
		const perspectiveCamera = new THREE.PerspectiveCamera(30, aspect, 0.1, 1000);
		// Looking down on the table from the front, a little to one side.
		perspectiveCamera.position.set(-2.2, 3.2, 6.5);

		const renderer = new THREE.WebGLRenderer({ antialias: true });
		renderer.setSize(container.clientWidth, container.clientHeight);
		renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
		renderer.toneMapping = THREE.NeutralToneMapping; // keeps filament colours true
		renderer.shadowMap.enabled = true;
		renderer.shadowMap.type = THREE.PCFSoftShadowMap;
		container.appendChild(renderer.domElement);

		// Studio environment map for realistic PBR reflections
		const pmremGenerator = new THREE.PMREMGenerator(renderer);
		const envTarget = pmremGenerator.fromScene(new RoomEnvironment());
		scene.environment = envTarget.texture;
		scene.environmentIntensity = 0.3;
		pmremGenerator.dispose();

		const controls = new OrbitControls(perspectiveCamera, renderer.domElement);
		controls.enableDamping = true;
		controls.maxPolarAngle = Math.PI * 0.36; // no lower than the first view, so the table's far edge never shows

		// A warm key light from the left, a little behind, casts the shadow forward; the sky/table light fills the rest.
		const keyLight = new THREE.DirectionalLight(0xfff4e6, 2.4);
		keyLight.castShadow = true;
		keyLight.shadow.mapSize.set(2048, 2048);
		keyLight.shadow.radius = 6;
		keyLight.shadow.bias = -0.0005;
		keyLight.shadow.normalBias = 0.02;
		scene.add(keyLight, keyLight.target);
		scene.add(new THREE.HemisphereLight(0xffffff, 0xb59a75, 0.45));

		// A flat wood colour until the picture arrives (and if it never does).
		const tableMaterial = new THREE.MeshStandardMaterial({ color: 0xb8a387, roughness: 0.75 });
		const table = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), tableMaterial);
		table.rotation.x = -Math.PI / 2;
		table.receiveShadow = true;
		scene.add(table);

		// Oak veneer (textures/LICENSE.txt), one picture per 2 m of table as in the Blender product shots.
		const WOOD_TILE = 2000 / 63.5; // in preview units of 63.5 mm
		const wood = new THREE.TextureLoader().load(
			woodUrl ?? new URL('../textures/oak.jpg', import.meta.url).href,
			(texture) => {
				tableMaterial.map = texture;
				tableMaterial.color.setScalar(1);
				tableMaterial.needsUpdate = true;
			}
		);
		wood.colorSpace = THREE.SRGBColorSpace;
		wood.wrapS = wood.wrapT = THREE.RepeatWrapping;
		wood.anisotropy = 8;
		wood.center.set(0.5, 0.5);
		wood.rotation = Math.PI / 5; // the grain runs across the table at a slant

		/** Put the table under the plate, size light and shadow to it, and set the camera's distance to frame it,
		 *  keeping the direction the viewer has turned to and `zoom` times the framing distance. */
		let framedDistance = 0;
		function frame(zoom = 1) {
			// A hidden container has no shape: framing to it would leave the camera at NaN for good.
			if (!container.clientWidth || !container.clientHeight) return;
			plateGroup.updateMatrixWorld(true);
			const box = new THREE.Box3().setFromObject(plateGroup);
			if (box.isEmpty()) return;
			const size = box.getSize(new THREE.Vector3());
			const centre = box.getCenter(new THREE.Vector3());
			const span = Math.max(size.x, size.y * 2);

			keyLight.position.copy(centre).add(new THREE.Vector3(-0.6, 1, -0.25).multiplyScalar(span * 2));
			keyLight.target.position.copy(centre);
			const s = keyLight.shadow.camera;
			s.left = s.bottom = -span;
			s.right = s.top = span;
			s.near = 0.1;
			s.far = span * 6;
			s.updateProjectionMatrix();
			keyLight.shadow.intensity = translucent ? 0.45 : 0.85;

			const half = Math.tan(THREE.MathUtils.degToRad(perspectiveCamera.fov / 2));
			const distance =
				Math.max(size.x / (2 * half * perspectiveCamera.aspect), (size.y + size.z) / (2 * half)) * 1.2 +
				size.z / 2;
			framedDistance = distance;
			// Big enough that its edge stays out of view when zoomed all the way out, on tall screens too.
			const tableSize = Math.max(span * 30, distance * 10);
			table.position.set(centre.x, box.min.y - 0.002, centre.z);
			table.scale.setScalar(tableSize);
			wood.repeat.setScalar(tableSize / WOOD_TILE);
			const direction = perspectiveCamera.position.clone().sub(controls.target).normalize();
			controls.target.copy(centre);
			perspectiveCamera.position.copy(centre).addScaledVector(direction, distance * zoom);
			controls.minDistance = distance * 0.4;
			controls.maxDistance = distance * 2.5;
			controls.update();
		}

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

		function tint(material: THREE.MeshPhysicalMaterial) {
			// The filament colour tints what passes through; a paler surface colour keeps the plate from going opaque.
			material.attenuationColor.set(colorHex).lerp(new THREE.Color(0xffffff), 0.2);
			material.color.set(colorHex).lerp(new THREE.Color(0xffffff), 0.4);
			// Light scattered inside the plastic: without it the wood's warm colour swamps the filament's.
			material.emissive.set(colorHex);
			material.emissiveIntensity = 0.42;
		}

		function createMaterial(): THREE.MeshStandardMaterial {
			const normalMap = ensureRidgeNormalMap();
			if (translucent) {
				const material = new THREE.MeshPhysicalMaterial({
					transmission: 0.88,
					thickness: 0.3,
					attenuationDistance: 0.6,
					ior: 1.46,
					roughness: 0.12,
					metalness: 0,
					specularIntensity: 0.35,
					normalMap,
					normalScale: new THREE.Vector2(0.15, 0.15)
				});
				tint(material);
				return material;
			}

			// PLA is a matte plastic; only a low roughness (silk) gives it a metallic sheen.
			const metalness = Math.max(0, 0.2 - roughness * 0.5);
			const roughnessValue = 0.25 + 0.6 * roughness;

			return new THREE.MeshStandardMaterial({
				color: new THREE.Color(colorHex),
				metalness,
				roughness: roughnessValue,
				normalMap,
				normalScale: new THREE.Vector2(0.5, 0.5)
			});
		}

		function updateMaterials() {
			// PLA is a matte plastic; only a low roughness (silk) gives it a metallic sheen.
			const metalness = Math.max(0, 0.2 - roughness * 0.5);
			const roughnessValue = 0.25 + 0.6 * roughness;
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

		/** Take the drawn plate out of the scene and free what it holds on the GPU. */
		function clearPlate() {
			for (const part of [textGroup, nameplateMesh]) {
				part?.traverse((o) => {
					if (o instanceof THREE.Mesh) o.geometry.dispose();
				});
			}
			for (const material of activeMaterials) material.dispose();
			activeMaterials = [];
			if (textGroup) {
				plateGroup.remove(textGroup);
				textGroup = null;
			}
			if (nameplateMesh) {
				plateGroup.remove(nameplateMesh);
				nameplateMesh = null;
			}
		}

		// Counts builds: one that was overtaken while its font loaded is dropped.
		let latestBuild = 0;

		async function updateScene() {
			const build = ++latestBuild;
			clearPlate();

			if (!text) {
				onTooWide?.(false);
				onFit?.(null);
				return;
			}

			const otFont = await loadFont(font);
			if (build !== latestBuild || !otFont) return;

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
				const mesh = new THREE.Mesh(geometry, textMaterial);
				mesh.castShadow = true;
				mesh.receiveShadow = !translucent;
				textGroup.add(mesh);
			}
			plateGroup.add(textGroup);

			remapUVsForRidges(plate.base);
			const baseMaterial = createMaterial();
			activeMaterials.push(baseMaterial);
			nameplateMesh = new THREE.Mesh(plate.base, baseMaterial);
			nameplateMesh.castShadow = true;
			nameplateMesh.receiveShadow = !translucent;
			plateGroup.add(nameplateMesh);
			frame();
		}

		updateScene();

		// Animation loop
		let animationFrame = 0;
		function animate() {
			animationFrame = requestAnimationFrame(animate);
			controls.update();
			renderer.render(scene, perspectiveCamera);
		}
		animate();

		// Handle resize
		function handleResize() {
			if (!container.clientWidth || !container.clientHeight) return;
			const zoom = framedDistance ? perspectiveCamera.position.distanceTo(controls.target) / framedDistance : 1;
			const newAspect = container.clientWidth / container.clientHeight;
			perspectiveCamera.aspect = newAspect;
			perspectiveCamera.updateProjectionMatrix();
			renderer.setSize(container.clientWidth, container.clientHeight);
			frame(zoom);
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
			cancelAnimationFrame(animationFrame);
			latestBuild++; // a build still waiting for its font adds nothing
			clearPlate();
			table.geometry.dispose();
			tableMaterial.dispose();
			envTarget.dispose();
			ridgeNormalMap?.dispose();
			ridgeNormalMap = null;
			keyLight.dispose();
			wood.dispose();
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
