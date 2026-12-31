# app 과 worker 가 공유하는 이미지.
# - perl: exiftool-vendored 가 리눅스에서 시스템 perl 을 쓴다
# - sharp 는 libvips 를 내장 바이너리로 가져온다 (HEVC 로 된 HEIC·JPEG XL 은 못 읽는다)
# - libheif-examples(heif-dec)·libjxl-tools(djxl): HEIC·JXL 을 PNG 로 풀어 sharp 에 넘긴다 (derive.ts)
# - 런타임은 entrypoint 가 PUID/PGID(기본 1000:1000)로 권한을 내려서 실행한다
FROM node:26-trixie-slim

RUN apt-get update \
	&& apt-get install -y --no-install-recommends perl ca-certificates util-linux libheif-examples libjxl-tools \
	&& rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
# Node 25 부터 corepack 이 빠졌다 — package.json 의 packageManager 에 적힌 버전 그대로 npm 으로 깐다.
RUN npm install -g "$(node -p "require('./package.json').packageManager.split('+')[0]")" && npm cache clean --force
# devDependencies 도 설치한다: worker 와 마이그레이션이 tsx 로 소스를 직접 실행한다.
RUN pnpm install --frozen-lockfile --prod=false

COPY . .
RUN pnpm build && chmod +x docker/entrypoint.sh

ENV NODE_ENV=production
EXPOSE 3000
ENTRYPOINT ["/app/docker/entrypoint.sh"]
CMD ["node", "build"]
