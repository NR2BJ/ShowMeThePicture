<script lang="ts">
	// 매거진: 사이트 제목 세리프로 크게, 아래에 이탤릭 영문 날짜 — 잡지 표지
	import { dateEn, parts, type ClockOpts } from './time';
	let { now, o }: { now: Date; o: ClockOpts } = $props();
	const p = $derived(parts(now, o.h12));
</script>

<div class="mg">
	<div class="t">
		{p.hh}<span class="colon">:</span>{p.mm}{#if o.secs}<span class="s">
				{p.ss}
			</span>{/if}{#if o.h12}<span class="ap">{p.ampm}</span>{/if}
	</div>
	{#if o.date}
		<div class="d"><em>{dateEn(now)}</em> <span class="y">{now.getFullYear()}</span></div>
	{/if}
</div>

<style>
	.mg {
		font-family: var(--font-serif);
		color: var(--ink);
		text-shadow: var(--shade);
		line-height: 0.9;
	}
	.t {
		font-size: calc(var(--u) * 12);
		letter-spacing: -0.01em;
		font-variant-numeric: lining-nums;
	}
	.colon {
		margin: 0 0.02em;
		position: relative;
		top: -0.06em;
	}
	.s,
	.ap {
		font-size: 0.26em;
		margin-left: 0.3em;
		font-style: italic;
		opacity: 0.8;
	}
	.d {
		font-size: calc(var(--u) * 2.4);
		margin-top: calc(var(--u) * 0.6);
	}
	.y {
		font-family: var(--font-mono);
		font-size: 0.5em;
		letter-spacing: 0.2em;
		margin-left: 0.6em;
		vertical-align: 0.25em;
		opacity: 0.75;
	}
</style>
