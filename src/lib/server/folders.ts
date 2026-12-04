// 폴더(롤/세션) 메타. 필름 스캔처럼 EXIF 가 없는 파일에 날짜·카메라·필름 정보를 폴더 단위로 준다.
import path from 'node:path';
import { and, eq, inArray, sql } from 'drizzle-orm';
import type { Db } from './db';
import { files, folderMeta, photos, sources } from './db/schema';
import { listGear, toItems, rebuildGearNames } from './gear';
import { parseRollFolder } from './stem';

export type FolderMetaRow = typeof folderMeta.$inferSelect;
export type RollInfo = {
	title: string | null;
	relDir: string;
	developedAt: string | null;
	rollNo: number | null;
	camera: string | null;
	lens: string | null;
	filmStock: string | null;
	filmFormat: string | null;
	scanner: string | null;
	notes: string | null;
};

type SourceRow = typeof sources.$inferSelect;

/** 폴더가 디스크에 아직 있나: 그 폴더나 그 아래 폴더에 파일이 하나라도 있으면 (상위 폴더 메타는 하위에 상속되므로) */
export function dirAlive(relDir: string, dirs: Set<string>): boolean {
	if (relDir === '' || dirs.has(relDir)) return true;
	for (const d of dirs) if (d.startsWith(relDir + '/')) return true;
	return false;
}

/**
 * 이름이 바뀐 폴더 찾기: 사라진 폴더의 파일(이름+크기)이 새 폴더 하나에 절반 넘게 그대로 있으면 그 폴더로 옮긴 것.
 * 서로 하나씩만 짝지어진 것만 (둘로 쪼갰거나 합친 건 옮김으로 보지 않는다). 새 폴더 → 옛 폴더.
 */
export function matchRenames(
	gone: Map<string, Set<string>>,
	fresh: Map<string, Set<string>>
): Map<string, string> {
	const pairs: [string, string][] = [];
	for (const [nd, nf] of fresh) {
		for (const [od, of] of gone) {
			if (!of.size || !nf.size) continue;
			let both = 0;
			for (const k of nf) if (of.has(k)) both++;
			if (both * 2 > nf.size && both * 2 > of.size) pairs.push([nd, od]);
		}
	}
	const count = (i: 0 | 1, v: string) => pairs.filter((p) => p[i] === v).length;
	return new Map(pairs.filter(([nd, od]) => count(0, nd) === 1 && count(1, od) === 1));
}

const fileKey = (rel: string, size: number) => `${path.posix.basename(rel)}|${size}`;

/**
 * 스캔 때 호출. 디스크의 폴더와 folder_meta 를 맞춘다.
 *  - 파일이 있는 폴더마다 행이 없으면 만든다 (필름 source 는 모든 폴더, 그 외는 롤 규칙(YYMM_RR …)에 맞는 폴더만). 이미 있는 행은 건드리지 않는다.
 *  - 디스크에서 사라진 폴더: 이름만 바꾼 것(파일이 그대로 새 폴더에)이고 관리자가 저장해 둔 정보면 새 폴더로 옮긴다.
 *    폴더명에서 자동으로 읽은 미확정 행은 지운다(폴더가 돌아오면 다시 읽는다). 확정 행은 남겨 두고 관리자 화면에서 지우게 한다
 *    (실수로 지운 폴더를 되살릴 때 적어 둔 정보까지 잃지 않게).
 */
