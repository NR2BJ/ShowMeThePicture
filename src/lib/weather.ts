// 스크린세이버 날씨 (브라우저 전용). Open-Meteo — 키 없이 브라우저에서 바로 부른다.
// 위치는 'here'(기기 위치 권한) 또는 고른 도시('이름@위도,경도', 후보는 Open-Meteo 지오코딩). 좌표는 소수 둘째 자리(약 1km)로 잘라 보낸다.
export type Weather = {
	temp: number;
	code: number;
	day: boolean;
	hi: number | null;
	lo: number | null;
	/** 앞으로 12시간 안의 최대 강수 확률(%) — 하루 전체로 잡으면 저녁에도 지나간 새벽 비가 남는다 */
	rain: number | null;
	place: string | null;
	/** 받아 온 시각 (ms) */
	at: number;
};

export type WxKind = 'clear' | 'partly' | 'cloudy' | 'fog' | 'drizzle' | 'rain' | 'snow' | 'storm';

/** WMO 날씨 코드 → 아이콘 종류·한글 */
export function wxKind(code: number): WxKind {
	if (code <= 1) return 'clear';
	if (code === 2) return 'partly';
	if (code === 3) return 'cloudy';
	if (code === 45 || code === 48) return 'fog';
	if (code >= 51 && code <= 57) return 'drizzle';
	if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return 'rain';
	if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
	if (code >= 95) return 'storm';
	return 'cloudy';
}
export const WX_LABEL: Record<WxKind, string> = {
	clear: '맑음',
	partly: '구름 조금',
	cloudy: '흐림',
	fog: '안개',
	drizzle: '이슬비',
	rain: '비',
	snow: '눈',
	storm: '뇌우'
};

/** 30분마다 — 이보다 자주 바뀌는 건 시계 옆 날씨로는 의미가 없다 */
export const WX_EVERY = 30 * 60_000;

type Place = { lat: number; lon: number; name: string | null };
const round = (n: number) => Math.round(n * 100) / 100;
const KEY = 'smtp.screen.wx';

function cached<T>(k: string): T | null {
	try {
		const v = localStorage.getItem(k);
		return v ? (JSON.parse(v) as T) : null;
	} catch {
		return null;
	}
}
function store(k: string, v: unknown) {
	try {
		localStorage.setItem(k, JSON.stringify(v));
	} catch {
		/* 사생활 보호 모드 등 */
	}
}

/** 위치 실패 이유를 고칠 수 있는 말로. 'User denied Geolocation' 은 사이트 권한 차단과 기기(OS) 위치 꺼짐 둘 다에서 나온다 —
 *  사이트 권한 상태를 물어 둘을 가른다 */
/** 사이트 위치 권한 상태 (Permissions API 가 없으면 null) */
export async function geoState(): Promise<PermissionState | null> {
	try {
		return (await navigator.permissions.query({ name: 'geolocation' })).state;
	} catch {
		return null;
	}
}

async function geoError(e: GeolocationPositionError): Promise<string> {
	if (e.code === e.PERMISSION_DENIED) {
		const state = await geoState();
		if (state === 'denied')
			return '이 사이트의 위치 권한이 차단돼 있습니다 — 주소창 왼쪽 아이콘(사이트 설정)에서 위치를 ‘허용’으로 바꾸고 다시 고르세요.';
		// 물어보지도 않고 거절: 이 탭에 '임시 차단'이 걸린 경우(팝업을 닫았거나, 팝업이 떠 있는 채로 전체화면에 들어가 닫힌 경우 —
		// Firefox 는 이게 설정 목록에 안 나온다) 또는 기기(OS)가 브라우저의 위치 접근을 막은 경우
		if (state === 'prompt')
			return '브라우저가 묻지 않고 막았습니다 — 이 탭에 임시 차단이 걸린 것 같습니다. 주소창의 위치 아이콘(줄 그어진)을 눌러 차단을 지우거나 탭을 닫고 새로 연 뒤 다시 묻기를 누르세요. 그래도 안 되면 기기 설정에서 브라우저 앱의 위치 권한을 확인하세요.';
		if (state === 'granted')
			return '사이트 권한은 허용인데 기기가 막고 있습니다 — 기기 설정에서 위치(위치 서비스)를 켜고 브라우저 앱에 위치 권한을 주세요.';
		return '위치 권한이 없습니다 — 브라우저·기기 설정에서 위치를 허용하세요.';
	}
	if (e.code === e.POSITION_UNAVAILABLE)
		return '위치를 찾지 못했습니다 — 기기의 위치 서비스가 꺼져 있는지(브라우저 앱에 위치 권한이 있는지) 확인하세요.';
	return '위치를 잡는 데 너무 오래 걸립니다.';
}

