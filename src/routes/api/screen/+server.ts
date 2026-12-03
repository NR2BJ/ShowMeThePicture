// 스크린세이버 재생 목록. 파라미터는 /screen 주소와 같다(col 또는 아카이브 필터).
import { json } from '@sveltejs/kit';
import { parseScreen } from '#lib/screen.ts';
import { config } from '#lib/server/config.ts';
import { db } from '#lib/server/db/app.ts';
import { screenSlides } from '#lib/server/screen.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ url, locals }) => {
	const headers = { 'cache-control': 'private, no-store' };
	if (!config.DATABASE_URL) return json({ slides: [] }, { headers });
	const slides = await screenSlides(db(), {
		admin: !!locals.admin,
		settings: parseScreen(url.searchParams)
	});
	return json({ slides }, { headers });
};