export async function ensureFolderMeta(
	db: Db,
	source: SourceRow,
	entries: { rel: string; size: number }[]
): Promise<{ added: number; moved: number; removed: number }> {
	const dirOf = (rel: string) => {
		const d = path.posix.dirname(rel);
		return d === '.' ? '' : d;
	};
	const dirs = new Set(entries.map((e) => dirOf(e.rel)));
	const existing = await db.select().from(folderMeta).where(eq(folderMeta.sourceId, source.id));
	const have = new Set(existing.map((r) => r.relDir));
	// 파일이 하나도 안 보이면(마운트가 빠졌거나 빈 폴더) 지우거나 옮기지 않는다
	const goneRows = entries.length ? existing.filter((r) => !dirAlive(r.relDir, dirs)) : [];

	let moved = 0;
	if (goneRows.length) {
		const freshDirs = [...dirs].filter((d) => !have.has(d));
		if (freshDirs.length && goneRows.some((r) => r.confirmedAt)) {
			// 옛 폴더의 파일은 아직 DB 에 옛 경로로 남아 있다 (이번 스캔에서 'missing' 이 되기 전)
			const old = await db
				.select({ relPath: files.relPath, size: files.size })
				.from(files)
				.where(eq(files.sourceId, source.id));
			const gone = new Map<string, Set<string>>();
			for (const r of goneRows) if (r.confirmedAt) gone.set(r.relDir, new Set());
			for (const f of old) gone.get(dirOf(f.relPath))?.add(fileKey(f.relPath, f.size));
			const fresh = new Map<string, Set<string>>(freshDirs.map((d) => [d, new Set()]));
			for (const e of entries) fresh.get(dirOf(e.rel))?.add(fileKey(e.rel, e.size));
			for (const [nd, od] of matchRenames(gone, fresh)) {
				const row = goneRows.find((r) => r.relDir === od)!;
				await db
					.update(folderMeta)
					.set({ relDir: nd, updatedAt: new Date() })
					.where(eq(folderMeta.id, row.id));
				have.delete(od);
				have.add(nd);
				row.relDir = nd; // 아래에서 '사라짐'으로 지우지 않게
				moved++;
			}
		}
	}
	const stale = goneRows.filter((r) => !r.confirmedAt && !dirAlive(r.relDir, dirs));
	if (stale.length)
		await db.delete(folderMeta).where(
			inArray(
				folderMeta.id,
				stale.map((r) => r.id)
			)
		);

	const items = toItems(await listGear(db));
	const rows: (typeof folderMeta.$inferInsert)[] = [];
	for (const dir of dirs) {
		if (have.has(dir)) continue;
		const name = path.posix.basename(dir) || source.name;
		const parsed = parseRollFolder(name, items);
		const isRoll = parsed.developedAt !== null;
		if (!isRoll && source.medium !== 'film') continue;
		rows.push({
			sourceId: source.id,
			relDir: dir,
			title: parsed.label || name,
			developedAt: parsed.developedAt,
			rollNo: parsed.rollNo,
			camera: parsed.camera,
			lens: parsed.lens,
			filmStock: parsed.filmStock
		});
		have.add(dir);
	}
	if (rows.length) await db.insert(folderMeta).values(rows).onConflictDoNothing();
	// 현상월이 파싱된 새 롤은 바로 날짜를 맞춘다 (EXIF 없는 스캔이 mtime 으로 보이지 않게)
	for (const r of rows) if (r.developedAt) await applyFolderDates(db, source.id, r.relDir);
	return { added: rows.length, moved, removed: stale.length };
}

/** 관리자가 지우는 폴더 정보 — 디스크에 그 폴더가 없을 때만 (있으면 다음 스캔이 폴더명에서 다시 만든다) */
export async function deleteFolderMeta(db: Db, id: string): Promise<boolean> {
	const [row] = await db
		.select({ id: folderMeta.id, sourceId: folderMeta.sourceId, relDir: folderMeta.relDir })
		.from(folderMeta)
		.where(eq(folderMeta.id, id))
		.limit(1);
	if (!row) return false;
	const [live] = await db.execute(sql`
		select 1 from files f
		where f.source_id = ${row.sourceId} and f.status = 'active'
		  and (${row.relDir}::text = '' or starts_with(f.rel_path, ${row.relDir}::text || '/'))
		limit 1`);
	if (live) return false;
	await db.delete(folderMeta).where(eq(folderMeta.id, id));
	await rebuildGearNames(db);
	return true;
}

/** 파일 경로에서 가장 가까운 상위 폴더의 메타 (가장 긴 rel_dir 접두 일치). */
export function pickFolderMeta(rows: FolderMetaRow[], relPath: string): FolderMetaRow | null {
	const dir = path.posix.dirname(relPath);
	let best: FolderMetaRow | null = null;
	for (const r of rows) {
		if (r.relDir === '' || r.relDir === '.' || dir === r.relDir || dir.startsWith(r.relDir + '/')) {
			if (!best || r.relDir.length > best.relDir.length) best = r;
		}
	}
	return best;
}

export async function folderMetaForSource(db: Db, sourceId: string): Promise<FolderMetaRow[]> {
	return db.select().from(folderMeta).where(eq(folderMeta.sourceId, sourceId));
}

