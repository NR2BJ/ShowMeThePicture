// 스크린세이버 설정: 무엇을(아카이브 필터·컬렉션) 어떻게(간격·시계·날씨) 띄울지. 설정은 전부 주소에 담긴다.
import type { ArchiveFacets } from '#lib/archive.ts';
import type { OgMeta } from '#lib/og.ts';
import { parseScreen, shapeOf, type Slide } from '#lib/screen.ts';
import { archiveFacets } from '#lib/server/archive.ts';
import { listCollections } from '#lib/server/collections.ts';
import { config } from '#lib/server/config.ts';
import { db } from '#lib/server/db/app.ts';
import { screenSlides, shapeCounts } from '#lib/server/screen.ts';
import type { PageServerLoad } from './$types';

const OG: OgMeta = { title: '스크린세이버' };
const EMPTY_FACETS: ArchiveFacets = {
	medium: { film: 0, digital: 0 },
	kind: { A: 0, B: 0, none: 0, original: 0 },
	vis: { public: 0, hidden: 0 },
	camera: [],
	lens: [],
	film: []
};

export const load: PageServerLoad = async ({ url, locals }) => {
	const admin = !!locals.admin;
	const settings = parseScreen(url.searchParams);
	if (!config.DATABASE_URL)
		return {
			og: OG,
			settings,
			collections: [],
			facets: EMPTY_FACETS,
			counts: { landscape: 0, portrait: 0, square: 0 },
			samples: { landscape: null, portrait: null }
		};
	const [cols, facets, slides] = await Promise.all([
		listCollections(db(), admin),
		settings.col
			? Promise.resolve(EMPTY_FACETS)
			: // 스크린세이버는 관리자도 공개 사진만 — 칩의 장수도 공개만 센다
				archiveFacets(db(), { admin, filter: { ...settings.filter, vis: ['public'] } }),
		screenSlides(db(), { admin, settings })
	]);
	// 미리보기용 사진: 가로·세로 하나씩 (고른 범위 안에서 매번 다른 것)
	const pick = (shape: 'landscape' | 'portrait'): Slide | null => {
		const all = slides.filter((s) => shapeOf(s.w, s.h) === shape);
		return all.length ? all[Math.floor(Math.random() * all.length)] : null;
	};
	return {
		og: OG,
		settings,
		// 관리자에게도 공개 사진만 띄우므로 장수는 공개 사진 기준 — listCollections 의 관리자 장수(숨김 포함)와 다를 수 있다
		collections: cols
			.filter((c) => c.count > 0)
			.map((c) => ({
				id: c.id,
				title: c.title,
				count: c.count,
				hidden: c.visibility === 'hidden'
			})),
		facets,
		counts: shapeCounts(slides),
		samples: { landscape: pick('landscape'), portrait: pick('portrait') }
	};
};
