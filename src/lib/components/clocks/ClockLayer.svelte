<script lang="ts">
	// 시계 + 날씨 묶음을 화면 구석(또는 가운데)에 띄운다. 부모는 container-type: size 여야 한다 — 크기는 cqmin 기준이라
	// 설정 화면의 작은 미리보기와 실제 화면이 같은 비율로 보인다.
	import type { ClockStyle } from '#lib/screen.ts';
	import type { Weather } from '#lib/weather.ts';
	import Analog from './Analog.svelte';
	import Dateback from './Dateback.svelte';
	import Edge from './Edge.svelte';
	import Flip from './Flip.svelte';
	import Magazine from './Magazine.svelte';
	import Minimal from './Minimal.svelte';
	import WeatherLine from './WeatherLine.svelte';
	import Words from './Words.svelte';
	import { dateKo, type ClockOpts } from './time';

	let {
		clock,
		size,
		pos,
		tone = 'light',
		now,
		o,
		film = null,
		weather = null,
		drift = { x: 0, y: 0 },
		dim = false
	}: {
		clock: ClockStyle;
		size: 's' | 'm' | 'l';
		/** 'auto' 는 부모가 미리 정해서 넘긴다 */
		pos: 'bl' | 'br' | 'tl' | 'tr' | 'center';
		/** light: 밝은 글자(어두운 사진 위), dark: 어두운 글자(밝은 사진 위) */
		tone?: 'light' | 'dark';
		now: Date;
		o: ClockOpts;
		film?: string | null;
		weather?: Weather | null;
		/** 번인 방지로 조금씩 옮기는 양 (cqmin) */
		drift?: { x: number; y: number };
		dim?: boolean;
	} = $props();

	const SCALE = { s: 1.05, m: 1.45, l: 2 } as const;
	const align = $derived(pos === 'center' ? 'center' : pos.endsWith('r') ? 'end' : 'start');
</script>

<div
	class="layer {pos} {tone}"
	class:dim
	style:--u={`${SCALE[size]}cqmin`}
	style:--align={align}
	style:translate={`${drift.x}cqmin ${drift.y}cqmin`}
>
	<div class="clock">
		{#if clock === 'dateback'}<Dateback {now} {o} />
		{:else if clock === 'minimal'}<Minimal {now} {o} />
		{:else if clock === 'magazine'}<Magazine {now} {o} />
		{:else if clock === 'edge'}<Edge {now} {o} {film} />
		{:else if clock === 'flip'}<Flip {now} {o} />
		{:else if clock === 'analog'}<Analog {now} {o} />
		{:else if clock === 'words'}<Words {now} {o} />
		{:else if o.date}<div class="dateonly">{dateKo(now)}</div>{/if}
	</div>
	{#if weather}<div class="wxrow"><WeatherLine w={weather} /></div>{/if}
</div>

<style>
	.layer {
		position: absolute;
		display: flex;
		flex-direction: column;
		align-items: var(--align);
		text-align: var(--align);
		gap: calc(var(--u) * 1.4);
		transition:
			translate 3s ease,
			opacity 1s ease;
		pointer-events: none;
		--ink: #f6f2ea;
		--shade: 0 0 calc(var(--u) * 1.2) rgba(0, 0, 0, 0.45), 0 1px 2px rgba(0, 0, 0, 0.4);
		/* 가장자리 여백 — 태블릿 베젤에서 조금 떨어지게 */
		--m: 5cqmin;
	}
	.layer.dark {
		--ink: #16130f;
		--shade: 0 0 calc(var(--u) * 1.2) rgba(255, 255, 255, 0.35);
	}
	.layer.dim {
		opacity: 0.55;
	}
	.bl {
		left: var(--m);
		bottom: var(--m);
	}
	.br {
		right: var(--m);
		bottom: var(--m);
	}
	.tl {
		left: var(--m);
		top: var(--m);
	}
	.tr {
		right: var(--m);
		top: var(--m);
	}
	.center {
		left: 50%;
		top: 50%;
		transform: translate(-50%, -50%);
	}
	.clock {
		display: flex;
		flex-direction: column;
		align-items: var(--align);
	}
	.dateonly {
		font-family: var(--font-sans);
		font-size: calc(var(--u) * 2.4);
		font-weight: 300;
		color: var(--ink);
		text-shadow: var(--shade);
		letter-spacing: 0.04em;
	}
</style>
