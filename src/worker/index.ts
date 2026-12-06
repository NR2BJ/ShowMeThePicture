// 잡 워커 진입점. `pnpm worker`.
import { ExifTool } from 'exiftool-vendored';
import { PgBoss, type JobResult } from 'pg-boss';
import { and, eq, isNull, lt, or, sql } from 'drizzle-orm';
import { getDb } from '#lib/server/db/index.ts';
import { embeddings, files, folderMeta, photos, sources } from '#lib/server/db/schema.ts';
import { stat } from 'node:fs/promises';
import { derivativePath } from '#lib/server/media.ts';
import { loadConfig } from '#lib/server/env.ts';
import {
	Q,
	type EmbedJob,
	type PairJob,
	type ProcessFileJob,
	type RelinkJob,
	type ScanSourceJob
} from '#lib/server/jobs.ts';
import { rebuildAllSmart } from '#lib/server/collections.ts';
import { applyFolderDates } from '#lib/server/folders.ts';
import { rebuildGearNames } from '#lib/server/gear.ts';
import {
	pairAfterProcess,
	pairEditFile,
	recalcPhoto,
	unpairedEditIds
} from '#lib/server/pairing.ts';
import { MlError } from '#lib/server/ml.ts';
import { embedFile } from './embed.ts';
import { attachPhoto, processFile, type ProcessCtx } from './process.ts';
import { scanSource } from './scan.ts';

const config = loadConfig(process.env);
if (!config.DATABASE_URL) {
	console.error('[worker] DATABASE_URL is required');
	process.exit(1);
}
const PROCESS_CONCURRENCY = Number(process.env.PROCESS_CONCURRENCY ?? 3);
const log = (msg: string) => console.log(`[worker ${new Date().toISOString()}] ${msg}`);

const db = getDb(config.DATABASE_URL);
const exiftool = new ExifTool({ maxProcs: Math.max(1, Math.min(2, PROCESS_CONCURRENCY)) });
const ctx: ProcessCtx = { db, exiftool, cacheDir: config.CACHE_DIR, log };

const boss = new PgBoss({ connectionString: config.DATABASE_URL, schema: 'pgboss' });
boss.on('error', (err) => console.error('[pg-boss]', err));
await boss.start();
for (const name of Object.values(Q)) {
	try {
		await boss.createQueue(name);
	} catch {
		/* exists */
	}
}

/**
 * 미리보기보다 오래된 임베딩 찾기 — 같은 이름으로 덮어써 다시 처리된 사진(이 수정 전)은 옛 사진 기준 임베딩이 남아 있다.
 * 그런 것만 지우고 다시 만들게 큐에 넣는다. 기동 때 한 번, 배경에서.
 */
async function requeueStaleEmbeddings(): Promise<number> {
	const rows = await db
		.select({ fileId: embeddings.fileId, at: embeddings.updatedAt })
		.from(embeddings)
		.innerJoin(photos, eq(photos.primaryFileId, embeddings.fileId));
	let n = 0;
	for (const r of rows) {
		const p = await stat(derivativePath(config.CACHE_DIR, r.fileId, 'preview')).catch(() => null);
		if (!p || p.mtimeMs <= r.at.getTime() + 60_000) continue;
		await db.delete(embeddings).where(eq(embeddings.fileId, r.fileId));
		await boss.send(Q.EMBED, { fileId: r.fileId } satisfies EmbedJob, {
			singletonKey: `embed:${r.fileId}`,
			singletonSeconds: 5,
			retryLimit: 5,
			retryDelay: 60,
			retryBackoff: true
		});
		n++;
	}
	return n;
}

