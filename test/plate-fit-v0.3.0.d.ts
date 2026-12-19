export function plateFit(
	L: number,
	h: number
): { ok: true; scale: number; mm: [number, number]; angleDeg: number; reason: string } | { ok: false; why: 'too_big'; mm: [number, number] };
