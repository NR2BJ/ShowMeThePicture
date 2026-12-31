<script lang="ts">
	// 스크린세이버 재생. 사진 두 장을 겹쳐 두고 새 사진을 위에서 서서히 띄운다(아래 장은 그대로 — 중간에 검게 꺼지지 않게).
	// 주소에 설정이 없으면(홈 화면 아이콘으로 연 경우) 마지막으로 시작한 설정을 쓴다.
	import { page } from '$app/state';
	import ClockLayer from '#lib/components/clocks/ClockLayer.svelte';
	import { inNight, nextBoundary, parseScreen, shapeOf, type Slide } from '#lib/screen.ts';
	import { placeClock, type Placement } from '#lib/screenPlace.ts';
	import { WX_EVERY, fetchWeather, lastWeather, onGeoGranted, type Weather } from '#lib/weather.ts';
	import { onMount } from 'svelte';
	import { fade } from 'svelte/transition';

	const LAST = 'smtp.screen.last';
	const LIST_EVERY = 30 * 60_000;
	const FADE_MS = 1400;

	function initialParams(): URLSearchParams {
		const p = new URLSearchParams(page.url.search);
		try {
			if ([...p.keys()].length) localStorage.setItem(LAST, p.toString());
			else {
				const v = localStorage.getItem(LAST);
				if (v) return new URLSearchParams(v);
			}
		} catch {
			/* 저장소 못 쓰면 주소 그대로 */
		}
		return p;
	}
	const params = initialParams();
	const s = parseScreen(params);
	const q = params.toString();
	const settingsHref = q ? `/screen?${q}` : '/screen';
	const o = { date: s.date, secs: s.secs, h12: s.h12 };

	// ── 사진 목록 ──
	let slides: Slide[] = $state.raw([]);
	let loaded = $state(false);
	let failed = $state('');
	async function loadList() {
		try {
			const r = await fetch(`/api/screen${q ? `?${q}` : ''}`, { cache: 'no-store' });
			if (!r.ok) throw new Error(`목록 ${r.status}`);
			slides = ((await r.json()) as { slides: Slide[] }).slides;
			failed = '';
		} catch (e) {
			// 이미 띄우던 목록이 있으면 그대로 계속 (서버 재시작·잠깐 끊김)
			if (!slides.length) failed = (e as Error).message;
		} finally {
			loaded = true;
		}
	}

	// ── 화면 방향 ──
	let W = $state(window.innerWidth);
	let H = $state(window.innerHeight);
	const landscape = $derived(W >= H);
	const fits = (x: Slide) => {
		const sh = shapeOf(x.w, x.h);
		return sh === 'square' || sh === (landscape ? 'landscape' : 'portrait');
	};
	const pool = $derived.by(() => {
		if (!s.orient) return slides;
		const m = slides.filter(fits);
		return m.length ? m : slides; // 맞는 사진이 하나도 없으면 전부
	});

	// ── 순서: 무작위(한 바퀴 다 돌 때까지 겹치지 않게) / 최신순 ──
	let bag: string[] = [];
	function pickNext(cur: Slide | null): Slide | null {
		const list = pool;
		if (!list.length) return null;
		if (s.order === 'date') {
			const i = cur ? list.findIndex((x) => x.id === cur.id) : -1;
			return list[(i + 1) % list.length];
		}
		const byId = new Map(list.map((x) => [x.id, x]));
		for (let guard = 0; guard < 2; guard++) {
			while (bag.length) {
				const hit = byId.get(bag.pop() as string);
				if (hit && (hit.id !== cur?.id || list.length === 1)) return hit;
			}
			bag = list.map((x) => x.id);
			for (let i = bag.length - 1; i > 0; i--) {
				const j = Math.floor(Math.random() * (i + 1));
				[bag[i], bag[j]] = [bag[j], bag[i]];
			}
		}
		return list[0];
	}

	// ── 화면에 띄우기 ──
	type Layer = { slide: Slide; url: string; key: number; kb: string };
	let layers: (Layer | null)[] = $state([null, null]);
	let front = $state(0);
	let current: Slide | null = $state(null);
	let place: Placement = $state({ pos: s.pos === 'auto' ? 'bl' : s.pos, tone: 'light' });
	let seq = 0;
	let history: Slide[] = [];
	let hi = -1;

	const urlFor = (x: Slide) =>
		Math.max(W, H) * (window.devicePixelRatio || 1) > 1700 ? x.full : x.preview;

	async function decoded(url: string): Promise<boolean> {
		const img = new Image();
		img.src = url;
		try {
			await img.decode();
			return true;
		} catch {
			return false;
		}
	}
	// 켄 번스는 꽉 채우기에서만 — 전체 보이기에선 사진이 커지며 레터박스 크기까지 계속 변해 거슬린다
	const kbOn = s.kb && s.fit === 'cover';
	function kbStyle(ms: number): string {
		// 아무 구석을 향해 8% 확대(또는 거기서 축소), 다음 넘김 + 페이드까지
		const ox = Math.round(20 + Math.random() * 60);
		const oy = Math.round(20 + Math.random() * 60);
		const dir = Math.random() < 0.5 ? 'kbin' : 'kbout';
		return `transform-origin:${ox}% ${oy}%;animation:${dir} ${Math.round(ms + FADE_MS + 1000)}ms linear forwards`;
	}

	// 넘기기 전에 미리 받아 두고(디코딩까지), 시계 자리도 미리 정한다
	type Ready = { slide: Slide; url: string; pl: Placement };
	async function prepare(x: Slide): Promise<Ready | null> {
		let url = urlFor(x);
		if (!(await decoded(url))) {
			if (url === x.preview || !(await decoded((url = x.preview)))) return null;
		}
		if (s.fit === 'contain' && s.mat === 'blur') await decoded(x.thumb);
		const want = s.pos === 'auto' ? 'auto' : s.pos;
		let pl = await placeClock(x.thumb, x.w, x.h, W, H, want);
		// 전체 보이기면 시계는 대개 레터박스(어두운 배경) 위 — 밝은 글자 그대로
		if (s.fit === 'contain') pl = { ...pl, tone: 'light' };
		return { slide: x, url, pl };
	}

	let clearT: ReturnType<typeof setTimeout> | undefined;
	function commit(r: Ready) {
		const back = 1 - front;
		const until = nextBoundary(Date.now(), s.sec, minDwell()) - Date.now();
		layers[back] = { slide: r.slide, url: r.url, key: ++seq, kb: kbOn ? kbStyle(until) : '' };
		front = back;
		place = r.pl;
		current = r.slide;
		// 페이드가 끝나면 아래 장을 치운다 — 남겨 두면 새 사진의 레터박스로 앞 사진이 비친다
		clearTimeout(clearT);
		clearT = setTimeout(() => {
			if (front === back) layers[1 - back] = null;
		}, FADE_MS + 200);
	}

	/** 기록을 따라 한 칸 (앞으로 가는데 기록 끝이면 새로 고른다) */
	function move(dir: 1 | -1): Slide | null {
		if (dir < 0) return hi > 0 ? history[--hi] : null;
		if (hi < history.length - 1) return history[++hi];
		const x = pickNext(current);
		if (!x) return null;
		history.push(x);
		if (history.length > 200) history = history.slice(-150);
		hi = history.length - 1;
		return x;
	}
	async function nextReady(dir: 1 | -1): Promise<Ready | null> {
		for (let tries = 0; tries < 5; tries++) {
			const x = move(dir);
			if (!x) return null;
			const r = await prepare(x);
			if (r) return r;
		}
		return null;
	}

	// ── 넘김 시각: 시계에 맞춘다(1분이면 매분 00초). 경계 몇 초 전에 다음 사진을 준비해 두고 경계에 정확히 바꾼다 ──
	let paused = $state(false);
	let timer: ReturnType<typeof setTimeout> | undefined;
	let gen = 0; // 손으로 넘기거나 멈추면 올라간다 — 준비 중이던 자동 넘김은 버린다
	/** 손으로 넘긴 사진이 곧바로 바뀌지 않게: 간격의 절반(최대 20초)보다 가까운 경계는 건너뛴다 */
	const minDwell = () => Math.min(s.sec * 500, 20_000);
	function schedule() {
		clearTimeout(timer);
		const g = ++gen;
		if (paused) return;
		const at = nextBoundary(Date.now(), s.sec, minDwell());
		const lead = Math.min(8000, s.sec * 400);
		timer = setTimeout(() => void auto(at, g), Math.max(0, at - lead - Date.now()));
	}
	async function auto(at: number, g: number) {
		const r = await nextReady(1);
		if (g !== gen) return;
		const wait = at - Date.now();
		if (wait > 0) await new Promise((res) => (timer = setTimeout(res, wait)));
		if (g !== gen) return;
		if (r) commit(r);
		schedule();
	}
	let busy = false;
	async function step(dir: 1 | -1) {
		if (busy) return;
		busy = true;
		gen++;
		clearTimeout(timer);
		try {
			const r = await nextReady(dir);
			if (r) commit(r);
		} finally {
			busy = false;
			schedule();
		}
	}
	function togglePause() {
		paused = !paused;
		schedule();
	}

	// ── 시계 · 날씨 · 번인 방지 · 야간 ──
	let now = $state(new Date());
	let drift = $state({ x: 0, y: 0 });
	let wx: Weather | null = $state(s.wx ? lastWeather(s.wx) : null);
	const night = $derived(inNight(s.night, now.getHours()));
	const pad = (n: number) => String(n).padStart(2, '0');
	const info = $derived.by(() => {
		const x = current;
		if (!x) return null;
		const d = x.takenAt ? new Date(x.takenAt) : null;
		const date = d ? `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())}` : '';
		const gear = [x.camera, x.medium === 'film' ? x.film : x.lens].filter(Boolean).join(' · ');
		return [date, gear].filter(Boolean).join('   ');
	});
	// 사진 정보는 시계 반대쪽 아래
	const infoRight = $derived(place.pos === 'bl' || place.pos === 'tl' || place.pos === 'center');

	// ── 조작: 누르면 메뉴, 옆으로 밀면 넘김 ──
	let ui = $state(true);
	let uiTimer: ReturnType<typeof setTimeout> | undefined;
	function poke(show = true) {
		ui = show;
		clearTimeout(uiTimer);
		if (show) uiTimer = setTimeout(() => (ui = false), 4500);
	}
	type FsDoc = Document & { webkitFullscreenElement?: Element; webkitExitFullscreen?: () => void };
	type FsEl = HTMLElement & { webkitRequestFullscreen?: () => void };
	let fs = $state(false);
	const standalone =
		window.matchMedia('(display-mode: fullscreen)').matches ||
		window.matchMedia('(display-mode: standalone)').matches;
	const canFs = !!(
		document.documentElement.requestFullscreen ||
		(document.documentElement as FsEl).webkitRequestFullscreen
	);
	// 누르면 전체화면으로 — 사용자가 한 번 전체화면을 끄면(Esc·버튼·뒤로) 그 뒤로는 버튼으로만
	let autoFs = true;
	function syncFs() {
		const d = document as FsDoc;
		const was = fs;
		fs = !!(d.fullscreenElement ?? d.webkitFullscreenElement);
		if (was && !fs) autoFs = false;
	}
	async function enterFs() {
		const el = document.documentElement as FsEl;
		try {
			if (el.requestFullscreen) await el.requestFullscreen({ navigationUI: 'hide' });
			else el.webkitRequestFullscreen?.();
		} catch {
			/* 막힌 기기 — 홈 화면 추가로 */
		}
	}
	function toggleFs() {
		const d = document as FsDoc;
		if (fs) {
			if (d.exitFullscreen) void d.exitFullscreen().catch(() => {});
			else d.webkitExitFullscreen?.();
		} else void enterFs();
	}
	let wxFail = $state(false);
	const wxNote = $derived(
		wxFail
			? ` · 날씨를 못 받았습니다${s.wx === 'here' ? ' — 설정에서 현재 위치를 허용하세요' : ''}`
			: ''
	);
	const getWx = () =>
		fetchWeather(s.wx, true)
			.then((w) => {
				wx = w;
				wxFail = false;
			})
			.catch(() => {
				// 지난 값 유지, 다음 번에 다시
				wxFail = !wx;
			});
	let down: { x: number; y: number } | null = null;
	let tapped = false;
	// 마우스의 뒤로·앞으로·가운데·오른쪽 버튼은 누름으로 치지 않는다 — 뒤로 버튼이 '첫 누름'이 되어 전체화면에 들어갔다가 나가던 문제
	function onDown(e: PointerEvent) {
		tapped = false;
		down = e.button === 0 ? { x: e.clientX, y: e.clientY } : null;
	}
	// 마우스를 움직이면 메뉴(와 커서)를 보인다 — 4.5초 가만히 두면 둘 다 숨는다
	let lastMove: { x: number; y: number } | null = null;
	function onMove(e: PointerEvent) {
		if (e.pointerType !== 'mouse') return;
		const p = { x: e.clientX, y: e.clientY };
		const moved = lastMove && Math.hypot(p.x - lastMove.x, p.y - lastMove.y) >= 6;
		lastMove = p;
		if (moved) poke();
	}
	function onUp(e: PointerEvent) {
		if (!down || e.button !== 0) return;
		const dx = e.clientX - down.x;
		const dy = e.clientY - down.y;
		down = null;
		if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) {
			void step(dx < 0 ? 1 : -1);
			return;
		}
		tapped = true;
		// 마우스는 움직이면 이미 메뉴가 떠 있으니 누르면 보이기만, 터치는 누를 때마다 켜고 끄기
		poke(e.pointerType === 'mouse' ? true : !ui);
	}
	// 전체화면은 click 에서 — Firefox 등은 pointerup(마우스) 안에서의 요청을 '사용자가 누른 순간'으로 치지 않아 될 때도 안 될 때도 있었다
	function onClick() {
		if (!tapped) return;
		tapped = false;
		if (autoFs && !standalone && canFs && !fs) void enterFs();
	}
	function onKey(e: KeyboardEvent) {
		if (e.key === 'ArrowRight') void step(1);
		else if (e.key === 'ArrowLeft') void step(-1);
		else if (e.key === ' ') togglePause();
		else if (e.key === 'f') toggleFs();
		else return;
		e.preventDefault();
		poke();
	}

	// ── 화면 꺼짐 방지 (지원하는 브라우저만 — 안 되면 기기 설정에서 화면 꺼짐 시간을 늘린다) ──
	let lock: WakeLockSentinel | null = null;
	async function keepAwake() {
		try {
			if ('wakeLock' in navigator && document.visibilityState === 'visible' && !lock)
				lock = await navigator.wakeLock.request('screen');
			lock?.addEventListener('release', () => (lock = null));
		} catch {
			lock = null;
		}
	}

	onMount(() => {
		const started = Date.now();
		const html = document.documentElement;
		const prevOverscroll = html.style.overscrollBehavior;
		html.style.overscrollBehavior = 'none';

		void loadList().then(() => step(1));
		const listT = setInterval(() => void loadList(), LIST_EVERY);

		// 시계: 매 초 경계에 맞춰
		let tickT: ReturnType<typeof setTimeout>;
		const tick = () => {
			now = new Date();
			tickT = setTimeout(tick, 1000 - (Date.now() % 1000) + 5);
		};
		tick();
		// 1분마다: 번인 방지로 조금 옮기고, 새벽 4시면 하루 한 번 새로고침(메모리·새 버전)
		const minT = setInterval(() => {
			drift = { x: (Math.random() * 2 - 1) * 1.4, y: (Math.random() * 2 - 1) * 1.4 };
			const d = new Date();
			if (d.getHours() === 4 && Date.now() - started > 3 * 3600_000) location.reload();
		}, 60_000);

		let wxT: ReturnType<typeof setInterval> | undefined;
		let stopGeo = () => {};
		if (s.wx) {
			void getWx();
			wxT = setInterval(getWx, WX_EVERY);
			if (s.wx === 'here') stopGeo = onGeoGranted(() => void getWx());
		}

		// 화면을 돌리면: 지금 사진이 새 방향에 안 맞을 때 바로 넘긴다
		let rT: ReturnType<typeof setTimeout>;
		const onResize = () => {
			W = window.innerWidth;
			H = window.innerHeight;
			clearTimeout(rT);
			rT = setTimeout(() => {
				if (s.orient && current && !fits(current) && pool.some(fits)) {
					history = history.slice(0, hi + 1);
					void step(1);
				}
			}, 400);
		};
		window.addEventListener('resize', onResize);
		const onVis = () => {
			if (document.visibilityState === 'visible') void keepAwake();
		};
		document.addEventListener('visibilitychange', onVis);
		document.addEventListener('fullscreenchange', syncFs);
		document.addEventListener('webkitfullscreenchange', syncFs);
		void keepAwake();
		poke();

		syncFs(); // 설정 화면의 '시작'에서 이미 전체화면으로 들어왔을 수 있다
		return () => {
			// 재생 화면을 떠나면(설정·뒤로) 전체화면도 끝낸다
			const d = document as FsDoc;
			if (d.fullscreenElement) void d.exitFullscreen?.().catch(() => {});
			else if (d.webkitFullscreenElement) d.webkitExitFullscreen?.();
			html.style.overscrollBehavior = prevOverscroll;
			clearInterval(listT);
			clearTimeout(tickT);
			clearInterval(minT);
			clearInterval(wxT);
			stopGeo();
			clearTimeout(timer);
			clearTimeout(clearT);
			clearTimeout(uiTimer);
			clearTimeout(rT);
			window.removeEventListener('resize', onResize);
			document.removeEventListener('visibilitychange', onVis);
			document.removeEventListener('fullscreenchange', syncFs);
			document.removeEventListener('webkitfullscreenchange', syncFs);
			void lock?.release().catch(() => {});
		};
	});

	const counter = $derived.by(() => {
		const i = current ? pool.findIndex((x) => x.id === current?.id) : -1;
		return `${i >= 0 ? i + 1 : '–'} / ${pool.length}`;
	});
