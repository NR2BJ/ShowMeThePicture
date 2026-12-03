// 스크린세이버 날씨 (브라우저 전용). Open-Meteo — 키 없이 브라우저에서 바로 부른다.
// 위치는 'here'(기기 위치 권한) 또는 도시 이름(Open-Meteo 지오코딩). 좌표는 소수 둘째 자리(약 1km)로 잘라 보낸다.
export type Weather = {
	temp: number;
	code: number;
	day: boolean;
	hi: number | null;
	lo: number | null;
	/** 오늘 최대 강수 확률(%) */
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
async function geoError(e: GeolocationPositionError): Promise<string> {
	if (e.code === e.PERMISSION_DENIED) {
		let state: PermissionState | null = null;
		try {
			state = (await navigator.permissions.query({ name: 'geolocation' })).state;
		} catch {
			/* Permissions API 없는 브라우저 */
		}
		if (state === 'denied')
			return '이 사이트의 위치 권한이 차단돼 있습니다 — 주소창 왼쪽 아이콘(사이트 설정)에서 위치를 ‘허용’으로 바꾸고 다시 고르세요.';
		if (state === 'granted' || state === 'prompt')
			return '브라우저가 기기 위치를 쓰지 못합니다 — 기기 설정에서 위치(위치 서비스)를 켜고, 브라우저 앱에 위치 권한을 주세요.';
		return '위치 권한이 없습니다 — 브라우저·기기 설정에서 위치를 허용하세요.';
	}
	if (e.code === e.POSITION_UNAVAILABLE)
		return '위치를 찾지 못했습니다 — 기기의 위치 서비스가 꺼져 있는지 확인하세요.';
	return '위치를 잡는 데 너무 오래 걸립니다.';
}

/** 기기 위치. 권한을 거절하거나 늦으면 지난번 위치를 쓴다 */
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

async function cityPlace(name: string): Promise<Place> {
	const k = `${KEY}.city.${name}`;
	const hit = cached<Place>(k);
	if (hit) return hit;
	const r = await fetch(
		`https://geocoding-api.open-meteo.com/v1/search?count=1&language=ko&name=${encodeURIComponent(name)}`
	);
	if (!r.ok) throw new Error(`지오코딩 ${r.status}`);
	const j = (await r.json()) as {
		results?: { latitude: number; longitude: number; name: string }[];
	};
	const g = j.results?.[0];
	if (!g) throw new Error(`'${name}' 을(를) 찾지 못했습니다`);
	const place = { lat: round(g.latitude), lon: round(g.longitude), name: g.name };
	store(k, place);
	return place;
}

export async function fetchWeather(wx: string): Promise<Weather> {
	const place = wx === 'here' ? await herePlace() : await cityPlace(wx);
	const q = new URLSearchParams({
		latitude: String(place.lat),
		longitude: String(place.lon),
		current: 'temperature_2m,weather_code,is_day',
		daily: 'temperature_2m_max,temperature_2m_min,precipitation_probability_max',
		forecast_days: '1',
		timezone: 'auto'
	});
	const r = await fetch(`https://api.open-meteo.com/v1/forecast?${q}`);
	if (!r.ok) throw new Error(`날씨 ${r.status}`);
	const j = (await r.json()) as {
		current: { temperature_2m: number; weather_code: number; is_day: number };
		daily?: {
			temperature_2m_max?: (number | null)[];
			temperature_2m_min?: (number | null)[];
			precipitation_probability_max?: (number | null)[];
		};
	};
	const w: Weather = {
		temp: j.current.temperature_2m,
		code: j.current.weather_code,
		day: j.current.is_day === 1,
		hi: j.daily?.temperature_2m_max?.[0] ?? null,
		lo: j.daily?.temperature_2m_min?.[0] ?? null,
		rain: j.daily?.precipitation_probability_max?.[0] ?? null,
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
