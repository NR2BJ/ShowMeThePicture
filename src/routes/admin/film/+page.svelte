<script lang="ts">
	import { enhance, type SubmitFunction } from '$app/forms';
	import { stackTable } from '#lib/actions/stackTable.ts';
	import RollForm from '#lib/components/RollForm.svelte';
	import type { PageProps } from './$types';
	let { data, form }: PageProps = $props();
	type Folder = (typeof data.folders)[number];

	const ym = (d: string | null) => (d ? d.slice(0, 7).replace('-', '.') : '-');
	const pending = $derived(data.folders.filter((f) => !f.confirmedAt));
	const confirmed = $derived(data.folders.filter((f) => f.confirmedAt));
	const bySource = (rows: Folder[]) => {
		const m = new Map<string, Folder[]>();
		for (const f of rows) {
			if (!m.has(f.sourceName)) m.set(f.sourceName, []);
			m.get(f.sourceName)!.push(f);
		}
		return [...m.entries()];
	};
	const pendingBySource = $derived(bySource(pending));
	// 확정 탭에서 '수정'으로 펼친 행
	let open = $state<Record<string, boolean>>({});
	// 디스크에서 사라진 폴더 (이름을 바꿨거나 지웠다) — 지울 수 있다
	const gone = (f: Folder) => f.liveCount === 0;
	const goneCount = $derived(data.folders.filter(gone).length);
	// 폼은 모두 use:enhance — 저장·지우기 뒤에도 보던 자리 그대로 (예전엔 페이지를 새로 불러 맨 위로 갔다).
	// enhance 는 onsubmit 의 preventDefault 를 보지 않으므로 확인 창은 enhance 콜백에서 cancel 로.
	const confirmRemove =
		(f: Folder): SubmitFunction =>
		({ cancel }) => {
			if (
				!confirm(
					`'${f.relDir || '(루트)'}' 폴더 정보를 지울까요? 적어 둔 제목·장비 정보도 함께 지워집니다.`
				)
			)
				cancel();
			// action 의 ?tab= 이 지금 주소와 달라도(탭 없이 들어온 경우) 이 페이지에 그대로 적용 — 이동하면 맨 위로 간다
			return ({ update }) => update({ navigate: false });
		};
</script>

