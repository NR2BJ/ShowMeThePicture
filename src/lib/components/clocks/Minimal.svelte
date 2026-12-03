<script lang="ts">
	// 미니멀: 얇은 산세리프 큰 시각 + 작은 날짜
	import { dateKo, parts, type ClockOpts } from './time';
	let { now, o }: { now: Date; o: ClockOpts } = $props();
	const p = $derived(parts(now, o.h12));
</script>

<div class="mn">
	<div class="t">
		{#if o.h12}<span class="ap">{p.ampmKo}</span>{/if}{p.hh}:{p.mm}{#if o.secs}<span class="s"
				>{p.ss}</span
			>{/if}
	</div>
	{#if o.date}<div class="d">{dateKo(now)}</div>{/if}
</div>

<style>
	.mn {
		font-family: var(--font-sans);
		color: var(--ink);
		text-shadow: var(--shade);
		line-height: 1;
	}
	.t {
		font-size: calc(var(--u) * 9);
		font-weight: 200;
		letter-spacing: -0.02em;
		font-variant-numeric: tabular-nums;
	}
	.ap {
		font-size: 0.28em;
		font-weight: 400;
		margin-right: 0.3em;
		letter-spacing: 0.05em;
	}
	.s {
		font-size: 0.35em;
		font-weight: 300;
		margin-left: 0.25em;
		opacity: 0.75;
	}
	.d {
		font-size: calc(var(--u) * 1.6);
		font-weight: 400;
		letter-spacing: 0.08em;
		margin-top: calc(var(--u) * 1);
		opacity: 0.9;
	}
</style>
