<script lang="ts">
	import { page } from '$app/state';
	import type { LayoutProps } from './$types';

	let { data, children }: LayoutProps = $props();
	const links = [
		{ href: '/admin', label: '대시보드', exact: true },
		{ href: '/admin/sources', label: '라이브러리' },
		{ href: '/admin/film', label: '필름' },
		{ href: '/admin/gear', label: '장비' },
		{ href: '/admin/pairs', label: '페어링' },
		{ href: '/admin/collections', label: '컬렉션' },
		{ href: '/admin/visibility', label: '직접 바꾼 사진' },
		{ href: '/admin/stats', label: '방문' },
		{ href: '/admin/settings', label: '설정' }
	];
	function current(href: string, exact?: boolean) {
		return exact ? page.url.pathname === href : page.url.pathname.startsWith(href);
	}
	// 폰: 메뉴가 옆으로 밀리는 한 줄이라, 지금 탭이 화면 밖이면 보이는 자리로 당겨 온다.
	// 메뉴 줄만 가로로 민다 — scrollIntoView 는 창까지 세로로 굴려서, 폼 저장(use:enhance) 뒤 page.url 이 새로 바뀔 때마다
	// 페이지가 맨 위(메뉴 자리)로 튀었다. 경로가 실제로 바뀔 때만.
	let nav: HTMLElement | undefined = $state();
	let navPath = '';
	$effect(() => {
		const path = page.url.pathname;
		if (!nav || path === navPath) return;
		navPath = path;
		const a = nav.querySelector<HTMLElement>('[aria-current="page"]');
		if (!a) return;
		const n = nav.getBoundingClientRect();
		const r = a.getBoundingClientRect();
		if (r.left < n.left) nav.scrollLeft += r.left - n.left - 8;
		else if (r.right > n.right) nav.scrollLeft += r.right - n.right + 8;
	});
</script>

{#if data.admin}
	<nav class="admin-nav" aria-label="관리자 메뉴" bind:this={nav}>
		{#each links as l (l.href)}
			<a href={l.href} aria-current={current(l.href, l.exact) ? 'page' : undefined}>{l.label}</a>
		{/each}
		<form method="POST" action="/admin/logout">
			<button class="logout" type="submit">로그아웃</button>
		</form>
	</nav>
{/if}

{@render children()}

<style>
	/* 스크롤바 자리를 늘 비워 둔다 — 목록 길이(필터)에 따라 세로 스크롤바가 생겼다 사라지면 페이지 폭이 바뀌어 표 칸이 흔들렸다.
	   macOS 처럼 겹쳐 뜨는 스크롤바에서는 아무 영향 없다. */
	:global(html:has(.admin-page)) {
		scrollbar-gutter: stable;
	}
</style>
