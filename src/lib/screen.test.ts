import { describe, expect, it } from 'vitest';
import { wordsKo } from './components/clocks/time';
import { DEFAULTS, inNight, nextBoundary, parseScreen, screenHref, shapeOf } from './screen';

describe('screen settings', () => {
	it('round-trips non-default values and drops defaults', () => {
		const s = { ...DEFAULTS, clock: 'flip' as const, sec: 300, orient: false, wx: '서울' };
		const href = screenHref('/screen/play', s);
		expect(href).toContain('clock=flip');
		expect(href).not.toContain('order=');
		expect(parseScreen(new URL(href, 'http://x').searchParams)).toEqual(s);
		expect(screenHref('/screen', DEFAULTS)).toBe('/screen');
	});
	it('ignores bad values', () => {
		const s = parseScreen(new URLSearchParams('sec=7&clock=nope&night=1-2'));
		expect(s.sec).toBe(DEFAULTS.sec);
		expect(s.clock).toBe(DEFAULTS.clock);
		expect(s.night).toBe('');
	});
	it('collection drops archive filter params', () => {
		const s = parseScreen(new URLSearchParams('col=abc&medium=film'));
		expect(screenHref('/screen', s)).toBe('/screen?col=abc');
	});
	it('night ranges wrap midnight', () => {
		expect(inNight('23-7', 23)).toBe(true);
		expect(inNight('23-7', 3)).toBe(true);
		expect(inNight('23-7', 7)).toBe(false);
		expect(inNight('0-6', 5)).toBe(true);
		expect(inNight('', 3)).toBe(false);
	});
	it('shape threshold', () => {
		expect(shapeOf(3000, 2000)).toBe('landscape');
		expect(shapeOf(2000, 3000)).toBe('portrait');
		expect(shapeOf(1000, 1020)).toBe('square');
	});
	it('korean words clock', () => {
		expect(wordsKo(new Date(2026, 0, 1, 21, 34))).toEqual(['오후', '아홉 시', '삼십사 분']);
		expect(wordsKo(new Date(2026, 0, 1, 0, 0))).toEqual(['오전', '열두 시', '정각']);
		expect(wordsKo(new Date(2026, 0, 1, 12, 10))).toEqual(['오후', '열두 시', '십 분']);
	});
	it('switches on the wall clock, not from the start', () => {
		const at = (h: number, m: number, s: number, ms = 0) =>
			new Date(2026, 0, 1, h, m, s, ms).getTime();
		expect(nextBoundary(at(9, 0, 37), 60)).toBe(at(9, 1, 0));
		expect(nextBoundary(at(9, 0, 37), 10)).toBe(at(9, 0, 40));
		expect(nextBoundary(at(9, 3, 12), 300)).toBe(at(9, 5, 0));
		expect(nextBoundary(at(9, 0, 0), 60)).toBe(at(9, 1, 0));
		// 손으로 넘긴 직후: 30초 안의 경계는 건너뜀
		expect(nextBoundary(at(9, 0, 50), 60, 30_000)).toBe(at(9, 2, 0));
	});
});
