// 스크린세이버를 '홈 화면에 추가'하면 앱처럼 주소창 없이 전체화면으로 /screen/play 가 열린다(마지막 설정으로).
import { config } from '#lib/server/config.ts';
import { db } from '#lib/server/db/app.ts';
import { siteInfo } from '#lib/server/site.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async () => {
	const title = config.DATABASE_URL
		? await siteInfo(db())
				.then((s) => s.title)
				.catch(() => config.SITE_TITLE)
		: config.SITE_TITLE;
	const body = {
		name: `${title} 스크린세이버`,
		short_name: title,
		start_url: '/screen/play',
		scope: '/screen',
		display: 'fullscreen',
		display_override: ['fullscreen', 'standalone'],
		orientation: 'any',
		background_color: '#0b0b0a',
		theme_color: '#0b0b0a',
		icons: [
			{ src: '/screen-icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any maskable' },
			{ src: '/screen-icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' }
		]
	};
	return new Response(JSON.stringify(body), {
		headers: {
			'content-type': 'application/manifest+json',
			'cache-control': 'public, max-age=3600'
		}
	});
};
