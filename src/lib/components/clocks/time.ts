// 시계 공용: 숫자·요일·한글 시각. 시각은 기기(태블릿)의 시간대를 따른다.
export type ClockOpts = { date: boolean; secs: boolean; h12: boolean };

export const pad = (n: number) => String(n).padStart(2, '0');

export function parts(now: Date, h12: boolean) {
	const h24 = now.getHours();
	const h = h12 ? h24 % 12 || 12 : h24;
	return {
		hh: h12 ? String(h) : pad(h),
		mm: pad(now.getMinutes()),
		ss: pad(now.getSeconds()),
		ampm: h24 < 12 ? 'AM' : 'PM',
		ampmKo: h24 < 12 ? '오전' : '오후'
	};
}

const WEEK_KO = ['일', '월', '화', '수', '목', '금', '토'];
export const dateKo = (d: Date) =>
	`${d.getMonth() + 1}월 ${d.getDate()}일 ${WEEK_KO[d.getDay()]}요일`;
export const dateDots = (d: Date) =>
	`${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())}`;
export const dateEn = (d: Date) =>
	d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });

const NATIVE = [
	'열두',
	'한',
	'두',
	'세',
	'네',
	'다섯',
	'여섯',
	'일곱',
	'여덟',
	'아홉',
	'열',
	'열한'
];
const SINO = ['', '일', '이', '삼', '사', '오', '육', '칠', '팔', '구'];
function sino(n: number): string {
	if (n === 0) return '영';
	const t = Math.floor(n / 10);
	const o = n % 10;
	return `${t ? (t === 1 ? '' : SINO[t]) + '십' : ''}${SINO[o]}`;
}
/** 오후 / 아홉 시 / 삼십사 분 (0분이면 '정각') */
export function wordsKo(now: Date): [string, string, string] {
	const h = now.getHours();
	const m = now.getMinutes();
	return [h < 12 ? '오전' : '오후', `${NATIVE[h % 12]} 시`, m === 0 ? '정각' : `${sino(m)} 분`];
}
