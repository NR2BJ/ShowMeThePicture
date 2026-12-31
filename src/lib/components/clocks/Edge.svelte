<script lang="ts">
	// 필름 엣지: 필름 가장자리 각인처럼 — 퍼포레이션 사이에 앰버 모노 글자. 지금 사진이 필름이면 그 필름 이름이 새겨진다.
	import { pad, parts, type ClockOpts } from './time';
	let { now, o, film = null }: { now: Date; o: ClockOpts; film?: string | null } = $props();
	const p = $derived(parts(now, o.h12));
	// 프레임 번호: 분마다 하나씩 (1~36A)
	const frame = $derived(`${(now.getMinutes() % 36) + 1}A`);
	const stock = $derived((film ?? 'SMTP 400').toUpperCase());
</script>

<div class="edge">
	<div class="holes" aria-hidden="true">
		{#each Array(14) as _, i (i)}<i></i>{/each}
	</div>
	<div class="row">
		<span class="t">
			▸ {p.hh}:{p.mm}{#if o.secs}:{p.ss}{/if}{#if o.h12}&nbsp;{p.ampm}{/if}
		</span>
		<span class="st">{stock}</span>
		<span class="fr">{frame}</span>
		{#if o.date}<span class="d">
				◂ {now.getFullYear()}
				{pad(now.getMonth() + 1)}
				{pad(now.getDate())}
			</span>{/if}
	</div>
	<div class="holes" aria-hidden="true">
		{#each Array(14) as _, i (i)}<i></i>{/each}
	</div>
</div>

<style>
	.edge {
		font-family: var(--font-mono);
		color: var(--color-amber);
		background: rgba(26, 24, 22, 0.82);
		padding: calc(var(--u) * 0.5) calc(var(--u) * 1.4);
		border-radius: calc(var(--u) * 0.3);
		box-shadow: 0 0 calc(var(--u) * 2) rgba(0, 0, 0, 0.4);
	}
	.row {
		display: flex;
		align-items: baseline;
		gap: calc(var(--u) * 2.2);
		white-space: nowrap;
		padding: calc(var(--u) * 0.5) 0;
		letter-spacing: 0.14em;
	}
	.t {
		font-size: calc(var(--u) * 3.4);
		font-weight: 600;
		letter-spacing: 0.06em;
	}
	.st,
	.fr,
	.d {
		font-size: calc(var(--u) * 1.3);
		opacity: 0.9;
	}
	.holes {
		display: flex;
		justify-content: space-between;
		gap: calc(var(--u) * 0.9);
	}
	.holes i {
		display: block;
		width: calc(var(--u) * 1.1);
		height: calc(var(--u) * 0.75);
		border-radius: calc(var(--u) * 0.15);
		/* 빛이 새어 들어오는 퍼포레이션 구멍 */
		background: rgba(240, 228, 205, 0.2);
		box-shadow: inset 0 0 0 1px rgba(217, 166, 90, 0.18);
	}
</style>
