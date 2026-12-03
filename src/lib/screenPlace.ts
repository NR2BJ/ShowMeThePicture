// 시계 자리·글자색 고르기 (브라우저 전용): 사진 썸네일을 작게 그려 네 구석의 밝기와 '복잡한 정도'를 잰다.
// 가장 잔잔한 구석에 시계를 두고, 그 자리가 밝으면 어두운 글자로 바꾼다.
export type Corner = 'bl' | 'br' | 'tl' | 'tr' | 'center';
export type Placement = { pos: Corner; tone: 'light' | 'dark' };

// 화면 비율 기준 영역 [x0, y0, x1, y1]
const REGION: Record<Corner, [number, number, number, number]> = {
	bl: [0, 0.66, 0.42, 1],
	br: [0.58, 0.66, 1, 1],
	tl: [0, 0, 0.42, 0.34],
	tr: [0.58, 0, 1, 0.34],
	center: [0.3, 0.35, 0.7, 0.65]
};
// 같은 정도면 왼쪽 아래 → 오른쪽 아래 → 위 순서 (사진의 주제는 보통 위·가운데에 있다)
const BIAS: Partial<Record<Corner, number>> = { bl: 0, br: 0.008, tl: 0.03, tr: 0.035 };

const cache = new Map<string, Promise<{ lum: Float32Array; w: number; h: number } | null>>();

function grid(url: string) {
	let p = cache.get(url);
	if (!p) {
		p = (async () => {
			try {
				const img = new Image();
				img.src = url;
				await img.decode();
				const w = 48;
				const h = Math.max(1, Math.round((w * img.naturalHeight) / img.naturalWidth));
				const c = document.createElement('canvas');
				c.width = w;
				c.height = h;
				const g = c.getContext('2d', { willReadFrequently: true });
				if (!g) return null;
				g.drawImage(img, 0, 0, w, h);
				const d = g.getImageData(0, 0, w, h).data;
				const lum = new Float32Array(w * h);
				for (let i = 0; i < w * h; i++)
					lum[i] = (0.2126 * d[i * 4] + 0.7152 * d[i * 4 + 1] + 0.0722 * d[i * 4 + 2]) / 255;
				return { lum, w, h };
			} catch {
				return null;
			}
		})();
		cache.set(url, p);
		if (cache.size > 40) cache.delete(cache.keys().next().value as string);
	}
	return p;
}

/**
 * @param thumb 썸네일 주소 (같은 출처라 캔버스가 오염되지 않는다)
 * @param imgW,imgH 사진 비율
 * @param W,H 화면 크기 — cover 로 잘리는 부분을 고려해 화면 영역을 사진 좌표로 옮긴다
 * @param want 'auto' 면 고르고, 아니면 그 자리의 글자색만 정한다
 */
export async function placeClock(
	thumb: string,
	imgW: number,
	imgH: number,
	W: number,
	H: number,
	want: Corner | 'auto'
): Promise<Placement> {
	const fallback: Placement = { pos: want === 'auto' ? 'bl' : want, tone: 'light' };
	const gd = await grid(thumb);
	if (!gd) return fallback;
	// cover: 화면을 꽉 채우는 배율. 화면 (sx, sy) → 사진 (u, v) 0..1
	const scale = Math.max(W / imgW, H / imgH);
	const vw = W / (imgW * scale);
	const vh = H / (imgH * scale);
	const u0 = (1 - vw) / 2;
	const v0 = (1 - vh) / 2;
	const stat = (c: Corner) => {
		const [x0, y0, x1, y1] = REGION[c];
		const gx0 = Math.floor((u0 + x0 * vw) * gd.w);
		const gx1 = Math.max(gx0 + 1, Math.ceil((u0 + x1 * vw) * gd.w));
		const gy0 = Math.floor((v0 + y0 * vh) * gd.h);
		const gy1 = Math.max(gy0 + 1, Math.ceil((v0 + y1 * vh) * gd.h));
		let n = 0;
		let s = 0;
		let s2 = 0;
		for (let y = Math.max(0, gy0); y < Math.min(gd.h, gy1); y++)
			for (let x = Math.max(0, gx0); x < Math.min(gd.w, gx1); x++) {
				const l = gd.lum[y * gd.w + x];
				n++;
				s += l;
				s2 += l * l;
			}
		if (!n) return { mean: 0.3, sd: 1 };
		const mean = s / n;
		return { mean, sd: Math.sqrt(Math.max(0, s2 / n - mean * mean)) };
	};
	let pos: Corner = want === 'auto' ? 'bl' : want;
	if (want === 'auto') {
		let best = Infinity;
		for (const c of ['bl', 'br', 'tl', 'tr'] as const) {
			const sc = stat(c).sd + (BIAS[c] ?? 0);
			if (sc < best) {
				best = sc;
				pos = c;
			}
		}
	}
	const { mean } = stat(pos);
	return { pos, tone: mean > 0.62 ? 'dark' : 'light' };
}