export function toRollInfo(r: FolderMetaRow): RollInfo {
	return {
		title: r.title,
		relDir: r.relDir,
		developedAt: r.developedAt,
		rollNo: r.rollNo,
		camera: r.camera,
		lens: r.lens,
		filmStock: r.filmStock,
		filmFormat: r.filmFormat,
		scanner: r.scanner,
		notes: r.notes
	};
}

// 서버 시간대의 날짜 (archive.ts 의 ZONE 과 같은 값 — 그쪽을 import 하면 순환이라 따로)
const dayFmt = new Intl.DateTimeFormat('en-CA', {
	year: 'numeric',
	month: '2-digit',
	day: '2-digit'
});

/** 파일의 스캔일 후보: EXIF 날짜(스캐너·미러리스가 찍은 날) → 없으면 파일 수정 시각(랩 스캔을 받은 날 즈음) */
function scanDayOf(metadata: Record<string, unknown> | null, mtime: Date): string {
	for (const k of ['SubSecDateTimeOriginal', 'DateTimeOriginal', 'CreateDate']) {
		const m =
			typeof metadata?.[k] === 'string' && (metadata[k] as string).match(/^\d{4}-\d{2}-\d{2}/);
		if (m) return m[0];
	}
	return dayFmt.format(mtime);
}

/**
 * 롤의 날짜(YYYY-MM-DD): 폴더엔 현상월만 있으니 일(日)은 스캔일로 짐작한다 — 가장 이른 스캔일이 현상월 안이면 그날,
 * 아니면(다음 달에 스캔했거나 스캐너 시계가 틀림) 1일. 같은 달 디지털 사진과 앞뒤가 맞게.
 */
export function rollDay(developedAt: string, scanDays: string[]): string {
	const month = developedAt.slice(0, 7);
	const first = [...scanDays].sort()[0];
	return first && first.slice(0, 7) === month ? first : `${month}-01`;
}

/**
 * 폴더의 developed_at 을 그 아래 파일들의 촬영시각으로 준다 (수동으로 정한 날짜만 제외).
 * 날짜는 rollDay(현상월 + 스캔일), 같은 날 롤끼리 섞이지 않게 롤 번호마다 1000초씩 띄우고,
 * 롤 안은 파일명 순으로 1초씩 더한다 → 아카이브(최신 위)에서 2롤이 1롤 위, 롤 안은 뒷컷이 위.
 */
export async function applyFolderDates(db: Db, sourceId: string, relDir: string): Promise<number> {
	const [meta] = await db
		.select()
		.from(folderMeta)
		.where(and(eq(folderMeta.sourceId, sourceId), eq(folderMeta.relDir, relDir)))
		.limit(1);
	if (!meta?.developedAt) return 0;
	const under = await db
		.select({
			id: files.id,
			relPath: files.relPath,
			src: files.takenAtSource,
			takenAt: files.takenAt,
			mtime: files.mtime,
			metadata: files.metadata,
			photoId: files.photoId
		})
		.from(files)
		.where(eq(files.sourceId, sourceId));
	const targets = under
		.filter((f) => {
			const d = path.posix.dirname(f.relPath);
			const inDir = relDir === '' ? true : d === relDir || d.startsWith(relDir + '/');
			// 스캐너가 넣은 EXIF 날짜(스캔일)도 덮어쓴다. 관리자가 직접 정한 날짜(manual)만 남긴다.
			return inDir && f.src !== 'manual';
		})
		.sort((a, b) => a.relPath.localeCompare(b.relPath, undefined, { numeric: true }));
	const day = rollDay(
		meta.developedAt,
		targets.map((f) => scanDayOf(f.metadata, f.mtime))
	);
	const base = new Date(day + 'T12:00:00').getTime() + (meta.rollNo ?? 0) * 1_000_000;
	let i = 0;
	const photoIds = new Set<string>();
	for (const f of targets) {
		const t = new Date(base + i++ * 1000);
		// 이미 같은 값이면 건너뛴다 (기동 때마다 전체 롤에 다시 돌려도 쓰기가 없게)
		if (f.src === 'roll' && f.takenAt?.getTime() === t.getTime()) continue;
		await db
			.update(files)
			.set({ takenAt: t, takenAtSource: 'roll', updatedAt: new Date() })
			.where(eq(files.id, f.id));
		if (f.photoId) photoIds.add(f.photoId);
	}
	if (photoIds.size) {
		const ids = [...photoIds];
		await db.execute(sql`
			update ${photos} p set taken_at = f.taken_at, updated_at = now()
			from ${files} f
			where f.id = coalesce(p.original_file_id, p.primary_file_id) and p.id in ${ids}`);
	}
	return targets.length;
}