<section class="admin-page">
	<h1>필름</h1>
	{#if form?.error}<p class="notice error">{form.error}</p>{/if}
	{#if form?.saved}<p class="notice">
			'{form.title}' 저장 → 확정 목록. {#if form.hasDate}파일 {form.applied}개의 날짜를 현상월로
				맞췄습니다.{:else}현상월이 비어 있어 날짜는 그대로 두었습니다.{/if}
		</p>{/if}
	{#if form?.removed !== undefined}<p class="notice">
			'{form.removed}' 폴더 정보를 지웠습니다.
		</p>{/if}
	{#if goneCount}
		<p class="notice">
			디스크에 없는 폴더 {goneCount}개 — 이름을 바꿨거나 지운 폴더입니다. ‘폴더 없음’ 표시 옆의
			지우기로 정리하세요. (앞으로는 스캔이 자동으로 정리합니다: 폴더명에서 읽기만 한 정보는 지우고,
			저장한 정보는 이름이 바뀐 폴더로 옮깁니다.)
		</p>
	{/if}

	<div class="bar">
		<nav class="tabs mono" aria-label="폴더 상태">
			<a href="?tab=confirmed" class:on={data.tab === 'confirmed'}>
				확정 <span class="n">{confirmed.length}</span>
			</a>
			<a href="?tab=pending" class:on={data.tab === 'pending'}>
				미확정 <span class="n">{pending.length}</span>
			</a>
		</nav>
	</div>

	{#if data.tab === 'pending'}
		{#if pending.length === 0}
			<p class="dim">
				미확정 폴더가 없습니다. {#if data.folders.length === 0}필름 라이브러리를 등록하고 스캔하면
					폴더가 나타납니다.{/if}
			</p>
		{/if}
		{#each pendingBySource as [name, rows] (name)}
			<h2>{name}</h2>
			{#each rows as f (f.id)}
				{#if gone(f)}
					<form
						method="POST"
						action={`?/remove&tab=${data.tab}`}
						class="gone"
						use:enhance={confirmRemove(f)}
					>
						<input type="hidden" name="id" value={f.id} />
						<input type="hidden" name="title" value={f.title ?? f.relDir} />
						<span class="mono">{f.relDir || '(루트)'}</span>
						<span class="tag mono">폴더 없음</span>
						<button class="btn quiet" type="submit">지우기</button>
					</form>
				{:else}
					<RollForm folder={f} gear={data.gear} fixedLens={data.fixedLens} tab={data.tab} />
				{/if}
			{/each}
		{/each}
	{:else if confirmed.length === 0}
		<p class="dim">아직 저장한 폴더가 없습니다.</p>
	{:else}
		<table class="table confirmed stack" use:stackTable>
			<thead>
				<tr>
					<th>폴더</th>
					<th>제목</th>
					<th>현상월</th>
					<th>롤</th>
					<th>카메라</th>
					<th>렌즈</th>
					<th>필름</th>
					<th>장수</th>
					<th></th>
				</tr>
			</thead>
			<tbody>
				{#each confirmed as f (f.id)}
					<tr>
						<td class="mono wrap lead">{f.relDir || '(루트)'}</td>
						<td class="title">{f.title ?? '-'}</td>
						<td class="mono">{ym(f.developedAt)}</td>
						<td class="mono">{f.rollNo ?? '-'}</td>
						<td class="mono gear">{f.camera ?? '-'}</td>
						<td class="mono gear">{f.lens ?? '-'}</td>
						<td class="mono gear">{f.filmStock ?? '-'}</td>
						<td class="mono dim">
							{#if gone(f)}<span class="tag">폴더 없음</span>{:else}{f.fileCount}{/if}
						</td>
						<td class="actions">
							{#if gone(f)}<form
									method="POST"
									action={`?/remove&tab=${data.tab}`}
									use:enhance={confirmRemove(f)}
								>
									<input type="hidden" name="id" value={f.id} />
									<input type="hidden" name="title" value={f.title ?? f.relDir} />
									<button class="btn quiet" type="submit">지우기</button>
								</form>{:else}<button
									class="btn quiet"
									type="button"
									onclick={() => (open[f.id] = !open[f.id])}
								>
									{open[f.id] ? '접기' : '수정'}
								</button>{/if}
						</td>
					</tr>
					{#if open[f.id]}
						<tr class="editrow">
							<td colspan="9">
								<RollForm
									folder={f}
									gear={data.gear}
									fixedLens={data.fixedLens}
									tab={data.tab}
									compact
									onclose={() => (open[f.id] = false)}
								/>
							</td>
						</tr>
					{/if}
				{/each}
			</tbody>
		</table>
	{/if}
</section>

<style>
	.bar {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 16px;
		flex-wrap: wrap;
		margin: 0 0 18px;
	}
	/* 제목이 좁은 칸에서 한 글자씩 세로로 쌓이지 않게 */
	.confirmed td.title {
		min-width: 6em;
	}
	/* 폴더 이름은 아무 데서나 끊을 수 있어서(overflow-wrap:anywhere) 최소 폭이 한 글자가 된다 — 장비 칸(줄바꿈 금지)이
	   폭을 다 가져가면 폴더 칸이 한 글자씩 세로로 쌓였다. 폴더 칸에 최소 폭을 주고, 긴 장비 이름은 띄어쓰기에서 줄을 바꾼다. */
	.confirmed td.lead {
		min-width: 14em;
	}
	.confirmed td.gear {
		white-space: normal;
		min-width: 7em;
	}
	.tag {
		font-size: 12px;
		color: var(--color-amber);
		white-space: nowrap;
	}
	form.gone {
		display: flex;
		align-items: center;
		gap: 12px;
		flex-wrap: wrap;
		padding: 10px 0;
		border-bottom: 1px solid var(--color-ink-faint);
	}
	.editrow td {
		background: rgba(255, 255, 255, 0.02);
	}
</style>
