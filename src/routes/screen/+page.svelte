<script lang="ts">
	// 스크린세이버 설정 화면. 사진 범위를 바꾸면 서버가 장수·미리보기를 다시 세고(goto),
	// 나머지(시계·간격 …)는 주소만 바꾼다(replaceState). '시작'은 같은 설정으로 /screen/play 를 연다.
	import { goto } from '$app/navigation';
	import ArchiveFilters from '#lib/components/ArchiveFilters.svelte';
	import ClockLayer from '#lib/components/clocks/ClockLayer.svelte';
	import { isFilterActive, type ArchiveFilter } from '#lib/archive.ts';
	import {
		CLOCKS,
		CLOCK_LABEL,
		INTERVALS,
		NIGHTS,
		POSITIONS,
		POS_LABEL,
		screenHref,
		screenParams,
		type ScreenSettings
	} from '#lib/screen.ts';
	import { placeClock, type Placement } from '#lib/screenPlace.ts';
	import {
		cityValue,
		fetchWeather,
		lastWeather,
		onGeoGranted,
		parseCity,
		searchCities,
		type CityHit,
		type Weather
	} from '#lib/weather.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	// 서버가 준 설정을 바탕으로 화면에서 고친다 (범위를 바꿔 다시 불러오면 다시 서버 값으로)
	let s = $derived(data.settings);
	function set(patch: Partial<ScreenSettings>, reload = false) {
		s = { ...s, ...patch };
		const href = screenHref('/screen', s);
		void goto(href, reload ? { replace: true, reset: false } : { replace: true, shallow: true });
	}
	const filterHref = (f: ArchiveFilter) => screenHref('/screen', { ...s, filter: f });

	const total = $derived(data.counts.landscape + data.counts.portrait + data.counts.square);

	// 시계 미리보기
	let now = $state(new Date());
	$effect(() => {
		const t = setInterval(() => (now = new Date()), 1000);
		return () => clearInterval(t);
	});
	const o = $derived({ date: s.date, secs: s.secs, h12: s.h12 });

	let view: 'landscape' | 'portrait' = $state('landscape');
	const sample = $derived(
		(view === 'landscape' || !s.orient
			? (data.samples.landscape ?? data.samples.portrait)
			: (data.samples.portrait ?? data.samples.landscape)) ?? null
	);
	// 미리보기 상자 크기(비율)로 자동 자리를 잡는다 — 실제 화면과 같은 계산
	let place: Placement = $state({ pos: 'bl', tone: 'light' });
	$effect(() => {
		const sm = sample;
		const want = s.pos;
		const [W, H] = view === 'landscape' ? [16, 10] : [10, 16];
		if (!sm) {
			place = { pos: want === 'auto' ? 'bl' : want, tone: 'light' };
			return;
		}
		let alive = true;
		void placeClock(sm.thumb, sm.w, sm.h, W, H, want).then((p) => {
			if (alive) place = p;
		});
		return () => {
			alive = false;
		};
	});

	// 날씨: 고르는 즉시 한 번 불러 본다 ('현재 위치'면 여기서 위치 권한을 묻는다)
	let wx: Weather | null = $state(null);
	let wxErr = $state('');
	let wxBusy = $state(false);
	let city = $state('');
	// 다시 받기 (권한을 허용으로 바꿨을 때, '다시 묻기'를 눌렀을 때)
	let wxTry = $state(0);
	$effect(() => {
		if (s.wx !== 'here') return;
		return onGeoGranted(() => wxTry++);
	});
	// '현재 위치'·'다시 묻기'는 누른 그 순간에 위치를 물어야 브라우저가 허용 팝업을 띄운다
	function askHere() {
		wxErr = '';
		wxBusy = true;
		fetchWeather('here')
			.then((w) => {
				if (s.wx === 'here') wx = w;
			})
			.catch((e: Error) => {
				if (s.wx === 'here') wxErr = e.message;
			})
			.finally(() => (wxBusy = false));
		if (s.wx !== 'here') set({ wx: 'here' });
	}
	// 고른 도시 이름 (좌표 빼고)
	const cityName = $derived(s.wx && s.wx !== 'here' ? (parseCity(s.wx)?.name ?? s.wx) : '');
	$effect(() => {
		city = cityName;
	});
	$effect(() => {
		const k = s.wx;
		void wxTry;
		wx = null;
		wxErr = '';
		if (!k) return;
		wx = lastWeather(k);
		let alive = true;
		wxBusy = true;
		fetchWeather(k)
			.then((w) => {
				if (alive) wx = w;
			})
			.catch((e: Error) => {
				if (alive) wxErr = e.message;
			})
			.finally(() => {
				if (alive) wxBusy = false;
			});
		return () => {
			alive = false;
		};
	});
	// 어디 날씨인지: 현재 위치면 잡힌 동네 이름(역지오코딩), 도시면 찾은 도시 이름
	const wxWhere = $derived.by(() => {
		const place = (wx as Weather | null)?.place;
		return s.wx === 'here' ? `현재 위치: ${place ?? '동네 이름을 못 찾음'}` : (place ?? cityName);
	});
	const wxLine = $derived.by(() => {
		const w = wx as Weather | null;
		if (!w) return '';
		const r = Math.round;
		const hl = w.hi !== null && w.lo !== null ? ` (최고 ${r(w.hi)}° / 최저 ${r(w.lo)}°)` : '';
		return `${wxWhere} · 지금 ${r(w.temp)}°${hl}`;
	});
	// 도시: 이름으로 찾은 후보를 보여 주고 고르게 한다 (같은 이름의 작은 동네가 많다)
	let hits: CityHit[] | null = $state(null);
	let hitErr = $state('');
	let hitBusy = $state(false);
	async function findCity(e: SubmitEvent) {
		e.preventDefault();
		const v = city.trim();
		if (!v) return;
		hitErr = '';
		hitBusy = true;
		try {
			hits = await searchCities(v);
			if (!hits.length)
				hitErr = `'${v}' 을(를) 찾지 못했습니다 — 시·구 이름이나 영어 이름으로 찾아보세요.`;
		} catch (err) {
			hits = null;
			hitErr = (err as Error).message;
		} finally {
			hitBusy = false;
		}
	}
	function pickCity(h: CityHit) {
		hits = null;
		set({ wx: cityValue(h) });
	}
	const fmtPop = (n: number) =>
		n >= 10_000 ? `${Math.round(n / 10_000)}만 명` : `${n.toLocaleString('ko-KR')}명`;

	const playHref = $derived(screenHref('/screen/play', s));
	// 홈 화면 아이콘(주소 없이 /screen/play 로 열림)은 마지막으로 시작한 설정을 쓴다
	// '시작': 누른 그 순간에 전체화면을 켜고 같은 페이지 안에서 재생 화면으로 넘어간다
	// (페이지를 새로 읽으면 '사용자가 누름' 허락이 사라져 전체화면을 못 켠다)
	function start() {
		try {
			localStorage.setItem('smtp.screen.last', screenParams(s).toString());
		} catch {
			/* 저장 못 해도 주소로 열린다 */
		}
		const el = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => void };
		if (el.requestFullscreen) void el.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
		else el.webkitRequestFullscreen?.();
	}
	const secLabel = (n: number) => (n < 60 ? `${n}초` : `${n / 60}분`);
	const NIGHT_LABEL: Record<string, string> = {
		'': '끔',
		'22-7': '22시–7시',
		'23-7': '23시–7시',
		'0-6': '0시–6시'
	};