/** 기기 위치. 권한을 거절하거나 늦으면 지난번 위치를 쓴다.
 *  처음 물을 때는 사용자가 누른 그 순간(클릭 처리 안)에 불러야 브라우저가 주소창 아래 '위치 허용' 팝업을 띄운다 —
 *  누름 없이 부르면 팝업 대신 주소창 아이콘만 띄우거나 조용히 막는 브라우저가 있다.
 *  (getCurrentPosition 은 Promise 실행 함수 안에서 바로 불리므로, 클릭 처리에서 herePlace()/fetchWeather() 를 부르면 된다) */
export function herePlace(): Promise<Place> {
	const last = cached<Place>(`${KEY}.here`);
	return new Promise((resolve, reject) => {
		if (!('geolocation' in navigator))
			return last ? resolve(last) : reject(new Error('이 브라우저는 위치를 지원하지 않습니다.'));
		navigator.geolocation.getCurrentPosition(
			(p) => {
				const place = { lat: round(p.coords.latitude), lon: round(p.coords.longitude), name: null };
				store(`${KEY}.here`, place);
				resolve(place);
			},
			(e) => {
				if (last) return resolve(last);
				void geoError(e).then((m) => reject(new Error(m)));
			},
			// 30분 안에 잡은 위치면 다시 잡지 않는다(태블릿은 한자리에 있다)
			{ timeout: 20_000, maximumAge: WX_EVERY, enableHighAccuracy: false }
		);
	});
}

/** 위치 권한이 '허용'으로 바뀌면 cb — 사이트 설정에서 허용으로 돌린 뒤 새로고침 없이 바로 다시 받게 */
export function onGeoGranted(cb: () => void): () => void {
	let st: PermissionStatus | null = null;
	let dead = false;
	navigator.permissions
		?.query({ name: 'geolocation' })
		.then((s) => {
			if (dead) return;
			st = s;
			s.onchange = () => {
				if (s.state === 'granted') cb();
			};
		})
		.catch(() => {});
	return () => {
		dead = true;
		if (st) st.onchange = null;
	};
}

/** 도시 후보 하나 — 이름이 겹치는 동네가 많아서(중구, Fuchū …) 첫 결과를 믿지 않고 사용자가 고르게 한다 */
export type CityHit = {
	lat: number;
	lon: number;
	name: string;
	/** 나라 → 광역 → 시군구 → 읍면 (넓은 데서 좁은 데로) */
	areas: string[];
	pop: number | null;
};

/** 이름으로 도시 후보 찾기 (Open-Meteo 지오코딩, 인구 많은 순) */
export async function searchCities(q: string): Promise<CityHit[]> {
	const r = await fetch(
		`https://geocoding-api.open-meteo.com/v1/search?count=10&language=ko&name=${encodeURIComponent(q)}`
	);
	if (!r.ok) throw new Error(`지오코딩 ${r.status}`);
	const j = (await r.json()) as {
		results?: {
			latitude: number;
			longitude: number;
			name: string;
			admin1?: string;
			admin2?: string;
			admin3?: string;
			country?: string;
			population?: number;
		}[];
	};
	return (j.results ?? []).map((g) => ({
		lat: round(g.latitude),
		lon: round(g.longitude),
		name: g.name,
		// 같은 이름이 반복되면 뺀다
		areas: [g.country, g.admin1, g.admin2, g.admin3].filter(
			(x, i, a): x is string => !!x && x !== g.name && a.indexOf(x) === i
		),
		pop: g.population ?? null
	}));
}

/** 고른 후보 → 설정 값 '이름 (지역)@위도,경도'. 좌표를 같이 담아 다음부터 다시 찾지 않는다(찾을 때마다 다른 곳이 될 일이 없게) */
export function cityValue(h: CityHit): string {
	// 나라는 빼고 광역·시군구까지 (예: '중구 (전라남도 장흥군)', 'Fuchū (도쿄 도 Fuchū-shi)')
	const top = h.areas.slice(h.areas.length > 1 ? 1 : 0, 3).join(' ');
	const label = (top ? `${h.name} (${top})` : h.name).replace(/@/g, ' ').slice(0, 60);
	return `${label}@${h.lat},${h.lon}`;
}

