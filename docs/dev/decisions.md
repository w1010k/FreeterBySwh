## 설계 결정 기록

코드가 지금 모양인 이유와 버린 대안을 모았다. 대체된 결정도 지우지 않고 상태로 표시한다.

- 출처 표시: `[upstream]` upstream v2.8.0-beta에 있던 것, `[fork #N]` `docs/CHANGES.md` 섹션 N, `[fork]` 대응 섹션이 없는 포크 결정.
- 이유가 코드 주석, 커밋 메시지, CHANGES 어디에도 없으면 "(기록 없음)"으로 적는다. "버린 대안"은 기록이 있을 때만 적는다.
- 상태: `유효`, `대체됨: Dn`, `일부 대체: Dn`, `폐기`.

### upstream 구조

#### D1. 세 surface와 레이어 구조

- 상태: 유효
- 출처: `[upstream]`
- 예외: 전달만 하는 use case와 포트는 만들지 않는다 (D94, D102). 관리자 화면의 초안 파일은 use case 여러 개를 객체 하나로 돌려준다 (D96)
- 결정: 코드를 `src/main`, `src/renderer`, `src/common` 세 surface로 나누고, 각 surface를 `base`/`application`/`infra`/`data`(+
  renderer `ui`)로 나눈다. use case는 `create<Name>UseCase(deps)` 팩토리이고 조립은 `src/main/index.ts`, `src/renderer/init.ts`에서 한다.
- 이유: (기록 없음)
- 근거: `CLAUDE.md` Architecture 절, `src/renderer/init.ts`, `src/main/index.ts`

#### D2. 컴포넌트 팩토리 주입

- 상태: 유효
- 출처: `[upstream]`
- 결정: UI 컴포넌트를 `create<Name>Component({deps})` 팩토리로 만들고 view-model hook을 주입한다.
- 이유: (upstream 기록 없음) `CLAUDE.md`는 "DI-friendly and testable"이라고 적지만, 이 문장은 포크가 쓴 해석이다.
- 근거: `CLAUDE.md`, `src/renderer/ui/components/widget/widgetViewModel.ts`

#### D3. Zustand vanilla store 래퍼

