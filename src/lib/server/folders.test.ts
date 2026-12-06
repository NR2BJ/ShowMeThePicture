import { describe, expect, it } from 'vitest';
import { dirAlive, matchRenames } from './folders';

const set = (...xs: string[]) => new Set(xs);

describe('folder rename detection', () => {
	it('a renamed folder (same files) maps to its old name', () => {
		const gone = new Map([['film/2410_03 Portra', set('a.jpg|1', 'b.jpg|2', 'c.jpg|3')]]);
		const fresh = new Map([['film/2410_03 Portra 400', set('a.jpg|1', 'b.jpg|2', 'c.jpg|3')]]);
		expect([...matchRenames(gone, fresh)]).toEqual([
			['film/2410_03 Portra 400', 'film/2410_03 Portra']
		]);
	});
	it('unrelated or split folders are not renames', () => {
		const gone = new Map([['old', set('a|1', 'b|1', 'c|1', 'd|1')]]);
		// 절반씩 둘로 쪼갬 → 어느 쪽도 옛 폴더의 절반을 넘지 않는다
		const split = new Map([
			['x', set('a|1', 'b|1')],
			['y', set('c|1', 'd|1')]
		]);
		expect(matchRenames(gone, split).size).toBe(0);
		expect(matchRenames(gone, new Map([['z', set('q|1')]])).size).toBe(0);
	});
	it('a folder is alive while it or a subfolder has files', () => {
		const dirs = set('roll/a', 'roll2');
		expect(dirAlive('roll', dirs)).toBe(true);
		expect(dirAlive('roll2', dirs)).toBe(true);
		expect(dirAlive('rol', dirs)).toBe(false);
		expect(dirAlive('', set())).toBe(true);
	});
});
