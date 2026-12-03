<script lang="ts">
	// 아날로그: 눈금만 있는 얇은 시계판. 초를 켜면 앰버 초침.
	import { dateKo, type ClockOpts } from './time';
	let { now, o }: { now: Date; o: ClockOpts } = $props();
	const s = $derived(now.getSeconds());
	const m = $derived(now.getMinutes() + s / 60);
	const h = $derived((now.getHours() % 12) + m / 60);
</script>

<div class="an">
	<svg viewBox="-50 -50 100 100" aria-hidden="true">
		<circle r="47" class="face" />
		{#each Array(12) as _, i (i)}
			<line
				y1={i % 3 ? -42 : -39}
				y2="-45"
				transform={`rotate(${i * 30})`}
				class="tick"
				class:major={i % 3 === 0}
			/>
		{/each}
		<line y1="6" y2="-24" transform={`rotate(${h * 30})`} class="hand hour" />
		<line y1="8" y2="-36" transform={`rotate(${m * 6})`} class="hand min" />
		{#if o.secs}<line y1="10" y2="-40" transform={`rotate(${s * 6})`} class="hand sec" />{/if}
		<circle r="1.8" class="pin" />
	</svg>
	{#if o.date}<div class="d">{dateKo(now)}</div>{/if}
</div>

<style>
	.an {
		color: var(--ink);
		display: flex;
		flex-direction: column;
		align-items: center;
	}
	svg {
		width: calc(var(--u) * 20);
		height: calc(var(--u) * 20);
		filter: drop-shadow(0 0 calc(var(--u) * 0.6) rgba(0, 0, 0, 0.45));
		overflow: visible;
	}
	.face {
		fill: rgba(11, 11, 10, 0.18);
		stroke: currentColor;
		stroke-opacity: 0.35;
		stroke-width: 0.6;
	}
	.tick {
		stroke: currentColor;
		stroke-width: 0.8;
		stroke-linecap: round;
		opacity: 0.6;
	}
	.tick.major {
		stroke-width: 1.6;
		opacity: 1;
	}
	.hand {
		stroke: currentColor;
		stroke-linecap: round;
	}
	.hour {
		stroke-width: 3.2;
	}
	.min {
		stroke-width: 2;
	}
	.sec {
		stroke: var(--color-amber);
		stroke-width: 0.9;
	}
	.pin {
		fill: currentColor;
	}
	.d {
		margin-top: calc(var(--u) * 1.2);
		font-family: var(--font-sans);
		font-size: calc(var(--u) * 1.6);
		letter-spacing: 0.06em;
		text-shadow: var(--shade);
	}
</style>