/** 등록된 장비로 폴더명을 다시 파싱해 비어 있는 칸만 채운다 (관리자가 입력한 값은 보존). */
export async function reparseFolderMeta(db: Db): Promise<number> {
	const items = toItems(await listGear(db));
	const rows = await db.select().from(folderMeta);
	let n = 0;
	for (const r of rows) {
		const parsed = parseRollFolder(path.posix.basename(r.relDir) || '', items);
		const patch: Partial<typeof folderMeta.$inferInsert> = {};
		if (!r.camera && parsed.camera) patch.camera = parsed.camera;
		if (!r.lens && parsed.lens) patch.lens = parsed.lens;
		if (!r.filmStock && parsed.filmStock) patch.filmStock = parsed.filmStock;
		if (!r.developedAt && parsed.developedAt) patch.developedAt = parsed.developedAt;
		if (r.rollNo == null && parsed.rollNo != null) patch.rollNo = parsed.rollNo;
		if (Object.keys(patch).length) {
			await db
				.update(folderMeta)
				.set({ ...patch, updatedAt: new Date() })
				.where(eq(folderMeta.id, r.id));
			if (patch.developedAt) await applyFolderDates(db, r.sourceId, r.relDir);
			n++;
		}
	}
	return n;
}

export async function updateFolderMeta(
	db: Db,
	id: string,
	patch: Partial<RollInfo>
): Promise<FolderMetaRow | null> {
	const [row] = await db
		.update(folderMeta)
		.set({
			title: patch.title ?? null,
			developedAt: patch.developedAt ?? null,
			rollNo: patch.rollNo ?? null,
			camera: patch.camera ?? null,
			lens: patch.lens ?? null,
			filmStock: patch.filmStock ?? null,
			filmFormat: patch.filmFormat ?? null,
			scanner: patch.scanner ?? null,
			notes: patch.notes ?? null,
			confirmedAt: new Date(),
			updatedAt: new Date()
		})
		.where(eq(folderMeta.id, id))
		.returning();
	// 롤의 카메라·렌즈 이름이 바뀌었을 수 있으니 장비 이름 대응표를 다시
	await rebuildGearNames(db);
	return row ?? null;
}

export async function listFolderMeta(db: Db): Promise<
	(FolderMetaRow & {
		sourceName: string;
		sourceSlug: string;
		medium: string | null;
		fileCount: number;
		/** 디스크에 있는 파일 수 — 0 이면 폴더가 사라졌거나 이름이 바뀌었다 */
		liveCount: number;
	})[]
> {
	const rows = await db.execute(sql`
		select m.*, s.name as source_name, s.slug as source_slug, s.medium,
		       (select count(*)::int from files f where f.source_id = m.source_id and (m.rel_dir = '' or f.rel_path like m.rel_dir || '/%')) as file_count,
		       (select count(*)::int from files f where f.source_id = m.source_id and f.status = 'active' and (m.rel_dir = '' or f.rel_path like m.rel_dir || '/%')) as live_count
		from folder_meta m join sources s on s.id = m.source_id
		order by s.medium desc nulls last, s.name, m.rel_dir`);
	return (rows as unknown as Record<string, unknown>[]).map((r) => ({
		id: r.id as string,
		sourceId: r.source_id as string,
		relDir: r.rel_dir as string,
		title: (r.title as string | null) ?? null,
		developedAt: (r.developed_at as string | null) ?? null,
		rollNo: (r.roll_no as number | null) ?? null,
		camera: (r.camera as string | null) ?? null,
		lens: (r.lens as string | null) ?? null,
		filmStock: (r.film_stock as string | null) ?? null,
		filmFormat: (r.film_format as string | null) ?? null,
		scanner: (r.scanner as string | null) ?? null,
		notes: (r.notes as string | null) ?? null,
		confirmedAt: r.confirmed_at ? new Date(r.confirmed_at as string) : null,
		createdAt: r.created_at as Date,
		updatedAt: r.updated_at as Date,
		sourceName: r.source_name as string,
		sourceSlug: r.source_slug as string,
		medium: (r.medium as string | null) ?? null,
		fileCount: Number(r.file_count),
		liveCount: Number(r.live_count)
	}));
}

export { inArray };