</script>

<svelte:head>
	<link rel="manifest" href="/screen/manifest.webmanifest" />
	<link rel="apple-touch-icon" href="/screen-icon-180.png" />
	<meta name="apple-mobile-web-app-capable" content="yes" />
	<meta name="mobile-web-app-capable" content="yes" />
	<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
</svelte:head>

<section class="page">
	<header class="top">
		<h1>스크린세이버</h1>
		<p class="lede">
			남는 태블릿·모니터에 사진을 넘기며 시계로 띄워 둡니다. 설정은 주소에 담기니 그대로
			북마크하거나 홈 화면에 추가하면 됩니다.
		</p>
	</header>

	<div class="cols">
		<div class="stage-wrap">
			<div class="stage {view}">
				{#if sample}
					<img
						class="ph"
						class:contain={s.fit === 'contain'}
						src={sample.preview}
						alt=""
						width={sample.w}
						height={sample.h}
					/>
					{#if s.fit === 'contain' && s.mat === 'blur'}<img
							class="bg"
							src={sample.thumb}
							alt=""
						/>{/if}
				{:else}
					<div class="nophoto mono">고른 범위에 사진이 없습니다</div>
				{/if}
				<ClockLayer
					clock={s.clock}
					size={s.size}
					pos={place.pos}
					tone={place.tone}
					{now}
					{o}
					film={sample?.film ?? null}
					weather={wx}
				/>
			</div>
			<div class="viewpick mono" role="group" aria-label="미리보기 방향">
				<button
					type="button"
					class="chip"
					class:on={view === 'landscape'}
					onclick={() => (view = 'landscape')}
				>
					가로 화면
				</button>
				<button
					type="button"
					class="chip"
					class:on={view === 'portrait'}
					onclick={() => (view = 'portrait')}
				>
					세로 화면
				</button>
			</div>
			<a class="start" href={playHref} onclick={start}>시작 ▸</a>
			<p class="hint mono">
				시작하면 전체화면으로 열립니다(안 되는 브라우저는 화면을 한 번 누르면). 누르거나 마우스를
				움직이면 메뉴가 나오고, 가만히 두면 메뉴와 커서가 숨습니다. 브라우저 메뉴의 ‘홈 화면에
				추가’로 앱처럼 쓰면 주소창 없이 열립니다.
			</p>
		</div>

		<div class="opts">
			<section>
				<h2>사진</h2>
				<div class="row">
					<label class="field">
						<span>범위</span>
						<select
							value={s.col ?? ''}
							onchange={(e) => set({ col: e.currentTarget.value || null }, true)}
						>
							<option value="">아카이브 전체{isFilterActive(s.filter) ? ' (필터)' : ''}</option>
							{#each data.collections as c (c.id)}
								<option value={c.id}>컬렉션 · {c.title}{c.hidden ? ' (숨김)' : ''}</option>
							{/each}
						</select>
					</label>
				</div>
				{#if !s.col}
					<div class="filterbox">
						<ArchiveFilters
							filter={s.filter}
							facets={data.facets}
							hrefFor={filterHref}
							showVis={false}
						/>
					</div>
				{/if}
				<p class="count mono">
					{total}장 — 가로 {data.counts.landscape} · 세로 {data.counts
						.portrait}{#if data.counts.square}
						· 정사각 {data.counts.square}{/if}
				</p>
				<label class="check">
					<input
						type="checkbox"
						checked={s.orient}
						onchange={(e) => set({ orient: e.currentTarget.checked })}
					/>
					<span>화면 방향에 맞는 사진만 <em>가로로 두면 가로 사진, 세로로 두면 세로 사진</em></span>
				</label>
			</section>

			<section>
				<h2>넘김</h2>
				<div class="chips mono" role="group" aria-label="간격">
					{#each INTERVALS as n (n)}
						<button
							type="button"
							class="chip"
							class:on={s.sec === n}
							onclick={() => set({ sec: n })}
						>
							{secLabel(n)}
						</button>
					{/each}
				</div>
				<div class="chips mono" role="group" aria-label="순서">
					<button
						type="button"
						class="chip"
						class:on={s.order === 'shuffle'}
						onclick={() => set({ order: 'shuffle' })}
					>
						무작위
					</button>
					<button
						type="button"
						class="chip"
						class:on={s.order === 'date'}
						onclick={() => set({ order: 'date' })}
					>
						최신순
					</button>
					<span class="gap"></span>
					<button
						type="button"
						class="chip"
						class:on={s.fit === 'cover'}
						onclick={() => set({ fit: 'cover' })}
					>
						꽉 채우기
					</button>
					<button
						type="button"
						class="chip"
						class:on={s.fit === 'contain'}
						onclick={() => set({ fit: 'contain' })}
					>
						전체 보이기
					</button>
				</div>
				{#if s.fit === 'contain'}
					<div class="chips mono" role="group" aria-label="레터박스">
						<span class="lbl">남는 자리</span>
						<button
							type="button"
							class="chip"
							class:on={s.mat === 'blur'}
							onclick={() => set({ mat: 'blur' })}
						>
							사진을 흐리게
						</button>
						<button
							type="button"
							class="chip"
							class:on={s.mat === 'black'}
							onclick={() => set({ mat: 'black' })}
						>
							검정
						</button>
					</div>
				{/if}
				<label class="check" class:off={s.fit === 'contain'}>
					<input
						type="checkbox"
						checked={s.kb}
						disabled={s.fit === 'contain'}
						onchange={(e) => set({ kb: e.currentTarget.checked })}
					/>
					<span>
						보는 동안 사진을 천천히 확대·이동 <em>켄 번스 — 넘김 효과와는 별개, 꽉 채우기에서만</em>
					</span>
				</label>
				<p class="note">
					넘김은 시계에 맞춥니다 — 1분이면 매분 00초, 10초면 00·10·20…초, 5분이면 :00 :05 :10 …에
					바뀝니다. 사진은 늘 서서히 겹쳐지며 바뀝니다.
				</p>
			</section>

			<section>
				<h2>시계</h2>
				<div class="styles">
					{#each CLOCKS as c (c)}
						<button
							type="button"
							class="style"
							class:on={s.clock === c}
							aria-pressed={s.clock === c}
							onclick={() => set({ clock: c })}
						>
							<span class="mini">
								{#if data.samples.landscape ?? data.samples.portrait}
									<img
										src={(data.samples.landscape ?? data.samples.portrait)?.thumb}
										alt=""
										loading="lazy"
									/>
								{/if}
								<ClockLayer
									clock={c}
									size="m"
									pos="center"
									{now}
									{o}
									film={(data.samples.landscape ?? data.samples.portrait)?.film ?? null}
								/>
							</span>
							<span class="name mono">{CLOCK_LABEL[c]}</span>
						</button>
					{/each}
				</div>
				<div class="chips mono" role="group" aria-label="위치">
					{#each POSITIONS as p (p)}
						<button
							type="button"
							class="chip"
							class:on={s.pos === p}
							onclick={() => set({ pos: p })}
						>
							{POS_LABEL[p]}
						</button>
					{/each}
				</div>
				{#if s.pos === 'auto'}<p class="note">
						사진마다 가장 잔잔한 구석을 골라 옮기고, 밝은 자리면 글자를 어둡게 바꿉니다.
					</p>{/if}
				<div class="chips mono" role="group" aria-label="크기">
					{#each [['s', '작게'], ['m', '보통'], ['l', '크게']] as const as [k, label] (k)}
						<button
							type="button"
							class="chip"
							class:on={s.size === k}
							onclick={() => set({ size: k })}
						>
							{label}
						</button>
					{/each}
				</div>
				<div class="checks">
					<label class="check">
						<input
							type="checkbox"
							checked={s.date}
							onchange={(e) => set({ date: e.currentTarget.checked })}
						/><span>날짜</span>
					</label>
					<label class="check">
						<input
							type="checkbox"
							checked={s.secs}
							onchange={(e) => set({ secs: e.currentTarget.checked })}
						/><span>초</span>
					</label>
					<label class="check">
						<input
							type="checkbox"
							checked={s.h12}
							onchange={(e) => set({ h12: e.currentTarget.checked })}
						/><span>12시간제</span>
					</label>
				</div>
			</section>

			<section>
				<h2>날씨</h2>
				<div class="chips mono" role="group" aria-label="날씨">
					<button type="button" class="chip" class:on={!s.wx} onclick={() => set({ wx: '' })}>
						끔
					</button>
					<button type="button" class="chip" class:on={s.wx === 'here'} onclick={askHere}>
						현재 위치
					</button>
				</div>
				<form class="city" onsubmit={findCity}>
					<input
						type="text"
						placeholder="도시 이름 (예: 서울, Tokyo)"
						bind:value={city}
						aria-label="도시 이름"
					/>
					<button type="submit" class="chip mono" class:on={!!s.wx && s.wx !== 'here'}>
						{hitBusy ? '찾는 중…' : '찾기'}
					</button>
				</form>
				{#if hitErr}<p class="note mono"><span class="err">{hitErr}</span></p>{/if}
				{#if hits?.length}
					<ul class="hits" aria-label="도시 후보">
						{#each hits as h (`${h.lat},${h.lon},${h.name}`)}
							<li>
								<button type="button" onclick={() => pickCity(h)}>
									<b>{h.name}</b>
									<span>{h.areas.join(' · ')}</span>
									{#if h.pop}<span class="mono pop">{fmtPop(h.pop)}</span>{/if}
								</button>
							</li>
						{/each}
					</ul>
				{/if}
				{#if s.wx}
					<p class="note mono">
						{#if wxErr}<span class="err">{wxErr}</span>
							{#if s.wx === 'here'}<button type="button" class="chip retry" onclick={askHere}>
									다시 묻기
								</button>{/if}
						{:else if wx}{wxLine} — 30분마다 새로 받습니다
						{:else if wxBusy}불러오는 중…{/if}
					</p>
				{/if}
				<p class="note">
					날씨는 Open-Meteo 에서 받습니다. 현재 위치는 기기의 위치 권한으로 잡고, 약 1km 단위로 잘라
					보냅니다(동네 이름은 BigDataCloud 에서 찾음).
				</p>
			</section>

			<section>
				<h2>그 밖에</h2>
				<label class="check">
					<input
						type="checkbox"
						checked={s.info}
						onchange={(e) => set({ info: e.currentTarget.checked })}
					/>
					<span>사진 정보 작게 <em>찍은 날 · 카메라 · 필름</em></span>
				</label>
				<div class="chips mono" role="group" aria-label="야간 어둡게">
					<span class="lbl">밤에 어둡게</span>
					{#each NIGHTS as n (n)}
						<button
							type="button"
							class="chip"
							class:on={s.night === n}
							onclick={() => set({ night: n })}
						>
							{NIGHT_LABEL[n]}
						</button>
					{/each}
				</div>
			</section>
		</div>
	</div>
</section>

<style>
	.page {
		padding: 8px 40px 80px;
		max-width: 1480px;
		margin: 0 auto;
	}
	h1 {
		font-family: var(--font-serif);
		font-weight: 400;
		font-size: clamp(40px, 6vw, 72px);
		line-height: 1;
		margin: 0 0 12px;
	}
	.lede {
		color: var(--color-ink-soft);
		max-width: 40em;
		margin: 0 0 32px;
		font-size: 17px;
	}
	.cols {
		display: grid;
		grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr);
		gap: 48px;
		align-items: start;
	}
	.stage-wrap {
		position: sticky;
		top: 96px;
	}
	.stage {
		position: relative;
		container-type: size;
		overflow: hidden;
		background: #000;
		border-radius: 6px;
		box-shadow: 0 0 0 1px var(--color-ink-faint);
	}
	.stage.landscape {
		aspect-ratio: 16 / 10;
		width: 100%;
	}
	.stage.portrait {
		aspect-ratio: 10 / 16;
		height: min(70vh, 720px);
		margin: 0 auto;
	}
	.stage .ph {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		object-fit: cover;
		z-index: 1;
	}
	.stage .ph.contain {
		object-fit: contain;
	}
	.stage .bg {
		position: absolute;
		inset: -20%;
		width: 140%;
		height: 140%;
		/* Tailwind 기본(img max-width:100%)이 폭을 화면만큼으로 잘라 오른쪽이 비었다 — 앞 사진이 비쳐 보인 진짜 원인 */
		max-width: none;
		object-fit: cover;
		filter: blur(28px) brightness(0.55);
	}
	.stage :global(.layer) {
		z-index: 2;
	}
	.nophoto {
		position: absolute;
		inset: 0;
		display: grid;
		place-items: center;
		color: var(--color-ink-dim);
		font-size: 14px;
	}
	.viewpick {
		display: flex;
		gap: 8px;
		justify-content: center;
		margin: 14px 0 0;
	}
	.start {
		display: block;
		margin: 24px 0 10px;
		padding: 16px;
		text-align: center;
		background: var(--color-amber);
		color: var(--color-bg);
		font-family: var(--font-mono);
		font-weight: 600;
		letter-spacing: 0.12em;
		font-size: 18px;
		border-radius: 4px;
	}
	.start:hover {
		filter: brightness(1.08);
	}
	.hint {
		font-size: 13px;
		color: var(--color-ink-dim);
		line-height: 1.6;
	}
	.opts section {
		padding: 0 0 28px;
		margin: 0 0 24px;
		border-bottom: 1px solid var(--color-ink-faint);
	}
	.opts section:last-child {
		border-bottom: 0;
	}
	h2 {
		font-family: var(--font-mono);
		font-weight: 500;
		font-size: 14px;
		letter-spacing: 0.14em;
		color: var(--color-ink-dim);
		margin: 0 0 14px;
	}
	.field {
		display: flex;
		align-items: center;
		gap: 12px;
		font-size: 16px;
	}
	.field span {
		font-family: var(--font-mono);
		font-size: 13px;
		color: var(--color-ink-dim);
	}
	select,
	.city input {
		flex: 1;
		min-width: 0;
		font: inherit;
		font-size: 16px;
		color: var(--color-ink);
		background: var(--color-base);
		border: 1px solid var(--color-ink-faint);
		border-radius: 4px;
		padding: 8px 10px;
	}
	.filterbox {
		margin: 14px 0 0;
	}
	.count {
		font-size: 13px;
		color: var(--color-ink-soft);
		margin: 14px 0 10px;
	}
	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		align-items: center;
		margin: 0 0 12px;
	}
	.chips .gap {
		width: 12px;
	}
	.lbl {
		font-size: 13px;
		color: var(--color-ink-dim);
		margin-right: 4px;
	}
	.chip {
		font-family: var(--font-mono);
		font-size: 13px;
		letter-spacing: 0.04em;
		padding: 6px 12px;
		border-radius: 999px;
		border: 1px solid var(--color-ink-faint);
		background: none;
		color: var(--color-ink-soft);
		cursor: pointer;
	}
	.chip:hover {
		color: var(--color-ink);
		border-color: var(--color-ink-dim);
	}
	.chip.on {
		background: var(--color-ink);
		border-color: var(--color-ink);
		color: var(--color-bg);
	}
	.check {
		display: flex;
		gap: 10px;
		align-items: baseline;
		font-size: 16px;
		cursor: pointer;
		margin: 6px 0;
	}
	.check input {
		accent-color: var(--color-amber);
		transform: translateY(2px);
	}
	.check.off {
		opacity: 0.45;
		cursor: default;
	}
	.check em {
		font-style: normal;
		color: var(--color-ink-dim);
		font-size: 14px;
		margin-left: 6px;
	}
	.checks {
		display: flex;
		gap: 24px;
		flex-wrap: wrap;
	}
	.note {
		font-size: 13px;
		color: var(--color-ink-dim);
		margin: 4px 0 12px;
		line-height: 1.6;
	}
	.err {
		color: #e07a5f;
	}
	.retry {
		margin-left: 8px;
		padding: 3px 10px;
	}
	.styles {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
		gap: 12px;
		margin: 0 0 18px;
	}
	.style {
		padding: 0;
		border: 0;
		background: none;
		color: inherit;
		cursor: pointer;
		text-align: left;
	}
	.mini {
		position: relative;
		display: block;
		aspect-ratio: 16 / 10;
		container-type: size;
		overflow: hidden;
		border-radius: 4px;
		background: #1a1816;
		box-shadow: 0 0 0 1px var(--color-ink-faint);
	}
	.style.on .mini {
		box-shadow: 0 0 0 2px var(--color-amber);
	}
	.mini img {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		object-fit: cover;
		filter: brightness(0.8);
	}
	.name {
		display: block;
		font-size: 12px;
		margin-top: 6px;
		color: var(--color-ink-soft);
	}
	.style.on .name {
		color: var(--color-amber);
	}
	.city {
		display: flex;
		gap: 8px;
		margin: 0 0 8px;
	}
	.hits {
		list-style: none;
		margin: 0 0 10px;
		padding: 0;
		border: 1px solid var(--color-ink-faint);
		border-radius: 4px;
		max-height: 260px;
		overflow-y: auto;
	}
	.hits li + li {
		border-top: 1px solid var(--color-ink-faint);
	}
	.hits button {
		display: flex;
		align-items: baseline;
		gap: 8px;
		width: 100%;
		padding: 8px 10px;
		text-align: left;
		font: inherit;
		font-size: 15px;
		color: var(--color-ink);
		background: none;
		border: 0;
		cursor: pointer;
	}
	.hits button:hover {
		background: rgba(255, 255, 255, 0.06);
	}
	.hits b {
		font-weight: 600;
	}
	.hits span {
		font-size: 13px;
		color: var(--color-ink-soft);
	}
	.hits .pop {
		margin-left: auto;
		font-size: 12px;
		color: var(--color-ink-dim);
	}
	@media (max-width: 1024px) {
		.cols {
			grid-template-columns: 1fr;
		}
		.stage-wrap {
			position: static;
		}
	}
	@media (max-width: 720px) {
		.page {
			padding: 8px 16px 60px;
		}
		.stage.portrait {
			height: 60vh;
		}
	}
</style>
