// 스크린세이버(/screen) 설정. 주소에 담아 북마크·홈 화면 추가로 그대로 다시 열리게 한다(기본값은 주소에서 뺀다).
// 클라이언트·서버 공용 — 순수 함수만.
import { filterParams, parseFilter, type ArchiveFilter } from './archive';

export const CLOCKS = [
	'dateback',
	'minimal',
	'magazine',
	'edge',
	'flip',
	'analog',
	'words',
	'none'
] as const;
export type ClockStyle = (typeof CLOCKS)[number];
export const CLOCK_LABEL: Record<ClockStyle, string> = {
	dateback: '데이트백',
	minimal: '미니멀',
	magazine: '매거진',
	edge: '필름 엣지',
	flip: '플립',
	analog: '아날로그',
	words: '글자 시계',
	none: '시계 없음'
};
export const POSITIONS = ['auto', 'bl', 'br', 'tl', 'tr', 'center'] as const;
export type ClockPos = (typeof POSITIONS)[number];
export const POS_LABEL: Record<ClockPos, string> = {
	auto: '자동',
	bl: '왼쪽 아래',
	br: '오른쪽 아래',
	tl: '왼쪽 위',
	tr: '오른쪽 위',
	center: '가운데'
};
export const INTERVALS = [10, 20, 30, 60, 120, 300, 600] as const;
export const NIGHTS = ['', '22-7', '23-7', '0-6'] as const;

export type ScreenSettings = {
	/** 컬렉션 id. null 이면 전체 아카이브(+필터) */
	col: string | null;
	filter: ArchiveFilter;
	/** 화면 방향에 맞는 사진만 (가로 화면엔 가로 사진, 세로 화면엔 세로 사진) */
	orient: boolean;
	order: 'shuffle' | 'date';
	/** 넘김 간격(초) */
	sec: number;
	fit: 'cover' | 'contain';
	/** 전체 보이기의 남는 자리(레터박스): 사진을 흐리게 깐 배경 / 검정 */
	mat: 'blur' | 'black';
	/** 켄 번스(천천히 확대·이동) */
	kb: boolean;
	clock: ClockStyle;
	pos: ClockPos;
	size: 's' | 'm' | 'l';
	date: boolean;
	secs: boolean;
	h12: boolean;
	/** 사진 정보(날짜·카메라·필름) 작게 */
	info: boolean;
	/** 야간 어둡게: "23-7" 처럼 시작-끝 시각, 빈 문자열이면 끔 */
	night: string;
	/** 날씨: '' 끔, 'here' 현재 위치(위치 권한), 그 밖엔 도시 이름 */
	wx: string;
};

export const DEFAULTS: ScreenSettings = {
	col: null,
	filter: {},
	orient: true,
	order: 'shuffle',
	sec: 60,
	fit: 'cover',
	mat: 'blur',
	kb: false,
	clock: 'dateback',
	pos: 'auto',
	size: 'm',
	date: true,
	secs: false,
	h12: false,
	info: false,
	night: '',
	wx: ''
};

const pick = <T extends string>(v: string | null, all: readonly T[], d: T): T =>
	v !== null && (all as readonly string[]).includes(v) ? (v as T) : d;
const bool = (v: string | null, d: boolean) => (v === null ? d : v === '1');

export function parseScreen(p: URLSearchParams): ScreenSettings {
	const sec = Number(p.get('sec'));
	return {
		col: p.get('col') || null,
		// 공개/숨김 축은 쓰지 않는다 (늘 공개만)
		filter: { ...parseFilter(p), vis: undefined },
		orient: bool(p.get('orient'), DEFAULTS.orient),
		order: pick(p.get('order'), ['shuffle', 'date'], DEFAULTS.order),
		sec: (INTERVALS as readonly number[]).includes(sec) ? sec : DEFAULTS.sec,
		fit: pick(p.get('fit'), ['cover', 'contain'], DEFAULTS.fit),
		mat: pick(p.get('mat'), ['blur', 'black'], DEFAULTS.mat),
		kb: bool(p.get('kb'), DEFAULTS.kb),
		clock: pick(p.get('clock'), CLOCKS, DEFAULTS.clock),
		pos: pick(p.get('pos'), POSITIONS, DEFAULTS.pos),
		size: pick(p.get('size'), ['s', 'm', 'l'], DEFAULTS.size),
		date: bool(p.get('date'), DEFAULTS.date),
		secs: bool(p.get('secs'), DEFAULTS.secs),
		h12: bool(p.get('h12'), DEFAULTS.h12),
		info: bool(p.get('info'), DEFAULTS.info),
		night: pick(p.get('night'), NIGHTS, DEFAULTS.night),
		// 도시는 '이름@위도,경도' (weather.ts cityValue) — 좌표가 잘리지 않게 넉넉히
		wx: (p.get('wx') ?? DEFAULTS.wx).trim().slice(0, 120)
	};
}

/** 기본값과 다른 것만 담는다 */
export function screenParams(s: ScreenSettings): URLSearchParams {
	const p = s.col ? new URLSearchParams() : filterParams(s.filter);
	if (s.col) p.set('col', s.col);
	const put = (k: keyof ScreenSettings, v: string) => {
		if (s[k] !== DEFAULTS[k]) p.set(k, v);
	};
	put('orient', s.orient ? '1' : '0');
	put('order', s.order);
	put('sec', String(s.sec));
	put('fit', s.fit);
	put('mat', s.mat);
	put('kb', s.kb ? '1' : '0');
	put('clock', s.clock);
	put('pos', s.pos);
	put('size', s.size);
	put('date', s.date ? '1' : '0');
	put('secs', s.secs ? '1' : '0');
	put('h12', s.h12 ? '1' : '0');
	put('info', s.info ? '1' : '0');
	put('night', s.night);
	put('wx', s.wx);
	return p;
}

export function screenHref(base: '/screen' | '/screen/play', s: ScreenSettings): string {
	const q = screenParams(s).toString();
	return q ? `${base}?${q}` : base;
}

/** 슬라이드 하나 (/api/screen) */
export type Slide = {
	id: string;
	w: number;
	h: number;
	thumb: string;
	preview: string;
	full: string;
	takenAt: string | null;
	medium: 'film' | 'digital' | null;
	camera: string | null;
	lens: string | null;
	film: string | null;
};

export type Shape = 'landscape' | 'portrait' | 'square';
export function shapeOf(w: number, h: number): Shape {
	if (w > h * 1.05) return 'landscape';
	if (h > w * 1.05) return 'portrait';
	return 'square';
}

/**
 * 다음 넘김 시각(ms). 시작한 때가 아니라 시계에 맞춘다 — 1분 간격이면 매분 00초, 10초면 00·10·20…초, 5분이면 :00 :05 :10 …
 * (자정부터의 경과 시간을 간격으로 나눈 경계라 지역 시각 기준). minGap 보다 가까운 경계는 건너뛴다 — 손으로 넘긴 사진이 곧바로 바뀌지 않게
 */
export function nextBoundary(now: number, sec: number, minGap = 0): number {
	const P = sec * 1000;
	const d = new Date(now);
	const midnight = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
	let t = now + (P - ((now - midnight) % P));
	while (t - now < minGap) t += P;
	return t;
}

/** 지금 시각이 야간 구간("23-7")인지 */
export function inNight(night: string, hour: number): boolean {
	const m = night.match(/^(\d{1,2})-(\d{1,2})$/);
	if (!m) return false;
	const [a, b] = [Number(m[1]), Number(m[2])];
	return a <= b ? hour >= a && hour < b : hour >= a || hour < b;
}
