<script lang="ts">
	import { autoRefresh } from '#lib/actions/autoRefresh.ts';
	import { stackTable } from '#lib/actions/stackTable.ts';
	import { enhance } from '$app/forms';
	import type { PageProps } from './$types';
	let { data, form }: PageProps = $props();
	const busy = $derived(
		data.sources.some((s) => s.pendingCount > 0) ||
			data.queues.some((q) => q.state === 'active' || q.state === 'created')
	);
	const sm = $derived(data.summary);
	// 마지막 스캔: 2026.10.13 00:08 (일본 시간, 24시간제) — toLocaleString 은 '오전 12:08:00' 처럼 길어 칸에서 이상하게 줄바꿈됐다
	const stamp = (iso: string | Date) => {
		const p = Object.fromEntries(
			new Intl.DateTimeFormat('en-CA', {
				timeZone: 'Asia/Tokyo',
				year: 'numeric',
				month: '2-digit',
				day: '2-digit',
				hour: '2-digit',
				minute: '2-digit',
				hourCycle: 'h23'
			})
				.formatToParts(new Date(iso))
				.map((x) => [x.type, x.value])
		);
		return `${p.year}.${p.month}.${p.day} ${p.hour}:${p.minute}`;
	};
	const totals = $derived({
		files: data.sources.reduce((a, s) => a + s.fileCount, 0),
		indexed: data.sources.reduce((a, s) => a + s.indexedCount, 0),
		missing: data.sources.reduce((a, s) => a + s.missingCount, 0),
		pending: data.sources.reduce((a, s) => a + s.pendingCount, 0),
		failed: data.sources.reduce((a, s) => a + s.failedCount, 0)
	});
</script>

