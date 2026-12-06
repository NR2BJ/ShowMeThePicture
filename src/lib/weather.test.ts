import { describe, expect, it } from 'vitest';
import { DEFAULTS, parseScreen, screenHref } from './screen';
import { cityValue, parseCity } from './weather';

describe('city value', () => {
	const hit = {
		lat: 35.67,
		lon: 139.48,
		name: 'Fuchū',
		areas: ['일본', '도쿄 도', 'Fuchū-shi'],
		pop: 262790
	};
	it('keeps the picked coordinates through the URL', () => {
		const v = cityValue(hit);
		expect(v).toBe('Fuchū (도쿄 도 Fuchū-shi)@35.67,139.48');
		const s = parseScreen(
			new URL(screenHref('/screen/play', { ...DEFAULTS, wx: v }), 'http://x').searchParams
		);
		expect(parseCity(s.wx)).toEqual({ lat: 35.67, lon: 139.48, name: 'Fuchū (도쿄 도 Fuchū-shi)' });
	});
	it('long names do not push the coordinates out', () => {
		const v = cityValue({ ...hit, name: '가'.repeat(100), lat: -33.87, lon: -151.21 });
		expect(parseCity(parseScreen(new URLSearchParams({ wx: v })).wx)).toMatchObject({
			lat: -33.87,
			lon: -151.21
		});
	});
	it('old name-only values and junk are not coordinates', () => {
		expect(parseCity('서울')).toBeNull();
		expect(parseCity('x@200,10')).toBeNull();
		expect(parseCity('here')).toBeNull();
	});
});
