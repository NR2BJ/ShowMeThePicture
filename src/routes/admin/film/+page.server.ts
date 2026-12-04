import { fail } from '@sveltejs/kit';
import { db } from '#lib/server/db/app.ts';
import {
	applyFolderDates,
	deleteFolderMeta,
	listFolderMeta,
	updateFolderMeta
} from '#lib/server/folders.ts';
import { listGear } from '#lib/server/gear.ts';
import type { Actions, PageServerLoad } from './$types';

/** ?tab=pending(미확정: 폴더명에서 자동으로 읽은 것) | confirmed(관리자가 저장한 것). 폼의 action 에 tab 을 실어 저장 뒤에도 같은 탭. */
export const load: PageServerLoad = async ({ url }) => {
	const gear = await listGear(db());
	const folders = await listFolderMeta(db());
	// 기본은 확정(한 줄 표). 미확정은 눌러서 본다 — 대시보드 카드가 미확정이 있으면 그쪽으로 보낸다
	const tab = url.searchParams.get('tab') === 'pending' ? 'pending' : 'confirmed';
	return {
		folders,
		tab,
		// 고정렌즈 바디 → 렌즈 (카메라를 고르면 렌즈 칸이 자동으로 잠긴다)
		fixedLens: Object.fromEntries(
			gear
				.filter((g) => g.kind === 'camera' && g.fixedLens)
				.map((g) => [g.name, g.fixedLens as string])
		) as Record<string, string>,
		gear: {
			camera: gear.filter((g) => g.kind === 'camera').map((g) => g.name),
			lens: gear.filter((g) => g.kind === 'lens').map((g) => g.name),
			film: gear.filter((g) => g.kind === 'film').map((g) => g.name)
		}
	};
};

const str = (v: FormDataEntryValue | null) => {
	const s = String(v ?? '').trim();
	return s ? s : null;
};

export const actions: Actions = {
	/** 디스크에서 사라진 폴더(이름을 바꿨거나 지운)의 정보 지우기 */
	remove: async ({ request }) => {
		const form = await request.formData();
		const id = String(form.get('id') ?? '');
		const title = String(form.get('title') ?? '');
		if (!id) return fail(400, { error: 'id' });
		if (!(await deleteFolderMeta(db(), id)))
			return fail(409, { error: '이 폴더에는 아직 파일이 있어 지우지 않았습니다.' });
		return { removed: title };
	},
	save: async ({ request }) => {
		const form = await request.formData();
		const id = String(form.get('id') ?? '');
		if (!id) return fail(400, { error: 'id' });
		const month = str(form.get('developedAt')); // YYYY-MM
		const developedAt =
			month && /^\d{4}-\d{2}$/.test(month)
				? `${month}-01`
				: month && /^\d{4}-\d{2}-\d{2}$/.test(month)
					? month
					: null;
		const rollNoRaw = str(form.get('rollNo'));
		const row = await updateFolderMeta(db(), id, {
			title: str(form.get('title')),
			developedAt,
			rollNo: rollNoRaw ? Number(rollNoRaw) : null,
			camera: str(form.get('camera')),
			lens: str(form.get('lens')),
			filmStock: str(form.get('filmStock')),
			scanner: str(form.get('scanner')),
			notes: str(form.get('notes'))
		});
		if (!row) return fail(404, { error: 'not found' });
		const applied = await applyFolderDates(db(), row.sourceId, row.relDir);
		return { saved: id, applied, title: row.title ?? row.relDir, hasDate: !!row.developedAt };
	}
};