<section class="admin-page" use:autoRefresh={busy ? 4000 : 20000}>
	<h1>
		대시보드 <span class="mono dim live">{busy ? '처리 중 · 4초마다 갱신' : '20초마다 갱신'}</span>
	</h1>

	<div class="cards">
		<a class="card" href="/admin/sources">
			<span class="k mono">라이브러리</span>
			<span class="v">{data.sources.length}<small>폴더</small></span>
			<span class="s mono dim">
				파일 {totals.files} · 처리 {totals.indexed}{#if totals.pending}
					· 대기 {totals.pending}{/if}{#if totals.failed}
					· <b class="bad">실패 {totals.failed}</b>{/if}{#if totals.missing}
					· 없어짐 {totals.missing}{/if}
			</span>
		</a>
		<a class="card" href="/admin/visibility">
			<span class="k mono">사진</span>
			<span class="v">{sm.photos.total}<small>장</small></span>
			<span class="s mono dim">
				공개 {sm.photos.pub} · 숨김 {sm.photos.hidden}{#if sm.photos.manual}
					· 수동 {sm.photos.manual}{/if}<br />A컷 {sm.photos.a} · B컷 {sm.photos.b} · 원본만 {sm
					.photos.original}
			</span>
		</a>
		<a class="card" href="/admin/pairs" class:attn={sm.pairs.review > 0}>
			<span class="k mono">페어링</span>
			<span class="v">{sm.pairs.review}<small>검토 필요</small></span>
			<span class="s mono dim">
				미확정 {sm.pairs.auto} · 확정 {sm.pairs.confirmed} · 원본 없음 {sm.pairs.unpaired}
			</span>
		</a>
		<a
			class="card"
			href={sm.folders.pending > 0 ? '/admin/film?tab=pending' : '/admin/film'}
			class:attn={sm.folders.pending > 0}
		>
			<span class="k mono">필름</span>
			<span class="v">{sm.folders.pending}<small>미확정</small></span>
			<span class="s mono dim">확정 {sm.folders.confirmed}</span>
		</a>
		<a class="card" href="/admin/gear">
			<span class="k mono">장비</span>
			<span class="v">{sm.gear.camera + sm.gear.lens + sm.gear.film}<small>개</small></span>
			<span class="s mono dim">
				카메라 {sm.gear.camera} · 렌즈 {sm.gear.lens} · 필름 {sm.gear.film}
			</span>
		</a>
		<a class="card" href="/admin/settings" class:attn={sm.embed.done < sm.embed.total}>
			<span class="k mono">검색</span>
			<span class="v">{sm.embed.done}<small>/ {sm.embed.total} 임베딩</small></span>
			<span class="s mono dim">{sm.embed.model}</span>
		</a>
		<a class="card" href="/admin/stats">
			<span class="k mono">방문</span>
			<span class="v">{sm.visits.today}<small>TODAY</small></span>
			<span class="s mono dim">
				TOTAL {sm.visits.total} · 어제 {sm.visits.yesterday}<br />오늘 사진 조회 {sm.visits
					.viewsToday}
			</span>
		</a>
		<a class="card" href="/admin/collections">
			<span class="k mono">컬렉션</span>
			<span class="v">{sm.collections.total}<small>개</small></span>
			<span class="s mono dim">공개 {sm.collections.pub}</span>
		</a>
	</div>

	<h2>라이브러리</h2>
	{#if data.sources.length === 0}
		<p class="notice">
			등록된 폴더가 없습니다. <a href="/admin/sources">라이브러리</a>에서 폴더를 추가하세요.
		</p>
	{:else}
		<table class="table stack" use:stackTable>
			<thead>
				<tr>
					<th>이름</th>
					<th>역할</th>
					<th>파일</th>
					<th>처리됨</th>
					<th>대기</th>
					<th>실패</th>
					<th>없어짐</th>
					<th>마지막 스캔</th>
				</tr>
			</thead>
			<tbody>
				{#each data.sources as s (s.id)}
					<tr>
						<td class="lead">
							<a href={`/library/${s.slug}`}>{s.name}</a>
							<div class="path">{s.rootPath}</div>
						</td>
						<td class="mono">
							{s.role === 'edit' ? '보정' : '원본'}{s.medium
								? ` · ${s.medium === 'film' ? '필름' : '디지털'}`
								: ''}{s.tier ? ` · ${s.tier}컷` : ''}
						</td>
						<td class="mono">{s.fileCount}</td>
						<td class="mono">{s.indexedCount}</td>
						<td class="mono">{s.pendingCount}</td>
						<td class="mono" class:bad={s.failedCount > 0}>{s.failedCount}</td>
						<td class="mono">{s.missingCount}</td>
						<td class="mono dim nowrap">{s.lastScannedAt ? stamp(s.lastScannedAt) : '-'}</td>
					</tr>
				{/each}
				<tr>
					<td class="mono dim lead">합계</td>
					<td></td>
					<td class="mono">{totals.files}</td>
					<td class="mono">{totals.indexed}</td>
					<td class="mono">{totals.pending}</td>
					<td class="mono" class:bad={totals.failed > 0}>{totals.failed}</td>
					<td class="mono">{totals.missing}</td>
					<td></td>
				</tr>
			</tbody>
		</table>
		<!-- 사라진 파일은 30일 동안 기록을 남긴다: 다른 폴더로 옮긴 파일을 알아보고(공개·컷·컬렉션 유지),
		     디스크가 잠깐 빠졌다 돌아와도 되살리려고. 일부러 지운 거면 여기서 바로 비운다. -->
		{#if totals.missing || form?.purged != null}
			<form
				class="purge"
				method="POST"
				action="?/purgeMissing"
				use:enhance={({ cancel }) => {
					if (
						!confirm(
							`사라진 파일 ${totals.missing}개의 기록과 캐시를 지금 지웁니다.\n다른 폴더로 옮긴 파일이나 잠깐 빠진 디스크의 파일이면 공개·컷·컬렉션 설정이 사라집니다.`
						)
					)
						cancel();
				}}
			>
				<p class="mono dim">
					{#if totals.missing}없어짐 {totals.missing}개 — 30일 뒤 스캔 때 자동 정리{:else}없어진
						파일
						{form?.purged}개를 정리했습니다{/if}
				</p>
				{#if totals.missing}<button class="btn quiet" type="submit">지금 정리</button>{/if}
			</form>
		{/if}
	{/if}

	{#if data.failures.length}
		<h2>처리 실패 (최근 {data.failures.length})</h2>
		<table class="table stack" use:stackTable>
			<thead><tr><th>파일</th><th>라이브러리</th><th>사유</th></tr></thead>
			<tbody>
				{#each data.failures as f (f.id)}
					<tr>
						<td class="mono wrap lead">{f.relPath}</td><td class="mono dim">{f.source}</td><td
							class="mono wrap bad"
						>
							{f.error}
						</td>
					</tr>
				{/each}
			</tbody>
		</table>
		<p class="mono dim">
			원인을 고친 뒤 라이브러리에서 '지금 스캔'을 누르면 실패한 파일을 다시 처리합니다.
		</p>
	{/if}

	<h2>캐시</h2>
	<p class="mono">
		{data.cache.total} · 파일 {data.cache.files}
		{#if data.cache.bySize.thumb}<span class="dim"> · thumb {data.cache.bySize.thumb}</span>{/if}
		{#if data.cache.bySize.preview}<span class="dim">
				· preview {data.cache.bySize.preview}
			</span>{/if}
		{#if data.cache.bySize.full}<span class="dim"> · full {data.cache.bySize.full}</span>{/if}
		{#if data.cache.free}<span class:bad={data.cache.lowDisk}>
				· 디스크 여유 {data.cache.free}{#if data.cache.lowDisk}
					(부족 — ML 모델 캐시·DB 도 같은 디스크){/if}
			</span>{/if}
	</p>
	<p class="mono dim">
		{data.cache.dir} · thumb/preview 는 스캔 때 생성, full 은 사진을 열 때 생성됩니다. 10분마다 다시 잽니다.
	</p>

	<h2>잡 큐</h2>
	{#if data.queues.length === 0}
		<p class="dim">큐가 비어 있거나 워커가 아직 돌지 않았습니다.</p>
	{:else}
		<table class="table">
			<thead><tr><th>큐</th><th>상태</th><th>개수</th></tr></thead>
			<tbody>
				{#each data.queues as q (q.name + q.state)}
					<tr>
						<td class="mono">{q.name}</td><td class="mono">{q.state}</td><td class="mono">
							{q.count}
						</td>
					</tr>
				{/each}
			</tbody>
		</table>
	{/if}
</section>

<style>
	.cards {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
		gap: 10px;
		margin: 0 0 28px;
	}
	.card {
		display: flex;
		flex-direction: column;
		gap: 6px;
		padding: 14px 16px;
		border: 1px solid var(--color-ink-faint);
		color: inherit;
	}
	.card:hover {
		border-color: var(--color-amber);
	}
	.card.attn {
		border-color: var(--color-amber);
	}
	.card .k {
		font-size: 14px;
		letter-spacing: 0.1em;
		text-transform: uppercase;
		color: var(--color-ink-dim);
	}
	.card .v {
		font-family: var(--font-serif);
		font-size: 40px;
		line-height: 1;
	}
	.card .v small {
		font-family: var(--font-mono);
		font-size: 15px;
		margin-left: 8px;
		color: var(--color-ink-dim);
	}
	.card .s {
		font-size: 15px;
		line-height: 1.5;
	}
	.bad {
		color: #d98a7a;
	}
	/* 폰: 카드 두 줄씩 — 한 장씩 세로로 늘어서면 대시보드가 끝없이 길어진다 */
	.purge {
		display: flex;
		align-items: center;
		gap: 12px;
		flex-wrap: wrap;
		margin: 12px 0 0;
	}
	.purge p {
		margin: 0;
		font-size: 14px;
	}
	@media (max-width: 720px) {
		.cards {
			grid-template-columns: repeat(2, minmax(0, 1fr));
			gap: 8px;
		}
		.card {
			padding: 12px;
			gap: 4px;
		}
		.card .k {
			font-size: 12px;
		}
		.card .v {
			font-size: 32px;
		}
		.card .v small {
			font-size: 12px;
			margin-left: 4px;
		}
		.card .s {
			font-size: 12px;
		}
		h1 .live {
			display: block;
			margin: 8px 0 0;
		}
	}
	.live {
		font-size: 14px;
		letter-spacing: 0.08em;
		margin-left: 12px;
		vertical-align: middle;
	}
</style>