// 장비 이름 대응표(gear_names)를 기동 때 한 번 맞춘다 — 배포 직후에도 등록 이름·고정렌즈가 바로 보이게
await rebuildGearNames(db).catch((e) => console.error('[worker] gear names', e));
// 롤 날짜를 지금 규칙(롤 번호마다 띄우기)으로 맞춘다 — 값이 같은 파일은 쓰지 않으니 매 기동 돌려도 가볍다
void (async () => {
	const rolls = await db
		.select({ sourceId: folderMeta.sourceId, relDir: folderMeta.relDir })
		.from(folderMeta)
		.where(sql`${folderMeta.developedAt} is not null`)
		// 상위 폴더 롤이 하위 롤을 덮지 않게 얕은 폴더부터
		.orderBy(sql`length(${folderMeta.relDir})`);
	for (const r of rolls) await applyFolderDates(db, r.sourceId, r.relDir);
})().catch((e) => console.error('[worker] roll dates', e));
// 원본 폴더 파일 역할을 지금 규칙으로 — 필름 RAW(네가)+JPG(포지티브)는 JPG 를 보정본으로(대표 JPG·원본 RAW·컷 없음),
// 그 밖에 원본 폴더에서 보정본으로 잡힌 것은 원본으로 되돌린다. 규칙과 다른 사진만 골라 다시 계산.
void (async () => {
	const rows = await db.execute(sql`
		with raw as (
			select distinct r.photo_id from ${files} r join ${sources} rs on rs.id = r.source_id
			where rs.role = 'original' and r.kind = 'raw' and r.status = 'active' and r.derivatives_ready
		)
		select distinct f.photo_id as id
		from ${files} f join ${sources} s on s.id = f.source_id join ${photos} p on p.id = f.photo_id
		where s.role = 'original' and f.variant_role is not null
		  and f.variant_role <> (case when p.medium = 'film' and f.kind <> 'raw'
		                               and f.photo_id in (select photo_id from raw)
		                              then 'edit' else 'original' end)::variant_role`);
	const ids = (rows as unknown as { id: string }[]).map((r) => r.id);
	for (const id of ids) await recalcPhoto(db, id);
	if (ids.length) log(`original-folder roles fixed: ${ids.length}`);
})().catch((e) => console.error('[worker] original roles', e));
// 직접 준 A/B 컷 사진의 공개는 컷의 일부(기본값이 공개) — 예전 규칙으로 남은 '공개 직접 바꿈' 표시를 지운다
void db
	.execute(
		sql`update ${photos} set visibility_manual = false
		    where visibility_manual and tier_manual and tier is not null and visibility = 'public'`
	)
	.catch((e) => console.error('[worker] tier visibility', e));
void requeueStaleEmbeddings()
	.then((n) => n && log(`stale embeddings requeued: ${n}`))
	.catch((e) => console.error('[worker] stale embeddings', e));

await boss.work<ScanSourceJob>(Q.SCAN_SOURCE, async (jobs) => {
	for (const job of jobs) {
		const t0 = Date.now();
		const s = await scanSource(
			db,
			boss,
			job.data.sourceId,
			job.data.full ?? false,
			config.CACHE_DIR
		);
		log(
			`scan ${job.data.sourceId}: seen=${s.seen} added=${s.added} changed=${s.changed} missing=${s.missing} requeued=${s.requeued} (${Date.now() - t0}ms)`
		);
		await rebuildAllSmart(db);
		await rebuildGearNames(db);
	}
});

for (let i = 0; i < PROCESS_CONCURRENCY; i++) {
	await boss.work<ProcessFileJob>(Q.PROCESS_FILE, { batchSize: 1 }, async (jobs) => {
		for (const job of jobs) {
			const t0 = Date.now();
			try {
				await processFile(ctx, job.data.fileId);
			} catch (e) {
				const msg = (e instanceof Error ? e.message : String(e)).slice(0, 500);
				await db
					.update(files)
					.set({ processError: msg, updatedAt: new Date() })
					.where(eq(files.id, job.data.fileId));
				log(`file ${job.data.fileId} FAILED: ${msg}`);
				throw e;
			}
			log(`file ${job.data.fileId} done (${Date.now() - t0}ms)`);
			await boss.send(Q.PAIR, { fileId: job.data.fileId } satisfies PairJob, {
				singletonKey: `pair:${job.data.fileId}`,
				singletonSeconds: 5
			});
			// 검색 임베딩 (ML 서버가 없으면 잡이 실패로 남고 몇 번 더 시도)
			await boss.send(Q.EMBED, { fileId: job.data.fileId } satisfies EmbedJob, {
				singletonKey: `embed:${job.data.fileId}`,
				singletonSeconds: 5,
				retryLimit: 5,
				retryDelay: 60,
				retryBackoff: true
			});
		}
	});
}

// 임베딩: ML 호출 하나가 60~90ms 인데 잡을 2초마다 하나씩 가져오면 GPU 가 거의 논다(A380 사용량 1% — 사용자 서버에서 확인).
// 20개씩 묶어 가져오고 밀려 있으면 쉬지 않고 이어 간다. 실패는 잡 단위(perJobResults) — 사진 하나 문제로 묶음이 다 재시도되지 않게.
// ML 자체에 못 닿으면(연결·타임아웃) 남은 잡도 바로 실패시켜 재시도 간격(60s 백오프)을 둔다.
await boss.work<EmbedJob>(
	Q.EMBED,
	{
		batchSize: 20,
		pollingIntervalSeconds: 1,
		burstWhenBatchFull: true,
		localConcurrency: 2,
		perJobResults: true
	},
	async (jobs) => {
		const results: JobResult[] = [];
		for (let i = 0; i < jobs.length; i++) {
			const job = jobs[i];
			const t0 = Date.now();
			try {
				const r = await embedFile({ ...ctx, mlUrl: config.ML_URL }, job.data.fileId);
				if (r === 'done') log(`embed ${job.data.fileId} (${Date.now() - t0}ms)`);
				results.push({ id: job.id, status: 'completed' });
			} catch (e) {
				const message = (e instanceof Error ? e.message : String(e)).slice(0, 300);
				log(`embed ${job.data.fileId} FAILED: ${message}`);
				results.push({ id: job.id, status: 'failed', output: { message } });
				if (e instanceof MlError && e.status === undefined) {
					for (const rest of jobs.slice(i + 1))
						results.push({ id: rest.id, status: 'failed', output: { message } });
					break;
				}
			}
		}
		return results;
	}
);

