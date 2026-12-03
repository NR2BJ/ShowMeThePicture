<script lang="ts">
	// 글자 시계: "오후 / 아홉 시 / 삼십사 분" 을 한글로. 초·12시간제 설정은 쓰지 않는다(말로 읽는 시각이라 늘 오전/오후).
	import { dateKo, wordsKo, type ClockOpts } from './time';
	let { now, o }: { now: Date; o: ClockOpts } = $props();
	const w = $derived(wordsKo(now));
</script>

<div class="wd">
	<div class="ap">{w[0]}</div>
	<div class="h">{w[1]}</div>
	<div class="m">{w[2]}</div>
	{#if o.date}<div class="d">{dateKo(now)}</div>{/if}
</div>

<style>
	.wd {
		font-family: var(--font-sans);
		color: var(--ink);
		text-shadow: var(--shade);
		line-height: 1.08;
		word-break: keep-all;
	}
	.ap {
		font-size: calc(var(--u) * 1.8);
		font-weight: 500;
		letter-spacing: 0.2em;
		opacity: 0.8;
		margin-bottom: calc(var(--u) * 0.4);
	}
	.h {
		font-size: calc(var(--u) * 6);
		font-weight: 800;
		letter-spacing: -0.02em;
	}
	.m {
		font-size: calc(var(--u) * 6);
		font-weight: 250;
		letter-spacing: -0.02em;
	}
	.d {
		font-size: calc(var(--u) * 1.6);
		margin-top: calc(var(--u) * 1.2);
		letter-spacing: 0.06em;
		opacity: 0.9;
	}
</style>
