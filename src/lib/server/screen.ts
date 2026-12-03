// 스크린세이버 슬라이드 목록: 아카이브 필터 또는 컬렉션 하나. 관리자여도 공개 사진만(숨긴 건 띄울 일이 없는 사진).
import { and, desc, eq, sql, type SQL } from 'drizzle-orm';
import { mediaUrl, versionOf } from '#lib/media.ts';
import { shapeOf, type ScreenSettings, type Shape, type Slide } from '#lib/screen.ts';
import type { Db } from './db';
import { collectionPhotos, collections, files, photoMeta, photos } from './db/schema';
import { baseConds, orderKey } from './gallery';

/** 몇 천 장이면 충분하다 — 목록은 id·크기·주소뿐이라 가볍다 */
const MAX_SLIDES = 5000;

export async function screenSlides(
	db: Db,
	o: { admin: boolean; settings: Pick<ScreenSettings, 'col' | 'filter'> }
): Promise<Slide[]> {
	const s = o.settings;
	// 컬렉션이면 필터는 쓰지 않는다(설정 화면도 컬렉션을 고르면 필터를 숨긴다)
	const conds: SQL[] = baseConds({
		scope: { kind: 'archive' },
		admin: o.admin,
		filter: s.col ? undefined : s.filter
	});
	// baseConds 는 손님에게만 공개 조건을 건다 — 관리자도 공개만 (관리자는 컷 없음·원본만 필터를 그대로 쓸 수 있다)
	if (o.admin) conds.push(eq(photos.visibility, 'public'));
	if (s.col) {
		const [c] = await db
			.select({ visibility: collections.visibility })
			.from(collections)
			.where(eq(collections.id, s.col))
			.limit(1);
		if (!c || (!o.admin && c.visibility !== 'public')) return [];
		conds.push(
			sql`exists (select 1 from ${collectionPhotos} cp where cp.collection_id = ${s.col} and cp.photo_id = ${photos.id})`
		);
	}
	const rows = await db
		.select({
			id: photos.id,
			takenAt: photos.takenAt,
			medium: photos.medium,
			fileId: files.id,
			width: files.width,
			height: files.height,
			contentHash: files.contentHash,
			rotation: files.rotation,
			camera: photoMeta.camera,
			lens: photoMeta.lens,
			film: photoMeta.filmStock
		})
		.from(photos)
		.innerJoin(files, eq(files.id, photos.primaryFileId))
		.leftJoin(photoMeta, eq(photoMeta.photoId, photos.id))
		.where(and(...conds))
		.orderBy(desc(orderKey), desc(photos.id))
		.limit(MAX_SLIDES);
	return rows.map((r) => {
		const v = versionOf(r.contentHash, r.rotation);
		return {
			id: r.id,
			w: r.width ?? 3,
			h: r.height ?? 2,
			thumb: mediaUrl(r.fileId, 'thumb', v),
			preview: mediaUrl(r.fileId, 'preview', v),
			full: mediaUrl(r.fileId, 'full', v),
			takenAt: r.takenAt ? r.takenAt.toISOString() : null,
			medium: r.medium,
			camera: r.camera,
			lens: r.lens,
			film: r.film
		};
	});
}

export function shapeCounts(slides: Slide[]): Record<Shape, number> {
	const out: Record<Shape, number> = { landscape: 0, portrait: 0, square: 0 };
	for (const s of slides) out[shapeOf(s.w, s.h)]++;
	return out;
}