/** '이름@위도,경도' 를 읽는다. 좌표가 없는 예전 값(이름만)이면 null */
export function parseCity(wx: string): Place | null {
	const m = /^(.*)@(-?\d{1,2}(?:\.\d+)?),(-?\d{1,3}(?:\.\d+)?)$/.exec(wx);
	if (!m) return null;
	const lat = Number(m[2]);
	const lon = Number(m[3]);
	if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
	return { lat, lon, name: m[1].trim() || null };
}

/** 예전 주소(이름만 담긴 wx)를 위해 남겨 둔다 — 첫 후보를 쓴다 */
async function cityPlace(name: string): Promise<Place> {
	const k = `${KEY}.city.${name}`;
	const hit = cached<Place>(k);
	if (hit) return hit;
	const g = (await searchCities(name))[0];
	if (!g) throw new Error(`'${name}' 을(를) 찾지 못했습니다`);
	const place = { lat: g.lat, lon: g.lon, name: g.name };
	store(k, place);
	return place;
}

const maxOf = (xs: (number | null)[] | undefined) => {
	const v = (xs ?? []).filter((x): x is number => x !== null);
	return v.length ? Math.max(...v) : null;
};

/** 현재 위치의 동네 이름 (예: '서울특별시 성산1동', '도쿄도 시부야구') — 어디로 잡혔는지 보이게.
 *  BigDataCloud 의 브라우저용 무료 역지오코딩(키 없음). 좌표가 바뀔 때만 부르고 저장해 둔다. 실패하면 이름 없이 */
async function placeName(p: Place): Promise<string | null> {
	const k = `${KEY}.name.${p.lat},${p.lon}`;
	const hit = cached<string>(k);
	if (hit) return hit;
	try {
		const r = await fetch(
			`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${p.lat}&longitude=${p.lon}&localityLanguage=ko`
		);
		if (!r.ok) return null;
		const j = (await r.json()) as {
			principalSubdivision?: string;
			city?: string;
			locality?: string;
		};
		const parts = [j.principalSubdivision, j.city, j.locality].filter(
			(x, i, a): x is string => !!x && a.indexOf(x) === i
		);
		const name = parts.join(' ') || null;
		if (name) store(k, name);
		return name;
	} catch {
		return null;
	}
}

/** quiet: 위치를 묻지 않는다 — 권한이 아직 '허용'이 아니면 지난번 위치로만 (재생 화면: 팝업이 떠도 첫 탭의 전체화면 전환이
 *  그 팝업을 닫아 임시 차단이 걸리므로, 위치 허용은 설정 화면에서 받는다) */
export async function fetchWeather(wx: string, quiet = false): Promise<Weather> {
	let place: Place;
	if (wx !== 'here') place = parseCity(wx) ?? (await cityPlace(wx));
	else if (quiet && (await geoState()) === 'prompt') {
		const last = cached<Place>(`${KEY}.here`);
		if (!last) throw new Error('위치 권한 없음');
		place = last;
	} else place = await herePlace();
	if (wx === 'here' && !place.name) place = { ...place, name: await placeName(place) };
	const q = new URLSearchParams({
		latitude: String(place.lat),
		longitude: String(place.lon),
		current: 'temperature_2m,weather_code,is_day',
		daily: 'temperature_2m_max,temperature_2m_min',
		// 지금 시각(정시)부터 12시간 — 자정을 넘으면 내일 새벽까지
		hourly: 'precipitation_probability',
		forecast_hours: '12',
		forecast_days: '1',
		timezone: 'auto'
	});
	const r = await fetch(`https://api.open-meteo.com/v1/forecast?${q}`);
	if (!r.ok) throw new Error(`날씨 ${r.status}`);
	const j = (await r.json()) as {
		current: { temperature_2m: number; weather_code: number; is_day: number };
		hourly?: { precipitation_probability?: (number | null)[] };
		daily?: {
			temperature_2m_max?: (number | null)[];
			temperature_2m_min?: (number | null)[];
		};
	};
	const w: Weather = {
		temp: j.current.temperature_2m,
		code: j.current.weather_code,
		day: j.current.is_day === 1,
		hi: j.daily?.temperature_2m_max?.[0] ?? null,
		lo: j.daily?.temperature_2m_min?.[0] ?? null,
		rain: maxOf(j.hourly?.precipitation_probability),
		place: place.name,
		at: Date.now()
	};
	store(`${KEY}.last.${wx}`, w);
	return w;
}

/** 재시작 직후 바로 보일 지난 값 (1시간 안의 것만) */
export function lastWeather(wx: string): Weather | null {
	const w = cached<Weather>(`${KEY}.last.${wx}`);
	return w && Date.now() - w.at < 2 * WX_EVERY ? w : null;
}