await boss.work<PairJob>(Q.PAIR, async (jobs) => {
	for (const job of jobs) {
		if (job.data.all) {
			const ids = await unpairedEditIds(db);
			let auto = 0,
				review = 0;
			for (const id of ids) {
				const r = await pairEditFile(db, id);
				if (r.decision === 'auto') auto++;
				else if (r.decision === 'review') review++;
			}
			log(`pair all: ${ids.length} edits → auto=${auto} review=${review}`);
			await rebuildAllSmart(db);
		} else if (job.data.fileId) {
			const out = await pairAfterProcess(db, job.data.fileId);
			for (const r of out)
				if (r.decision !== 'skip')
					log(
						`pair ${r.editFileId}: ${r.decision}${r.originalFileId ? ` → ${r.originalFileId} (${r.score?.toFixed(2)})` : ''}`
					);
		}
	}
});

/** 역할이 바뀐 Source: 파생본은 그대로 두고 사진 묶음과 페어링만 다시 계산 */
await boss.work<RelinkJob>(Q.RELINK_SOURCE, async (jobs) => {
	for (const job of jobs) {
		const t0 = Date.now();
		try {
			const [source] = await db
				.select()
				.from(sources)
				.where(eq(sources.id, job.data.sourceId))
				.limit(1);
			if (!source) continue;
			const rows = await db
				.select({ id: files.id, takenAt: files.takenAt, kind: files.kind })
				.from(files)
				.where(
					and(
						eq(files.sourceId, source.id),
						eq(files.status, 'active'),
						eq(files.derivativesReady, true)
					)
				)
				.orderBy(files.relPath);
			// 역할을 연달아 바꾸면 relink 잡이 여러 개 쌓인다. 처리 중 역할이 또 바뀌었으면 이 잡은 접고 다음 잡에 맡긴다.
			const superseded = async () => {
				const [cur] = await db
					.select({ role: sources.role, medium: sources.medium, tier: sources.tier })
					.from(sources)
					.where(eq(sources.id, source.id))
					.limit(1);
				return (
					!cur ||
					cur.role !== source.role ||
					cur.medium !== source.medium ||
					cur.tier !== source.tier
				);
			};
			let stale = false;
			for (const f of rows) {
				if (await superseded()) {
					stale = true;
					break;
				}
				await attachPhoto({ db }, f.id, source, { takenAt: f.takenAt, isRaw: f.kind === 'raw' });
			}
			if (stale) {
				log(`relink ${source.name}: 역할이 다시 바뀌어 중단, 다음 잡이 처리`);
				continue;
			}
			let auto = 0;
			for (const f of rows)
				for (const r of await pairAfterProcess(db, f.id)) if (r.decision === 'auto') auto++;
			await rebuildAllSmart(db);
			log(`relink ${source.name}: files=${rows.length} auto-paired=${auto} (${Date.now() - t0}ms)`);
		} catch (e) {
			console.error(`[worker] relink ${job.data.sourceId} failed`, e);
			throw e;
		}
	}
});

/** 주기 스캔: 매 분 due 인 Source 를 큐에 넣는다. mergerfs 는 inotify 가 없다. */
async function schedule() {
	try {
		const due = await db
			.select({ id: sources.id })
			.from(sources)
			.where(
				or(
					isNull(sources.lastScannedAt),
					lt(sources.lastScannedAt, sql`now() - make_interval(mins => ${sources.pollIntervalMin})`)
				)
			);
		for (const s of due)
			await boss.send(Q.SCAN_SOURCE, { sourceId: s.id } satisfies ScanSourceJob, {
				singletonKey: `scan:${s.id}`,
				singletonSeconds: 60
			});
	} catch (e) {
		console.error('[worker] schedule', e);
	}
}
await schedule();
const timer = setInterval(schedule, 60_000);

log(
	`ready · photos=${config.PHOTOS_ROOT} cache=${config.CACHE_DIR} ml=${config.ML_URL} concurrency=${PROCESS_CONCURRENCY}`
);

const shutdown = async () => {
	clearInterval(timer);
	await boss.stop({ graceful: true, timeout: 15_000 });
	await exiftool.end();
	process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
