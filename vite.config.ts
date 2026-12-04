import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

import aitDevtools from "@apps-in-toss/devtools/unplugin";

// ---- 원스토어 웹게임용 빌드(`npm run build:onestore` = `vite build --mode onestore`)에서만 쓴다 ----
// 토스 빌드(`npm run build`)에는 영향이 없다.
const ONESTORE_SDK = 'https://h5sdk.onestore.net/lib/v1.2.0/onestore-h5-sdk.min.js'

// 원스토어 SDK 부트스트랩: 게임 코드보다 먼저, 문서 최상위에서 불러와 createSDK → initializeAsync 까지 한다.
// 게임이 뜬 뒤 앱이 window.__onestore.start()를 부르면 setLoadingProgress(100) → startGameAsync()를 한다.
const ONESTORE_BOOTSTRAP = `import { createSDK } from "${ONESTORE_SDK}";
const sdk = createSDK();
const ready = sdk.initializeAsync().catch((e) => ({ err: (e && e.reason) || "init_failed" }));
window.__onestore = {
  sdk,
  ready,
  async start() {
    const info = await ready;
    if (info && info.err) return info; // 원스토어 앱 밖(일반 브라우저)이면 게임만 보인다
    sdk.setLoadingProgress(100);
    await sdk.startGameAsync();
    return info;
  },
};
`

// 원스토어가 게임을 iframe으로 불러오도록 허용하는 응답 헤더(Vercel 설정 파일). HTML <meta>로는 효과가 없다.
// 원스토어 도메인은 두 개를 모두 허용해야 하고(등록 검증 도구도 게임을 감싼다), 사전 공지 후 바뀔 수 있다.
const VERCEL_JSON = JSON.stringify(
  {
    headers: [
      {
        source: '/(.*)',
        headers: [
          { key: 'Content-Security-Policy', value: 'frame-ancestors https://*.onestore.co.kr https://*.onestore.net' },
        ],
      },
      {
        source: '/assets/(.*)',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
      },
    ],
  },
  null,
  2,
) + '\n'

function oneStoreWebGame(): Plugin {
  return {
    name: 'onestore-web-game',
    transformIndexHtml() {
      return [{ tag: 'script', attrs: { type: 'module', src: '/onestore-bootstrap.js' }, injectTo: 'head-prepend' }]
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'onestore-bootstrap.js', source: ONESTORE_BOOTSTRAP })
      this.emitFile({ type: 'asset', fileName: 'vercel.json', source: VERCEL_JSON })
    },
  }
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const onestore = mode === 'onestore'
  return {
    plugins: [aitDevtools.vite(), react(), ...(onestore ? [oneStoreWebGame()] : [])],
    build: onestore ? { outDir: 'dist-onestore' } : undefined,
  }
})
