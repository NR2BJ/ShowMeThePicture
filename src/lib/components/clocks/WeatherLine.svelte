<script lang="ts">
	// 시계 아래 날씨 한 줄: 아이콘 · 지금 기온 · 최고/최저 · 강수 확률
	import { WX_LABEL, wxKind, type Weather } from '#lib/weather.ts';
	let { w, mono = false }: { w: Weather; mono?: boolean } = $props();
	const kind = $derived(wxKind(w.code));
	const t = (n: number | null) => (n === null ? '–' : `${Math.round(n)}°`);
</script>

<div class="wx" class:mono title={WX_LABEL[kind]}>
	<svg viewBox="0 0 24 24" aria-hidden="true">
		{#if kind === 'clear'}
			{#if w.day}
				<circle cx="12" cy="12" r="4.2" />
				{#each Array(8) as _, i (i)}<line
						x1="12"
						y1="2.6"
						x2="12"
						y2="4.8"
						transform={`rotate(${i * 45} 12 12)`}
					/>{/each}
			{:else}
				<path d="M15.5 3.5a8.5 8.5 0 1 0 5 13.6A7 7 0 0 1 15.5 3.5Z" />
			{/if}
		{:else if kind === 'partly'}
			<circle cx="8.5" cy="8.5" r="3.2" />
			<line x1="8.5" y1="2.5" x2="8.5" y2="3.6" /><line x1="2.5" y1="8.5" x2="3.6" y2="8.5" />
			<line x1="4.3" y1="4.3" x2="5.1" y2="5.1" /><line x1="12.7" y1="4.3" x2="11.9" y2="5.1" />
			<path d="M8 19.5h9.5a3.5 3.5 0 0 0 0-7 5 5 0 0 0-9.4 1.3A2.9 2.9 0 0 0 8 19.5Z" />
		{:else}
			<path d="M6.5 16.5h11a4 4 0 0 0 .3-8 6 6 0 0 0-11.3 1.6 3.2 3.2 0 0 0 0 6.4Z" />
			{#if kind === 'fog'}
				<line x1="4" y1="19.5" x2="20" y2="19.5" /><line x1="7" y1="22" x2="17" y2="22" />
			{:else if kind === 'drizzle'}
				<line x1="9" y1="19" x2="8.5" y2="20.5" /><line x1="14" y1="19" x2="13.5" y2="20.5" />
			{:else if kind === 'rain'}
				<line x1="8" y1="19" x2="7" y2="22" /><line x1="12" y1="19" x2="11" y2="22" />
				<line x1="16" y1="19" x2="15" y2="22" />
			{:else if kind === 'snow'}
				<circle cx="8" cy="20" r=".9" class="dot" /><circle cx="12" cy="21.5" r=".9" class="dot" />
				<circle cx="16" cy="20" r=".9" class="dot" />
			{:else if kind === 'storm'}
				<path d="M12.5 17.5 10 21h3l-1.5 2.5" />
			{/if}
		{/if}
	</svg>
	<span class="now">{t(w.temp)}</span>
	{#if w.hi !== null && w.lo !== null}<span class="hl">{t(w.hi)} / {t(w.lo)}</span>{/if}
	{#if w.rain !== null && w.rain >= 30}<span class="rain">☂ {w.rain}%</span>{/if}
</div>

<style>
	.wx {
		display: inline-flex;
		align-items: center;
		gap: 0.5em;
		font-family: var(--font-sans);
		font-size: calc(var(--u) * 1.7);
		color: var(--ink);
		text-shadow: var(--shade);
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}
	.wx.mono {
		font-family: var(--font-mono);
		color: inherit;
	}
	svg {
		width: 1.35em;
		height: 1.35em;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.6;
		stroke-linecap: round;
		stroke-linejoin: round;
		filter: drop-shadow(0 0 2px rgba(0, 0, 0, 0.35));
	}
	.dot {
		fill: currentColor;
		stroke: none;
	}
	.now {
		font-weight: 600;
	}
	.hl,
	.rain {
		font-size: 0.82em;
		opacity: 0.85;
	}
</style>
