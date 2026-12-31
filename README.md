# ShowMeThePicture

혼자 쓰는 셀프 호스팅 사진 전시장. 원본 폴더를 읽기 전용으로 훑어 보정본 위주로 보여 주고, 버튼 하나로 원본과 바꿔 보며, 한글로 사진을 검색한다.

SvelteKit · PostgreSQL + pgvector · pg-boss · sharp · ExifTool · Immich machine-learning

## 설치

1. Portainer → Stacks → Web editor 에 [compose.yaml](compose.yaml) 을 붙여넣고, [.env.example](.env.example) 의 값을 Environment variables 에 채운다.
2. reverse proxy 에서 https 도메인을 app 의 3000 포트로 넘긴다. 로그인은 https 도메인에서만 된다.
3. app 로그에 찍힌 설정 토큰으로 `/admin/setup` 에서 관리자를 만들고, `/admin/sources` 에서 사진 폴더를 등록한다.

새 버전은 **Pull and redeploy**. 되돌릴 땐 `APP_TAG=sha-xxxxxxx`.
나머지 설정은 전부 관리자 페이지에 있다.

## 개발

Node 26, pnpm, PostgreSQL 17 + pgvector 가 필요하다. HEIC·JXL 까지 보려면 `brew install libheif jpeg-xl`.

```bash
pnpm install
cat > .env <<'ENV'
DATABASE_URL=postgres://smtp:smtp@localhost:5432/smtp
PHOTOS_ROOT=/절대경로/data/test-photos
CACHE_DIR=/절대경로/data/cache
ML_URL=http://127.0.0.1:3003
ENV
pnpm db:migrate
pnpm tsx scripts/make-test-photos.ts   # 테스트 사진
pnpm tsx scripts/fake-ml.ts            # 가짜 검색 서버 (선택)
pnpm dev                               # 화면
pnpm worker                            # 스캔·썸네일
```

검사는 `pnpm check`, `pnpm test`, `pnpm test:schema`. DB 스키마를 바꾸면 `pnpm db:generate`.
