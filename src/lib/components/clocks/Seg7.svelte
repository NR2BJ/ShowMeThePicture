<script lang="ts">
	// 7세그먼트 글자 하나 (숫자, ' , 공백, :) — 필름 카메라 데이트백이 찍던 그 글꼴
	let { ch }: { ch: string } = $props();
	const H = (y: number) => `1.4,${y} 2.4,${y - 1} 7.6,${y - 1} 8.6,${y} 7.6,${y + 1} 2.4,${y + 1}`;
	const V = (x: number, y0: number, y1: number) =>
		`${x},${y0 + 0.3} ${x + 1},${y0 + 1.3} ${x + 1},${y1 - 1.3} ${x},${y1 - 0.3} ${x - 1},${y1 - 1.3} ${x - 1},${y0 + 1.3}`;
	const SEG: Record<string, string> = {
		a: H(1),
		g: H(9),
		d: H(17),
		f: V(1, 1, 9),
		b: V(9, 1, 9),
		e: V(1, 9, 17),
		c: V(9, 9, 17)
	};
	const MAP: Record<string, string> = {
		'0': 'abcdef',
		'1': 'bc',
		'2': 'abged',
		'3': 'abgcd',
		'4': 'fgbc',
		'5': 'afgcd',
		'6': 'afgedc',
		'7': 'abc',
		'8': 'abcdefg',
		'9': 'abcdfg',
		'-': 'g'
	};
	const on = $derived(MAP[ch] ?? '');
</script>

{#if ch === "'"}
	<svg viewBox="0 0 4 18" class="narrow" aria-hidden="true"
		><polygon points="1.5,0.5 3,0.5 2,5 0.8,5" /></svg
	>
{:else if ch === ':'}
	<svg viewBox="0 0 4 18" class="narrow" aria-hidden="true"
		><rect x="1" y="5" width="2" height="2" /><rect x="1" y="11" width="2" height="2" /></svg
	>
{:else if ch === ' '}
	<svg viewBox="0 0 5 18" class="gap" aria-hidden="true"></svg>
{:else}
	<svg viewBox="0 0 10 18" aria-hidden="true">
		{#each [...on] as s (s)}<polygon points={SEG[s]} />{/each}
	</svg>
{/if}

<style>
	svg {
		height: 1em;
		width: auto;
		overflow: visible;
		fill: currentColor;
		transform: skewX(-7deg);
		margin-right: 0.08em;
	}
</style>