- 상태: 유효 (포크가 확장)
- 출처: `[upstream, fork #30 #49 변경]`
- 결정: `src/common/data/store.ts`가 Zustand vanilla store를 감싸 `isLoading`, `prepareState`, `mergeState`, 매 `set` 자동 저장을
  붙인다. 영속 상태는 런타임 상태의 subset이다. 포크는 `flush()`(#30), no-op `set`의 저장 생략 (#30), 로드 검증기 (#49)를 더했다.
- 이유: upstream 구조는 (기록 없음). 포크 확장의 이유는 종료 직전 변경 손실 방지 (#30), 손상 데이터가 자동 저장으로 굳는 것 방지 (#49)다.
- 근거: CHANGES #30, #49, `src/common/data/store.ts` `createStore`, `src/common/data/stateStorage.ts` `createStateStorage`

#### D4. preload API의 1회 전달

- 상태: 유효
- 출처: `[upstream]`
- 결정: preload는 `MainApi`를 `window`에 두지 않고 `getMainApiOnce()`로 한 번만 넘긴다. IPC 리스너에는 Electron `Event`를 빼고 인자만 넘긴다.
- 이유: 코드 주석 기록. "renderer의 아무 코드나 접근할 수 있는 global window에 두지 않고, 격리된 의존성으로 만들기 위해 한 번만 반환한다." Event 제거는 "ipcRenderer에
  접근할 수 없게 하기 위한 보안상 이유"다.
- 근거: `src/renderer/preload/index.ts` `getMainApiOnce`

#### D5. IPC 발신자 검증

- 상태: 유효
- 출처: `[upstream]`
- 결정: main의 IPC 래퍼는 채널 접두사 `freeter:`, 발신 프레임 host `freeter-app`, 메인 프레임 여부를 모두 통과한 요청만 처리한다.
- 이유: (기록 없음)
- 근거: `src/main/infra/ipcMain/ipcMainEventValidator.ts` `createIpcMainEventValidator`

#### D6. 위젯 capability 선언

- 상태: 유효
- 출처: `[upstream]`
- 결정: 위젯 타입은 `requiresApi`(필요한 `WidgetApi` 모듈)와 `requiresState`(필요한 공유 상태 slice)를 선언하고, 런타임 `WidgetApi`는 선언된 모듈만으로 만든다.
- 이유: (기록 없음)
- 근거: `src/renderer/base/widgetType.ts`, `src/renderer/base/widgetApi.ts` `createWidgetApiFactory`

#### D7. Memory Saver

- 상태: 유효
- 출처: `[upstream]`
- 결정: 현재 화면이 아닌 워크플로우를 설정 `workflowInactiveAfter`에 따라 비활성화 (언마운트)한다. `-1`은 프로젝트 전환 때, `0`은 프로젝트나 워크플로우 전환 때, 양수 N은 전환 N분
  뒤다. 아직 활성인 워크플로우는 `visibility: hidden`으로 숨긴 채 마운트를 유지한다.
- 이유: 설정 화면 문구 기록. 비활성 워크플로우의 메모리를 풀어 활성 워크플로우에 자원을 더 주고 앱을 빠르게 유지한다.
- 근거: `src/renderer/ui/components/applicationSettings/applicationSettings.tsx` (Memory Saver `moreInfo`),
  `src/renderer/base/memSaver.ts` (옵션 이름), `src/renderer/application/useCases/memSaver/`

#### D8. 앱 번들용 커스텀 프로토콜

- 상태: 유효
- 출처: `[upstream]`
- 결정: renderer 번들을 `freeter-file://freeter-app` 커스텀 프로토콜로 서빙한다. 개발 모드는 `http://localhost:4000`을 프록시한다. 이 프로토콜은 번들 파일만
  서빙한다.
- 이유: (기록 없음)
- 근거: `src/main/infra/protocolHandler/registerAppFileProtocol.ts`, `src/common/infra/network.ts`

#### D9. 버전 래퍼와 마이그레이션

- 상태: 유효
- 출처: `[upstream]`
- 결정: 영속 상태를 버전 래퍼 (`createVersionedObject`)로 저장하고 로드 때 `migrate`로 올린다. 앱 상태 현재 버전은 4다.
- 이유: (기록 없음)
- 근거: `src/common/data/stateStorage.ts`, `src/renderer/base/state/app.ts` `migrateAppState`, `currentAppStateVersion`

### 포크 운영

#### D10. 앱 아이덴티티 분리

- 상태: 유효 (이름은 D86에서 AceDeck으로 바뀜. `appId`와 데이터 폴더는 이 결정 그대로)
- 출처: `[fork #1]`
- 결정: `appId`(`io.freeter.app.swh`), productName (`Freeter-SWH`), `package.json` `name`(`freeter-swh`), 데이터 폴더,
  창·트레이·메뉴·다이얼로그 라벨을 원본과 다르게 한다. 설정 화면의 제품 설명 문구 (`moreInfo`)는 원본 그대로 둔다.
- 이유: 원본 앱과 동시에 설치·실행하고, 원본 설정을 덮어쓰거나 공유하지 않기 위해서다. `appId`가 다르면 단일 인스턴스 잠금도 분리된다. 제품 설명은 오픈소스 프로젝트를 서술하는 산문이라 원본 이름을
  유지한다.
- 근거: CHANGES #1, `electron-builder.config.js`, `package.json`, `src/main/index.ts`

#### D11. 개발 실행과 설치판의 분리

- 상태: 유효
- 출처: `[fork #80]`
- 결정: 저장소에서 띄운 실행 (`app.isPackaged`가 거짓)은 `freeter-swh-dev` 폴더, 별도 세션, 별도 잠금을 쓰고 창 제목에 `(dev)`를 붙인다. 설치판 경로는 바꾸지 않는다 (D86부터는 설치판도 같은 경로를 명시적으로 고정).
- 이유: 개발 중 조작이 실제 데이터에 닿지 않게 하고, 설치판이 떠 있어도 개발판을 띄우기 위해서다.
- 버린 대안: `NODE_ENV` 판별 (`yarn prod:run`은 프로덕션 빌드지만 설치판이 아님). 양쪽 모두 명시 경로로 통일하는 방법은 당시 버렸다가 D86에서 채택했다. 당시 이유는
  "macOS·Linux에서 기존 설치판의 세션·캐시 위치가 바뀜"이었는데, 설치판의 앱 이름은 `package.json` `name` (`freeter-swh`)이었으므로 (electron-builder는 패키지에
  productName을 넣지 않는다) `freeter-swh`로 고정해도 위치가 바뀌지 않는다.
- 근거: CHANGES #80, `src/main/index.ts` `dataDirName`

#### D12. Yarn 1 유지

- 상태: 유효
- 출처: `[fork]`
- 결정: upstream v2.8.0-beta가 npm으로 전환했지만 포크는 Yarn 1 Classic을 유지한다.
- 이유: (기록 없음) `CLAUDE.md`는 규칙 ("do not use npm")만 적는다.
- 근거: `CLAUDE.md`, 커밋 0ebf9ac 메시지

#### D13. 포크 버전 형식

- 상태: 유효
- 출처: `[fork]`
- 결정: 버전은 `<upstream-base>-swh.N`이다. 2.8 병합 뒤 `2.8.0-swh.1`부터 시작했고 현재 `2.8.0-swh.17`이다.
- 이유: (기록 없음)
- 근거: 커밋 0ebf9ac 메시지 ("버전: 2.8.0-swh.1"), git 태그 `v2.8.0-swh.*`, `package.json` `version`

#### D14. Electron 36 → 41 업그레이드

- 상태: 대체됨: D15 (upstream 2.8 병합으로 Electron `^42.1.0`)
- 출처: `[fork #2]`
- 결정: Electron을 36.4.0에서 41.2.1로 올렸다.
- 이유: Webpage 위젯이 Electron 내장 Chromium을 쓰므로 Chromium을 올리려면 Electron 메이저 업이 필요하다. 최신 사이트 호환성과 보안 개선.
- 근거: CHANGES #2, `package.json`

#### D15. upstream 2.8 병합 방식

- 상태: 일부 대체: D87 (Electron 버전)
- 출처: `[fork]`
- 결정: upstream의 의존성 버전 업 (Electron 42, React 19.2, Zustand 5, Jest 30, TypeScript 6 등)과 코드 규약 (SCSS default import)은 받고,
  npm 전환 (`package-lock.json`, npm 스크립트·CI)은 받지 않는다. `react-hooks/set-state-in-effect`, `react-hooks/refs` 규칙은 warn으로
  낮춘다.
- 이유: lint 규칙 완화는 코드 주석 기록. "새로 켜진 두 규칙이 포크 위젯의 의도된 패턴을 잡아서, 병합이 막히지 않도록 경고로 낮춘다. 나중에 재검토한다."
- 후속 (2026-12-13): 두 규칙의 경고를 모두 정리하고 warn 낮춤을 없앴다. 지금은 `reactHooks.configs.flat.recommended`의 기본값인 error다.
  렌더 중에 최신 콜백을 ref에 담는 패턴은 `useEffectEvent`로, effect 안에서 상태를 비우는 패턴은 키와 함께 저장한 상태로 바꿨다.
- 근거: 커밋 0ebf9ac 메시지, `src/renderer/eslint.config.mjs`

#### D87. Electron 42 → 45 업그레이드

- 상태: 유효
- 출처: `[fork #117]`
- 결정: Electron을 42.11.18에서 45.4.1로 올렸다 (Chromium 148 → 156, Node 24.15 → 24.22). 지원 중인 메이저 중 최신을 고르고, 중간 메이저 (43, 44)에는 머무르지 않는다.
- 이유: Electron은 최신 안정 메이저 3개만 지원한다. 42는 2026-10-20에 지원이 끝났다 (releases.electronjs.org/schedule). Webpage 위젯이 내장 Chromium을 쓰므로 보안 패치를 받으려면 메이저 업이 필요하다 (D14와 같은 이유).
- 코드 영향: 43~45의 깨지는 변경 중 이 코드에 닿은 것은 두 개다. `clipboard.writeBookmark` 제거 (44, 모든 OS에서 `writeText(url)`로 대체, 위젯이 쓰지 않는 API)와 `app`의 `login` 이벤트의 `webContents`가 `null`일 수 있게 된 타입 (45 타입 정의. 문서는 utility process 요청을 든다. 실제로 어떤 요청이 이렇게 오는지는 확인하지 않았다. 처리기가 바로 반환해 기본값인 취소를 따른다). 45에서 deprecated된 `console-message`의 위치 인자 (47에서 제거 예정)도 details 객체로 바꿨다.
- 확인한 것: 팝업의 `window.opener` 유지 (45의 `window.open()` 자식 sandbox 변경. 팝업은 원래 `sandbox: true`를 지정한다), 패키지의 node-pty 로드 (45의 ASAR fd 제한), 유휴 메모리.
- 버린 대안: 43이나 44로 한 단계씩 올리기 (43은 2027-01-05에 지원이 끝나 곧 다시 올려야 하고, 깨지는 변경 목록은 같다).
- 근거: CHANGES #117, `package.json`, `src/main/infra/clipboardProvider/clipboardProvider.ts`, `src/main/infra/httpAuth/httpAuth.ts`

#### D16. 기본 글로벌 단축키 변경

- 상태: 유효
- 출처: `[fork #20]`
- 결정: 기본 메인 단축키를 `CmdOrCtrl+Shift+F`에서 `CmdOrCtrl+Shift+Space`로 바꾼다. 저장된 설정이 있는 사용자는 그대로다.
- 이유: 원본과 동시에 실행하면 같은 단축키를 OS가 한쪽에만 등록한다.
- 근거: CHANGES #20, `src/renderer/base/state/ui.ts` `createUiState`

#### D59. macOS 배포 중단

- 상태: 유효
- 출처: `[fork #89]`
- 결정: CD에서 macOS job을 빼고, `electron-builder.config.js`의 `mac`, `dmg` 설정과 `resources/darwin/`을 지운다 (제거됨). 소스의 macOS 분기
  (`process.platform === 'darwin'` 등)는 그대로 둔다.
- 이유: 포크 사용자는 Windows만 쓴다. CD 작업은 직렬이라 macOS job 시간만큼 릴리스가 늦어졌다. 소스 분기는 짧은 조건문이라 지워도 얻는 것이 적고, upstream 병합 때
  충돌만 늘린다.
- 버린 대안: 소스의 macOS 분기까지 제거 (병합 충돌 증가, 다른 조건과 섞인 분기를 지울 때 Windows 동작이 바뀔 위험).
- 근거: CHANGES #89, `.github/workflows/cd.yml`, `electron-builder.config.js`

### Webpage 위젯과 webview

#### D17. 새 창 요청의 현재 webview 열기

- 상태: 대체됨: D18
- 출처: `[fork #3]`
- 결정: `target="_blank"`와 `window.open(url)`은 현재 webview에서 열고, 진짜 팝업만 내부 팝업 창으로 연다.
- 이유: 단일 탭 브라우저처럼 쓰려는 사용자에게 매번 뜨는 팝업 창이 번거로웠다.
- 근거: CHANGES #3

#### D83. 제목 표시줄과 메뉴 바는 앱이 그리고, 메뉴 목록은 OS가 연다

- 상태: 유효
- 출처: `[fork #110]`
- 결정: Windows와 Linux는 OS 제목 표시줄을 숨기고 (`titleBarStyle: 'hidden'`), 앱이 테마 색으로 제목 표시줄과 메뉴 이름을 그린다. 창 버튼은 OS가
  그리고 (`titleBarOverlay`), 메뉴 목록은 main이 기존 앱 메뉴의 하위 메뉴를 `popup`으로 연다. macOS는 그대로 둔다.
- 이유: 사용자가 테마를 바꾸면 메뉴 바와 창 제목 표시줄도 같이 바뀌기를 원했다 (2026-11-14). 웹 페이지는 앱 테마를 따르면 안 되고, 테마 고유색을 원했다.
- 버린 대안: `nativeTheme.themeSource`를 테마 종류로 바꾸기 (Webpage 위젯의 `prefers-color-scheme`까지 바뀐다, 색도 OS 기본 밝음/어두움뿐),
  webview마다 OS 모드를 강제로 보여 주기 (`webContents.debugger`, 강제 중에는 OS 모드를 읽을 수 없다), 메뉴 목록까지 HTML로 다시 만들기 (키보드,
  하위 메뉴, 체크 표시, 접근성을 다시 만들어야 한다).
- 밝게/어둡게 단축키 (`CmdOrCtrl+Shift+L`)는 webview 포커스에서 가로채지 않는다: 웹 페이지 (Google Docs 왼쪽 정렬 등)가 먼저 받고, 처리하지 않은 키만 메뉴로 간다.
- 한계: 열린 메뉴 목록은 OS 모양이다. 메뉴가 열린 동안 옆 메뉴로 마우스나 ←/→로 옮겨 가지 않는다. 창 끌기와 스냅은 개발 앱에서 화면이 잠겨 확인하지 못했다.
- 근거: `src/renderer/ui/components/titleBar/titleBar.tsx`, `src/main/infra/appMenuProvider/appMenuProvider.ts`, CHANGES #110

#### D82. 새 테마는 팔레트에서 만들고, System은 Light와 Dark만 쓴다

- 상태: 유효
- 출처: `[fork #110]`
- 결정: 새 테마 8개는 14색 팔레트를 `createTheme`이 테마 키 전체로 펼친다. Light, Dark는 기존 파일을 그대로 둔다. System 설정은 OS 모드에 따라 Light나
  Dark를 쓴다. 전환 단축키는 짝이 있으면 짝으로, 없으면 Light나 Dark로 가고, 다시 누르면 원래 설정으로 돌아온다.
- 이유: 사용자가 다른 Markdown 편집기의 테마 기능 (테마 목록, 시스템 설정, Ctrl+Shift+L 전환)을 Freeter에도 원했다 (2026-11-14). 테마마다
  129개 키를 손으로 쓰면 1,500줄이 넘고 키가 늘 때마다 10곳을 고쳐야 한다.
- 버린 대안: 테마마다 전체 파일 (위 이유), Light·Dark도 팔레트로 다시 만들기 (손으로 맞춘 값과 #103의 대비 조정이 바뀐다), System이 고를 밝은/어두운
  테마를 사용자가 정하기 (요청 범위 밖, 필요해지면 설정 2개 추가), Terminal에 테마별 팔레트 (ANSI 색 대비를 테마마다 다시 맞춰야 한다).
- 한계: 원본 색 일부는 대비 기준을 넘도록 조정했다 (CHANGES #110). 전환 기억은 메모리에만 있어 재시작하면 사라진다. 다른 경로로 테마가 바뀌면
  기억을 지운다. 기억 없이 짝과 Light/Dark만 오가는 방식도 검토했지만, 원래 테마로 돌아오는 동작을 지키려고 택하지 않았다.
- 근거: `src/renderer/base/uiTheme.ts`, `src/renderer/ui/components/app/uiTheme/themes/named.ts`, `src/renderer/application/useCases/uiTheme/toggleUiTheme.ts`, CHANGES #110

#### D81. 열지 않은 새 창은 알리고, 앱 링크는 사용자 클릭으로만 연다

- 상태: 유효
- 출처: `[fork #109]`
- 결정: 빈 주소 (`''`, `about:blank`) 새 창은 앱 안 팝업으로 연다. 열지 않은 새 창 요청은 위젯 위 알림 바로 알린다. 회의·채팅 앱 링크 (`zoommtg:`, `zoomus:`, `msteams:`, `slack:`, `webex:`, `tel:`)와 한도에 걸린 웹 팝업은 알림 바의 버튼을 누를 때만 연다.
- 이유: 사용자가 Webpage 위젯에서 "팝업 차단을 해제할 알림이 안 뜬다"고 보고했다 (2026-11-13). 재현하니 빈 창 요청이 조용히 버려져 페이지가 `null`을 받았다. D58이 막은 앱 링크도 알림 없이 사라져, Zoom의 "Launch Meeting" 같은 버튼이 고장처럼 보였다.
- 버린 대안: 사이트별 "항상 허용" 설정 (재현된 원인은 위 두 경우였고, 필요해지면 추가), 모든 앱 프로토콜에 버튼 (프로그램 실행·로컬 파일 열기로 이어지는 스킴이 있다), 브라우저로 보낸 새 탭도 알리기 (정상 동작이라 소음).
- 안전장치: 버튼은 알림이 뜬 뒤 0.5초가 지나야 눌린다 (페이지가 알림을 커서 아래 띄워 두 번째 클릭을 받는 것 방지). 알림이 떠 있는 동안과 닫은 뒤 3초 동안 새 요청은 무시한다. 같은 frame 이동으로 여는 앱 링크 (세션 `openExternal` 권한)도 같은 경로로 알린다.
- 한계: 빈 창으로 여는 "새 탭" 링크 (`window.open().location = url`)도 앱 안 팝업이 된다. 열린 창을 계속 쓰는 흐름 (로그인, 결제)과 구분할 방법이 없어, 버려지는 것보다 열리는 쪽을 택했다.
- 근거: `src/main/infra/browserWindow/windowOpenPolicy.ts`, `src/renderer/widgets/webpage/windowBlockedEvents.ts`, CHANGES #109

#### D18. 새 탭과 팝업의 열기 위치 분리

- 상태: 유효
- 출처: `[fork #13]`
- 결정: `setWindowOpenHandler`에서 새 탭 성격의 요청은 기본 브라우저로 보내고, 팝업 성격 (`disposition === 'new-window'` 또는 features에 `popup`)은 내부
  `BrowserWindow`로 연다.
- 이유: 새 탭 링크는 "위젯 밖에서 보고 싶다"는 신호다. OAuth 팝업은 `window.opener.postMessage`로 결과를 돌려주고, opener 참조는 같은 Electron 프로세스 안에서만
  유효하다.
- 버린 대안: 모든 요청을 외부로 보내기 (초기 구현, OAuth가 깨져 되돌림). webview에 preload를 주입해 `<a>` 클릭 가로채기 (Chromium이 같은 프레임 이동과 새 창 요청을 이미
  분리하므로 과함).
- 보완: D97 (위젯 설정으로 임시 탭에 열기), D58 (외부로 보내는 URL의 스킴 제한), D60 (내부 팝업 제한과 앱 창의 새 창 거부), D81 (빈 창, 열지 않은 요청 알림)
- 근거: CHANGES #13, `src/main/infra/browserWindow/browserWindow.ts`

#### D60. 내부 팝업 제한과 앱 창의 새 창 거부

- 상태: 유효
- 출처: `[fork #90]`
- 결정: 내부 팝업이 여는 창도 D18 판정을 거친다 (`attachWindowOpenHandler`). 게스트 하나 아래의 내부 팝업은 동시에 5개까지다. 팝업 제목은 페이지 origin으로 고정하고
  페이지 이동 때 갱신한다. 팝업 webPreferences (`sandbox`, `contextIsolation`, `nodeIntegration: false`, `webviewTag: false`)를 명시한다. 앱 창은 모든
  `window.open`을 거부한다.
- 이유: 팝업에는 주소 표시줄이 없고 앱 아이콘이 붙는다. 페이지가 제목을 바꾸면 가짜 로그인 화면을 앱 대화상자처럼 보이게 할 수 있다. 팝업 안의 `window.open`은 D18
  판정 밖에서 관리되지 않는 창을 더 열었다. 앱 창의 새 창은 preload를 상속할 수 있다 (추정).
- 버린 대안: 팝업에 주소 표시줄 추가 (UI 작업이 크다). 사용자 제스처 검사 (Electron이 판정 정보를 주지 않는다).
- 근거: CHANGES #90, `src/main/infra/browserWindow/browserWindow.ts` `attachWindowOpenHandler`, `popupTitle`, `maxPopupsPerGuest`

#### D58. 게스트 URL 외부 열기의 스킴 허용 목록

- 상태: 유효
- 출처: `[fork #88]`
- 결정: Webpage 위젯의 게스트 페이지에서 온 URL은 스킴이 `http:`, `https:`, `mailto:`일 때만 OS로 넘긴다. 검사 함수는 `isAllowedExternalUrl`이다. 적용 위치는 앱 코드의
  4곳 (새 탭 분기, `Ctrl+T` 분기, `openCurrentInBrowser`, `openLinkInBrowser`)과, 같은 프레임 이동을 받는 세션 권한 처리기 (`registerPermissionHandler`의
  `openExternal` 판정)다. 허용되지 않은 스킴은 무시한다. 새 탭 분기에서 막힌 요청은 위젯 알림 바로 알린다 (D81).
- 이유: `sanitizeUrl`은 스킴을 거르지 않아서 `file:` URL과 앱 프로토콜 URL이 OS에 닿는 코드 경로가 있었다. 같은 프레임 이동은 세션 권한 요청으로 처리되는데, Electron은
  처리기가 없으면 모든 권한 요청을 자동 승인한다. `mailto:`는 메일 앱만 열고 코드를 실행하지 않으며, 막으면 지금 되는 메일 링크가 사라진다.
- 버린 대안: `sanitizeUrl`이나 main `openExternalUrlUseCase`에서 제한 (Link Opener의 앱 딥링크처럼 사용자가 등록한 주소까지 막힘). `http`, `https`만 허용 (메일 링크
  회귀). 막는 대신 확인 대화상자 표시 (코드가 늘고 경로마다 정책이 달라짐).
- 근거: CHANGES #88, `src/common/helpers/isAllowedExternalUrl.ts`, `src/main/infra/permissions/permissionHandler.ts`, `Ctrl+T` 분기는
  `src/main/infra/browserWindow/guestKeyPolicy.ts`

#### D19. 마우스 사이드 버튼의 대상

- 상태: 유효
- 출처: `[fork #4]`
- 결정: 앞/뒤 버튼은 커서 아래 webview에 적용한다. 이벤트는 `app-command`와 Windows `WM_XBUTTONUP` 훅 두 경로로 받는다.
- 이유: 커서 위치가 사용자의 현재 의도를 가장 잘 반영한다. 일부 Windows 드라이버는 `WM_APPCOMMAND`로 번역하지 않는다.
- 버린 대안: 키보드 포커스 기준 (위젯을 옮긴 뒤에도 포커스가 이전 webview에 남아 엉뚱한 위젯이 뒤로 감).
- 근거: CHANGES #4

#### D20. User Agent 재작성

- 상태: 유효
- 출처: `[fork #7]`
- 결정: `app.userAgentFallback`을 현재 Chromium 메이저로 만든 순수 Chrome UA로 바꾸고, Google 도메인에는 원본 Electron UA를 유지한다.
- 이유: 앱 이름 토큰이 남은 UA를 일부 사이트가 "알 수 없는 브라우저"로 분류해 영구 세션을 주지 않았다. Google은 이미 잘 되고 있어 회귀를 막으려고 예외를 유지했다.
- 근거: CHANGES #7, `src/main/index.ts`, `src/main/infra/browserWindow/browserWindow.ts` `reUrlsRequiringOriginalUA`

#### D21. webview 단축키의 처리 위치

- 상태: 유효
- 출처: `[fork #6 #24 #25 #27 #29 #123]`
- 결정: 위젯 단축키는 main의 게스트 webContents `before-input-event`에서 가로챈다. `WebContents` API로 끝나는 동작 (`Ctrl+T`, `Alt+←/→`, `F5`,
  `Ctrl+R`)은 main에서 바로 처리한다. DOM API나 renderer 쪽 설정이 필요한 동작 (줌, `Alt+Home`, `Ctrl+F`, 워크플로우 전환)은 IPC → `window` CustomEvent → 위젯
  경로로 보낸다.
- 이유: 게스트에 포커스가 있으면 페이지가 쓴 키는 메뉴 accelerator에 닿지 않는다. 줌은 `webviewEl.setZoomFactor`가 필요하고, 시작 URL은 renderer 위젯 설정에 있다.
- 근거: CHANGES #6, #24, #25, #27, #29, `src/main/infra/browserWindow/guestKeyPolicy.ts` (키 판정), `src/main/infra/browserWindow/browserWindow.ts`

#### D22. 게스트 → 호스트 신호에 console-message 마커

- 상태: 유효
- 출처: `[fork #24 #36 #71]`
- 결정: 게스트 안에서 잡아야 하는 입력 (`Ctrl+휠`)과 HTTP 인증 창의 결과는 magic prefix `console.log`로 보내고 호스트의 `console-message`에서
  받는다.
- 이유: `before-input-event`는 휠을 지원하지 않는다. preload 번들 없이 게스트에서 호스트로 신호를 보내는 가장 가벼운 방법이다.
- 버린 대안: webview 전용 preload 번들 + `ipcRenderer.sendToHost`(빌드·설정 배선 비용이 큼, 필요해지면 후속 과제).
- 근거: CHANGES #24, #36, #71, `src/renderer/widgets/webpage/guestPage.ts`

#### D23. 단축키 키 선택

- 상태: 유효
- 출처: `[fork #25 #27 #29]`
- 결정: 외부 브라우저로 열기 `Ctrl/Cmd+T`, 뒤로/앞으로 `Alt+←/→`, 시작 페이지 `Alt+Home`, 새로고침 `F5`/`Ctrl/Cmd+R`(`Shift` 제외).
- 이유: `Ctrl+T`는 브라우저 "새 탭" 니모닉이고, 생산성 앱들이 비워 두는 키라 가로채도 비용이 없다. `Alt+←/→`, `Alt+Home`은 브라우저 관용이다. `Ctrl+Shift+R`은 하드 리로드
  여지로 남긴다.
- 버린 대안: `Ctrl+B`(Notion·Slack·Docs의 굵게와 충돌). `Ctrl+Home`(페이지 맨 위 스크롤과 충돌). `Home` 단독 (입력 커서 이동·스크롤과 충돌).
- 근거: CHANGES #25, #27, #29

#### D93. 앱 탐색 단축키와 키 우선순위

- 상태: 유효
- 출처: `[fork #123]`
- 결정: 워크플로우 바로 가기는 `Ctrl/Cmd+1`~`9`, 프로젝트 전환은 `Ctrl/Cmd+Shift+]`와 `[`다. 둘 다 메뉴 accelerator로만 두고 webview에서 가로채지 않는다. Terminal에서는 `Ctrl+Tab`과
  (macOS 제외) `Ctrl+1`~`9`를 앱이 갖는다. 워크플로우 전환은 macOS에서도 `Ctrl+Tab`이다.
- 이유: 웹 앱이 스스로 `Ctrl+숫자`를 쓸 수 있으므로 페이지가 먼저 받게 한다 (#110의 `Ctrl+Shift+L`과 같은 원칙). 페이지가 쓰지 않은 키는 메뉴까지 온다. Terminal은 `Ctrl+3`~`8`을 제어 문자로
  바꾸지만 거의 쓰이지 않는다고 보고 (추정) 모든 숫자가 똑같이 동작하는 쪽을 골랐다. macOS의 `Cmd+Tab`은 OS가 먼저 가져간다.
- 버린 대안: 프로젝트 전환에 `Ctrl+PageUp/PageDown` (노트북 자판과 Mac에서 누르기 어려움). 단축키 전체를 사용자가 바꾸는 설정, 전역 단축키 직접 입력 (요구가 확인되지 않음).
- 근거: `src/renderer/application/useCases/appMenu/initAppMenu.ts`, `src/renderer/widgets/terminal/widget.tsx`

#### D24. 새로고침과 줌

- 상태: 유효
- 출처: `[fork #24 #29]`
- 결정: 액션바 Reload 버튼은 줌을 100%로 되돌린 뒤 새로고침한다. 키보드 새로고침, 컨텍스트 메뉴 Reload, 자동 리로드는 줌을 유지한다.
- 이유: 버튼은 "다 원래대로 시작" 기대에 맞추고 (특정 페이지에 임시로 줌하는 용도가 많음), 키보드는 일상 사용 중 줌이 갑자기 리셋되는 것이 더 거슬린다는 판단이다.
- 근거: CHANGES #24, #29

#### D25. 액션바 툴팁의 단축키 표기

- 상태: 유효 (이전 컨벤션을 대체)
- 출처: `[fork #28]`
- 결정: 단축키가 실제로 바인딩된 액션바 버튼의 `title`에 키 조합을 붙인다. 수정자는 OS를 따른다. #27까지는 라벨에 키를 노출하지 않는 것이 컨벤션이었다.
- 이유: 단축키를 계속 추가했지만 사용자가 존재를 알기 어려웠다. 액션바를 단축키 치트시트로 쓰게 한다.
- 근거: CHANGES #28, `src/renderer/widgets/webpage/actionBar.ts` `withKeys`

#### D26. 기존 Webpage 위젯의 탭 확장

- 상태: 유효
- 출처: `[fork #67 #69]`
- 결정: 새 위젯을 만들지 않고 Webpage 위젯에 탭을 더한다. 탭들은 세션을 공유하고, 위젯 단위 표면 (액션바, 컨텍스트 메뉴, 헤더 타이틀, `exposeApi`)은 활성 탭이 소유한다. 중복 URL
  탭에만 파티션 접미사를 붙인다. 탭 이름은 구조화 설정 (`tabs: {url, name}[]`, `urlName`)으로 저장한다.
- 이유: 기존 위젯이 설정 그대로 동작한다. 같은 URL을 두 번 등록한 것은 따로 보겠다는 뜻으로 보고 세션을 나눈다 (대가: 로그인을 따로 해야 함).
- 버린 대안: `URL | 이름` 파이프 문법 (URL에 리터럴 `|`가 있으면 잘림, 지금은 1회성 레거시 변환에만 남음).
- 근거: CHANGES #67, #69, `src/renderer/widgets/webpage/settings.tsx`, `src/renderer/widgets/webpage/widget.tsx`

#### D97. 고정 탭과 임시 탭

- 상태: 유효
- 출처: `[fork #125]`
- 결정: 설정에 있는 탭은 고정 탭이다. 설정에서만 지우고, 편집 모드에서만 옮긴다. 그 밖의 탭은 임시 탭이고, 설정이나 편집 모드 없이 열고 닫는다. 새 탭 링크를 임시 탭으로 여는 것은 위젯마다 켜며 기본은 꺼짐이다.
- 이유: 사용자가 정한 구분이다 (2026-12-30). 원본의 작은 팝업은 불편했고, 기본 브라우저로 나가면 앱을 벗어난다. 고정 탭은 실수로 지워지지 않아야 하고, 잠깐 볼 페이지는 가볍게 열고 닫아야 한다.
- 버린 대안: 주소창 (사용자가 원하지 않음), 임시 탭을 설정이나 디스크에 저장하기 (고정 탭과 구분이 흐려진다), 새 탭 링크를 기본으로 임시 탭에 열기 (기존 위젯의 동작이 바뀐다).
- 보완: 탭 오른쪽 클릭 메뉴 (#126)에도 고정 탭 삭제는 넣지 않는다. 이름 바꾸기와 제목 방식은 되돌릴 수 있으므로 설정에 들어가지 않고 바꾼다.
- 보완 (#129): +는 보던 페이지가 아니라 빈 탭을 연다. 사용자의 말이다 ("그냥 빈 페이지면 좋겠어. 새 탭 열때 시작 페이지를 지정할 수 있는 설정도 있으면 좋겠고.", 2026-12-30). 시작 페이지는 위젯마다가 아니라 앱 설정에 하나만 둔다 (`AppConfig.newTabUrl`). +는 탭이 하나뿐인 위젯에도 있다. 이때는 머리글 오른쪽 끝에 고정한다. 제목 바로 뒤에 두면 제목이 길 때 마우스를 올리는 순간 액션 바에 밀려 자리가 바뀐다. AI 패널은 함께 열지 않는다.
- 보완 (#129): 빈 탭에서 Ctrl+V로 복사한 주소를 연다. 사용자의 말이다 ("응 Ctrl+V로 주소 열리게 해줘", 2026-12-31). 주소창과 빈 탭의 안내 글은 두지 않고 ("주소창 넣고 싶고 그런건 절대아니야") + 툴팁에만 적는다. 주소가 분명하지 않으면 검색하거나 알리지 않고 아무 일도 하지 않는다. 클립보드를 읽는 IPC는 만들지 않는다. 브라우저의 `paste` 이벤트가 누른 순간의 내용만 준다.
- 근거: CHANGES #125, #126, #129, `src/renderer/widgets/webpage/tempTabs.ts`

#### D98. 안 읽음 합계는 앱과 로그인마다 한 번, 멘션은 색으로

- 상태: 유효
- 출처: `[fork #127]`
- 결정: 페이지 제목에서 읽은 안 읽음을 세션 파티션, origin, Gmail 계정이 같은 것끼리 한 번만 센다 (큰 수). 멘션이나 DM이 있으면 숫자를 그대로 두고 배지를 빨간색으로 한다. 페이지마다 줄어든 값은 2초 뒤에 알린다. 탭 메뉴에서 끌 수 있고 기본은 켜짐이다. 끄면 그 위젯에서 같은 사이트와 로그인인 탭이 함께 꺼진다. 트레이 아이콘에는 점만 그리고 숫자는 툴팁에 둔다.
- 이유: 사용자는 Notion 탭 4개를 한 로그인으로 쓴다. 그대로 더하면 네 배가 된다. 숫자만 보이면 멘션을 놓치고, `!`만 보이면 양을 모른다. 거의 늘 `(9+)`인 사이트가 있어 (30일 기록) 끌 수 있어야 한다.
- 버린 대안: 탭의 수를 그대로 더하기, 사이트별 연동 (로그인과 API가 필요하다), 끄는 설정 화면 (사용자는 그 자리에서 끝내는 것을 좋아한다), main에서 숫자 그리기 (canvas가 없다), 트레이 아이콘에 숫자 그리기 (16~24px에서 두 자리부터 읽기 어렵다. 읽힐 만큼 키우면 앱 아이콘이 가려진다).
- 범위: 트레이의 안 읽음 표시는 Windows에만 둔다. macOS는 창을 닫아도 Dock 아이콘에 숫자가 남고 메뉴 막대 아이콘은 단색이 관례다. Linux는 데스크톱마다 트레이의 크기와 툴팁 지원이 달라서, 확인하지 않고 바꾸지 않는다.
- 한계: 한 origin에 받은함이 여럿인 앱 (같은 주소의 다른 워크스페이스 등)은 큰 수 하나만 센다. 다른 위젯에 있는 같은 사이트는 그 위젯에서 따로 끈다. 떠 있는 위젯만 센다. Memory Saver가 내린 워크플로우와 이번 실행에서 열지 않은 프로젝트는 빠진다.
- 근거: CHANGES #127, `src/renderer/base/unread.ts`, `src/renderer/widgets/webpage/unread.ts`

#### D99. 카메라, 마이크, 위치는 사이트별로 묻는다

- 상태: 유효
- 출처: `[fork #128]`
- 결정: 웹 페이지의 권한을 허용, 묻기, 거부로 나눈다 (`permissionPolicy.ts`). 묻는 것은 카메라, 마이크, 위치, 클립보드 읽기다. 위젯 위의 바에서 답하고, 답은 요청한 origin과 위쪽 페이지 origin의 짝으로 기억한다. 표에 없는 이름은 거부한다.
- 이유: 임시 탭 (D97)으로 모르는 링크도 앱 안에서 열린다. 전에는 어떤 페이지든 묻지 않고 카메라를 켤 수 있었다. 짝으로 기억하는 까닭은, 허용한 사이트를 다른 페이지가 iframe으로 넣어 권한을 빌려 쓰지 못하게 하기 위해서다.
- 분류 기준: 사용자의 주변이나 비밀을 드러내면 묻는다. 알림, 전체 화면, 클립보드 쓰기처럼 자주 쓰고 해가 적으면 전처럼 허용한다. 화면 캡처, USB·HID·시리얼처럼 앱에 고르는 화면이 없어 원래 정상 사용이 안 되던 것은 거부한다.
  화면 캡처 (`display-capture`)는 `getDisplayMedia`로는 안 됐지만, `chromeMediaSource` 제약을 쓰는 `getUserMedia` 요청은 승인하고 있었다.
- 숨은 탭: 답을 기다리는 탭에 `?` 배지를 붙인다. 페이지가 계속 기다리는데 탭을 열기 전에는 알 수 없기 때문이다. 안 읽음 (D98)과 뜻이 달라 합계에 넣지 않고, 빨간색도 쓰지 않는다.
- 버린 대안: OS 대화상자로 모두 묻기 (작업을 막는다. 위젯을 덮는 앱 안 팝업에서만 쓴다), 알림도 묻기 (탭이 많은 위젯이 한꺼번에 묻는다), 권한 설정 화면 (결정은 오른쪽 클릭 메뉴에서 바꾼다), 임시 세션의 결정 저장 (흔적을 남긴다), 로컬 네트워크 접근도 묻기 (사내 도구와 데스크톱 앱 연동이 묻기로 바뀐다. 필요해지면 옮긴다).
- 한계: 결정을 차단으로 바꿔도 이미 켜진 카메라는 페이지를 새로고침해야 꺼진다. 제거된 iframe의 질문은 다음 요청, 이동, 답이 올 때까지 남는다 (알리는 이벤트가 없다). 그때 답해도 저장하지 않는다.
- 근거: CHANGES #128, `src/main/application/sitePermissions/sitePermissions.ts`, `src/main/infra/permissions/permissionPolicy.ts`

#### D100. Webpage의 AI는 ego lite의 방식을 옮기고, 사용자의 Claude Code를 쓴다

- 상태: 유효
- 출처: `[fork #129]`
- 결정: AI가 JavaScript 조각을 써서 페이지를 조작한다. 조각이 쓰는 함수는 ego lite의 ego-browser SDK (MIT)를 `vendor/ego-browser`에 거의 그대로 넣은 것이다. ego lite가 고친 Chromium으로 하는 일은 `webContents.debugger`와 우리 코드로 대신한다. AI는 이 PC의 Claude Code를 수정 없이 실행한다. AI는 사용자가 메시지를 보낼 때 보고 있는 탭에서, 페이지를 다시 읽지 않고 일한다. 대화는 위젯마다 하나로 페이지 옆 패널에 둔다. Codex는 `AiAgentProvider`를 하나 더 만들어 붙인다.
- 이유: 사용자가 정한 기준이다 (2026-12-30: ego lite를 기준으로, 로컬 AI를 쓰고, 다른 위젯은 필요 없고, 패널은 나란히). SDK를 그대로 두면 ego lite의 개선을 이어 받을 수 있다. 처음에는 AI가 자기 임시 탭을 열었다. 써 본 사용자가 바꾸라고 했다 (2026-12-30: "ㅇㅇ 현재 탭에서 하게 바꿔줘. 어차피 이제 그냥 버튼하나로 빈 새탭 만들수있잖아. 그렇게 하고 ai 대화 해도되지뭐"). 쓰던 글과 로그인이 그대로 있는 자리에서 시키는 것이 자연스럽고, 따로 시키고 싶으면 +로 빈 탭을 연다. "새 탭에서 하기" 설정은 두지 않는다.
- 사용자가 끼어들 때: ego lite처럼 사용자가 이어받으면 AI가 멈춘다. 일하는 탭은 덮개로 잠그고 **Stop and take over**로 푼다. 둘이 한 페이지를 함께 만지면 무엇이 누구의 것인지 가릴 수 없다.
- 새 탭: 링크가 새 탭을 열 때, 두 페이지를 함께 봐야 할 때, 쓰던 글이 있어 떠날 수 없을 때만 연다. ego lite는 작업마다 자기 탭을 연다.
- ego lite와 다르게 한 점: 아래는 엔진을 고칠 수 없거나 사용자의 요구 (D101) 때문이다.
  - 조각은 Node 프로세스가 아니라 네트워크 없는 샌드박스에서 돈다. `page.evaluate()`는 읽기만 되고, `page.fetch()`는 같은 사이트의 GET만 된다. `cdp()`, 파일 올리기, 클립보드는 없다.
  - 위젯마다 작업 공간이 하나다. 공간을 여러 개 만들거나 넘겨주는 함수는 없다.
  - snapshot은 엔진 기능 대신 접근성 트리로 만든다. 마우스는 `sendInputEvent`로 보내고 포커스를 되돌린다.
- 버린 대안: Chromium 고치기 (Electron을 직접 빌드하고 유지해야 한다), 클릭 하나마다 도구를 부르는 방식 (왕복이 많아 느리다), Anthropic API 키를 받는 방식 (키를 저장해야 한다), AI가 자기 임시 탭에서만 일하기 (처음에 만들었다가 사용자가 바꾸었다).
- 한계: AI가 일하는 동안 Service Worker를 거치지 않고 `WebTransport`를 새로 열 수 없으므로 다르게 도는 사이트가 있을 수 있다. 대화는 메모리에만 있어 앱을 끄면 사라진다. Memory Saver가 위젯을 내리면 일하던 탭도 닫힌다.
- 근거: CHANGES #129, `vendor/ego-browser/README.md`, `src/main/infra/webpageAi/`

#### D101. 되돌릴 수 없는 일은 문지기가 무조건 묻는다

- 상태: 유효
- 출처: `[fork #129]`
- 결정: 보내기, 삭제, 결제, 게시와 뜻을 모르는 일은 하기 전에 확인 카드로 묻는다. 끄는 설정과 "다시 묻지 않기"가 없다. 판정은 AI의 말이 아니라 페이지의 실제 요소와 실제로 나가는 내용으로 한다. 카드의 값도 거기서 읽는다. 거절하면 그 지시에서는 더 하지 않는다.
- 이유: 사용자의 요구다 ("되돌릴 수 없는건 무조건 확인 받아야지", 2026-12-30). AI는 페이지의 글에 속을 수 있으므로 AI가 스스로 묻게 하는 것으로는 부족하다.
- 카드에 보이는 것: 무엇에 대한 일인지 알고 답할 수 있어야 한다. 그래서 누르는 것 주변의 글을 페이지에서 그대로 읽어 보인다. AI의 설명은 쓰지 않는다. 정확도를 쟀을 때 AI는 90번 모두 맞는 줄을 골랐지만, 카드 46장 가운데 16장은 사용자가 확인할 수 없었다 (2026-12-31).
- 묻는 동안 바뀌면: 버튼, 칸, 그 줄의 글이 하나라도 다르면 다시 묻는다. 시세처럼 끝없이 바뀌는 줄에서는 세 번 묻고 그만둔다. 작은 변화를 봐주면 다른 주문을 승인하는 구멍이 생긴다.
- 문서의 Enter: 묻지 않고 누르되, 새 줄이 생긴 것을 확인할 때까지 나가는 것을 붙잡는다. 확인하지 못하면 묻는다. 채팅과 댓글, 여러 줄 입력칸 (`textarea`)은 전처럼 누르기 전에 묻는다.
- 놓기: 끌어 놓은 뒤에 나가는 것은 모두 묻는다. 무엇을 하는 자리인지 이름으로 알 수 없다.
- 두 번 보는 까닭: 버튼 이름만 보면 이름을 속인 버튼을 놓치고, 나가는 것만 보면 이미 보낸 것처럼 화면이 바뀐다. 그래서 누르기 전에 이름과 자리를 보고, 누른 뒤에 나가는 것을 붙잡는다.
- 소켓: 소켓이 있는 사이트 (Slack, Notion 등)를 모두 묻게 하지 않는다. 메시지의 이름과 내용을 읽고, 평소에 스스로 보내는 것은 배워서 보낸다.
- 고르는 칸: 목록, 날짜, 색, 슬라이더는 고르는 순간 저장하는 페이지가 많다. 글자 입력처럼 두지 않고 나가는 것을 묻는다. 글자를 치는 동안의 임시 저장은 묻지 않는다.
- 이미 돌던 페이지: AI가 사용자의 탭에서 일하므로 (D100) 문지기가 나중에 붙는다. 열려 있던 소켓, worker, 공유 worker, iframe, 미리 쥐고 있던 원래 함수까지 잡는다. 원래 함수를 부르면 세워 두고 물을 수 없어서 (탭이 언다) 그 연결을 끊고 패널에 알린다. 잡을 수 없는 연결이 열려 있으면 뜻을 모르는 버튼을 누르기 전에 묻는다.
- 거절한 뒤: 새로고침하지 않는다. 사용자의 글이 사라지기 때문이다. AI가 스스로 되돌리지도 않는다. 되돌리기도 서버로 나가고, 사용자가 고친 것까지 되돌릴 수 있다. 패널이 알리고 사용자가 고른다.
- 사용자의 것: 사용자가 누른 뒤에 나가는 것은 묻지 않는다. AI의 것인지 가릴 수 없으면 사용자의 것으로 본다. 마지막 동작이나 AI가 연 페이지가 10초 안에 더 보낼 수 있으면 그동안만 문지기가 남고, 사용자가 그 탭을 만지면 바로 뗀다.
- 버린 대안: 사이트별 허용 목록 (되돌릴 수 없는 일까지 열린다), 한 번 허용하면 계속 허용 (사용자의 요구와 어긋난다), AI에게 위험한지 묻기 (속을 수 있다).
- 한계: 읽음 표시와 화면 상태 저장은 묻지 않는다. 글자를 치는 동안 페이지가 스스로 저장하는 것도 묻지 않는다. 서버가 GET 하나로 일을 하는데 주소에 그런 말이 없으면 알 수 없다. POST도 이름이 읽는다고만 말하면 (`getCancel`, `syncRecordValues`) 읽기로 본다. "listRefund", "syncPush", "findCancel", "loadSave"처럼 목록이나 명사로도 읽히는 이름이 일을 하면 묻지 않고 나간다. 주소는 읽는다고 하고 내용의 칸 이름만 지운다고 말하는 것 (`/getList.do`에 "deleteIds=1,2")도 묻지 않는다. 주소에 말이 있으면 이동, 새 창, iframe, 그림, 스크립트까지 모두 묻는다. `/pay`나 `/transfer`처럼 이름뿐인 페이지는 여는 것만으로 일을 하지 않는다고 보고, 무엇에 하는지 (`?id=3`, `/orders/3/pay`)가 있을 때만 묻는다. `update.do?no=3`은 고치는 화면을 여는 주소로 흔히 쓰여서 묻지 않는다. 설명서와 파일, 로그인에서 돌아오는 주소도 묻지 않는다. 이해하지 못한 것을 묻기 때문에 필요 없는 질문도 나온다. 주변의 글은 페이지가 쓴 것이라 틀릴 수 있고, 줄을 알아볼 수 없는 화면에서는 줄이 바뀐 것을 알 수 없다.
- 남은 길: 아래는 묻지 못하고 나갈 수 있다. 이름이 되돌릴 수 없는 일인 버튼은 어느 경우에도 누르기 전에 묻는다.
  - AI가 오기 전에 열린 `WebTransport`와 `WebSocketStream`. 이런 연결이 있으면 뜻을 모르는 버튼도 먼저 묻는다. 이동이나 글자 입력으로 나가는 것은 잡지 못한다.
  - 같은 사이트의 다른 탭이 자기 소켓으로 대신 보내는 것. `BroadcastChannel`로 시키면 그때 묻지만, `localStorage`로 시키면 HTTP 요청만 본다.
  - 먼저 저장하고 나중에 보내는 앱 (Notion 등). 거절한 내용을 나중에 다시 보낼 수 있다. 패널이 알린다.
  - AI가 연 페이지가 스스로 보내는 요청과 POST 폼 가운데, 이름이 되돌릴 수 없는 일이라고 분명히 말하지 않는 것 (`saysIrreversible`). 소켓 메시지도 묻지 않는다. 쓰기를 모두 물으면 공개 사이트 88곳 가운데 65곳이 열릴 때 묻게 된다. 분명한 것만 물으면 한 곳도 묻지 않는다 (2027-01-02에 잰 값, 로그인하지 않은 첫 화면).
  - 동작하고 10초가 지나서, 또는 사용자가 그 탭 (공유 worker는 그 사이트의 아무 탭)을 만진 뒤에 나가는 것.
- 근거: CHANGES #129, `src/main/infra/webpageAi/gate.ts`, `src/main/application/webpageAi/`

#### D27. 자동 리로드의 포커스 정지

- 상태: 유효
- 출처: `[fork #53]`
- 결정: webview에 포커스가 있는 동안 자동 리로드를 멈추고 초기화하며, 포커스가 빠지는 순간부터 간격을 다시 센다.
- 이유: 폼 입력 중 강제 새로고침으로 입력이 날아갔다. 게스트를 클릭하면 호스트 `<webview>` 요소가 `focus`/`blur`를 받으므로 이 신호를 쓴다.
- 근거: CHANGES #53, `src/renderer/widgets/webpage/widget.tsx`

#### D28. 다운로드 폴더 전역 설정

- 상태: 유효
- 출처: `[fork #41]`
- 결정: webview 다운로드는 대화상자 없이 지정 폴더 (기본 OS Downloads)에 저장하고, 폴더는 앱 전역 설정 (`AppConfig.downloadDir`)이다.
- 이유: 다운로드는 파티션 (세션) 단위로 일어나고 여러 위젯이 세션을 공유할 수 있어, 위젯별 폴더는 충돌과 복잡도가 크다.
- 근거: CHANGES #41, `src/main/infra/downloads/downloadManager.ts`

#### D29. HTTP 인증 프롬프트

- 상태: 유효
- 출처: `[fork #71]`
- 결정: `app.on('login')`에서 부모 창 모달로 작은 로그인 창을 띄운다. 창은 preload 없이 data URL로 만들고 결과는 `console-message` 마커로 회수한다.
- 이유: 핸들러가 없으면 Electron이 인증 요청을 취소해, 사내 툴·NAS 관리 페이지 등이 입력 기회 없이 401로 끝났다.
- 변경 (2026-10-05, #90): 창은 페이지 이동 요청 (`details.isRequestForNavigation`)이나 proxy 인증일 때만 연다. webContents마다 한 번에 하나만 연다. 나머지
  요청은 `preventDefault()` 없이 두어 Electron 기본 동작 (취소)을 따른다. 하위 리소스 (이미지, fetch)의 401을 반복하는 페이지가 모달 창을 끝없이 띄울 수
  있었기 때문이다. iframe 이동은 navigation으로 볼 가능성이 높다 (추정). 그 경우에는 한 번에 하나 규칙만 창이 쌓이는 것을 막는다.
- 버린 대안: host별 취소 횟수 상한 (상태가 늘고, 이동 요청만 받으면 반복이 생기지 않음).
- 근거: CHANGES #71, #90, `src/main/infra/httpAuth/httpAuth.ts` `createLoginHandler`

#### D30. 콘텐츠 기반 아이콘과 캐시 정책

- 상태: 유효
- 출처: `[fork #21]`
- 결정: Link Opener는 대상 origin에서 favicon을 직접 받고 (`/favicon.ico` → HTML `<link>` 폴백), File Opener는 OS 파일 아이콘을 쓴다. main이 세션
  동안 성공·실패를 모두 `Map`에 기억하고, 사용자가 버튼을 누를 때만 `bypassCache`로 재시도한다.
- 이유: 같은 대상의 네트워크 호출을 한 번으로 줄이고, 재시도 비용은 사용자 의도가 있는 순간에만 낸다.
- 버린 대안: Google s2 같은 서드파티 favicon 서비스 (모든 URL을 외부에 보내는 프라이버시 리스크). 디스크 영속화·LRU·negative TTL (단순함 우선). "N분마다 자동 재시도"(클릭
  시점 재시도가 더 예측 가능).
- 근거: CHANGES #21, `src/main/infra/iconProvider/iconProvider.ts`

### 저장과 동기화

#### D94. 데이터 저장소 IPC는 통로 하나, 전달만 하는 use case는 두지 않음

- 상태: 유효 (D1의 예외)
- 출처: `[fork #124]`
- 결정: 앱, 위젯별, 공유 키, 사용 통계 저장소가 채널 5개와 controller 하나를 함께 쓴다. 저장소는 인자 `DataStorageRef`로 고른다. controller는 use case 없이 저장소를 바로 부른다.
- 이유: 저장소마다 채널, use case, controller, renderer adapter가 따로 있었다. use case 19개는 인자를 그대로 넘기기만 해서, 지워도 복잡성이 다른 곳에 나타나지 않는다. renderer의 앱 저장소는 main에 없는 채널
  3개를 부르는 메서드를 갖고 있었다. 새 저장소나 동작을 더할 때 고칠 곳도 줄어든다.
- 범위: 판단이나 조합이 있는 use case는 D1대로 둔다. 이미 있는 다른 전달용 use case (dialog, clipboard 등)는 바꿀 일이 있을 때 본다.
- 버린 대안: 쓰이지 않는 조각만 삭제 (저장소마다 네 벌인 구조가 남는다). 앱 저장소에도 삭제와 비우기를 허용 (부르는 곳이 없고 한 번의 오류로 모든 상태를 잃는다).
- 근거: `src/main/controllers/dataStorage.ts`, `src/renderer/infra/dataStorage/dataStorage.ts`

#### D102. use case와 포트는 필요할 때만 만든다

- 상태: 유효 (D1의 예외)
- 출처: `[fork]`
- 결정: use case와 포트는 판단이나 조합이 있거나, 실제 것으로는 시험할 수 없을 때 (OS, 네트워크, 시간) 만든다. 전달만 하는 것은 만들지 않는다. main에서 `electron`은 `src/main/infra`와
  `src/main/index.ts`만 부른다 (ESLint가 본다).
- 이유: 코드를 읽고 고치는 쪽이 AI 세션이다. 전달만 하는 층은 읽을 파일만 늘린다. electron을 한쪽에 모으면 나머지는 Electron 없이 단위 시험이 돈다.
- 버린 대안: 층을 걷어내는 재작성 (직접 호출과 4단계 호출의 시간이 같았고, 전달만 하는 use case는 222줄뿐이다. 그 코드를 고칠 때 함께 정리한다). 층의 방향 검사 (어긴 파일이 셋 있지만 그
  때문에 잃은 것을 찾지 못했다).
- 근거: `src/main/eslint.config.mjs`

#### D103. 사실은 고칠 때 여는 곳 한곳에만 적는다

- 상태: 유효
- 출처: `[fork]`
- 결정: 선언 하나의 제약은 그 docstring에, 여러 파일에 걸친 흐름과 외부 사실과 함정은 `docs/dev/`에, 까닭과 버린 대안은 이 문서에 적는다. 코드가 말하는 것은 적지 않는다. 모든 모듈과 함수를 하나씩 설명하던 문서 (기능
  지도)는 사실을 옮긴 뒤 지웠다. 문서가 부르는 경로, 이름, 결정 번호는 `yarn check:docs`가 CI에서도 확인한다.
- 이유: 읽는 쪽은 AI 세션이다. 파일을 열면 그 자리에서 제약이 보여야 한다. 지도는 코드와 떨어져 있어 고칠 때 열지 않았고, 이름의 목록은 검사했지만 설명이 맞는지는 아무도 보지 않아 코드와 어긋난 곳이 있었다.
- 버린 대안: 지도를 남기고 줄이기 (같은 사실이 두 곳에 남는다), 코드에서 지도를 만들어 내기 (이름의 목록은 검색으로 얻는다).
- 근거: `CLAUDE.md` "Docs: one place for each fact", `scripts/check-docs.js`

#### D95. 위젯이 저장하는 값의 규칙은 storedValue 하나에

- 상태: 유효
- 출처: `[fork #124]`
- 결정: 늦은 읽기 버리기, 읽기 실패 뒤 쓰기 막기, 미리보기에서 쓰지 않기, 지연 저장과 flush를 `src/renderer/widgets/storedValue.ts`가 맡는다. Timer, Web Query, Webpage 활성 탭은 `useStoredValue`를, Note는
  `createStoredValue`를 쓴다. To-Do는 쓰지 않는다 (D34).
- 이유: 같은 규칙이 위젯마다 있어서, 한 위젯에서 고친 버그가 다른 위젯에 남았다 (미리보기 저장은 Timer에서만 막혀 있었다).
- 버린 대안: 미리보기의 `dataStorage`를 위젯 API에서 통째로 읽기 전용으로 만들기 (To-Do 미리보기의 편집은 공유 store를 바꾸므로, 저장까지 막으면 화면에만 남고 사라진다). 미리보기 전체를 `inert`로 만들기 (Webpage
  미리보기의 로그인이나 Commander의 시험 실행처럼 지금 되는 일이 막힌다).
- 근거: CHANGES #124, `src/renderer/widgets/storedValue.ts`

#### D96. Project Manager와 App Manager는 목록과 초안을 함께 쓴다

- 상태: 유효
- 출처: `[fork #124]`
- 결정: 두 관리 화면의 초안 상태는 같은 모양 (`ListDraftState`: `items`, `ids`, `deleteIds`, `currentId`)이고, 초안 편집은 `createListDraftUseCases`, 화면은 `ListManager`가 맡는다. 저장과 설정 편집기만 따로 둔다.
  한 파일에 use case가 여러 개인 것은 D1의 관례와 다르지만, 모두 초안 하나를 고치는 짧은 동작이라 함께 읽는 편이 쉽다.
- 이유: 이름만 다른 코드가 두 벌이었고, 검색 중에 편집 중인 항목을 보이게 한 수정이 한쪽에만 들어갔다.
- 근거: CHANGES #124, `src/renderer/application/useCases/listDraft/createListDraftUseCases.ts`, `src/renderer/ui/components/listManager/`

#### D84. 저장소 경로의 id는 폴더 이름 하나여야 한다

- 상태: 유효
- 출처: `[fork]`
- 결정: main은 renderer가 보낸 `widgetId`, `widgetType`, `sharedKeyId`로 저장소 폴더를 만들 때, 각 id가 폴더 이름 하나인지 검사한다. 빈 id, `.`,
  `..`, 구분자가 든 이름 (`basename(name) !== name`)이면 throw하고 요청은 reject된다.
- 이유: 경로 조각이 검사 없이 `join()`에 들어가 `..`가 데이터 폴더 밖을 가리킬 수 있었다. D5가 발신자를 앱 메인 프레임으로 제한하므로 renderer가 오염된
  경우에만 가능하다 (추정). 빈 id는 `widgets/`나 `shared/<widgetType>/` 폴더 자신을 가리켜, 그 저장소의 `clear()`가 다른 위젯의 데이터까지 지울 수
  있었다. 2026-11-14 아키텍처 리뷰에서 발견했다.
- 버린 대안: id 문자 허용 목록 `[A-Za-z0-9_-]` (옛 데이터나 복원한 데이터의 예상 밖 id를 거부할 위험). 결과 경로의 폴더 포함 검사만 하기 (첫 구현.
  `note/../to-do-list`가 다른 위젯 타입의 저장소에 닿고, `x/y`가 위젯 `x` 아래에 중첩 폴더를 만들었다). 검사 없이 D5에 의존.
- 근거: `src/main/infra/dataStorage/dataStoragePaths.ts`

#### D31. Note 공유 데이터 키

- 상태: 유효
- 출처: `[fork #8]`
- 결정: Note는 사용자가 만든 공유 키를 선택할 때만 `shared/<widgetType>/<keyId>/` 저장소를 쓴다. 키를 지우면 그 키를 쓰던 위젯의 자체 저장소도 비운다.
- 이유: 키 삭제 시 이전 로컬 데이터가 되살아나지 않게 한다 ("키를 지우면 노트도 사라진다"는 사용자 의도).
- 버린 대안: "위젯 내용이 비어 있어야 공유 허용"(설정 화면에서 위젯 데이터 사전 읽기가 까다로워 `moreInfo` 경고로 대체).
- 근거: CHANGES #8, `src/renderer/application/useCases/sharedDataKey/deleteSharedDataKey.ts`

#### D32. To-Do 프로젝트 단위 자동 동기화

- 상태: 유효
- 출처: `[fork #9]`
- 결정: To-Do는 설정 없이 같은 프로젝트 (셸프는 `app`)의 모든 위젯이 하나의 저장소를 공유한다. 라우팅은 `locateWidgetData`가 정하고, `getWidgetApi`의 `dataStorage`가 호출마다 그 결과를 따른다.
- 이유: Note의 세밀한 제어와 To-Do의 단순함을 각각 살리도록 독립 설계했다. 공유 인프라는 재사용한다.
- 한계: 2026-04-18(#9) 전에 위젯마다 저장한 To-Do 목록(`widgets/<위젯 id>/todo`)은 옮기지 않아 화면에 나오지 않는다. 파일은 지우지 않고 남는다. 사용자가 2027-01-01에 고치지 않기로 정했다. 지금 쓰는 데이터에는 해당하는 위젯이 없고, 옮기려면 한 프로젝트의 여러 목록을 합치는 방법을 새로 정해야 하기 때문이다.
- 근거: CHANGES #9, `src/renderer/base/widgetDataLocation.ts`, `src/renderer/application/useCases/widget/getWidgetApi.ts`

#### D33. IPC broadcast 기반 라이브 동기화

- 상태: 일부 대체: D34 (Note는 계속 사용, To-Do는 D34로 이동)
- 출처: `[fork #8 #10]`
- 결정: 공유 저장소 쓰기 뒤 main이 앱 창에 알리고 (2026-10-05 이전에는 모든 창), renderer가 `window` CustomEvent로 재발행하며, 위젯은 `useSharedDataChangedEffect`로
  구독한다.
- 이유: memSaver로 위젯이 계속 마운트되어 있어 remount에 기대어 다시 읽을 수 없다. 두 위젯의 같은 구독 코드를 hook 하나로 모았다.
- 근거: CHANGES #8, #10, `src/renderer/widgets/sharedDataSync.ts`, 재발행은 `src/renderer/infra/widgetEventRelay/widgetEventRelay.ts`

#### D34. To-Do의 in-memory store

- 상태: 유효
- 출처: `[fork #26]`
- 결정: To-Do의 라이브 동기화를 renderer 안 모듈 스코프 store (`useSyncExternalStore`)로 바꾸고, 디스크 저장만 IPC를 쓴다. 디바운스 saver는 스코프마다 하나다.
- 이유: IPC 체인의 7~8단계 중 어디서든 끊기면 조용히 동기화가 멈췄다. 스코프가 한정적이라 `Map`이 잘 맞고, 한 메커니즘이 깨져도 Note에 영향이 없게 격리한다. 단일 메인 창이라
  cross-window 범위 축소는 영향이 거의 없다.
- 근거: CHANGES #26, `src/renderer/widgets/to-do-list/todoStore.ts`

#### D35. 종료할 때 저장을 기다린다

- 상태: 유효
- 출처: `[fork #30]`
- 결정: 창 unload (`beforeunload`)와 앱 종료 (`will-quit`)에서 대기 중인 저장을 바로 보내고, main이 진행 중인 파일 작업이 끝날 때까지 종료를 미룬다. 3초가 지나면 끝나지 않아도 끈다. 앱을 끄는 모든 길이 `stopBeforeQuit`을 지난다. 창이 닫힐 때는 앞 글을 아직 쓰는 중이어도 최신 글을 바로 보낸다 (`flushForUnload`). 파일 저장소가 같은 파일의 쓰기를 온 순서대로 처리하므로 최신 글이 남는다.
- 변경 (2027-01-02): 전에는 보내기만 하고 기다리지 않았다. 그래서 바꾸고 1초 안에 끄면 저장되지 않았다.
- 이유: 사용자의 데이터를 잃는 일이다. renderer의 마지막 저장 요청은 `will-quit` 전에 main에 닿으므로 main에서만 기다리면 된다 (Electron 45에서 잰 값: 저장 50개, 하나는 3MB, 12번 모두 닿음). 저장은 보통 0.1초 안에 끝난다.
- 버린 대안: `before-quit` `preventDefault` + IPC 왕복 + 저장 완료 ack (없어도 모두 닿는다). 끝없이 기다리기 (디스크가 고장 나면 앱을 끌 수 없다).
- 한계: Windows가 종료하거나 로그오프할 때 (`session-end`)는 기다리는 사이에 프로세스가 끝날 수 있다. 쓰지 못한 저장은 다시 시도하지 않고 끈다. 읽고 나서 쓰는 telemetry는 renderer가 먼저 사라져 마지막 15초쯤을 잃는다. 기다리는 사이 (길어야 3초) 앱을 다시 켜면 새 창이 뜨지 않는다. 옛 프로세스가 단일 인스턴스 잠금을 아직 쥐고 있다.
- 근거: CHANGES #30, `src/main/infra/appQuit/appQuit.ts`, `src/main/infra/dataStorage/fileDataStorage.ts` `storagesSettled`, `src/renderer/init.ts`

#### D36. 영속 상태 검증기 주입

- 상태: 유효
- 출처: `[fork #49]`
- 결정: `createStateStorage`에 선택적 검증기를 주입하고, 검증 실패나 마이그레이션 예외면 `null`을 돌려 기본값으로 시작한다. 검증기는 마이그레이션 후 형태만 본다.
- 이유: `createStateStorage`는 제네릭이라 형태를 모른다. 구조는 정상이지만 내용이 깨진 데이터가 통과하던 빈틈을 메운다.
- 근거: CHANGES #49, `src/common/data/stateStorage.ts`, `src/renderer/base/state/app.ts` `isPersistentAppState`,
  `src/main/base/state/window.ts` `isPersistentWindowState`

#### D37. 앱 설정 필드 추가의 무마이그레이션

- 상태: 유효
- 출처: `[fork #41 #42 #45]`
- 결정: `AppConfig` 최상위에 필드를 더할 때 (`downloadDir`, 배경 설정, `workflowBarPos` 등) 마이그레이션을 쓰지 않는다.
- 이유: 병합 때 기본값이 빈 자리를 채운다 (`mergeAppStateWithPersistentAppState`의 `appConfig` 1단계 병합).
- 근거: CHANGES #41, #42, `src/renderer/base/state/app.ts`

#### D86. 제품 이름은 AceDeck, 보이는 이름만 바꾸고 식별자와 데이터는 그대로

- 상태: 유효 (CLI, MCP 서버, `FREETER_AI_*`, pipe에 관한 부분은 D92에서 없어짐)
- 출처: `[fork #112]`
- 결정: 제품 이름을 Freeter-SWH에서 AceDeck으로 바꾼다. 바꾸는 것은 화면 문구, productName, `package.json` `name`, 설치 파일과 실행 파일 이름, CLI 명령
  (`acedeck`), MCP 서버 이름 (`serverInfo.name`), 사용 기록 내보내기의 `manifest.app`과 파일 이름, 문서다. 그대로 두는 것은 `appId` (`io.freeter.app.swh`), 데이터 폴더 (`freeter-swh`, `freeter-data`), CSS 변수 `--freeter-*`, IPC
  접두어 `freeter:`, 프로토콜 `freeter-file://freeter-app`, 환경 변수 `FREETER_AI_*`, pipe 이름, 백업 표식 파일 이름, 아이콘 파일과 폴더의 이름 (그림은 새 아이콘으로 바꿨다), 저장소 이름, 버전 형식이다.
  옛 경로는 함께 둔다: `freeter` 명령은 `acedeck`을 부르는 래퍼로 남기고, 복원은 옛 표식 (`Freeter-SWH backup`, `Acedeck backup`)의 백업도 받는다.
  표기는 `AceDeck`이다 (2.8.0-swh.33의 `Acedeck`에서 바꿈, 이름의 두 부분이 보이게). 명령과 패키지처럼 소문자로 쓰는 곳은 `acedeck`이다.
- 이유: 포크가 원본에서 멀어져 독립 제품이 됐다 (변경 기록 111건). 이름의 뜻은 ace (일당백으로 일하는 사람) + deck (모든 것이 준비된 조종석, 여러 일을 쥔 카드 한 벌)이다.
  `userData`는 Electron이 앱 이름에서 만들므로 이름만 바꾸면 빈 폴더에서 시작한다. 그래서 `userDataDirName`으로 옛 폴더를 고정한다. MSI 업그레이드 코드는 `appId`에서
  나오므로 (`app-builder-lib` `MsiTarget.js`) `appId`를 유지해야 새 설치 파일이 기존 설치본을 교체한다. 내부 식별자는 사용자에게 보이지 않고 바꿔도 동작 이득이 없다.
- 버린 대안: 내부 식별자까지 전부 변경 (300곳 이상, 회귀 위험). 데이터 폴더를 `acedeck`으로 이동 (세션 파일 잠금, 이동 실패, 이전 버전으로 되돌릴 때의 처리가 필요).
  새 폴더에서 빈 상태로 시작 (로그인 세션이 끊김). 저장소 이름을 함께 변경 (새 이름의 첫 릴리스를 확인한 뒤 별도 작업).
- 받아들인 것: MCP 서버 이름과 `manifest.app`은 옛 값과 병행하지 않는다 (저장소 안에 읽는 코드가 없다). 절대 경로로 등록한 MCP 설정은 설치 폴더가 바뀌어 사용자가
  고쳐야 한다 (`freeter` 별칭은 PATH로 찾을 때만 효과가 있다). Analytics의 앱별 통계에서 이 앱은 변경일 전후로 `Freeter-SWH`와 `AceDeck` 두 항목이 되고, 2.8.0-swh.33 기간은 `Acedeck` 항목이 된다 (OS 프로세스
  이름을 대소문자 그대로 기록한다). Linux는 쿠키 암호화 키의 키링 항목 이름이 앱 이름을 따르므로 Webpage 로그인 세션이 끊길 수 있다 (추정, 확인하지 못함. Windows는 키가 `userData`
  안에 있어 영향이 없다).
- 남은 것: GPL-3.0과 원저작자 (Alex Kaul) 저작권 표기는 유지한다. 미국에 ACEDECK 상표 출원 (9류, 심사 중, 2025-09 출원)이 있다. 상업 배포 전에 확인한다.
- 근거: `src/main/base/userDataDir.ts`, `src/main/index.ts`, `electron-builder.config.js`,
  `src/main/infra/appDataBackup/appDataBackup.ts`, CHANGES #112

### 레이아웃과 화면

#### D38. 격자 32×16과 무마이그레이션

- 상태: 대체됨 (격자 칸 수와 `minSize`는 D91, #121에서 16×8로 되돌림. 가로 클램프, 세로 무제한, 여백 4px은 유효)
- 출처: `[fork #34]`
- 결정: 격자를 16×8에서 32×16으로 바꾸고 위젯 `minSize`를 2배로 맞춘다. 저장 좌표는 변환하지 않는다. 가로만 격자 안으로 클램프하고 세로는 무제한으로 둔다. 여백은 6px에서 4px로 줄인다.
- 이유: 반 칸 단위의 정밀한 배치. 세로는 worktable 세로 스크롤과 collision-stacking에 의존한다.
- 버린 대안: 기존 좌표에 2를 곱하는 무손실 마이그레이션 (사용자 요청으로 적용하지 않음, 기존 레이아웃은 수동 재조정 전제).
- 근거: CHANGES #34, `src/renderer/base/widgetLayout.ts`

#### D91. 격자를 원본 16×8로 되돌림

- 상태: 유효
- 출처: `[fork #121]`
- 결정: 격자를 16×8로 되돌린다. upstream 위젯의 `minSize`는 upstream 값으로, 포크 위젯은 32×16 때 값의 절반 (홀수는 올림)으로 둔다. Note만 1×1이다 (2026-12-23에 2×2로 돌렸다가, 써 본 사용자가 2027-01-02에 Link Opener와 같게 줄이라고 했다). 저장 좌표는 앱 상태 버전 4에서 절반으로 변환하고 원문을 `app-old-v3`에 보관한다. 여백은 4px을 유지한다.
- 이유: 사용자가 원본 격자가 더 맞다고 판단했다. 실제 배치 41개 중 36개가 이미 짝수 좌표였다.
- 버린 대안: 변환 없이 상수만 바꾸기 (모든 위젯이 2배로 커지고 18개가 오른쪽 끝을 벗어남).
- 근거: CHANGES #121, `src/renderer/base/widgetLayout.ts` `halveLayoutUnits`, `src/renderer/base/state/app.ts` `migrateAppState`

#### D39. 워크플로우 배경 커스텀

- 상태: 유효
- 출처: `[fork #42]`
- 결정: 배경색·이미지·투명도는 앱 전역 설정이고, worktable 안 위젯 뒤의 전용 레이어에 적용한다. 로컬 이미지는 main이 data URL로 넘긴다.
- 이유: 워크플로우별 배경의 실익이 적고 설정만 흩어진다. worktable 루트에 `opacity`를 주면 위젯까지 흐려진다.
- 버린 대안: `file://` 직접 표시 (커스텀 프로토콜 오리진의 CSP에 막힘). 앱 커스텀 프로토콜 서빙 (번들 파일만 서빙).
- 근거: CHANGES #42, `src/main/application/useCases/fs/getImageDataUrl.ts`

#### D40. 워크플로우 바 위치와 단일 트리

- 상태: 유효
- 출처: `[fork #45]`
- 결정: 바 위치 (위/아래/좌/우)와 상관없이 `[바, 리사이저, 본문]`을 같은 순서로 하나의 `.body-layout`에 두고 CSS `flex-direction`만 바꾼다. 사이드 바 너비는 편집 모드에서만
  드래그로 바꾸고, store가 단일 진실 소스다.
- 이유: 위치를 바꿀 때 Worktable이 다시 만들어지면 webview 위젯이 모두 새로고침된다. 일반 모드 드래그 금지는 실수 방지다.
- 버린 대안: 위/아래는 Fragment, 좌/우는 가로 행으로 따로 렌더 (위치 변경 시 Worktable 재생성).
- 근거: CHANGES #45, `src/renderer/ui/components/app/app.tsx`

#### D41. 셸프 팝업 크기의 위젯별 저장

- 상태: 유효
- 출처: `[fork #48]`
- 결정: 셸프 항목에 팝업 크기 (`w`, `h` px)를 저장하고, worktable에서 끌어올 때 그 시점의 픽셀 크기로 시작하며, 편집 모드에서만 드래그로 바꾼다.
- 이유: 모든 위젯이 300×150으로 고정돼 키워 둔 위젯도 작게 보였다. 편집 모드 한정은 워크플로우 바 리사이저 (D40)와 일관성을 맞춘 것이다.
- 근거: CHANGES #48, `src/renderer/application/useCases/shelf/setShelfItemSize.ts`

#### D42. 새 위젯 기본 이름 공란

- 상태: 유효
- 출처: `[fork #16]`
- 결정: 새 위젯을 만드는 네 경로에서 이름을 빈 문자열로 둔다. 붙여넣기는 기존 이름 기반 중복 방지 이름을 유지한다.
- 이유: 사용자는 대부분 자동 이름을 곧바로 바꾸거나 비운다. 헤더는 이름이 비면 타입 이름이나 동적 타이틀을 보여준다.
- 근거: CHANGES #16

#### D85. 상단 바 병합은 위쪽 워크플로우 바에만, 셸프를 옮겨 그린다

- 상태: 유효
- 출처: `[fork #111]`
- 결정: `appConfig.mergeTopBar`가 켜져 있고 상단 바가 보이고 워크플로우 바가 Top일 때만 병합한다 (`isTopBarMerged`). 병합 상태에서는 `TopBar`를 렌더하지 않고
  `WorkflowSwitcher`가 같은 `Shelf` 컴포넌트를 탭 목록 뒤 (기본) 또는 앞 (`mergedTopBarSide: 'left'`, 이때 탭은 바 오른쪽 끝)에 그린다. 프로젝트 전환기와 편집 토글의 `TopBar` 위치는 저장 값을 바꾸지 않고 view model에서
  `TabBarRight`처럼 취급한다. 셸프가 왼쪽이면 프로젝트 전환기만 `TabBarLeft`처럼 취급하고, 편집 토글은 오른쪽에 남는다. 병합 여부나 좌우가 바뀔 때 (`mergeTopBar`, `mergedTopBarSide`, `ui.topBar`, `workflowBarPos`의 변경) 셸프가 다시 만들어지는 것은 받아들인다.
  좌우는 `mergeTopBar`와 별도의 필드로 둔다.
- 이유: 셸프는 팝업이 아래로 열리는 가로 목록이다. Bottom 바에서는 팝업이 위로 열려야 하고, Left/Right 바는 세로 목록이라 셸프의 배치와 맞지 않는다. 위치 설정의
  저장 값을 그대로 두면 병합을 껐을 때 원래 배치로 돌아간다. 셸프 재생성은 설정을 바꿀 때만 일어나고, `.body-layout`은 그대로라 worktable 위젯은 영향이 없다.
- 버린 대안: Bottom, Left, Right 바에도 병합 (팝업 방향과 세로 배치를 새로 만들어야 한다). 셸프를 한 부모에 두고 CSS로만 위치를 옮기기 (상단 바와 워크플로우 바는
  `app.tsx`에서 다른 컨테이너에 있어 한 줄로 합칠 수 없다). 자동 병합 (설정 없이 Top이면 항상 병합: 두 줄을 쓰던 사용자의 화면이 바뀐다). `mergeTopBar`를
  `'off' | 'right' | 'left'`로 바꾸기 (저장된 boolean의 변환이 필요하다). 셸프를 왼쪽에 둘 때 탭을 셸프 바로 뒤에서 시작하기 (처음 구현했으나 사용자가 탭을 바 오른쪽 끝에 붙이는 배치를 골랐다).
- 근거: `src/renderer/base/state/ui.ts` `isTopBarMerged`, `src/renderer/ui/components/workflowSwitcher/workflowSwitcherViewModel.ts`,
  `src/renderer/ui/components/app/appViewModel.ts`

### 위젯

#### D43. File Explorer 트리 구현

- 상태: 대체됨: D90 (위젯 제거)
- 출처: `[fork #31 #32]`
- 결정: `@pierre/trees`(beta)로 트리를 그리고, 폴더는 펼칠 때만 읽으며 (lazy), 루트 (즐겨찾기)는 `preparePresortedFileTreeInput`으로 등록 순서를 유지한다. 폴더
  더블클릭은 열지 않고 펼침만 한다. 숨김 판정은 이름의 `.` 접두사뿐이다.
- 이유: 거대 트리에서도 가볍게. 더블클릭은 결국 클릭 두 번이라 폴더 열기와 펼침이 충돌한다.
- 버린 대안: 커스텀 comparator로 루트만 무정렬 (자식의 natural 정렬을 재구현해야 해 회귀 위험). Windows 숨김 속성 읽기 (네이티브 바인딩 의존성 추가).
- 근거: CHANGES #31, #32 (`src/renderer/widgets/file-explorer/widget.tsx`, #120에서 제거됨)

#### D44. System Monitor의 main IPC

- 상태: 유효
- 출처: `[fork #60]`
- 결정: CPU·RAM은 main의 `node:os`로 읽고 새 위젯 capability `systemStats`로 넘긴다. CPU%는 직전 샘플과의 누적 cpu times 차이다.
  디스크·가동 시간·Freeter 사용량도 같은 capability에 더한다. 배터리만 renderer의 `navigator.getBattery()`로 읽는다 (Chromium이 renderer에 제공하고 이벤트로 갱신된다) [fork #98].
- 디스크 범위: 시스템 드라이브 하나만 읽는다. 모든 드라이브 문자를 `statfs`로 순회하면 연결이 끊긴 네트워크 드라이브에서 호출이 멈출 수 있다 (추론, 미실측) [fork #98].
- 이유: renderer (샌드박스)에서는 시스템 메트릭을 읽을 수 없다.
- 근거: CHANGES #60 #98, `src/main/infra/systemStatsProvider/`

#### D45. 타이머 계열 실행 상태 영속화

- 상태: 일부 대체: D63 (Pomodoro·Stopwatch 제거, Timer는 유지)
- 출처: `[fork #73]`
- 결정: Timer·Stopwatch·Pomodoro는 실행 상태를 위젯 dataStorage (`state` 키)에 절대 타임스탬프로 저장한다. 앱이 꺼진 사이 만료된 페이즈는 재생하지 않고 대기 상태로
  복원한다.
- 이유: remount와 재시작에서 타이머가 리셋됐다. 놓친 전환 재생은 한계로 남긴다 (`ponytail:` 주석).
- 근거: CHANGES #73, `src/renderer/widgets/timer/widget.tsx`

#### D46. Calculator의 reducer 구현

- 상태: 유효
- 출처: `[fork #57]`
- 결정: `eval` 없이 순수 상태머신 (reducer)으로 계산한다.
- 이유: 안전성과 테스트 용이성.
- 근거: CHANGES #57, `src/renderer/widgets/calculator/calc.ts`

#### D47. Web Query 다중 엔트리와 로드 시 정규화

- 상태: 유효
- 출처: `[fork #47]`
- 결정: 설정을 `{mode, entries[]}`로 바꾸고, 옛 단일 형태는 `createSettingsState`가 로드 때 `entries`로 감싼다. 별도 마이그레이션 코드와 버전 업은 없다.
- 이유: 기존 위젯과 데이터 손실 없이 무중단 전환.
- 근거: CHANGES #47, `src/renderer/widgets/web-query/settings.tsx` `createSettingsState`

#### D88. Web Query 내장 엔진 placeholder는 별도 필드

- 상태: 유효
- 출처: `[fork #118]`
- 결정: 내장 엔진 항목의 사용자 placeholder는 새 필드 `QueryEntry.placeholder`에 둔다. 비면 `enginePlaceholder`의 자동 문구를 쓴다. Custom Engine과 Webpages 모드는
  계속 `descr`를 쓰고 `placeholder`는 빈 값이다. 내장 엔진에서 Custom이나 Webpages 모드로 바꾸면 `placeholder`를 `descr`로 옮긴다. 검색창의 `aria-label`은 사용자
  placeholder 옆에 엔진 이름을 붙인다.
- 이유: 저장된 내장 엔진 항목에 오래된 `descr`가 남아 있을 수 있다 (pitfalls: Web Query 내장 엔진의 오래된 descr). placeholder는 아무 글이나 될 수 있어, 확인 문구만으로는
  검색어가 어느 사이트로 가는지 알 수 없다.
- 버린 대안: 내장 엔진에서도 `descr`를 보존해 placeholder로 쓰기 (기존 위젯의 placeholder가 예전 Custom 설명으로 바뀐다). Custom에서 내장 엔진으로 돌아올 때 `descr`를
  `placeholder`로 되돌리기 (사용자가 쓴 값과 엔진 문구를 옮긴 값을 구분할 수 없다. 돌아오면 사용자가 다시 입력한다).
- 근거: CHANGES #118, `src/renderer/widgets/web-query/{settings.tsx,widget.tsx}`

#### D89. 오류 로그는 데이터 폴더 옆 파일, IPC 인자는 기록하지 않음

- 상태: 유효
- 출처: `[fork #119]`
- 결정: main이 `<appData>/<데이터 폴더>/logs/error.log`에 쓴다 (`freeter-data`의 옆). main의 IPC handler 오류는 `registerControllers` 한 곳에서 감싸 기록하고 다시 던진다. renderer
  오류는 `log-error` 채널로 보낸다. 기록은 채널 이름, 메시지, stack이고 IPC 인자는 넣지 않는다. 1MB에서 `error.old.log`로 교체하고, 출처 (main, renderer)마다 1분 20건으로 제한한다.
- 이유: 설치본은 DevTools가 꺼져 있고 main console도 보이지 않아, 사용자 PC에서 난 오류를 나중에 확인할 방법이 없었다. `freeter-data` 안에 두면 데이터 백업 (D80)이 로그까지 복사한다.
  인자에는 파일 경로, 클립보드, 메모 내용이 들어갈 수 있다. 한 곳에서 감싸면 controller 61개를 고치지 않아도 되고, 새 controller도 빠짐없이 덮인다.
- 버린 대안: 위젯 오류 경계에 `componentDidCatch`만 추가 (React 19가 이미 console에 쓴다. 문제는 console만 있다는 점), `electron-log` 같은 의존성 (기록, 교체, 제한은 수십 줄이면 된다),
  use case마다 decorator (IPC 진입점과 전역 리스너가 이미 모든 경로를 덮는다).
- 한계: 오류 메시지 자체에 경로가 들어갈 수는 있다. 모듈을 불러오는 단계 (`init.ts`의 import)에서 난 실패는 전역 리스너를 달기 전이라 기록되지 않고 빈 창으로 남는다.
- 근거: CHANGES #119, `src/main/controllers/controller.ts`, `src/main/infra/errorLog/errorLog.ts`, `src/renderer/index.tsx`

#### D48. Spreadsheet 자체 수식 엔진

- 상태: 폐기 (2026-11-10). Spreadsheet 위젯을 지웠다 (CHANGES #101). 아래는 기록이다.
- 출처: `[fork #79]`
- 결정: 토크나이저 + 재귀하강 파서를 직접 구현하고, 셀 참조는 lazy 평가 + 캐시, 순환은 `#CIRC`로 처리한다.
- 이유: 수식 라이브러리는 함수 수백 개와 수 MB를 끌고 오는데 실제로 쓰는 함수는 몇 개다.
- 근거: CHANGES #79, `src/renderer/widgets/spreadsheet/formula.ts`

#### D49. Spreadsheet 그리드 라이브러리 채택

- 상태: 대체됨: D50
- 출처: `[fork #79 #81]`
- 결정: 그리드를 `react-datasheet-grid`로 만들었다.
- 이유: 가상화, 키보드 이동, 엑셀 복붙, 컨텍스트 메뉴를 라이브러리에서 받기 위해서다.
- 근거: CHANGES #79, #81

#### D50. Spreadsheet 자체 `<table>` 구현

- 상태: 폐기 (2026-11-10). Spreadsheet 위젯을 지웠다 (CHANGES #101). 아래는 기록이다.
- 출처: `[fork #82 #86]`
- 결정: 그리드를 `<table>` 기반으로 직접 구현한다. 열 너비는 `<colgroup>`, 행 높이는 `<tr>`가 갖고, 편집 중인 셀에만 `<input>`을 두며, 키보드는 스크롤 컨테이너 한 곳에서
  받는다. 행이 많아지자 `<tbody>` 윈도잉과 행 `memo`를 더했다 (#86).
- 이유: 라이브러리의 낡은 `columnData` 때문에 입력값이 사라졌다. 열 너비와 행 높이는 마운트 때만 반영됐다. 가상화 때문에 jsdom에서 셀이 그려지지 않았다. 끌고 오는
  `react-resize-detector@7.1.2`의 peer가 React 16~18이다.
- 버린 대안: 드래그 종료 시 `key`로 그리드 리마운트 (컨테이너 폭 측정을 잃고 모든 열이 100px로 무너짐).
- 근거: CHANGES #81, #82, #86, `src/renderer/widgets/spreadsheet/widget.tsx`, `src/renderer/widgets/spreadsheet/grid.ts`

#### D51. Spreadsheet의 Excel 의미론

- 상태: 폐기 (2026-11-10). Spreadsheet 위젯을 지웠다 (CHANGES #101). 아래는 기록이다.
- 출처: `[fork #79 #83 #85]`
- 결정: 단항 마이너스를 거듭제곱보다 강하게 묶고 (`-2^2 = 4`), 내림차순 정렬은 전체 순서를 뒤집되 빈칸만 항상 마지막에 둔다. 참조로도 읽히는 이름 (`LOG10` 등)은 뒤에 `(`가 오면 함수로
  판정한다.
- 이유: 비교 대상이 Excel·구글시트다.
- 근거: CHANGES #79, #83, #85, `src/renderer/widgets/spreadsheet/formula.ts`

#### D52. Spreadsheet 설정 버전 스탬프

- 상태: 폐기 (2026-11-10). Spreadsheet 위젯을 지웠다 (CHANGES #101). 아래는 기록이다.
- 출처: `[fork #86]`
- 결정: 설정에 `v`(`SETTINGS_VERSION`, 현재 2)를 넣고, 스탬프가 없거나 다르면 현재 기본 크기 (A~Z, 100행)를 한 번 적용한다.
- 이유: 기본값만 올리면 인스턴스별로 저장된 기존 위젯이 그대로였다.
- 버린 대안: "`rows` 키가 없으면 옛 위젯"이라는 추론 (새 키 추가 직후 자동 저장으로 옛 `cols`와 새 `rows`가 같이 굳어 신호가 무효가 됨).
- 근거: CHANGES #86, `src/renderer/widgets/spreadsheet/settings.tsx` `SETTINGS_VERSION`

#### D61. Markdown Editor의 저장과 외부 변경 반영

- 상태: 대체됨: D63 (위젯 제거)
- 출처: `[fork #91]`
- 결정: 편집은 0.5초 디바운스로 저장하고, 외부 변경은 활성 탭이 1초마다 `getMtime`을 폴링해 찾는다. 저장되지 않은 편집과 외부 변경이 겹치면 외부 변경이 이긴다
  (편집을 버리고 다시 읽는다). 탭마다 에디터를 마운트한 채 숨긴다. main의 텍스트 읽기·쓰기 IPC는 Markdown 확장자만, 쓰기는 기존 파일만 받는다.
- 이유: Claude 같은 도구가 쓴 문서를 보고 고치는 용도라 외부 변경을 놓치지 않는 쪽이 중요하다 (사용자 결정, 2026-10-05). 폴링은 main에 감시자 수명 관리가 필요
  없고, 다른 앱의 rename 방식 저장도 놓치지 않는다. 숨긴 에디터는 탭을 바꿔도 실행 취소 기록을 지킨다 (사용자 요구).
- 버린 대안: 충돌 알림 후 사용자 선택 (UI 추가). 내 편집 우선 (외부 변경 유실). main `fs.watch` (감시자 수명 관리, rename 저장 누락 가능). 활성 탭 에디터 하나만
  마운트 (탭 전환 때 실행 취소 기록 유실).
- 근거: CHANGES #91, `src/renderer/widgets/markdown-editor/docEditor.tsx`, `src/main/infra/fsProvider/fsProvider.ts`

#### D62. 위젯 설정 편집기의 일관성 규칙

- 상태: 유효
- 출처: `[fork #94]`
- 결정: 설정 블록 제목은 Title Case로 쓴다. 여러 위젯에 같은 설정이 있으면 공통 컴포넌트 하나로 그린다 (도입 당시 Timer와 Pomodoro의 `EndSoundSettings`, #96 이후 Timer만 사용). 같은
  행 스타일은 scss partial로 나눠 쓴다 (`_settingEntries.scss`). 문구 규칙은 아래와 같다.
  - 블록마다 `moreInfo` 설명을 단다 (설정이 없는 위젯의 안내 블록은 제외). 아직 맞추지 않은 곳: `_template` Text.
  - 체크박스 라벨은 Sentence case로 쓴다 (예: "Show seconds").
  - 동사로 시작하는 placeholder는 "Enter ..."로 쓴다.
  - 삭제 버튼 이름은 "Delete ..."로 쓴다.
  - 위젯의 빈 상태 문구는 "No X configured. Add X in the widget settings." 형식으로 쓴다.
- 이유: 같은 옵션이 위젯마다 다른 제목, 다른 버튼 위치, 다른 볼륨 목록으로 보였다. 따로 복사한 코드에서 0% 볼륨 버그도 두 번 생겼다 (사용자 결정, 2026-10-07).
- 버린 대안: `createSettingsState`의 `typeof` 검증 헬퍼 (저장 경로를 건드려 위험이 이득보다 크다). 모든 텍스트 입력에 디바운스 (pitfalls.md "모듈 스코프
  debounce"의 버그 선례). 두 목록 방식의 통합 (Clock, D-Day, Web Query의 접근성 이름과 spec이 바뀐다. 필요하면 별도 작업).
- 근거: CHANGES #94, `src/renderer/widgets/timer/endSoundSettings.tsx`, `src/renderer/widgets/_settingEntries.scss`

### 텔레메트리와 Analytics

#### D53. 로컬 전용 opt-in 텔레메트리

- 상태: 유효
- 출처: `[fork #62]`
- 결정: 사용 통계는 기본 꺼짐이고 동의 시에만 로컬 (`freeter-data/telemetry/`, 별도 저장소)에 기록한다. 키 입력은 횟수만 센다. 집계는 읽을 때 계산한다.
- 이유: 콘텐츠 미저장은 설계 불변식이다. 앱·위젯 데이터와 분리해 파일째 지울 수 있게 한다. 읽을 때 계산하면 항상 정확하고 데이터량이 작다.
- 근거: CHANGES #62, `src/common/base/telemetry.ts`, `src/renderer/application/telemetry/telemetryCollector.ts`

#### D54. 활동 타임라인의 의미 단위 기록

- 상태: 유효
- 출처: `[fork #63]`
- 결정: 위젯의 의미 있는 행동 (검색어, 방문 페이지, 연 파일, 완료 할 일)만 `widgetApi.logActivity`로 기록하고, 저장은 id만 하며 이름은 내보낼 때 스냅샷으로 붙인다.
- 이유: "무엇을 했나"를 남기되 키로깅을 피한다. 노트 본문은 본인이 쓴 것이라 제외한다. 개명·삭제 뒤에도 의미를 복원한다.
- 버린 대안: 키 입력 통째 수집 (키로깅).
- 근거: CHANGES #63, `src/renderer/application/useCases/telemetry/logTelemetryActivity.ts`

#### D55. OS 전역 활동 모니터

- 상태: 유효
- 출처: `[fork #64]`
- 결정: main이 장수 PowerShell 1개 (user32 P/Invoke 루프)로 포그라운드 앱·창을 읽고, 신호만 renderer로 보내 collector가 동의를 확인한 뒤 기록한다. 시작·정지는
  renderer가 동의 변경을 구독해 주도한다.
- 이유: 네이티브 의존성 0으로 패키징이 안전하다. 기존 동의 게이트·버퍼·flush·export를 그대로 탄다.
- 버린 대안: Freeter가 blur되면 모니터 정지 (다른 앱 추적이 이 기능의 핵심이라 검토 중 기각).
- 근거: CHANGES #64, `src/main/infra/osActivity/foregroundWindow.ts`,
  `src/main/application/osActivity/osActivityMonitor.ts`

#### D56. 앱 안 Analytics 모달

- 상태: 대체됨: D57
- 출처: `[fork #62 #65 #78]`
- 결정: Analytics를 앱 안 모달 화면 (`modalScreens`의 `analytics`)으로 보여주고, 열 때 flush해 방금 활동을 반영하며 (#65), 기간 필터는 읽기 단계에서 적용했다
  (#78).
- 이유: 기존 modalScreens 시스템에 한 칸만 더하면 됐다 (#62).
- 근거: CHANGES #62, #65, #78

#### D57. 브라우저 리포트와 루프백 서버

- 상태: 유효
- 출처: `[fork #87]`
- 결정: View → Analytics는 기본 브라우저에 리포트를 연다. main은 `127.0.0.1` 랜덤 포트 HTTP 서버로 페이지 번들과 텔레메트리 원본 (일자 파일을 파싱 없이 이어 붙임)을 읽기
  전용으로 내준다. 계산은 모두 브라우저에서 한다. 저장 형식은 바꾸지 않는다. 동의가 꺼져 있어도 열린다.
- 이유: 앱 안 모달은 실제 데이터 (105일, 39MB, 21만 7천 건)에서 느리고 원시 나열이라 해석이 어려웠다. `file://`로 연 페이지는 로컬 파일을 `fetch`할 수 없다. 동의는 수집을 막는
  것이고, 동의를 끈 사람도 쌓인 데이터를 보고 지울 수 있어야 한다.
- 근거: CHANGES #87, `src/main/infra/analyticsServer/analyticsServer.ts`, `src/renderer/analyticsPage/`,
  `src/renderer/base/telemetryInsights.ts`

#### D63. Markdown Editor·Pomodoro·Stopwatch 제거

- 상태: 유효
- 출처: `[fork #96]`
- 결정: 세 위젯의 구현, 등록, 전용 의존성과 파일 IPC를 제거한다. 기존 배치와 설정, 위젯 저장 데이터, 원본 Markdown 파일은 보존한다. 미등록 타입은 기존 셸의 `Unknown widget type`으로 표시한다.
- 이유: 사용자 요청으로 세 기능을 제거한다. 데이터를 자동 삭제하지 않아 코드 변경을 되돌렸을 때 기존 배치를 다시 사용할 수 있게 한다.
- 근거: CHANGES #96, `src/renderer/widgets/index.ts`, `src/renderer/base/state/app.ts` `initAppStateWidgets`, `src/renderer/ui/components/widget/widget.tsx`

#### D90. File Explorer 제거

- 상태: 유효
- 출처: `[fork #120]`
- 결정: File Explorer의 구현, 등록, AI 동작과 이 위젯만 쓰던 fs API (`readDir`, `search`, 모두 제거됨)를 WidgetApi부터 IPC 채널과 main use case까지 제거한다. `getHomeDir`와
  `getImageDataUrl`은 다른 기능이 쓰므로 유지한다. 기존 배치와 설정은 D63과 같이 보존하고 `Unknown widget type`으로 표시한다.
- 이유: 사용자 요청으로 기능을 제거한다 (2026-12-18). 쓰는 곳이 없는 IPC 채널을 남기지 않는다. 채널은 앱 내부 전용이라 두 단계 제거가 필요 없다.
- 근거: CHANGES #120, `src/renderer/widgets/index.ts`, `src/main/controllers/fs.ts`

#### D92. AI 제어 통로 제거

- 상태: 유효
- 출처: `[fork #122]`
- 결정: 외부 에이전트용 통로 (제어 서버, `acedeck`·`freeter` CLI, MCP 서버, AI 작업, 확인 상자, "AI Actions: Always Allow" 설정)를 모두 제거한다. D70~D73, D77은 폐기한다. Terminal 위젯, Web Query의 AI 검색 엔진, 사용 기록 내보내기의 프롬프트 예시는 이 통로를 쓰지 않으므로 유지한다.
- 이유: 사용자가 실제로 쓰지 않는다 (2026-12-23). 모든 버튼 위젯과 Note, To-Do List가 이 통로만을 위한 함수를 노출하고 있어 유지 비용이 있었다. 통로가 없으면 밖에서 앱을 조작할 길도 없다.
- 버린 대안: 설정으로 끄기 (코드와 검사 대상이 그대로 남음).
- 받아들인 것: 저장된 앱 설정의 aiAlwaysAllow 값과 데이터 폴더의 `ai` 폴더는 지우지 않는다. 읽는 코드가 없어 영향이 없다. CLI나 MCP를 등록해 둔 에이전트 설정은 사용자가 지운다.
- 근거: CHANGES #122

#### D69. 저장 실패 전파와 제한 재시도

- 상태: 유효
- 출처: `[fork #97]`
- 결정: main 저장 실패는 reject한다. 원자적 rename 실패를 원본 직접 쓰기로 대체하지 않는다. 위젯과 앱 상태는 최신 미저장 값만 메모리에 두고 5초 간격 총 3회 저장을 시도한다. 이후 새 저장이나 flush에서 재개한다. 앱 상태의 동일 영속 값은 실패 후에도 중복으로 처리해 런타임 갱신이 재시도를 다시 시작하지 않게 한다. 앱 상태의 읽기·백업 실패는 저장을 차단한다.
- 이유: 실패를 성공처럼 취급하면 동일 값 재저장이 생략되고, 읽지 못한 원본이 기본값으로 덮인다. 무제한 타이머 재시도는 영구적인 디스크 오류에서 불필요한 부하를 만든다.
- 버린 대안: rename 실패 뒤 원본 직접 쓰기 (원본이 잘릴 위험), 오류를 undefined로 변환 (없는 파일과 구분 불가), 무기한 자동 재시도 (오류·부하 반복).
- 한계: 대기 값은 메모리이며, 종료할 때는 한 번만 더 쓰고 그 결과를 기다린다 (D35). 디스크 문제가 지속된 상태에서 종료하면 미저장 값을 보장할 수 없다.
- 근거: `src/main/infra/utils/atomicFile.ts`, `src/common/infra/dataStorage/withWriteRetry.ts`, `src/common/data/stateStorage.ts`, `src/renderer/init.ts`

#### D70. AI 제어 통로: 로컬 pipe + CLI + MCP

- 상태: 폐기 (2026-12-23, D92). 아래는 기록이다.
- 출처: `[fork #99]`
- 결정: 외부 에이전트는 실행 중인 앱의 로컬 pipe (Windows named pipe, Linux 소켓)로 Freeter를 다룬다. 통로는 `acedeck` CLI와 `acedeck mcp` (옛 이름 `freeter`도 동작, D86) 두 개이고 같은 작업 목록을 쓴다. CLI는 Freeter 실행 파일을 `ELECTRON_RUN_AS_NODE=1`로 띄워 실행하고, MCP는 SDK 없이 직접 구현한다. 접근 통제는 실행마다 바뀌는 토큰 (`ai/endpoint.json`)이다.
- 이유: CLI는 셸 명령을 쓸 수 있는 모든 에이전트와 사람이 쓴다. MCP는 도구 목록이 정해져 있다. Claude Code의 MCP 서버는 턴마다 새 프로세스라 상태를 가질 수 없어 실행 중인 앱에 중계해야 한다. 새 런타임이나 의존성이 필요 없다.
- 버린 대안: 루프백 HTTP 서버 (포트가 열리고 DNS rebinding 방어가 필요), `@modelcontextprotocol/sdk` (지금 쓰는 메서드 4개에 비해 큼), 에이전트별 권한 장치 (`--permission-prompt-tool`은 Claude 전용).
- 근거: `src/main/infra/aiControlServer/`, `src/main/cli/`

#### D71. AI 작업은 renderer에서 sub use case로 실행

- 상태: 폐기 (2026-12-23, D92). 아래는 기록이다.
- 출처: `[fork #99]`
- 결정: main은 요청을 renderer로 넘기고, renderer의 `AiAction` 목록이 기존 sub use case를 조합해 실행한다. 기존 삭제 use case (`deleteWorkflow`, `deleteWidget`)는 쓰지 않는다.
- 이유: 앱 상태 store와 use case가 renderer에 있다. main에 같은 로직을 두면 상태가 둘로 갈라진다. 기존 삭제 use case는 자체 확인 상자를 띄워 확인이 두 번 뜬다.
- 근거: `src/renderer/application/useCases/ai/`, `src/renderer/init.ts` `createUseCases`

#### D73. 위젯 AI 작업은 마운트된 위젯의 exposeApi로 실행

- 상태: 폐기 (2026-12-23, D92). 아래는 기록이다.
- 출처: `[fork #99]`
- 결정: 위젯 내용·동작 작업은 `WidgetType.aiActions`로 선언하고, 마운트된 위젯이 `exposeApi`로 내보낸 함수를 통해 실행한다. 위젯이 내려가 있으면 `not_ready`.
- 이유: To-Do List는 프로젝트 scope의 모듈 store와 debounce 저장을, Note는 캡처한 writer와 공유 키 동기화를 쓴다. 저장소에 직접 쓰면 위젯 메모리 상태가 덮어쓰거나 경합한다. 위젯 자신의 경로를 쓰면 화면, 저장, 실행 취소가 모두 사용자 편집과 같다.
- 버린 대안: 저장소 직접 쓰기 + 다시 읽기 이벤트 (spec 초안. 위젯마다 경합 규칙이 달라 위험), 내려간 워크플로우 자동 활성화 (사용자 화면을 몰래 바꾼다).
- 근거: `src/renderer/application/useCases/ai/actions/widgetTypeActions.ts`, `src/renderer/widgets/*/aiActions.ts`

#### D74. 에이전트 실행기: 대화마다 CLI 프로세스 하나

- 상태: 폐기 (2026-11-09). AI Chat 위젯과 함께 실행기를 지웠다. 같은 CLI를 Terminal에서 쓰는 쪽이 훨씬 나았다 (사용자 판단). 아래는 기록이다.
- 출처: `[fork #99]`
- 결정: Freeter가 설치된 CLI를 실행한다. Claude Code는 대화마다 `claude -p --input-format stream-json --include-partial-messages` 프로세스 하나를 띄워 두고, 질문을 stream-json 한 줄로 보낸다. 입력창에 첫 글자를 넣을 때 미리 띄운다 (`warm`; 포커스만으로는 띄우지 않는다, 2026-11-09 사용자 결정). Codex는 대화마다 `codex app-server` 하나를 띄우고 JSON-RPC로 thread를 연다 (`thread/start` 또는 `thread/resume`, `turn/start`, `turn/interrupt`). CLI별 차이는 `agentSession.ts`가 맡는다. 5분 동안 턴이 없거나, 모델·추론 강도가 바뀌거나, Stop을 프로세스 안에서 처리할 수 없으면 (Freeter 도구 호출 중, 출력 전, 10초 안에 멈추지 않음) 프로세스를 끝내고, 다음 턴은 새 프로세스에서 대화를 잇는다. 그 밖의 Stop은 프로세스 안에서 턴만 멈춘다 (Claude `control_request` `interrupt`, Codex `turn/interrupt`). 새 대화도 `resume` id로 저장된 CLI 대화를 이을 수 있다 (앱 재시작 뒤). 작업 폴더는 빈 `ai/empty`, 도구는 `freeter mcp`뿐이다 (Claude는 `--tools ""`, Codex는 read-only sandbox). 결과나 실패 이벤트가 오면 턴을 끝낸다. `.cmd` CLI (npm의 codex)는 cmd.exe로 실행하고 cross-spawn 방식으로 인자를 두 번 escape한다.
- 이유: 사용자의 구독과 로그인을 그대로 쓰고, Freeter는 계정을 다루지 않는다 (Lomar와 같은 방식). 턴마다 `claude`를 실행하면 한 턴이 약 5초였고, 그중 약 3.5초가 CLI 실행 비용이었다 (haiku, "pong" 응답, 3회 실측). 프로세스를 유지하면 두 번째 턴부터 약 1.3초, 미리 띄운 첫 턴도 약 1.2초다 (실제 앱 실측). 대기 중 프로세스 하나는 Working Set 약 255MB, MCP 자식 약 33MB였다 (1회 실측).
- 버린 대안: 턴마다 `claude`·`codex exec` 실행 (위 지연, `codex exec` 한 턴 6.6~7.0초), `--permission-prompt-tool`로 확인 받기 (Claude 전용, D72가 대신), `cross-spawn` 의존성 추가 (escape 함수 두 개로 충분).
- 셸 없음: Claude는 `--tools ""`, Codex는 `-c features.shell_tool=false -c features.unified_exec=false` (Codex 0.164.0에서 확인: 명령 실행 항목이 생기지 않음). thread 지시는 Freeter 도구를 쓰게 한다 (빈 작업 폴더를 둘러보는 시간을 줄임).
- 한계: `codex app-server`는 Codex가 "experimental"로 표시한 기능이라 Codex 업데이트로 프로토콜이 바뀔 수 있다 (`codex app-server generate-ts`로 확인). Stop은 두 CLI 모두 프로세스 안에서 턴만 멈춘다 (Claude `control_request` `interrupt`, Codex `turn/interrupt`); 10초 안에 멈춘 턴이 끝나지 않거나, 턴이 아직 출력을 내지 않았거나, Freeter 도구 호출 중이면 프로세스를 끝낸다. Freeter 도구 호출 중이면 프로세스를 끝내 그 확인 상자를 닫는다. 대화 기록은 각 CLI의 저장 위치에 남는다.
- 근거: `src/main/application/ai/aiAgentRunner.ts`, `src/main/infra/aiAgent/`, `tests/main/application/ai/aiAgentRunner.e2e.spec.ts` (실제 CLI, 수동)

#### D75. 네이티브 의존성 node-pty 도입

- 상태: 유효
- 출처: `[fork #99]`
- 결정: 앱 안 터미널을 위해 `node-pty`를 쓴다. main 번들에서 externals로 두고, 시작 때 지연 로딩한다 (실패하면 터미널만 쓸 수 없다). electron-builder의 네이티브 재빌드는 끈다 (`npmRebuild: false`).
- 이유: Claude Code 같은 대화형 TUI는 pipe로는 동작하지 않고 pty가 필요하다. node-pty는 N-API 모듈이라 `yarn install`의 바이너리가 Electron에서 그대로 로드된다 (Electron 42에서 실측, Electron 45에서 패키지의 `app.asar` 경로로 다시 확인 [fork #117]). D55 등의 "네이티브 의존성 0" 방침을 이 기능에 한해 바꾼다.
- 버린 대안: `child_process` pipe (대화형 TUI가 동작하지 않음), 외부 터미널만 쓰기 (앱 안에 둘 수 없음), electron-builder 재빌드 (Windows에서 winpty 빌드 단계가 실패).
- 한계: Linux용 prebuild가 없어 Linux CI는 설치 때 소스 빌드한다 (검증하지 않음). 패키지에 darwin, arm64 prebuild도 들어간다.
- 근거: `package.json`, `webpack.main.config.js` externals, `electron-builder.config.js`, `src/main/index.ts`

#### D76. 셸은 위젯 화면 밖에 두고 출력은 저장하지 않는다

- 상태: 유효
- 출처: `[fork #100]`
- 결정: Terminal의 셸은 위젯 모듈 수준 Map (위젯 id별)에 둔다. 화면이 언마운트돼도 계속 돌고, 다시 마운트되면 main의 화면 사본으로 이어 보인다. 셸 출력은 디스크에 저장하지 않는다. (AI Chat의 대화도 같은 방식이었으나 2026-11-09에 위젯과 함께 지웠다.)
- 이유: Memory Saver가 워크플로를 내려도 실행 중인 셸 (그 안의 에이전트)은 멈추면 안 된다.
- 버린 대안: 컴포넌트 state (언마운트 때 사라짐), 앱 상태 store (위젯 실행 상태가 전역 상태와 저장 대상에 섞임).
- 한계: 위젯을 지우면 `WidgetType.onDeleted`가 셸을 끝낸다 (store 감시, `initWidgetDeleteHooks`). 세션은 앱 단위 provider만 잡아 위젯 컴포넌트를 붙잡지 않는다 (pitfalls "전역 상태에 보관한 위젯 API의 DOM 누수").
- 근거: `src/renderer/widgets/terminal/widget.tsx`, `src/main/application/terminal/terminalHost.ts`

#### D77. "AI 작업 항상 허용"은 명령 실행 위젯을 빼고

- 상태: 폐기 (2026-12-23, D92). 아래는 기록이다.
- 출처: `[fork #100]`
- 결정: 앱 설정 `aiAlwaysAllow` (기본 false)를 켜면 AI 쓰기 작업이 확인 없이 실행된다. `AiAction.alwaysConfirm`이 참인 작업은 계속 묻는다: `WidgetType.runsPrograms` 위젯 (Commander, File Opener, Terminal, 더블클릭으로 항목을 여는 File Explorer, 그리고 URL을 그대로 OS에 넘기는 Link Opener, Web Query)의 위젯 작업과 `widget.updateSettings`, 그리고 입력에 다른 컴퓨터를 가리키는 값 (UNC, `file:`; `runAiRequest`의 `pointsToAnotherComputer`)이 있는 모든 쓰기, 다운로드 폴더를 바꾸는 `app.updateSettings` (다운로드는 묻지 않고 그 폴더에 저장된다), `WidgetType.confirmSettings` (Webpage `injectedJS`, `injectedCSS`, `customActions`, `url`, `tabs`, `userAgent`, `sessionScope`, `sessionPersist`)를 바꾸는 `widget.updateSettings`, `runsPrograms` 위젯을 추가하는 `widget.add`. 확인 없이 실행된 쓰기가 새로 보이게 한 위젯은 (`runAiRequest`가 쓰기 전후로 화면의 위젯: 셸프와 활성 워크플로를 비교) 표시되고, 그중 Terminal은 처음에 셸을 스스로 시작하지 않는다 (`base/ai/aiActivity.ts`; Restart Shell로 시작). 작업마다 Terminal 확인을 넣던 방식은 새 작업마다 빠뜨릴 수 있어 버렸다. 확인 없이 실행하기 전에는 그 요청이 아직 유효한지 main에 묻는다 (`ai-alive`). 이 설정은 요청 출처 (Terminal, CLI, MCP)와 관계없이 같다.
- 이유: 확인 상자의 반복이 큰 불편이었다. 반면 AI는 노트·페이지 글을 읽으므로 그 글이 AI를 조종할 수 있다 (프롬프트 인젝션). Freeter 안의 변경은 데이터 손실로 끝나지만, 명령 실행은 PC 전체가 피해를 입는다.
- 삭제: 위젯·워크플로·프로젝트 삭제는 묻지 않는다. Terminal을 지우면 그 안에서 실행 중인 셸과 작업도 확인 없이 끝난다. 이 결과도 받아들인다 (2026-11-09 사용자 결정, 루프 25회차 리뷰 지적).
- 다른 컴퓨터 경로 판정 (`pointsToAnotherComputer`)은 쓰기 입력의 모든 문자열에 적용한다. 경로가 열리는 곳을 다 나열하지 않아도 막는 방어선이다. `//TODO`로 시작하는 글에도 상자가 뜨는 것은 받아들인다 (2026-11-09 사용자 결정).
- 버린 대안: 예외 없이 전부 허용 (위 위험), 대화별 10분 허용 (사용자가 항상 허용을 원함), 출처별 허용 (출처가 달라도 위험은 같다).
- 근거: `src/renderer/application/useCases/ai/runAiRequest.ts`, `src/renderer/base/ai/aiAction.ts`, `src/renderer/base/widgetType.ts`

#### D80. 데이터 복원은 재시작한 뒤, 데이터를 읽기 전에

- 상태: 유효
- 출처: `[fork #108]`
- 결정: Restore Data는 백업 위치를 `restore-pending.json`에 적고 앱을 다시 시작한다. main이 다음 시작에서 `createFileDataStorage` 전에 백업을 적용한다. 바꾸기 전 데이터는 데이터 폴더 옆 `freeter-data-before-restore <시각>`으로 옮긴다. 백업은 압축하지 않은 폴더다.
- 이유: 실행 중에 파일을 바꾸면 renderer의 지연 저장 (5초)과 위젯 저장이 복원한 파일을 덮어쓴다. 시작 전에는 아무것도 파일을 쓰지 않는다. 옮겨 둔 데이터가 있으면 잘못된 복원도 되돌릴 수 있다.
- 버린 대안: 실행 중 복원 + 창 새로고침 (위 덮어쓰기 경쟁), zip 백업 (Node 표준 라이브러리에 zip이 없고, 새 의존성이 필요하다. 폴더는 탐색기로 바로 열어 볼 수 있다), 사용 기록 (`telemetry`)까지 백업 (수십 MB이고 요청 범위가 프로젝트·워크플로·위젯이었다).
- 한계: 백업 직전의 변경은 best effort로 저장한다 (flush를 보내지만 기다리지 않는다). 백업을 만든 버전보다 오래된 앱으로 복원하면 앱이 모르는 상태 필드는 기본값과 합쳐질 때 버려질 수 있다 (추정, 확인하지 않음).
- 근거: `src/main/infra/appDataBackup/appDataBackup.ts`, `src/main/application/useCases/appDataBackup/`, `src/main/index.ts`

#### D79. 새 버전은 알림만, 설치는 사용자가

- 상태: 유효
- 출처: `[fork #106]`
- 결정: 설치본 main이 GitHub `releases/latest`를 시작 10초 뒤와 하루마다 확인하고 (앱은 며칠씩 켜져 있을 때가 많다), 새 버전이면 OS 알림을 버전마다 한 번 띄운다 (건너뛴 사용자에게 매일 다시 묻지 않는다). 알림을 누르면 릴리스 페이지가 열린다. 설치는 사용자가 한다.
- 이유: 팀원이 새 기능과 수정 (예: swh.29의 AI 제어 수정)을 알 방법이 없었다. 알림 하나는 의존성 없이 작게 만들 수 있다.
- 버린 대안: `electron-updater` 자동 업데이트 (릴리스가 MSI·zip이고 `latest.yml`과 NSIS 설치 파일이 필요하다. 배포 형식을 바꾸는 일이라 범위 밖), 앱 안 배너 (renderer 배선이 필요하고, 알림으로 충분하다고 판단), 확인 끄기 설정 (요청이 없었다).
- 한계: 알림을 놓치면 다음 새 버전까지 다시 알리지 않는다. GitHub 미인증 요청은 IP당 시간당 60회 제한이 있다 (하루 한 번이라 문제없음).
- 근거: `src/main/application/useCases/update/checkForUpdate.ts`, `src/main/infra/releaseProvider/releaseProvider.ts`, `src/main/index.ts`

#### D78. 페이지 번역은 글자 노드 교체 + main의 Google 요청

- 상태: 유효
- 출처: `[fork #104]`
- 결정: Webpage 번역은 페이지에 넣은 스크립트가 글자 노드를 모으고 (`nodeValue`만 바꾼다), 번역 요청은 main이 Google 무료 엔드포인트 (`translate_a/t?client=gtx`)로 보낸다. 대상 언어는 한국어 고정이다. 켠 사이트와 다른 origin의 페이지가 열리면 번역을 끈다 (나중에 연 사내 페이지나 로그인한 페이지의 글자가 묻지 않고 나가지 않게).
- 이유: 대표 요구는 "크롬처럼 보이는 글자가 그 자리에서 바뀌고, 생성형 AI 없이, 빠르게"였다 (2026-11-12). 크롬 번역 기능은 Chromium이 아닌 크롬 제품 코드라 Electron에 없다. main에서 요청하면 페이지의 CSP와 CORS가 상관없다. 측정한 응답은 150문장에 약 200ms였다.
- 버린 대안: Google 번역 웹사이트 위젯 (`element.js`) 주입 (사용자에게 처음 제안한 방식. CSP가 외부 스크립트를 막는 사이트에서 실패하고, 작업 환경에서 실제 webview로 검증할 수 없었다), isolated world 실행 (`executeJavaScriptInIsolatedWorld`. 스크립트가 만든 `<script>` 태그는 페이지 쪽에서 실행되어 여전히 막힐 것으로 추정), 유료 Cloud Translation API (키와 비용), LLM 번역 (사용자가 원하지 않음, 느림), 번역 주소로 다시 열기 (로그인 페이지 불가).
- 한계: 비공식 엔드포인트라 Google이 바꾸거나 막으면 번역이 실패한다 (페이지는 원문으로 돌아간다). 번역할 글자가 Google로 간다. iframe, shadow DOM, `title`·`placeholder`·`alt` 속성은 번역하지 않는다. 한 run은 20묶음 (글자 노드 약 10000개)까지다. 바꾼 노드는 페이지가 떼어도 restore용으로 붙잡는다. 글자 변화 신호마다 문서 전체를 다시 훑는다 (계속 바뀌는 큰 페이지에서 느려지면 mutation record의 하위 트리만 훑는다).
- 근거: `src/renderer/widgets/webpage/translate.ts`, `src/renderer/widgets/webpage/widget.tsx`, `src/main/infra/translateProvider/translateProvider.ts`

#### D72. AI 쓰기 확인은 main의 OS 메시지 상자

- 상태: 폐기 (2026-12-23, D92). 아래는 기록이다.
- 출처: `[fork #99]`
- 결정: 쓰기 작업 전 main이 `dialog.showMessageBox`에 `signal`을 넘겨 확인을 받는다. 확인 요청이 도착한 때부터 120초가 지나면 abort로 상자를 닫고 거절한다. 확인은 차례로 하나씩 띄우고, 앞 상자를 기다리는 동안 시간이 다 된 요청은 상자를 띄우지 않고 거절한다. 문구는 앱 UI와 같은 영어다.
- 이유: 시간 제한 뒤 상자가 실제로 닫혀야 늦은 Allow가 실행되지 않는다. renderer에서 시간 제한을 걸면 상자가 화면에 남는다. 확인 위치가 Freeter 하나라 CLI, MCP, Claude, Codex가 모두 같은 확인을 거친다.
- 버린 대안: renderer 자체 모달 (첫 버전에 UI 작업이 필요), "이번 대화에서 모두 허용" (요청 범위 밖).
- 근거: `src/main/application/useCases/ai/confirmAiAction.ts`, `src/main/index.ts`