</script>

<svelte:head>
	<link rel="manifest" href="/screen/manifest.webmanifest" />
	<link rel="apple-touch-icon" href="/screen-icon-180.png" />
	<meta name="apple-mobile-web-app-capable" content="yes" />
	<meta name="mobile-web-app-capable" content="yes" />
	<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
	<meta name="theme-color" content="#000000" />
</svelte:head>

<svelte:window onkeydown={onKey} />

<!-- 키보드는 svelte:window onkeydown 이 받는다 -->
<!-- svelte-ignore a11y_no_static_element_interactions, a11y_click_events_have_key_events -->
<div
	class="screen smtp-player"
	class:nocursor={!ui}
	onpointerdown={onDown}
	onpointermove={onMove}
	onpointerup={onUp}
	onclick={onClick}
	onpointercancel={() => (down = null)}
>
	{#each layers as L, i (i)}
		<div class="slot" class:top={front === i}>
			{#if L}
				{#key L.key}
					<div class="shot">
						{#if s.fit === 'contain' && s.mat === 'blur'}<img
								class="bg"
								src={L.slide.thumb}
								alt=""
							/>{/if}
						<img
							class="ph"
							class:contain={s.fit === 'contain'}
							src={L.url}
							alt=""
							style={L.kb}
							draggable="false"
						/>
					</div>
				{/key}
			{/if}
		</div>
	{/each}

	{#if night}<div class="veil" transition:fade={{ duration: 2000 }}></div>{/if}

	{#if current || s.clock !== 'none'}
		{#key place.pos}
			<div class="clockwrap" in:fade={{ duration: 900, delay: 300 }}>
				<ClockLayer
					clock={s.clock}
					size={s.size}
					pos={place.pos}
					tone={night ? 'light' : place.tone}
					{now}
					{o}
					film={current?.medium === 'film' ? current.film : null}
					weather={wx}
					{drift}
					dim={night}
				/>
			</div>
		{/key}
	{/if}

	{#if s.info && info}
		<div class="info mono" class:right={infoRight} class:dim={night}>{info}</div>
	{/if}

	{#if loaded && !slides.length}
		<div class="empty">
			<p>{failed ? `사진 목록을 받지 못했습니다 (${failed})` : '띄울 사진이 없습니다.'}</p>
			<a href={settingsHref}>설정으로</a>
		</div>
	{/if}

	{#if ui}
		<!-- 메뉴 위 누름은 화면 누름(메뉴 열고 닫기)으로 번지지 않게 -->
		<div
			class="ui"
			transition:fade={{ duration: 200 }}
			onpointerdown={(e) => e.stopPropagation()}
			onpointerup={(e) => {
				e.stopPropagation();
				poke();
			}}
		>
			<div class="bar">
				<span class="mono n">{counter}{paused ? ' · 멈춤' : ''}{wxNote}</span>
				<span class="sp"></span>
				{#if canFs && !standalone}
					<button type="button" class="b" onclick={toggleFs}>
						{fs ? '전체화면 끝' : '전체화면'}
					</button>
				{/if}
				<a class="b" href={settingsHref}>설정</a>
			</div>
			<div class="nav">
				<button type="button" class="b big" aria-label="이전 사진" onclick={() => void step(-1)}>
					‹
				</button>
				<button
					type="button"
					class="b big"
					aria-label={paused ? '계속' : '멈춤'}
					onclick={togglePause}
				>
					{paused ? '▶' : '❚❚'}
				</button>
				<button type="button" class="b big" aria-label="다음 사진" onclick={() => void step(1)}>
					›
				</button>
			</div>
		</div>
	{/if}
</div>

<style>
	/* 재생 화면이 떠 있는 동안만 페이지 스크롤을 막는다. 이 CSS 는 다른 페이지로 옮겨도 문서에 남으므로 이 화면에만 있는 이름으로 —
	   예전엔 '.screen' 이라 머리글의 스크린세이버 링크(a.screen)에도 걸려, 재생 뒤 돌아온 설정 화면 등이 스크롤되지 않았다 */
	:global(body:has(.smtp-player)) {
		background: #000;
		overflow: hidden;
	}
	.screen {
		position: fixed;
		inset: 0;
		background: #000;
		overflow: hidden;
		container-type: size;
		touch-action: none;
		user-select: none;
		-webkit-user-select: none;
		-webkit-touch-callout: none;
	}
	.screen.nocursor {
		cursor: none;
	}
	.slot {
		position: absolute;
		inset: 0;
		z-index: 1;
	}
	.slot.top {
		z-index: 2;
	}
	.shot {
		position: absolute;
		inset: 0;
		overflow: hidden;
		background: #000;
		animation: fadein 1.4s ease both;
	}
	@keyframes fadein {
		from {
			opacity: 0;
		}
	}
	.ph {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		object-fit: cover;
		-webkit-user-drag: none;
	}
	.ph.contain {
		object-fit: contain;
	}
	/* 흐린 배경은 화면보다 넉넉히 크게 — blur 는 가장자리가 투명해져, 딱 맞추면 테두리가 검게(전엔 앞 사진이) 비쳤다 */
	.bg {
		position: absolute;
		inset: -20%;
		width: 140%;
		height: 140%;
		/* Tailwind 기본(img max-width:100%)이 폭을 화면만큼으로 잘라 오른쪽이 비었다 — 앞 사진이 비쳐 보인 진짜 원인 */
		max-width: none;
		object-fit: cover;
		filter: blur(40px) brightness(0.5) saturate(1.1);
	}
	/* 켄 번스 — 인라인 style 에서 이름으로 부르므로 전역 */
	@keyframes -global-kbin {
		from {
			transform: scale(1);
		}
		to {
			transform: scale(1.08);
		}
	}
	@keyframes -global-kbout {
		from {
			transform: scale(1.08);
		}
		to {
			transform: scale(1);
		}
	}
	.veil {
		position: absolute;
		inset: 0;
		z-index: 3;
		background: rgba(0, 0, 0, 0.62);
		pointer-events: none;
	}
	.clockwrap {
		position: absolute;
		inset: 0;
		z-index: 4;
		pointer-events: none;
	}
	.info {
		position: absolute;
		z-index: 4;
		bottom: 2.4cqmin;
		left: 5cqmin;
		font-size: max(11px, 1.5cqmin);
		letter-spacing: 0.08em;
		color: rgba(246, 242, 234, 0.78);
		text-shadow: 0 0 6px rgba(0, 0, 0, 0.7);
		white-space: pre;
		pointer-events: none;
	}
	.info.right {
		left: auto;
		right: 5cqmin;
	}
	.info.dim {
		opacity: 0.5;
	}
	.empty {
		position: absolute;
		inset: 0;
		z-index: 5;
		display: grid;
		place-content: center;
		gap: 12px;
		text-align: center;
		color: var(--color-ink-soft);
	}
	.empty a {
		color: var(--color-amber);
		font-family: var(--font-mono);
		font-size: 15px;
	}
	.ui {
		position: absolute;
		inset: 0;
		z-index: 10;
		pointer-events: none;
		background: linear-gradient(
			rgba(0, 0, 0, 0.55),
			transparent 22%,
			transparent 75%,
			rgba(0, 0, 0, 0.5)
		);
	}
	.bar {
		position: absolute;
		top: 0;
		left: 0;
		right: 0;
		display: flex;
		align-items: center;
		gap: 10px;
		padding: max(14px, env(safe-area-inset-top)) 20px 14px;
		pointer-events: auto;
	}
	.sp {
		flex: 1;
	}
	.n {
		font-size: 13px;
		color: rgba(246, 242, 234, 0.8);
		letter-spacing: 0.06em;
	}
	.nav {
		position: absolute;
		left: 50%;
		bottom: max(24px, env(safe-area-inset-bottom));
		transform: translateX(-50%);
		display: flex;
		gap: 18px;
		pointer-events: auto;
	}
	.b {
		font-family: var(--font-mono);
		font-size: 14px;
		letter-spacing: 0.06em;
		color: #f6f2ea;
		background: rgba(20, 18, 16, 0.55);
		border: 1px solid rgba(246, 242, 234, 0.25);
		border-radius: 999px;
		padding: 9px 16px;
		cursor: pointer;
		backdrop-filter: blur(8px);
		-webkit-backdrop-filter: blur(8px);
	}
	.b.big {
		width: 60px;
		height: 60px;
		padding: 0;
		font-size: 22px;
		display: grid;
		place-items: center;
	}
	@media (prefers-reduced-motion: reduce) {
		.shot {
			animation-duration: 0.4s;
		}
		.ph {
			animation: none !important;
		}
	}
</style>
