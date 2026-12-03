<script lang="ts">
	// 데이트백: 필름 카메라가 사진 구석에 찍던 주황 7세그먼트. 시각 위, '26 12 3 날짜 아래.
	import Seg7 from './Seg7.svelte';
	import { parts, type ClockOpts } from './time';
	let { now, o }: { now: Date; o: ClockOpts } = $props();
	const p = $derived(parts(now, o.h12));
	// 콜론은 초마다 깜박 (초 표시를 켜면 초까지)
	const time = $derived(
		`${p.hh.padStart(2, ' ')}${now.getSeconds() % 2 ? ' ' : ':'}${p.mm}${o.secs ? ':' + p.ss : ''}`
	);
	const date = $derived(
		`'${String(now.getFullYear()).slice(2)} ${now.getMonth() + 1} ${now.getDate()}`
	);
</script>

<div class="db">
	<div class="t">
		{#each [...time] as ch, i (i)}<Seg7 {ch} />{/each}
	</div>
	{#if o.date}<div class="d">
			{#each [...date] as ch, i (i)}<Seg7 {ch} />{/each}
		</div>{/if}
</div>

<style>
	.db {
		color: #ff8a2a;
		filter: drop-shadow(0 0 calc(var(--u) * 0.35) rgba(255, 110, 20, 0.75))
			drop-shadow(0 0 calc(var(--u) * 0.08) rgba(0, 0, 0, 0.6));
		line-height: 1;
	}
	.t {
		font-size: calc(var(--u) * 7);
		display: flex;
	}
	.d {
		font-size: calc(var(--u) * 2.6);
		display: flex;
		margin-top: calc(var(--u) * 1.2);
		opacity: 0.92;
	}
</style>
