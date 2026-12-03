<script lang="ts">
	// 플립: 숫자 판이 넘어가는 시계. 바뀐 칸만 위에서 접히며 내려온다.
	import { dateKo, parts, type ClockOpts } from './time';
	let { now, o }: { now: Date; o: ClockOpts } = $props();
	const p = $derived(parts(now, o.h12));
	const groups = $derived([p.hh.padStart(2, '0'), p.mm, ...(o.secs ? [p.ss] : [])]);
</script>

<div class="fl">
	<div class="cards">
		{#each groups as g, gi (gi)}
			{#if gi > 0}<span class="sep" aria-hidden="true"><i></i><i></i></span>{/if}
			{#each [...g] as d, di (di)}
				<span class="card" class:small={gi === 2}>
					{#key d}<span class="num">{d}</span>{/key}
				</span>
			{/each}
		{/each}
		{#if o.h12}<span class="ap">{p.ampm}</span>{/if}
	</div>
	{#if o.date}<div class="d">{dateKo(now)}</div>{/if}
</div>

<style>
	.fl {
		font-family: var(--font-sans);
		line-height: 1;
	}
	.cards {
		display: flex;
		align-items: center;
		gap: calc(var(--u) * 0.5);
		perspective: calc(var(--u) * 40);
	}
	.card {
		position: relative;
		display: grid;
		place-items: center;
		width: calc(var(--u) * 6.4);
		height: calc(var(--u) * 9);
		border-radius: calc(var(--u) * 0.7);
		background: linear-gradient(#22201d 0 49.6%, #1a1816 50.4% 100%);
		box-shadow:
			0 calc(var(--u) * 0.4) calc(var(--u) * 1.2) rgba(0, 0, 0, 0.55),
			inset 0 1px 0 rgba(255, 255, 255, 0.06);
		overflow: hidden;
	}
	.card.small {
		width: calc(var(--u) * 4.2);
		height: calc(var(--u) * 6);
	}
	/* 가운데 접힌 선 */
	.card::after {
		content: '';
		position: absolute;
		left: 0;
		right: 0;
		top: 50%;
		height: 2px;
		margin-top: -1px;
		background: rgba(0, 0, 0, 0.55);
	}
	.num {
		font-size: calc(var(--u) * 7);
		font-weight: 600;
		color: #ece7de;
		font-variant-numeric: tabular-nums;
		animation: flip 0.6s cubic-bezier(0.3, 0.7, 0.3, 1);
		transform-origin: 50% 50%;
		backface-visibility: hidden;
	}
	.small .num {
		font-size: calc(var(--u) * 4.6);
	}
	@keyframes flip {
		from {
			transform: rotateX(80deg);
			opacity: 0.2;
		}
	}
	.sep {
		display: flex;
		flex-direction: column;
		gap: calc(var(--u) * 1.6);
		margin: 0 calc(var(--u) * 0.2);
	}
	.sep i {
		display: block;
		width: calc(var(--u) * 0.7);
		height: calc(var(--u) * 0.7);
		border-radius: 50%;
		background: #ece7de;
		box-shadow: 0 0 calc(var(--u) * 0.6) rgba(0, 0, 0, 0.6);
	}
	.ap {
		margin-left: calc(var(--u) * 0.8);
		font-size: calc(var(--u) * 1.6);
		font-weight: 600;
		color: var(--ink);
		text-shadow: var(--shade);
	}
	.d {
		margin-top: calc(var(--u) * 1.2);
		font-size: calc(var(--u) * 1.6);
		color: var(--ink);
		text-shadow: var(--shade);
		letter-spacing: 0.06em;
	}
	@media (prefers-reduced-motion: reduce) {
		.num {
			animation: none;
		}
	}
</style>
