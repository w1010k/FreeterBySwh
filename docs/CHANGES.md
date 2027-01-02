# Fork 이후 변경사항

원본 [FreeterApp/Freeter](https://github.com/FreeterApp/Freeter) 이후 이 포크에서 추가/변경한 내용 정리.

기준 시점: `v2.7.1-beta` 이후. upstream `v2.8.0-beta`는 2026-06-05에 병합했다 (커밋 `0ebf9ac`, 버전 `2.8.0-swh.1`). 2.8의 내용과 병합 방식은
`docs/dev/overview.md`의 "앱 개요와 포크 이력"에 있다.

각 섹션 제목 끝의 날짜는 해당 기능이 **처음 도입된 커밋 날짜** (follow-up 개선 커밋은 반영하지 않음).

---

## 1. 앱 아이덴티티 분리 — 원본 Freeter와 공존 가능하게 *(2026-04-17)*

원본 Freeter 앱과 동시에 설치·실행 가능하도록 식별자·이름·데이터 경로를 분리.

| 항목                                | 원본                                      | 이 포크                                                                         |
|-------------------------------------|-------------------------------------------|---------------------------------------------------------------------------------|
| `appId` (electron-builder)          | `io.freeter.app`                          | `io.freeter.app.swh`                                                            |
| `productName`                       | `Freeter`                                 | `Freeter-SWH`                                                                   |
| `package.json` `name`               | `freeter`                                 | `freeter-swh`                                                                   |
| 사용자 데이터 폴더                  | `<appData>/freeter/freeter-data`          | `<appData>/freeter-swh/freeter-data`                                            |
| 윈도우 타이틀 (HTML)                | `Freeter`                                 | `Freeter-SWH`                                                                   |
| 시스템 트레이 툴팁                  | `Freeter`                                 | `Freeter-SWH`                                                                   |
| 다이얼로그 타이틀                   | `Freeter`                                 | `Freeter-SWH`                                                                   |
| Electron 윈도우 `title` (메인·팝업) | `Freeter`                                 | `Freeter-SWH`                                                                   |
| macOS 앱 메뉴 라벨                  | `Freeter`                                 | `Freeter-SWH`                                                                   |
| About 모달 (타이틀·앱 이름 헤딩)    | `Freeter` / `About Freeter`               | `Freeter-SWH` / `About Freeter-SWH`                                             |
| About 모달 본문                     | upstream 홍보 + Sponsors & Backers (영문) | "포크 정보"(한글) + "원본 Freeter 후원자" 리스트는 원본 기여 인정 차원에서 유지 |

**왜**: 원본 앱을 덮어쓰거나 설정을 공유하지 않도록. `appId`가 달라서 `app.requestSingleInstanceLock()`도 자동 분리됨. 트레이·윈도우·메뉴에 원본 이름이 남아있으면 두 앱 동시
실행 시 어느 쪽이 내 포크인지 구분 불가 → OS 표면에 드러나는 아이덴티티 라벨 일괄 교체.

**그대로 둔 곳** (프로덕트 설명 문구): `applicationSettings` / `workflowSettings` / `projectManagerSettings`의 `moreInfo` 문자열 (
"Freeter frees up memory..."). 이건 오픈소스 프로젝트 자체를 서술하는 산문이라 `Freeter-SWH`로 치환하면 오히려 어색 (이 포크 자체가 별도 프로젝트가 아니라 upstream의
파생이라는 맥락 유지).

About 모달 본문은 후속 작업으로 **한글 "포크 정보"로 재작성** — 이 앱이 swh의 개인 포크임을 밝히고, 원본 Freeter 후원자 섹션은 "원본 Freeter 후원자"로 리프레이밍해 upstream
기여에 대한 attribution은 유지.

**수정 파일**: `electron-builder.config.js`, `package.json`, `src/main/index.ts`, `webpack.renderer.config.js`,
`src/main/infra/trayProvider/trayProvider.ts`, `src/main/infra/dialogProvider/dialogProvider.ts`,
`src/main/infra/browserWindow/browserWindow.ts`, `src/renderer/application/useCases/appMenu/initAppMenu.ts`,
`src/renderer/ui/components/about/about.tsx`

남은 브랜딩 TODO: 아이콘 (`resources/{win32,darwin,linux}/`). (기본 글로벌 단축키 충돌은 #20에서 해결)

**정정 (2026-10-05)**: 위 표의 원본 사용자 데이터 폴더는 `<appData>/freeter2/freeter-data`가 맞다. 포크 시작점 (68afd73)과 upstream `v2.8.0-beta`의 `src/main/index.ts` 모두 `freeter2`를 쓴다.

---

## 2. 빌드 / 런타임 업그레이드 *(2026-04-17)*

### Electron 36 → 41

| 구성 요소     | Before | After      |
|---------------|--------|------------|
| Electron      | 36.4.0 | **41.2.1** |
| 내장 Chromium | 136    | **146**    |
| 내장 Node     | 22.15  | 24.14      |

**왜**: Webpage 위젯이 Electron에 번들된 Chromium을 쓰기 때문에 Chromium을 최신으로 올리려면 Electron 메이저 업 필요. 최신 웹사이트 호환성·보안 개선.

**타입·테스트 무변경 통과**: Electron 36→41 구간의 API 시그니처 변경이 이 코드베이스엔 영향 없었음 (1354 tests pass).

**수정 파일**: `package.json`

### `yarn dev` 크로스플랫폼 수정

원본의 `dev:run` 스크립트가 Unix `sleep` 명령에 의존해서 Windows에서 실행 시 `sleep이 내부 또는 외부 명령이 아닙니다` 오류로 Electron이 뜨지 않음.

```diff
- "dev:run": "... nodemon --on-change-only --watch build/main.js --exec \"sleep 3 && electron ./build/main.js\""
+ "dev:run": "... nodemon --on-change-only --delay 3 --watch build/main.js --exec \"electron ./build/main.js\""
```

nodemon 내장 `--delay` 옵션으로 동일 효과 + 크로스플랫폼. 원본이 Mac/Linux 기반이라 남아있던 흔적.

**수정 파일**: `package.json`

---

## 3. Webpage 위젯 — 링크·팝업 동작 개선 *(2026-04-17)*

원본 동작: 웹페이지 위젯 내부에서 `target="_blank"` 링크 클릭하거나 `window.open()` 호출되면 **무조건 Freeter 팝업 창**이 새로 뜸. 단일 탭 브라우저처럼 쓰고 싶은 사용자에겐
번거로움.

개선된 동작 — 링크 종류별로 분기:

| 링크 종류                                      | 실제 브라우저에서 | 이 포크에서                                       |
|------------------------------------------------|-------------------|---------------------------------------------------|
| 일반 `<a href>`                                | 현재 탭 이동      | 현재 webview 이동 (Chromium 기본)                 |
| `<a target="_blank">`                          | 새 탭             | **현재 webview에서 이동** (single-tab 브라우징)   |
| `window.open(url)` 기본                        | 새 탭             | **현재 webview에서 이동**                         |
| `window.open(url, '', 'width=500,height=600')` | 별도 팝업 창      | **Freeter 내부 팝업** (OAuth 로그인 등)           |
| OAuth/로그인 팝업                              | 별도 팝업 창      | **Freeter 내부 팝업** (`window.opener` 통신 유지) |

판단 기준: `setWindowOpenHandler`의 `disposition === 'new-window'` 또는 `features`에 `popup` 포함 여부.

**왜 OAuth 팝업은 Freeter 내부로 유지?**
로그인 팝업은 `window.opener.postMessage({ token: ... })`로 원래 창에 결과를 돌려줘야 함. 이 opener 참조는 같은 Electron 프로세스 안에서만 유효. 외부 브라우저로
보내면 통신 단절로 로그인 실패.

**수정 파일**: `src/main/infra/browserWindow/browserWindow.ts` (`setWindowOpenHandler`)

---

## 4. Webpage 위젯 — 마우스 앞/뒤 버튼 지원 *(2026-04-17)*

요즘 마우스의 사이드 버튼 (X1/X2)으로 webview 앞/뒤 이동 가능하게.

### 타겟팅: 커서 아래 webview

여러 webpage 위젯이 있을 때 **마우스 커서가 있는 위젯**을 대상으로 이동 (이전 포커스에 의존하지 않음).

```ts
// 의사 코드
cursor = screen.getCursorScreenPoint();
localPos = cursor - window.contentBounds;
webContentsId = await win.executeJavaScript(
  `document.elementFromPoint(x, y).closest('webview').getWebContentsId()`
);
webContents.fromId(webContentsId).navigationHistory.goBack();
```

**왜 포커스 기반이 아닌 커서 기반?**
키보드 포커스는 위젯 전환 후에도 이전 webview에 남아있는 경우가 많음 (예: 자소설 위젯에서 클릭 → Slack 위젯으로 이동 → 마우스 뒤로 → 자소설이 뒤로가는 버그). 커서 위치는 사용자의 현재 의도를
가장 잘 반영함.

### 이벤트 수신: 이중 훅

1. `BrowserWindow.on('app-command')` — 표준 경로 (Linux XF86Back/Forward, 정상 Windows 드라이버의 `WM_APPCOMMAND`)
2. `win.hookWindowMessage(0x020C /* WM_XBUTTONUP */)` — Windows 드라이버가 `WM_APPCOMMAND`로 번역 안 해주는 케이스 (일부 게이밍 마우스 드라이버 등)
   폴백

**수정 파일**: `src/main/infra/browserWindow/browserWindow.ts`

---

## 5. "Open Data Folder" 메뉴 *(2026-04-18)*

File/Freeter 메뉴에 프로젝트/위젯 설정이 저장된 폴더를 OS 파일 탐색기로 여는 항목 추가. 데이터 위치 찾기 어렵던 UX 개선.

- Windows/Linux: `File → Settings → **Open Data Folder** → Quit`
- macOS: `Freeter → About → Settings → **Open Data Folder** → ...`

클릭 시 `<appData>/freeter-swh/freeter-data/` 가 열림. 내부엔 `freeter-data` 파일 (앱 상태) + `widgets/<id>/` (위젯별 데이터).

### 구현

클린 아키텍처 패턴 유지:

- 새 IPC 채널: `ipcShellOpenAppDataDirChannel` (`src/common/ipc/channels.ts`)
- 새 use case: `createOpenAppDataDirUseCase` (`src/main/application/useCases/shell/openAppDataDir.ts`) —
  `shellProvider.openPath(appDataDir)` 래핑. 경로는 main에서만 앎 (렌더러에 노출 X).
- 컨트롤러: `src/main/controllers/shell.ts` 확장
- 렌더러 provider: `openAppDataDir()` 메서드 추가 (`src/renderer/application/interfaces/shellProvider.ts`,
  `src/renderer/infra/shellProvider/shellProvider.ts`)
- 메뉴: `src/renderer/application/useCases/appMenu/initAppMenu.ts`

**수정 파일**: 위 7개 + 테스트 2개

---

## 6. 워크플로우 전환 단축키 (Ctrl+Tab / Ctrl+Shift+Tab) *(2026-04-18)*

브라우저 탭 전환과 동일한 단축키로 같은 프로젝트 내 워크플로우 순환.

- **Ctrl+Tab**: 다음 워크플로우
- **Ctrl+Shift+Tab**: 이전 워크플로우

끝에서 처음으로 순환. 워크플로우가 1개 이하면 무시.

### 구현

- 새 use case: `createSwitchWorkflowByOffsetUseCase(offset: number)`
  (`src/renderer/application/useCases/workflowSwitcher/switchWorkflowByOffset.ts`)
  - 현재 프로젝트의 `workflowIds`에서 현재 인덱스 ±1 (modulo 순환) → `switchWorkflowUseCase` 호출
- 메뉴에 항목 추가 (`initAppMenu.ts`): View 메뉴에 "Next Workflow" / "Previous Workflow" + accelerator

### 수신 경로 (2-경로 전략)

단일 accelerator만으로는 부족해서 두 경로로 받음:

| 포커스 위치                              | 수신 경로                                                                                        |
|------------------------------------------|--------------------------------------------------------------------------------------------------|
| Freeter UI (워크플로우 탭, 위젯 래퍼 등) | 메뉴 accelerator → menu item `doAction` 호출                                                     |
| webview 내부 (웹페이지 위젯)             | webview의 `before-input-event`에서 Ctrl+Tab 감지 → `preventDefault()` + IPC로 main→renderer 전달 |

webview 내부에 키보드 포커스가 들어가면 guest 페이지가 키를 먼저 소비해서 메뉴 accelerator가 닿지 않음. `before-input-event` 리스너를 각 webview의 webContents에
붙여 폴백 확보. 두 경로 모두 최종적으로 `switchWorkflowByOffsetUseCase` 호출.

IPC 채널: `ipcSwitchWorkflowByOffsetChannel` (`src/common/ipc/channels.ts`), main→renderer 방향, `offset: number` 전달.

**수정 파일**: `src/common/ipc/channels.ts`, `src/main/infra/browserWindow/browserWindow.ts`, `src/renderer/init.ts`,
`src/renderer/application/useCases/appMenu/initAppMenu.ts`,
`src/renderer/application/useCases/workflowSwitcher/switchWorkflowByOffset.ts`(신규), 테스트 1개

---

## 7. User Agent 정비 — 로그인 세션 유지율 개선 *(2026-04-18)*

일부 사이트에서 Freeter webview에 로그인해도 앱 재시작 시 세션이 날아가던 문제를 해결.

### 원인

원본 코드는 Electron 기본 UA에서 `Electron/x.x.x` 토큰만 제거:

```
Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36
(KHTML, like Gecko) Freeter-SWH/2.7.1-beta Chrome/146.0.0.0 Safari/537.36
                    ^^^^^^^^^^^^^^^^^^^^^^
```

`Freeter-SWH/...` 토큰이 남아있어서 UA를 꼼꼼히 파싱하는 사이트들이 "알 수 없는 브라우저"로 분류 → 영구 세션 쿠키 안 발급하거나, 매 접속마다 재인증 요구.

### 수정

`app.userAgentFallback`을 순수 Chrome UA로 재작성. `process.versions.chrome`에서 현재 Chromium 메이저 버전을 뽑아 Chrome UA 축소 (UA
reduction) 규격에 맞춤:

```
Mozilla/5.0 (<platform>) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/<major>.0.0.0 Safari/537.36
```

- 플랫폼 슬러그: `Windows NT 10.0; Win64; x64` / `Macintosh; Intel Mac OS X 10_15_7` / `X11; Linux x86_64`
- Chrome UA reduction처럼 minor·build·patch를 `0.0.0`으로
- Electron 버전 업그레이드 시 `process.versions.chrome`가 자동 갱신되어 UA도 따라 갱신됨

### Google 예외는 그대로 유지

`uaOriginal` (원본 Electron UA)을 여전히 캡처해서 `browserWindow.ts`의 `reUrlsRequiringOriginalUA`(Google Apps 도메인)에 사용. Google은 이미
잘 되고 있으므로 회귀 방지.

**수정 파일**: `src/main/index.ts`

### 주의사항

이론상 일부 웹 챌린지 서비스 (Cloudflare Turnstile 등)가 UA 일관성 검사를 하면 오탐 가능. 실무상 드묾 — 문제되는 사이트가 나오면 `reUrlsRequiringOriginalUA`에 예외
추가로 처리.

---

## 8. Note 위젯 공유 데이터 키 (cross-workflow sync) *(2026-04-18)*

여러 워크플로에 있는 Note 위젯들이 선택적으로 **같은 내용을 공유**할 수 있음. 한 쪽에서 수정하면 같은 키를 쓰는 다른 모든 위젯에 실시간 반영.

### 사용 흐름

1. Note 위젯 설정 → "Shared Data" 섹션 드롭다운에서 "+ Create new key…" 선택
2. 인라인으로 키 이름 입력 (예: `Shopping list`) → Create
3. 다른 워크플로의 Note 위젯 설정에서 같은 키 선택 → 동일 내용 표시
4. 한 쪽에서 수정 (3초 debounce) → 다른 쪽에 자동 반영

### 저장 위치

- 공유 키 지정 시: `<appData>/freeter-swh/freeter-data/shared/<widgetType>/<keyId>/`
- 지정 안 한 경우 (기본): 기존대로 위젯별 `<appData>/.../widgets/<widgetId>/`

### 아키텍처

| 레이어                                                                                                 | 역할                                                                                                                                                   |
|--------------------------------------------------------------------------------------------------------|--------------------------------------------------------------------------------------------------------------------------------------------------------|
| **Common** (`src/common/base/sharedStorageId.ts`, `ipc/channels.ts`)                                   | 합성 ID `"<widgetType>:<keyId>"` 생성/파싱 헬퍼 + 6개 IPC 채널 (get/set/delete/clear/getKeys + 변경 broadcast)                                         |
| **Main** (`application/useCases/sharedDataStorage/*`, `controllers/sharedDataStorage.ts`, `index.ts`)  | `sharedDataStorageManager` (createObjectManager) + 5개 use case + 컨트롤러. write 성공 시 모든 BrowserWindow에 `ipcSharedDataChangedChannel` broadcast |
| **Renderer infra** (`infra/dataStorage/sharedDataStorage.ts`)                                          | IPC 래퍼                                                                                                                                               |
| **State** (`base/sharedDataKey.ts`, `state/entities.ts`, `state/shared.ts`, `state/actions/entity.ts`) | `SharedDataKey` 엔티티 + `entityStateActions.sharedDataKeys` + `SharedState.sharedDataKeys` 슬라이스                                                   |
| **Widget API** (`base/widgetApi.ts`, `useCases/widget/getWidgetApi.ts`)                                | `dataStorage` getter가 위젯 설정의 `sharedKeyId` 여부에 따라 shared vs widget-local 스토리지를 매 호출마다 lazy하게 선택                               |
| **Settings API** (`useCases/widgetSettings/getWidgetSettingsApi.ts`)                                   | `sharedDataKey.create(widgetType, name)` → id 생성 + state addOne                                                                                      |
| **Note 위젯** (`widgets/note/{settings.tsx, widget.tsx, index.ts}`)                                    | 설정 UI (드롭다운 + 인라인 input), CustomEvent 구독, `requiresState: ['sharedDataKeys']`                                                               |

### 실시간 동기화 흐름

```
B에서 편집 → 3s debounce → dataStorage.setText IPC → main이 파일 write
  → main이 BrowserWindow.getAllWindows()에 broadcast
  → renderer init.ts가 IPC 받음 → window CustomEvent 'freeter:shared-data-changed'
  → A의 NoteInner가 리스너로 받음
    → 포커스가 자기 textarea에 있으면 skip (사용자 타이핑 보호)
    → 아니면 loadNote() → getText IPC → textarea.value 갱신
```

### 까다로웠던 포인트 (구현 시 만난 함정)

1. **widgetApi memoize의 함정**: `widgetApi.dataStorage`는 `widget.id`에 memoize돼서, sharedKeyId 변경해도 참조는 같음. → `getStorage()`
   를 lazy closure로 만들어 매 호출마다 state에서 현재 sharedKeyId 확인
2. **Uncontrolled textarea**: `defaultValue`는 mount 시에만 반영되므로 리로드 시 화면이 안 바뀜. → `textAreaRef.current.value`를 직접 씀
3. **sharedKeyId 전환 시 초기 로드**: 기존 위젯이 이미 마운트된 상태에서 sharedKeyId만 바꾸면 useEffect가 안 타서 이전 데이터가 남음. →
   `<NoteInner key={sharedKeyId ?? '__self__'}>` 래퍼로 강제 remount
4. **memSaver로 위젯이 영구 마운트**: 워크플로 전환으로 자연스러운 remount를 기대할 수 없음. → broadcast + CustomEvent 필수
5. **Self-echo**: 같은 window의 위젯들은 webContents.id가 같아 sender 구분 불가. → 타이핑 중인 textarea는 `document.activeElement` 체크로 스킵

### 키 삭제

설정 드롭다운 옆에 **"Delete key"** 버튼 (선택된 키가 있을 때만). 삭제 시:

1. OS 확인 다이얼로그 — 영향받는 위젯 개수 표시
2. `shared/<widgetType>/<keyId>/` 폴더 내용 clear (공유 콘텐츠 제거)
3. 해당 키를 쓰던 모든 위젯의 **자체 storage도 clear** — 이전 로컬 데이터 복원 방지, 위젯이 빈 상태로 돌아감 (사용자 의도: "키 삭제하면 노트도 사라져")
4. 각 위젯의 `settings.sharedKeyId = null` 리셋
5. state에서 `SharedDataKey` 엔티티 removeOne

구현: `src/renderer/application/useCases/sharedDataKey/deleteSharedDataKey.ts` 단일 use case.
`settingsApi.sharedDataKey.delete(keyId)`로 호출.

### 제한 사항

- **콘텐츠 비어있음 사전 체크 없음**: 당초 Q1 결정은 "비어있어야 공유 허용"이었으나, settings UI에서 위젯 데이터 dry-read가 까다로워 `moreInfo` 경고 문구로 대체. 사용자가 공유
  키 지정 시 위젯의 visible 콘텐츠는 선택한 키의 내용으로 교체됨 (local 데이터는 widget 폴더에 그대로 남아, 공유 해제 시 복원됨).
- **독립적 키 관리 다이얼로그 부재**: 키 생성·삭제 모두 위젯 설정에서 인라인으로 처리. 전체 키 목록을 한눈에 보는 별도 "Manage Shared Data Keys" 화면은 없음. 키가 많아지면 필요해질
  수 있음.

---

## 9. TodoList 자동 프로젝트 동기화 *(2026-04-18)*

**TodoList는 설정 없이 프로젝트 단위로 자동 동기화**. 같은 프로젝트 내 모든 TodoList 위젯이 단일 데이터 버킷을 공유. 사용자가 키를 지정할 필요 없음.

### 동작

| 위젯 위치                      | 스코프      | 결과                                   |
|--------------------------------|-------------|----------------------------------------|
| 프로젝트 P1의 워크플로 여러 개 | `P1`        | 모두 같은 목록 공유                    |
| 프로젝트 P2의 워크플로         | `P2`        | P1과 독립                              |
| Shelf (탑 바)                  | `app`       | 쉘프 내에서만 공유 (앱 전역)           |
| 위젯을 프로젝트 간 이동        | 스코프 변경 | 자동 remount → 새 스코프의 데이터 로드 |

저장 경로: `<appData>/freeter-swh/freeter-data/shared/to-do-list/<projectId>/todo` (또는 `.../shared/to-do-list/app/todo`).

### Note 공유 키와의 차이

|             | Note                             | TodoList               |
|-------------|----------------------------------|------------------------|
| 공유 방식   | 사용자가 명시적으로 키 생성/선택 | 자동 (설정 없음)       |
| 스코프 단위 | 임의 (키 이름 자유)              | 프로젝트 또는 `app`    |
| UX          | 세밀한 제어                      | 단순함 (무조건 동기화) |

Note의 유연성과 TodoList의 단순성 둘 다 취할 수 있도록 독립 설계. 공유 infra는 재사용.

### 구현

- `getWidgetApi.ts`에 `findWidgetProjectId(state, widgetId)` 헬퍼 추가. `project.workflowIds → workflow.layout.items`를 순회해서
  위젯을 포함한 프로젝트 찾기.
- `dataStorage.getStorage()` 분기 확장: `widget.type === 'to-do-list'`이면 공유 키 지정 없이도 shared storage로 라우팅 (key = projectId 또는
  `app`).
- TodoList widget에 outer `WidgetComp` 래퍼 추가 — `<ToDoInner key={scope} />`로 스코프 변경 시 remount 유도.
- debounce를 **3초 → 500ms**로 단축. 이산 동작 (체크박스 토글, 항목 추가/삭제)은 키 입력 burst가 아니라서 짧아도 부담 없음.

**수정 파일**: `src/renderer/application/useCases/widget/getWidgetApi.ts`, `src/renderer/widgets/to-do-list/widget.tsx`.
TodoList는 `settings.tsx`, `index.ts` 모두 건드릴 필요 없음.

---

## 10. 공유 구독 패턴 추상화 — `useSharedDataChangedEffect` *(2026-04-18)*

Note와 TodoList 두 위젯이 동일 구조의 브로드캐스트 리스너를 갖고 있던 걸 재사용 가능한 훅으로 분리.

```ts
useSharedDataChangedEffect(widgetType, scope, shouldSkip, reload);
// 예: Note
useSharedDataChangedEffect('note', settings.sharedKeyId, () => document.activeElement === ref.current, loadNote);
// 예: TodoList
useSharedDataChangedEffect('to-do-list', scopeForEnv(env), () => activeItemEditorState !== null, loadData);
```

설계 포인트:

- `shouldSkip`/`reload`를 `useRef`로 보관해서 subscribe useEffect가 편집 상태 변경마다 재실행되지 않음
- `scope`가 nullish면 자동 구독 스킵 (Note에 키 없을 때)
- 이벤트 이름 상수 `SHARED_DATA_CHANGED_EVENT`는 `src/renderer/base/sharedDataEvents.ts`로 중앙화 — dispatch (init.ts)와 listen (훅)
  양쪽에서 같은 상수 참조

**효과**: 각 위젯의 live-sync 코드가 21줄에서 6줄로. 새 위젯이 공유 기능을 붙일 때 한 줄이면 끝.

**수정 파일**: 신규 `src/renderer/base/sharedDataEvents.ts`, `src/renderer/widgets/sharedDataSync.ts`. 수정 `renderer/init.ts`,
`renderer/widgets/note/widget.tsx`, `renderer/widgets/to-do-list/widget.tsx`.

---

## 11. Webpage 위젯 — 동적 타이틀 (페이지 제목 + URL) *(2026-04-18)*

웹페이지 위젯의 헤더 타이틀을 사용자가 설정에서 직접 입력하지 않아도 현재 페이지의 제목·URL로 자동 표시.

### 동작

| 조건                              | 헤더 표시                       |
|-----------------------------------|---------------------------------|
| 사용자가 `coreSettings.name` 지정 | 그 이름 그대로 (우선권 유지)    |
| 미지정 + 페이지 로드됨            | `<페이지 제목> — <URL>`         |
| 미지정 + 제목/URL 한쪽만 있음     | 있는 값 하나                    |
| 미지정 + URL 비설정(초기 상태)    | 위젯 타입 기본 이름 (`Webpage`) |

포맷은 em-dash (` — `) 구분. URL 자체가 사용자 원래 의도였고, 제목만으로는 어떤 사이트인지 식별이 애매한 경우가 많아 둘 다 표시.

### 아키텍처 — widgetApi 공통 메서드 추가

새 공통 메서드 `widgetApi.setDynamicTitle(title: string | null)`. 위젯이 런타임에 자기 헤더 타이틀을 덮어쓸 수 있음. webpage 외의 위젯도 재사용 가능 (예:
file-opener가 현재 디렉터리 표시 등).

| 레이어                                                         | 변경                                                                                                                         |
|----------------------------------------------------------------|------------------------------------------------------------------------------------------------------------------------------|
| **Base** (`base/widgetApi.ts`)                                 | `WidgetApiCommon.setDynamicTitle` + `WidgetApiSetDynamicTitleHandler` 타입                                                   |
| **Use case** (`useCases/widget/setWidgetDynamicTitle.ts` 신규) | 정규화(빈 문자열→null) + 동일 값 재기록 방지로 불필요한 리렌더 차단                                                          |
| **State** (`base/state/ui.ts`, `state/app.ts`)                 | `ui.widgetDynamicTitles: Record<EntityId, string>` — **비영속**. `createPersistentAppState`에서 destructure로 제외           |
| **View model** (`ui/components/widget/widgetViewModel.ts`)     | 표시 우선순위: `coreSettings.name` → `dynamicTitle` → `type.name`                                                            |
| **Webpage widget** (`widgets/webpage/widget.tsx`)              | `page-title-updated` + `did-navigate` + `did-navigate-in-page` 3개 이벤트에서 `webview.getTitle() + getURL()` 조합해 publish |
| **Cleanup** (`useCases/widget/deleteWidget.ts`)                | 위젯 삭제 시 `widgetDynamicTitles`에서 해당 엔트리 제거 (메모리 누수 방지)                                                   |

### 까다로웠던 포인트

1. **SPA 내부 네비게이션**: `page-title-updated`만 구독하면 SPA가 URL만 바꾸고 `<title>`을 갱신 안 할 때 URL 부분이 stale. →
   `did-navigate-in-page`도 붙여 `getURL()` 재조회.
2. **webview 재시작 시 잔상**: `requireRestart`(injectedJS/userAgent 변경)로 webview 재생성될 때 이전 타이틀이 store에 남아있으면 잠깐 노출됨. →
   cleanup에서 `setDynamicTitle(null)` 호출.
3. **persist/runtime 분리**: dynamic title을 ui 슬라이스에 두되 disk에 쓰이면 삭제된 위젯의 dead key가 누적되므로 `createPersistentAppState`에서 명시적
   destructure 제외. `fixtureAppState`와 `createUiState` 양쪽에 필드 기본값 `{}` 추가.
4. **사용자 이름 우선순위**: `coreSettings.name`이 명시적으로 설정된 경우 자동값이 덮어쓰지 않도록 뷰모델에서 `coreSettings.name !== ''` 체크 선행. 빈 문자열이면
   dynamic title fallback.
5. **프리뷰 모드**: `getWidgetApiUseCase`의 `forPreview` 분기에서는 `setDynamicTitle`도 no-op 처리 (기존 `updateActionBar`/
   `setContextMenuFactory`/`exposeApi`와 동일 패턴).

**수정 파일**:

- 신규: `src/renderer/application/useCases/widget/setWidgetDynamicTitle.ts`
- 수정: `src/renderer/base/widgetApi.ts`, `src/renderer/base/state/ui.ts`, `src/renderer/base/state/app.ts`,
  `src/renderer/application/useCases/widget/getWidgetApi.ts`,
  `src/renderer/application/useCases/widget/deleteWidget.ts`, `src/renderer/ui/components/widget/widgetViewModel.ts`,
  `src/renderer/widgets/webpage/widget.tsx`, `src/renderer/init.ts`
- 테스트 업데이트: `tests/renderer/base/widgetApi.spec.ts`, `tests/renderer/application/useCases/widget/getWidgetApi.spec.ts`,
  `tests/renderer/ui/components/widget/widget.spec.tsx`, `tests/renderer/widgets/setupSut.tsx`,
  `tests/renderer/base/state/fixtures/appState.ts` (시그니처 변경 반영 + `setDynamicTitle` 모킹)

---

## 12. Webpage 위젯 헤더 텍스트 선택·복사 허용 *(2026-04-18)*

Webpage 위젯의 동적 타이틀 (페이지 제목 + URL)을 마우스로 드래그해서 블록 선택·복사 가능하게. 다른 위젯 타입은 원본 Electron UI 관용 (`body { user-select: none }`)을
그대로 유지.

### 원인

`src/renderer/ui/components/app/globals.scss`의 `body { user-select: none; }` — 드래그/리사이즈 중 실수로 텍스트가 블록 선택되는 걸 막는 Electron
UI 관용. Webpage 위젯만 예외 처리하고 나머지는 원본 동작 유지.

### 변경

1. 공용 `widget.tsx`의 최상위 `.widget` div에 `data-widget-type={widget.type}` 속성 추가 — 위젯 타입을 DOM에 노출 (기존 `data-widget-context`
   패턴과 일관).
2. `widget.module.scss`에서 `.widget[data-widget-type="webpage"] .widget-header-name`에만 `user-select: text; cursor: text;`
   적용. 기본 `.widget-header-name` 규칙에서는 제거.

뷰 모드에선 깔끔하게 선택 가능. 편집 모드에선 `WidgetLayoutItem`이 `draggable={true}`라 드래그가 우선이라 자연스럽게 선택이 안 됨 (브라우저 기본 동작, 별도 처리 불필요).

### 왜 Webpage만?

다른 위젯 (Note, TodoList, Timer 등)의 헤더 타이틀은 사용자가 직접 입력한 이름이라 복사할 일이 드묾. Webpage는 **동적 타이틀**(#11)로 현재 페이지 주소/제목을 자동으로 노출해서
"이 URL 복사" 같은 요구가 잦음. 범위를 좁혀서 원본의 UI 관용을 최대한 유지.

### 까다로웠던 포인트

- `.widget-header-name`은 공용 `widget.tsx`에서 렌더되는 DOM이라 각 위젯 타입의 개별 SCSS로는 스타일 접근 불가. 공용 SCSS에서 속성 선택자로 좁히는 게 유일한 깔끔한 방법.
- CSS 모듈 빌드 후에도 `[data-widget-type="webpage"]`는 속성 선택자라 해시되지 않음 — 의도대로 매칭됨.

**수정 파일**: `src/renderer/ui/components/widget/widget.module.scss`, `src/renderer/ui/components/widget/widget.tsx`

---

## 13. Webpage 위젯 — 새 탭은 기본 브라우저, 팝업은 계속 내부 (#3 재정립) *(2026-04-18)*

#3은 `target="_blank"` / `window.open(url)`까지 현재 webview로 눌러넣어서 "이건 새 창에서 보고 싶었는데"라는 기대를 깼음. 사용자가 원한 건 **일반 브라우저 감각**:

| 링크 종류                                                               | 실제 브라우저 | 이 포크 (이전, #3) | 이 포크 (현재)                    |
|-------------------------------------------------------------------------|---------------|--------------------|-----------------------------------|
| 일반 `<a href>` / JS 리다이렉트 / 폼 전송 / back-forward                | 현재 탭 이동  | 현재 webview 이동  | **현재 webview 이동** (변화 없음) |
| `<a target="_blank">` / 중간클릭 / Ctrl·Cmd+클릭                        | 새 탭         | 현재 webview 이동  | **기본 브라우저로 전송**          |
| `window.open(url)` (features 없음)                                      | 새 탭         | 현재 webview 이동  | **기본 브라우저로 전송**          |
| `window.open(url, '', 'popup,width=...')` 또는 disposition `new-window` | 별도 팝업 창  | Freeter 내부 팝업  | **Freeter 내부 팝업** (변화 없음) |

### 갈림길의 이유

Chromium이 `setWindowOpenHandler` 콜백에 `disposition`과 `features`를 실어서 넘겨줌. 새 탭 성격 (`foreground-tab`/`background-tab`,
features 비어있음)은 외부 브라우저로, 진짜 팝업 성격 (`new-window` 또는 features에 `popup`/`width`/`height`)은 내부로 라우팅.

**왜 팝업은 내부 유지?**
OAuth / 로그인 플로우는 `window.opener.postMessage({token: ...})`로 원래 창에 결과를 돌려줘야 함. opener 참조는 같은 Electron 프로세스 안에서만 유효. 팝업도
외부 브라우저로 밀면 통신 단절 → 로그인 실패. #3이 이걸 일부러 내부로 뒀던 이유는 유효했음.

**왜 새 탭은 외부?**
`target="_blank"` / 중간클릭은 사용자가 "이 위젯 밖에서 보고 싶다"는 신호. 현재 webview 위에 덮어씌우면 위젯 내비게이션 히스토리도 꼬이고 의도와도 안 맞음.

### 같은 프레임 이동과의 구분이 왜 공짜인가

같은 프레임 안에서 URL이 바뀌는 경우 (일반 링크 클릭, `location.href=...`, 폼 submit, back/forward)는 Chromium이 `will-navigate` 경로로 보내고
`setWindowOpenHandler`를 부르지 않음. 새 창/새 탭을 열려는 의도만 이 핸들러로 넘어옴 → 호스트 측에서 별도 감지 로직 (preload 주입, 클릭 핸들러 등) 불필요.

### 까다로웠던 포인트

- 초기 구현 (이 섹션의 첫 버전)은 "전부 외부 브라우저로" 밀어버렸는데 — OAuth 팝업이 같이 깨져서 되돌림. `rePopupFeatures`와 `BrowserWindowConstructorOptions`
  분기는 다시 살아남.
- 처음엔 webview에 preload 주입해 `<a>` 클릭을 가로챌 생각이었는데 과했음. Chromium이 같은 창 이동과 새 창/새 탭 요청을 이미 분리해서 주기 때문에
  `setWindowOpenHandler` 한 곳에서 처리 가능.
- `shell.openExternal`엔 `sanitizeUrl`을 통과시킨 URL만 넘김. javascript:/file: 등 이상한 프로토콜이 페이지에서 `window.open`으로 흘러들어올 때 방어.
- #3과의 유일한 실질적 차이는 "새 탭성 요청을 현재 webview에 덮어씌우지 않고 외부로 보낸다"는 한 줄. 팝업 처리 로직 (BrowserWindow 생성 옵션 등)은 그대로.

**수정 파일**: `src/main/infra/browserWindow/browserWindow.ts`

**정정 (2026-10-05)**: `sanitizeUrl`은 `new URL()` 파싱 여부만 보고 스킴은 거르지 않는다. 그래서 위의 "javascript:/file: 등 이상한 프로토콜 방어"는 이 시점에 성립하지 않았고, #88에서 `isAllowedExternalUrl` 검사를 추가해 막았다. 팝업 판정 코드는 `disposition === 'new-window'` 또는 features의 `popup` 단어만 검사하고 `width`, `height`는 직접 보지 않는다. 크기를 지정한 `window.open`은 Chromium이 `new-window`로 넘기므로 결과는 같다고 추정한다.

---

## 14. Top Bar 높이 축소 (60 → 48) *(2026-04-18)*

상시 노출되는 탑바가 세로 공간을 꽤 먹어서 워크스페이스 영역이 좁아지는 문제. 좌측 프로젝트 스위처 (36px)는 그대로 들어가므로 기능/클릭 타겟 축소 없음.

연동된 수치들을 같이 맞춤:

| 위치                                       | 이전        | 현재        |
|--------------------------------------------|-------------|-------------|
| `.top-bar-section` height                  | 60px        | 48px        |
| `.palette-tab` (pos-top-bar) padding       | 22px 16px   | 16px        |
| `.shelf-item-caption` height / line-height | 62px / 60px | 50px / 48px |
| `.shelf-item-widget-box` top               | 58px        | 46px        |

### 까다로웠던 포인트

- `.shelf` 가 탑바 경계를 `top: -1px / bottom: -1px` 로 덮는 구조라, shelf-item-caption 의 `height` 는 `top-bar-section + 2px` 가 돼야 함.
  단순히 60→48로만 안 되고 62→50 으로 같이 조정.
- `.shelf-item-widget-box` 는 `position: fixed` 라 뷰포트 기준 `top` 값 (탑바 하단 위치)에 연동. 탑바가 바뀌면 이것도 같이 바꿔야 hover 팝업이 붙어서 뜸.

**수정 파일**: `src/renderer/ui/components/topBar/topBar.module.scss`,
`src/renderer/ui/components/palette/palette.module.scss`, `src/renderer/ui/components/topBar/shelf/shelf.module.scss`

---

## 15. 워크플로우 탭·셸프 아이템 가로 폭 축소 *(2026-04-18)*

워크스페이스 폭이 좁은 환경에서 탭들이 필요 이상으로 자리를 차지. `min-width`만 축소하고 내부 padding은 유지:

| 요소                                             | 이전               | 현재    |
|--------------------------------------------------|--------------------|---------|
| `.workflow-switcher-item-button` (워크플로우 탭) | `min-width: 124px` | `100px` |
| `.shelf-item-caption` (탑바 셸프 아이템)         | `min-width: 120px` | `96px`  |

워크플로우 탭의 `padding: 0 48px 0 12px` 중 우측 48px는 hover 시 나오는 `.workflow-switcher-item-action-bar` 오버레이 자리라 그대로 유지. 이걸 줄이면 액션
아이콘들이 텍스트와 겹침.

**수정 파일**: `src/renderer/ui/components/workflowSwitcher/workflowSwitcher.module.scss`,
`src/renderer/ui/components/topBar/shelf/shelf.module.scss`

---

## 16. 새 위젯 기본 이름 공란 처리 *(2026-04-18)*

원본은 위젯을 만들 때마다 `Webpage 1`, `Note 2` 같은 자동 이름을 `coreSettings.name`에 박아넣었는데, 대부분의 경우 사용자는 곧바로 이름을 바꾸거나 비워놓기 때문에 기본값이 불필요.
새 위젯의 기본 이름을 **빈 문자열**로 변경. 헤더에서는 이미 `name`이 비어있을 때 위젯 타입 이름을 표시하는 로직
(`should display a widget type name, if the widget name is not set`)이 있어서 공란이어도 UI가 깨지지 않음.

### 영향 범위

네 개의 "새 위젯 생성" 경로 모두:

| 경로                                              | 트리거                           |
|---------------------------------------------------|----------------------------------|
| `addWidgetToWorkflowUseCase`                      | 워크플로우 레이아웃에 위젯 추가  |
| `addWidgetToShelfUseCase`                         | 탑바 셸프에 위젯 추가            |
| `dropOnWorktableLayoutUseCase` (palette → layout) | 팔레트에서 워크스페이스로 드래그 |
| `dropOnTopBarListUseCase` (palette → top bar)     | 팔레트에서 탑바로 드래그         |

**붙여넣기 (paste)는 건드리지 않음** — 복제 시 기존 이름을 이어받으므로 여전히 `Widget Name Copy 1` 식 중복 방지 로직이 필요.

### 까다로웠던 포인트

- `generateWidgetName`과 `getAllWidgetNamesFrom*` 유틸은 paste 플로우에서도 쓰여서 완전히 제거하진 않고, 생성 경로 네 곳의 호출만 `''`로 대체.
  `generateWidgetName`은 결과적으로 paste쪽 `cloneWidget*SubCase` 내부에서만 호출되는 형태로 남음.

**수정 파일**: `src/renderer/application/useCases/workflow/addWidgetToWorkflow.ts`,
`src/renderer/application/useCases/shelf/addWidgetToShelf.ts`,
`src/renderer/application/useCases/dragDrop/dropOnWorktableLayout.ts`,
`src/renderer/application/useCases/dragDrop/dropOnTopBarList.ts`

**테스트 업데이트**: `tests/renderer/application/useCases/dragDrop/dropOnTopBarList.spec.ts`,
`tests/renderer/application/useCases/dragDrop/dropOnWorktableLayout.spec.ts` — 새 위젯 이름 단언을 `'Type 1'` → `''`로 변경.

---

## 17. 위젯 최소 크기 일괄 축소 — 세로 1칸 허용 *(2026-04-18)*

> #121에서 원본의 최소 크기로 되돌렸다.

좁은 공간에 위젯을 납작하게 두고 싶은 경우가 많은데 기본 `minSize`의 세로가 대부분 2칸이라 불필요하게 자리 차지. 세로 최소값을 **전부 1로 내림**. 가로 (`w`)는 위젯 내부 UI
(체크박스+텍스트, 검색창 등)가 들어갈 최소 폭이라 그대로 유지.

| 위젯        | 이전 | 현재            |
|-------------|------|-----------------|
| Note        | 2×2  | **1×1**         |
| Webpage     | 2×2  | **2×1**         |
| To-Do List  | 2×2  | **2×1**         |
| Timer       | 1×2  | **1×1**         |
| Web Query   | 2×1  | 2×1 (변화 없음) |
| Commander   | 1×1  | 1×1 (변화 없음) |
| File Opener | 1×1  | 1×1 (변화 없음) |
| Link Opener | 1×1  | 1×1 (변화 없음) |

원본에서 이미 `h: 1` 동작하는 위젯들 (Commander, Web Query 등)이 있어서 그리드 시스템 상 안전. 헤더 (26px) + 바디 최소 1줄은 1칸 안에 들어감.

**수정 파일**: `src/renderer/widgets/note/index.ts`, `src/renderer/widgets/webpage/index.ts`,
`src/renderer/widgets/to-do-list/index.ts`, `src/renderer/widgets/timer/index.ts`

---

## 18. TodoList 위젯 항목 줄바꿈 *(2026-04-18)*

원본은 TodoList 항목 텍스트를 한 줄 고정 (`white-space: pre` + `text-overflow: ellipsis`)으로 처리해서 긴 내용이 **`…`로 잘려서 안 보임**. 좁은 위젯 폭에 긴
할 일을 적으면 끝이 사라지는 UX. 여러 줄로 풀어서 전체 내용이 보이도록 변경.

### 변경

| 속성                            | 이전                                                                | 현재                                                                   |
|---------------------------------|---------------------------------------------------------------------|------------------------------------------------------------------------|
| `.todo-list-item` `white-space` | `nowrap`                                                            | 제거                                                                   |
| `label` 높이                    | `height: 32px` (고정)                                               | `min-height: 32px`                                                     |
| `label` `line-height`           | `32px` (단일 줄 수직 센터링용)                                      | `1.4` (일반 다중 줄 간격)                                              |
| `label` padding                 | `0 6px`                                                             | `6px` (위아래 숨통)                                                    |
| 텍스트 `span`                   | `text-overflow: ellipsis` + `overflow: hidden` + `white-space: pre` | `white-space: pre-wrap` + `overflow-wrap: break-word` + `min-width: 0` |

### 까다로웠던 포인트

- `span:last-child`에 `min-width: 0` 추가 — flex child는 기본 `min-width: auto`라 내용이 컨테이너보다 커도 축소/줄바꿈이 안 됨. flexbox에서 자식 텍스트
  래핑 시 자주 놓치는 함정.
- `white-space: pre` 그대로 두지 않고 `pre-wrap`으로 변경 — 기존 의도 (공백 보존)는 유지하면서 wrap만 허용.
- `overflow-wrap: break-word`로 타협 — `anywhere`는 공격적이라 단어 중간 칼같이 자름. `break-word`는 "단어가 통째로 안 들어갈 때만 쪼갬"이라 URL이나 비어있는 토큰이
  박힐 때 깔끔.
- 편집 input (`<input type="text">`)은 단일 줄 고유 특성이라 별도 작업 없음. 표시 상태에서만 여러 줄.

**수정 파일**: `src/renderer/widgets/to-do-list/widget.module.scss`

---

## 19. Shelf 위젯 호버 팝업 높이 축소 (300×300 → 300×150) *(2026-04-18)*

탑바 셸프에 마우스 올리면 나오는 위젯 프리뷰 팝업 크기가 `shelfItemViewModel.ts`에 **하드코딩된 300×300px**. #17에서 위젯 `minSize`를 세로 1까지 내렸지만 이건 워크스페이스
그리드 기준이고 셸프 팝업은 별도 경로라 영향 없었음. 대부분 위젯 내용이 가로로 길쭉한 편이라 **세로만 절반 (150px)** 으로 줄이고 가로는 300px 유지.

```ts
// src/renderer/ui/components/topBar/shelf/shelfItemViewModel.ts
const hPx = 150;  // was 300
const wPx = 300;  // unchanged
```

사용자 설정은 아직 없음 — 필요해지면 셸프 위젯별 설정이나 전역 설정으로 노출 가능. 지금은 상수만 조정.

**수정 파일**: `src/renderer/ui/components/topBar/shelf/shelfItemViewModel.ts`

---

## 20. 기본 글로벌 단축키 변경 (`Ctrl/Cmd+Shift+F` → `Ctrl/Cmd+Shift+Space`) *(2026-04-18)*

원본 Freeter의 기본 hotkey가 `Ctrl/Cmd+Shift+F`인데 이 포크도 같은 값이라 **두 앱 동시 실행 시 OS 레벨에서 하나만 등록**되는 문제. `CmdOrCtrl+Shift+Space`로
변경.

- 선택지 (`getMainHotkeyOptions`)에는 이미 `Ctrl+Shift+Space`가 포함돼 있어서 UI 추가 작업 없음. 기본값
  (`createUiState().appConfig.mainHotkey`)만 교체.
- **기존 사용자에게는 영향 없음** — 저장된 설정이 우선이라 이미 원하는 단축키를 설정해뒀다면 그대로 유지. 최초 실행 시에만 새 기본값 적용.
- 원본을 그대로 쓰고 싶으면 Settings에서 수동으로 고르면 됨.

**수정 파일**: `src/renderer/base/state/ui.ts` (`createUiState()` 내 `mainHotkey`)

---

## 21. Link/File Opener 위젯 — 콘텐츠 기반 자동 아이콘 *(2026-04-18)*

Link Opener / File Opener 버튼을 여러 개 놔두면 전부 똑같은 기본 아이콘이라 "이게 어느 링크·파일이더라" 구분이 안 되는 문제. 설정된 대상 (URL · 파일 경로)을 기준으로 **런타임에
자동으로 의미 있는 아이콘**을 뽑아서 버튼에 표시.

### 동작

| 위젯        | 아이콘 소스                                                                                                                                       | 실패/없음 시         |
|-------------|---------------------------------------------------------------------------------------------------------------------------------------------------|----------------------|
| Link Opener | ① `<origin>/favicon.ico` 직접 페치 → ② 실패 시 `<origin>/` HTML에서 `<link rel="icon\|apple-touch-icon\|shortcut icon">` 파싱 후 우선순위 순 페치 | 기존 "외부 링크" SVG |
| File Opener | 첫 경로에 대한 `Electron.app.getFileIcon()` (OS 네이티브)                                                                                         | 기존 파일/폴더 SVG   |

사용자 설정은 없음 — URL·경로만 바꿔도 자연히 아이콘이 바뀜. "URL이 비어 있으면" 같은 미설정 상태에서는 원래 안내 문구가 그대로 뜨므로 기존 UX와 충돌 없음.

### 아키텍처 — 새 `icon` widget capability

`widgetApi.icon.{getFileIcon, getFavicon}` 모듈을 신규로 추가. file-opener·link-opener 모두 `requiresApi: ['shell', 'icon']`로 선언.

| 레이어                                                                                | 변경                                                                                                                                                                                                                         |
|---------------------------------------------------------------------------------------|------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| **Common** (`common/ipc/channels.ts`)                                                 | `ipcGetFileIconChannel` / `ipcGetFaviconChannel` 채널·타입 쌍 추가                                                                                                                                                           |
| **Main infra** (`main/infra/iconProvider/iconProvider.ts` 신규)                       | `Electron.app.getFileIcon(path, {size:'normal'}).toDataURL()` + favicon용 `fetch('<origin>/favicon.ico')`. 응답 크기 상한(256KB), 타임아웃(4s), 리다이렉트 횟수 제한(3), 매직 바이트로 MIME 추정 (PNG/JPEG/GIF/WebP/ICO/SVG) |
| **Main use case** (`main/application/useCases/icon/{getFileIcon,getFavicon}.ts` 신규) | 입력 검증(empty, url sanitize) 후 provider 위임. 전 경로 try/catch로 예외 삼켜 null 반환                                                                                                                                     |
| **Main controller** (`main/controllers/icon.ts` 신규)                                 | 두 채널을 use case로 연결                                                                                                                                                                                                    |
| **Renderer infra** (`renderer/infra/iconProvider/iconProvider.ts` 신규)               | `electronIpcRenderer.invoke`로 main에 위임                                                                                                                                                                                   |
| **Renderer base** (`base/widgetApi.ts`)                                               | `WidgetApiModules.icon` 추가 → `WidgetApiModuleName` 유니온 자동 확장                                                                                                                                                        |
| **Renderer use case** (`useCases/widget/getWidgetApi.ts`)                             | `icon` 모듈 팩토리 + `iconProvider` Deps 추가                                                                                                                                                                                |
| **UI 컴포넌트** (`ui/components/basic/button/button.tsx`)                             | `iconImgSrc?: string` prop 추가. 있으면 `<SvgIcon>` 대신 `<img>` 렌더. `object-fit: contain`으로 비율 유지, `size='Fill'` 규칙(최대 48×48) 그대로 재사용                                                                     |
| **Widgets** (`widgets/link-opener/widget.tsx`, `widgets/file-opener/widget.tsx`)      | 첫 URL/경로를 `iconKey`로 삼아 `useEffect`에서 1회 페치, 결과 state에 저장. `Button`에는 `iconSvg`(기본값) + `iconImgSrc`(동적) 둘 다 전달 — Button이 imgSrc 유무로 자동 분기                                                |

### 성능 · 안전성 포인트

1. **캐시 정책 (main 측, 세션 스코프)**: 파일 아이콘/favicon 둘 다 평범한 `Map<key, string | null>` 하나씩. 성공이든 실패든 결과를 프로세스 생존 동안 그대로 기억. 같은
   링크/파일 여러 개 놔도 Electron/network 호출은 path·origin 당 최대 1회. 디스크 영속화·LRU 캡·negative TTL 같은 건 **의도적으로 없음** — 단순함이 우선이고, 앱
   재시작 비용은 실사용상 미미. ([지표 근거] 데스크톱 런처 성격상 유니크 origin이 수십 개 수준이라 Map이 커져 문제 된 적 없음.)
2. **"유저 클릭 = 재시도" 정책**: 실패가 영구 캐시된다는 건 뒤집어 말하면 **네트워크가 일시적으로 불안정했을 때 영영 기본 SVG에 갇힐 수 있다**는 뜻. 그래서 위젯 버튼을 실제로 클릭했을 때
   `bypassCache: true`로 백그라운드 재시도를 같이 건다 — 성공하면 아이콘이 교체되고, 실패하면 원래대로. Fire-and-forget이라 open 동작을 블록하지 않음. "자동으로 N분마다
   재시도"보다 유저 의도가 실제로 있는 순간에만 비용 지불하는 쪽이 예측 가능.
3. **in-flight dedup**: 동시에 같은 키로 두 위젯이 요청하면 하나의 Promise 공유 (`inflight<...>` Map). 렌더 초기에 위젯 여러 개가 한꺼번에 깨어나도 스파이크 방지.
3. **사이즈/타임아웃 상한**: favicon은 `content-length`와 누적 수신량 둘 다 체크해서 악성/거대 응답 차단. 4초 타임아웃 (AbortController).
4. **MIME 검증**: content-type만 믿지 않고 첫 바이트 매직넘버로도 이미지 여부 판정. 비-이미지 응답은 버리고 null 반환.
5. **http/https 한정**: `new URL(...)` 로 파싱 후 protocol 화이트리스트. data:/ftp:/javascript: 등 차단.
6. **실패 시 앱 안 죽게**: 모든 경로에 try/catch → 최악의 경우 null만 돌아오고 위젯은 기존 SVG 그대로 표시. 사용자 시점에서는 "약간 늦게 예쁜 아이콘이 생기거나, 영영 생기지 않거나" 둘
   중 하나.

### 까다로웠던 포인트

1. **`<use href={svg}>` vs `<img src={dataUri}>`**: 기존 `SvgIcon`은 webpack svg-sprite-loader가 생성한 레퍼런스를 `<use>`로 참조. data
   URI (raster base64)는 이 경로로 못 들어감. Button 레벨에서 두 렌더 모드를 분기하는 쪽이, 위젯이 Button을 우회해 자체 `<button><img></button>`를 쓰는 쪽보다
   재사용성 ↑.
2. **`Fill` 사이즈 규칙 그대로 적용**: 기존 SCSS가 `.button-icon { width: 100%; height: 100%; max-*: 48px }` 를 이미 가지고 있어서 `<img>`에도
   같은 클래스 붙이면 크기는 자동. 단 `object-fit: contain` 한 줄만 추가해서 raster 아이콘이 정사각형이 아닐 때 비율 유지.
3. **HTML `<link>` 파싱 폴백 (초기 릴리스 직후 추가)**: 초기 구현은 `<origin>/favicon.ico` 직접 페치만 했음. 실제 사용 중
   Notion/makelapo/hometax.go.kr/logo.ideachefs.com 등에서 아이콘 안 뜨는 케이스 발견. 이유는 (a) SPA/정적 사이트가 `/favicon.ico`를 루트에 안 두고
   `<link rel="icon" href="/favicon-32x32.png">`로만 선언하거나, (b) WAF/UA 게이팅으로 Node 기본 UA (`node/undici`)를 차단해 HTML 에러 페이지를
   돌려주는 경우. 두 경로로 해결:

- **Chrome UA 헤더 추가**: 모든 fetch에 `Electron.app.userAgentFallback`(이미 `main/index.ts:121`에서 Chrome UA로 세팅됨) 또는 하드코딩
  fallback을 `User-Agent`로 실어 보냄. WAF 우회 + 일반적인 익명 fetch 호환성.
- **HTML 파싱 2차 폴백**: `/favicon.ico`가 null을 리턴하면 `<origin>/` HTML을 받아 첫 64KB 안의 `<link>` 태그를 regex로 스캔. `<head>`는 거의 항상
  앞쪽 수십 KB에 들어있어서 전체 파싱 불필요. 후보 우선순위: **apple-touch-icon > icon > shortcut icon**, 같은 rel 내에선 `sizes` 값이 큰 순.
  `apple-touch-icon`(보통 180+)이 Fill 버튼 (최대 48×48)에 다운스케일됐을 때 16×16 classic icon 업스케일보다 훨씬 선명해서 기본 선호.

4. **SVG magic-byte 오탐 수정**: 초기 구현은 `bytes[0]===0x3c && (bytes[1]===0x3f || bytes[1]===0x73)`로 `<?` 또는 `<s`만 체크. HTML 에러
   페이지가 `<script>` / `<style>`로 시작하면 **SVG로 오판**됐음. 규칙을 "첫 512바이트 안에서 `/<svg\b[^>]*>/i` 매치"로 교체. 이게 HTML 폴백과 맞물리면 중요한데,
   잘못 태깅된 HTML이 `image/svg+xml`로 캐시돼 렌더 시 깨진 그림이 나오는 걸 방지.
5. **Third-party 아이콘 서비스 미사용**: Google s2/favicons 같은 서비스가 편하지만 모든 URL을 외부에 보내는 구조라 프라이버시 리스크. 데스크톱 런처 성격 상 대상 origin에
   직접 HTTP 요청만 보내는 쪽이 깔끔.
6. **path/URL key 로 refetch 타이밍 동기화**: 설정 편집 중에는 `paths`/`urls`가 계속 바뀌므로 `useEffect` dep을 `paths[0]`·`urls[0]` 한 개로 좁혀서
   불필요한 재호출 최소화. type (File↔Folder) 전환도 dep에 포함해야 같은 경로라도 아이콘 재조회됨 (단, 실제로는 경로 자체가 바뀌는 케이스가 더 많음).
7. **CSP `img-src`에 `data:` 추가 필요**: 렌더러 `index.ejs`의 CSP가 원본 그대로 `img-src *`였음. 스펙상 `*`는 http/https/ws/wss/self 계열만
   매치하고 `data:` 스킴은 **명시적으로 선언해야** 허용됨. 처음 구현 직후 `"Loading the image '<URL>' violates ... img-src *"` 경고가 떴고
   `img-src * data:;`로 고쳐서 해결. 다른 스킴 (blob:, filesystem:)은 이 기능엔 불필요해서 추가 안 함.

### 수정 파일

- **신규**
  - `src/main/application/interfaces/iconProvider.ts`
  - `src/main/infra/iconProvider/iconProvider.ts`
  - `src/main/application/useCases/icon/getFileIcon.ts`
  - `src/main/application/useCases/icon/getFavicon.ts`
  - `src/main/controllers/icon.ts`
  - `src/renderer/application/interfaces/iconProvider.ts`
  - `src/renderer/infra/iconProvider/iconProvider.ts`
- **수정**
  - `src/renderer/index.ejs` (CSP `img-src *` → `img-src * data:`)
  - `src/common/ipc/channels.ts` (IPC 채널/타입 2종 추가)
  - `src/main/index.ts` (provider/usecase/controller 조립)
  - `src/renderer/init.ts` (iconProvider 주입)
  - `src/renderer/base/widgetApi.ts` (WidgetApiModules.icon 추가)
  - `src/renderer/application/useCases/widget/getWidgetApi.ts` (icon 모듈 팩토리 + Deps)
  - `src/renderer/ui/components/basic/button/button.tsx` / `button.module.scss` (`iconImgSrc` prop + `object-fit`)
  - `src/renderer/widgets/link-opener/index.ts`, `widget.tsx`
  - `src/renderer/widgets/file-opener/index.ts`, `widget.tsx`
- **테스트**
  - 신규: `tests/main/application/useCases/icon/getFileIcon.spec.ts`, `getFavicon.spec.ts`,
    `tests/main/controllers/icon.spec.ts`, `tests/renderer/infra/iconProvider/iconProvider.spec.ts`
  - 신규 mock: `tests/main/infra/mocks/iconProvider.ts`, `tests/renderer/infra/mocks/iconProvider.ts`
  - 수정: `tests/renderer/application/useCases/widget/getWidgetApi.spec.ts` (icon 모듈 케이스),
    `tests/renderer/widgets/setupSut.tsx` (widgetApi mock에 icon 추가)

**정정 (2026-10-05)**: 위 표의 "리다이렉트 횟수 제한(3)"은 코드에 없다. `fetchBytes`는 처음 커밋부터 `redirect: 'follow'`로 리다이렉트를 `fetch` 기본 동작에 맡긴다.

---

## 22. Link/File Opener 동적 타이틀 *(2026-04-18)*

#16에서 새 위젯의 기본 이름을 공란으로 바꾸고 나서 헤더는 위젯 타입 이름 (`Link Opener` / `File Opener`)만 노출됨. #21에서 아이콘은 콘텐츠 기반으로 구분되게 했지만 헤더 텍스트는
여전히 같아서, 여러 개 놓으면 이름만으론 어느 링크·어느 경로인지 알 수 없음. #11이 Webpage에 이미 깔아둔 `widgetApi.setDynamicTitle` 인프라를 그대로 재사용해서 헤더도 첫
URL·첫 경로 기준으로 자동 표시.

### 동작

| 위젯        | 사용자가 이름 지정 | 이름이 공란일 때                      |
|-------------|--------------------|---------------------------------------|
| Link Opener | 그 이름            | 첫 URL의 `host` (예: `github.com`)    |
| File Opener | 그 이름            | 첫 경로의 basename (예: `report.pdf`) |

여러 개면 `"(+N)"` 접미사. `github.com (+2)` / `report.pdf (+2)` 처럼 개수가 숨지 않게 노출. 사용자 이름이 있으면 뷰모델 (`widgetViewModel.ts`)의
`coreName !== ''` 우선 규칙으로 양보 — #11과 동일한 정책.

### 구현

두 위젯 모두 `useEffect`로 `setDynamicTitle` 호출, unmount·설정 변경 시 `null` 리셋:

- **Link Opener** (`widgets/link-opener/widget.tsx`): 첫 URL을 `sanitizeUrl` → `new URL(...)` → `.host` 파싱. 파싱 실패 시 (예:
  `":"`) 원문 그대로 노출해서 디버깅 단서는 남김.
- **File Opener** (`widgets/file-opener/widget.tsx`): `split(/[/\\]/)`로 Windows·POSIX 구분자 모두 처리한 뒤 마지막 non-empty 세그먼트를
  basename으로. 트레일링 슬래시 (`/home/me/Documents/` → `Documents`)도 자연 처리.

활성 타입 (`type`)이 Folder인데 `folders`가 비어 있으면 `files`에 값이 있어도 `null` 반환 — 화면에 안 보이는 쪽 값이 헤더로 새어나가지 않게.

### 까다로웠던 포인트

- `useEffect`의 dep을 `settings.urls` / `[files, folders, type]`로 좁혀서 불필요한 재호출 최소화. 내부에서 다시 filter하는 게 dep을 필터링된 배열로 두는
  것보다 가볍고 안전 (배열 identity가 렌더마다 달라지면 매번 useEffect 돌음).
- 두 위젯 모두 `requiresApi: ['shell', 'icon']`만 선언돼 있어서 `setDynamicTitle`은 `WidgetApiCommon`에 속해 별도 capability 추가가 필요 없음. 이미
  깔아둔 인프라의 효용이 바로 나옴.

**수정 파일**: `src/renderer/widgets/link-opener/widget.tsx`, `src/renderer/widgets/file-opener/widget.tsx`

**테스트 업데이트**: `tests/renderer/widgets/link-opener/widget.spec.ts` (+4),
`tests/renderer/widgets/file-opener/widget.spec.ts` (+4) — 단일/다중/파싱 실패/공란 케이스.

---

## 23. Webpage 위젯 액션바에 Copy URL 버튼 추가 *(2026-04-18)*

기존에는 Webpage 위젯에서 현재 URL을 복사하려면 위젯 본문 우클릭 → "Copy current address" 컨텍스트 메뉴를 거쳐야 했음 (`actions.ts`에 `copyCurrentAddress`와
라벨 상수는 원본부터 있었지만 액션바에는 노출 안 돼 있었음). 타이틀바 우측 액션바에 버튼 하나 추가해서 **한 번 클릭**으로 복사 가능하게.

### 배치

```
HOME · BACK · FORWARD · RELOAD(·AUTO-RELOAD) · [COPY-URL] · OPEN-IN-BROWSER
```

`OPEN-IN-BROWSER` 바로 왼쪽. 둘 다 "현재 URL"을 대상으로 하는 동작이라 묶어두는 게 자연스럽고, 왼쪽 내비게이션 그룹과 시각적으로도 분리됨.

### 구현

1. 신규 아이콘 `src/renderer/widgets/webpage/icons/copy-url.svg` — 14×14 viewBox, `fill:currentColor`, `fill-rule:nonzero`. 두
   개의 고리가 교차하는 체인-링크 형태 (두 원 + 안쪽 구멍 각각, CW 외곽·CCW 내곽으로 감아서 nonzero 규칙으로 구멍 효과). **대각선 `/` 방향**으로 45° 기울여 배치
   (`<g transform="rotate(-45)">` 래핑). 노션·구글 독스 등에서 "링크 복사"에 쓰는 관용 아이콘이라 한눈에 "URL 복사"로 읽힘. "복사 (두 문서 겹침)" 대신 "링크"를 택한
   이유: 이 버튼 바로 오른쪽 `OPEN-IN-BROWSER`도 화살표 아이콘이라 URL 의미 계열끼리 모이는 쪽이 시각적으로 일관됨. 외곽 반경 3.1 / 내곽 반경 1.2로 팔 두께 1.9 — 이웃하는
   `home` / `reload` / `open-in-browser` 아이콘의 "솔리드한 채움" 질감에 맞도록 얇지 않게 잡음 (초기 Material 기반 렌더는 팔 두께 1.1이라 이웃 대비 희미했음).
2. `icons/index.ts`에 `copyUrlSvg` 재-export.
3. `actionBar.ts`의 `createActionBarItems`에 `id: 'COPY-URL'` 아이템 삽입 — `doAction`은 기존
   `copyCurrentAddress(elWebview, widgetApi)` 재사용. 이미 Webpage 위젯의 `requiresApi`에 `clipboard`가 들어있어서 capability 추가 불필요.

### 까다로웠던 포인트

- 특별히 없음. 기존 액션/라벨/capability가 전부 갖춰져 있었고, 액션바 아이템 배열에 한 줄 끼워넣는 수준. 아이콘 하나만 새로 그리면 끝나는 작업이었던 게 "이미 인프라가 잘 깔려있구나" 확인.

**수정 파일**:

- 신규: `src/renderer/widgets/webpage/icons/copy-url.svg`
- 수정: `src/renderer/widgets/webpage/icons/index.ts`, `src/renderer/widgets/webpage/actionBar.ts`

---

## 24. Webpage 위젯 — 확대/축소 단축키 + 액션바 버튼 *(2026-04-18)*

Webpage 위젯에서 페이지 확대·축소를 단축키와 액션바 버튼으로 즉시 조작. 기존 컨텍스트 메뉴의 Zoom 서브메뉴 (#8의 `zoomPage`)는 우클릭 + 값 선택이 필요해서 일상 사용엔 번거로움.

### 인터페이스

| 입력                                      | 동작                 |
|-------------------------------------------|----------------------|
| `CmdOrCtrl+Shift+=` (`+`) / 숫자패드 `+`  | 다음 프리셋으로 확대 |
| `CmdOrCtrl+-`                             | 이전 프리셋으로 축소 |
| `CmdOrCtrl+0`                             | 100% 리셋            |
| `CmdOrCtrl + 휠 위로`                     | 확대 한 단계         |
| `CmdOrCtrl + 휠 아래로`                   | 축소 한 단계         |
| 액션바 **+** / **−** 버튼 (돋보기 아이콘) | 확대 / 축소 한 단계  |

프리셋 사다리 (기존 컨텍스트 메뉴와 동일): `25 / 33 / 50 / 75 / 80 / 90 / 100 / 110 / 125 / 150 / 175 / 200 / 250 / 300 / 400 / 500 %`.

액션바 순서: `HOME · BACK · FORWARD · RELOAD · **ZOOM-OUT · ZOOM-IN** · COPY-URL · OPEN-IN-BROWSER`. 네비게이션 그룹 바로 다음, URL 그룹
바로 앞 — 뷰 조작 (확대)을 중간에 두는 구성. 아이콘은 표준 돋보기 (annulus + 대각선 손잡이) 안에 `−` / `+` 심볼을 삽입해 의미가 즉시 전달되도록.

### 액션바 RELOAD는 zoom도 100%로 리셋

사용자 요청으로 추가 — 액션바 **RELOAD 버튼 클릭 시 `setZoomFactor(1)` 선행 후 reload**. "새로고침 = 일반 상태로 시작" UX 기대에 부합. 적용 범위는 **의도적으로 좁게**:

| 경로                                   | zoom reset 동반?                                   |
|----------------------------------------|----------------------------------------------------|
| 액션바 RELOAD 버튼                     | ✅                                                 |
| 컨텍스트 메뉴 "Reload" / "Hard reload" | ❌ (정밀 작업용, 현재 줌 유지)                     |
| auto-reload 주기 타이머                | ❌ (백그라운드 반복이라 중간에 줌 리셋하면 성가심) |
| `CmdOrCtrl+R` 등 외부 단축키           | ❌ (이 프로젝트엔 바인딩 없음)                     |

Chrome/Firefox 관용에 비해선 살짝 비표준 (일반 브라우저는 reload가 zoom 유지). 하지만 Freeter webpage 위젯은 특정 페이지에 임시로 줌하는 용도가 많아서 "F5 = 다 원래대로"가
더 자연스러운 workflow라는 판단.

**상태는 현재 webview 세션에만 유효** — 새로고침은 유지되지만 userAgent 변경 등으로 webview가 재생성되면 100%로 초기화. 기존 컨텍스트 메뉴 동작과 일관. 설정 저장·복원은 별도 범위.

### 아키텍처

세 개 경로를 한 헬퍼 트리오 (`zoomStepIn` / `zoomStepOut` / `zoomReset`, `actions.ts`)로 수렴. 둘 다 기존 인프라를 확장 재사용했고 신규 preload 번들은 필요
없었음.

| 입력        | 경로                                                                                                                                                                                                                                                            | 이유                                                                                                                                                                                  |
|-------------|-----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| Keyboard    | main `before-input-event` → 신규 IPC `ipcZoomWebpageChannel` (wc.id 동반) → renderer `init.ts`가 `CustomEvent('freeter:webpage-zoom')` 발행 → webpage `widget.tsx`가 자기 `getWebContentsId()` 매치 시 헬퍼 호출                                                | #6 Ctrl+Tab과 동일 패턴. `before-input-event`는 키보드만 지원하고 preventable이라 guest 페이지가 `+/-`를 소비하기 전에 가로챌 수 있음                                                 |
| Wheel       | `dom-ready`에 webview 안으로 짧은 JS 인젝션 (`executeJavaScript`) → Ctrl/Cmd+휠을 capturing 리스너로 `preventDefault` 후 `console.log('__FREETER_WEBPAGE_ZOOM_WHEEL__', deltaY)` → 호스트의 `webview.on('console-message')`에서 magic prefix 매치하여 헬퍼 호출 | `before-input-event`는 wheel 지원 안 함. preload 번들 추가 없이 guest→host 신호를 보내는 가장 가벼운 방법이 console-message 통로. 매직 prefix가 길고 유니크해서 일반 로그와 충돌 없음 |
| 액션바 버튼 | 기존 actionBar 구조 재사용 — `ActionBarItem.doAction`에서 바로 `zoomStepIn/Out(elWebview)` 호출                                                                                                                                                                 | 가장 직관적 경로. IPC·이벤트 없이 renderer 내 동기 호출로 끝남                                                                                                                        |

### 신규/변경 코드

| 파일                                               | 역할                                                                                                                                                |
|----------------------------------------------------|-----------------------------------------------------------------------------------------------------------------------------------------------------|
| `src/renderer/widgets/webpage/actions.ts`          | `zoomLevels` 상수 + `zoomStepIn` / `zoomStepOut` / `zoomReset` 헬퍼 (epsilon 0.001로 FP 드리프트 방어)                                              |
| `src/common/ipc/channels.ts`                       | `ipcZoomWebpageChannel` + `IpcZoomWebpageDirection` 타입                                                                                            |
| `src/main/infra/browserWindow/browserWindow.ts`    | 기존 Tab 핸들러에 zoom 분기 추가. `=`와 `+` 둘 다 "확대"로 매치 (키보드 종류 무관)                                                                  |
| `src/renderer/init.ts`                             | IPC 수신 → `CustomEvent` 발행. 기존 `ipcSharedDataChangedChannel` 라우팅 바로 위에 배치                                                             |
| `src/renderer/widgets/webpage/zoomEvents.ts`(신규) | 이벤트 이름/detail 타입 중앙화 (dispatch측 init.ts와 listen측 widget.tsx 양쪽 참조)                                                                 |
| `src/renderer/widgets/webpage/widget.tsx`          | `dom-ready`에서 zoom-wheel 인젝션 + `console-message` 리스너 + zoom CustomEvent 리스너. webContentsId 매치로 다른 webpage 위젯의 포커스와 충돌 방지 |

### 까다로웠던 포인트

1. **capture + passive:false**: wheel 가로챌 때 `{ capture: true, passive: false }` 필수. 기본 passive true로 붙이면
   `preventDefault()` 무시되어 Chromium이 그대로 guest 스크롤로 처리. capture 없으면 guest 페이지의 내부 wheel 핸들러 (Google Docs 등)가 먼저 소비.
2. **`=` 키는 `before-input-event`에 안 오는 경우 있음**: 초기 구현은 `input.key === '=' || input.key === '+'` 둘 다 매치했으나, Windows + 특정
   키보드 레이아웃/IME 조합에서 Shift 없는 `Ctrl+=`가 호스트로 안 들어오는 걸 실사용 중 발견. 원인은 Chromium/Electron이 해당 키를 호스트 프로세스로 전달하기 전 단계에서 소비하는
   걸로 추정 (메뉴 accelerator는 아님 — 앱 메뉴엔 zoom 관련 바인딩 없음). 확실히 동작하는 경로만 남기려고 `input.key === '+'` 만 매치 (Shift 필수). Chrome의
   `Cmd+Shift+=` accelerator와도 일치. 숫자패드 `+` 역시 shift 없이 `+`로 들어와 자동 커버.
3. **webContentsId 매칭 타이밍**: `webview.getWebContentsId()`는 attach 이전에 호출하면 예외. `webviewIsReady`(dom-ready 이후 `true`)로
   가드한 뒤 try/catch까지 이중 방어. 매 렌더가 아니라 ready 한 번만 id 읽고 클로저에 보관.
4. **매직 prefix 파싱 방어**: `console.log('__FREETER...', deltaY)`는 `"__FREETER... <number>"` 포맷으로 합성되지만 어떤 사이트가 동일 문자열로 로그
   찍는 경우에 대비. prefix 매치 후 `Number(...)` + `Number.isFinite` 검증, `deltaY === 0`은 무시 (수동 호출 방어).
5. **guest 페이지 오류로 인젝션 실패 무시**: `executeJavaScript(...).catch(() => undefined)` — 일부 사이트가 strict CSP 또는 이상한 상태에서
   throw하더라도 위젯 전체가 깨지지 않도록. 그래도 키보드 경로는 계속 작동.
6. **Cmd+Tab은 건드리지 않음**: 기존 Ctrl-only Tab 핸들러는 `!input.meta` 가드 그대로 유지. zoom 쪽만 `input.control || input.meta` 허용 —
   macOS에서 Cmd+= / Cmd+-가 표준이고, Cmd+Tab은 OS 앱 스위처라 침범하면 안 됨.

### 제한 사항

- Ctrl+휠의 console.log pollution — 사용자가 직접 DevTools 열어 webview 내부 디버깅 시 magic prefix 메시지가 섞임. 빈도는 휠 이벤트당 1회라 미미하지만 미관상
  아쉬움. 없애려면 webview 전용 preload 번들을 추가해 `ipcRenderer.sendToHost`로 바꾸면 되는데, 빌드·설정 배선 비용이 큼. 필요해지면 후속 이슈로.
- 웹사이트의 자체 Ctrl+휠 핸들러 (예: 지도·CAD) — capture 단계에서 먼저 소비하므로 해당 사이트 기능이 안 먹힘. 지금은 webpage 위젯 공통이지만 만약 트러블이 잦으면 도메인별 예외 리스트로
  끌 수 있음.

### 수정 파일

- **신규**: `src/renderer/widgets/webpage/zoomEvents.ts`, `src/renderer/widgets/webpage/icons/zoom-in.svg`,
  `src/renderer/widgets/webpage/icons/zoom-out.svg`, `tests/renderer/widgets/webpage/actions.spec.ts`
- **수정**: `src/renderer/widgets/webpage/actions.ts` (헬퍼 + labelZoomIn/Out), `src/renderer/widgets/webpage/actionBar.ts`
  (ZOOM-OUT/ZOOM-IN 항목), `src/renderer/widgets/webpage/icons/index.ts` (zoomIn/OutSvg export),
  `src/common/ipc/channels.ts`, `src/main/infra/browserWindow/browserWindow.ts`, `src/renderer/init.ts`,
  `src/renderer/widgets/webpage/widget.tsx`, `tests/renderer/widgets/webpage/actionBar.spec.ts` (zoom 버튼 케이스 +2)

---

## 25. Webpage 위젯 — 키보드 단축키: Open in Browser · 뒤로/앞으로 *(2026-04-22)*

Webpage 위젯에 **포커스가 있을 때** 반응하는 키보드 단축키 세 개 추가. 모두 webview 내부 guest 페이지로 이벤트가 가기 전에 가로채므로 지연 없이 즉시 동작.

### 인터페이스

| 입력          | 동작                                                                                |
|---------------|-------------------------------------------------------------------------------------|
| `CmdOrCtrl+T` | 현재 페이지 URL을 **시스템 기본 브라우저**로 열기 (액션바 "Open in Browser"와 동일) |
| `Alt+←`       | 히스토리 **뒤로** (`canGoBack()`일 때만)                                            |
| `Alt+→`       | 히스토리 **앞으로** (`canGoForward()`일 때만)                                       |

기존 입력 경로 — 액션바 버튼 (BACK/FORWARD/OPEN-IN-BROWSER) + 컨텍스트 메뉴 + 마우스 X1/X2 버튼 (#4) — 은 그대로 병존.

### 왜 이 키 조합?

- **`Ctrl+T`**: 브라우저의 "새 탭" 니모닉을 차용 — 이 위젯에서 "URL을 진짜 브라우저로 넘긴다"는 의미가 자연스럽게 연결. `Ctrl+B`(Browser) 같은 단일 글자 후보도 있었으나
  Notion/Slack/Google Docs 등에서 **굵게 (bold) 단축키**와 겹쳐서 기각. 생산성 앱들은 반대로 `Ctrl+T`는 기본 바인딩을 비워 두기 때문에 (브라우저가 새 탭으로 이미 점유)
  하이재킹 비용이 사실상 없음.
- **`Alt+←/→`**: Chrome/Firefox/Edge/Safari의 공통 관용. 별도 학습 없음.

### 아키텍처

셋 다 **main 프로세스 내부 처리**로 완료 — IPC 없음. 기존 `wc.on('before-input-event', ...)` 블록 (#6 Ctrl+Tab, #24 zoom용)에 분기 추가.

| 단축키   | main에서 직접 할 수 있는 이유                                                                                                                |
|----------|----------------------------------------------------------------------------------------------------------------------------------------------|
| `Ctrl+T` | `wc.getURL()`로 URL 얻고 `shell.openExternal(sanitizeUrl(url))` 호출 — renderer 상태 불필요                                                  |
| `Alt+←`  | `wc.navigationHistory.canGoBack()` + `goBack()`. widget.tsx의 `did-navigate` 리스너가 자동으로 `refreshActions()` 돌려 액션바 활성 상태 갱신 |
| `Alt+→`  | 위와 동일(forward 방향)                                                                                                                      |

반면 #24 zoom은 DOM API (`webviewEl.setZoomFactor`)가 필요해서 main→IPC→renderer→CustomEvent→widget 경로를 돌아야 했음. 이번 세 기능은
Electron의 `WebContents` API만으로 완결되어 경로가 훨씬 짧음.

### 까다로웠던 포인트

1. **`input.code === 'KeyT'` vs `input.key === 't'`**: Caps Lock이 켜져 있거나 비-QWERTY 레이아웃에서 `input.key`는 't'/'T'가 뒤집히거나 엉뚱한
   문자가 올 수 있음. `.code`는 물리 키 기준이라 레이아웃·Caps Lock 무관하게 항상 `KeyT`. 기존 `+/-/0` zoom 키는 `.key`를 그대로 사용 중이지만 — 문자 입력 영향을 받는 건
   letter 키뿐이라 거기만 `.code`로 전환.
2. **Alt 단독 분기의 위치**: 기존 핸들러는 `primaryMod = ctrl || meta`를 체크한 뒤 Alt면 즉시 리턴하는 구조 (zoom이 Alt 섞이면 안 되기 때문). Alt+←/→ 처리는 그
   `primaryMod` 가드 **앞**에 놓아야 Alt-only 조합이 흘러들어옴. Ctrl/Meta/Shift가 함께 눌린 Alt 조합은 의도적으로 무시 (브라우저 탭 이동 같은 다른 관용과 혼선 방지).
3. **`wc`가 guest webview의 webContents**: 이 콜백 안의 `wc`는 `did-attach-webview`로 넘어온 **웹뷰 자체의** webContents (호스트 윈도우가 아님).
   그래서 `wc.getURL()`은 현재 웹뷰가 로드한 URL을, `wc.navigationHistory`는 그 웹뷰의 히스토리를 가리킴 — 정확히 우리가 원하는 것.
4. **URL sanitize는 유지**: `openCurrentInBrowser`(actions.ts)가 sanitize 없이 바로 `openExternalUrl`을 호출하는 반면, 이 경로는
   `sanitizeUrl` 통과 후 빈 문자열이면 no-op. guest가 `javascript:` 같은 비정상 URL 상태일 때 방어.

### 제한 사항

- 실제 브라우저처럼 `Ctrl+Shift+T`(닫은 탭 복구)나 `Ctrl+W`(탭 닫기) 같은 "탭 관리" 관용은 이 위젯에 의미가 없어 바인딩 없음.
- 현재 포커스된 webpage 위젯 하나에만 반응 — 포커스 없는 웹뷰엔 `before-input-event`가 발화하지 않으므로 의도대로.

### 수정 파일

- **수정**: `src/main/infra/browserWindow/browserWindow.ts`

**정정 (2026-10-05)**: `sanitizeUrl`은 스킴을 거르지 않아서 `javascript:` 같은 URL도 빈 문자열이 되지 않았다. `Ctrl+T`의 스킴 검사는 #88에서 추가했다.

---

## 26. TodoList 라이브 동기화 단순화 — IPC 체인 → in-memory store *(2026-05-10)*

#9 자동 프로젝트 동기화의 **라이브 업데이트 경로**(IPC broadcast → window CustomEvent → useEffect listener → loadData → 또 IPC getText →
setState)에서 형제 위젯 동기화가 silent하게 끊기는 사례 발생. 같은 프로젝트 내 다른 워크플로의 todo 위젯이 같은 세션 동안에는 변경을 따라가지 않고, 앱 재시작 후에야 디스크에서 새 데이터를
읽음. 디스크 수준 공유는 정상이라 IPC roundtrip 어딘가에서 알림이 유실됨.

해결: 라이브 동기화를 **renderer 안에서만 동작하는 in-memory pub/sub**로 교체. 디스크 영속화는 그대로 IPC 사용.

### 동작

| 시나리오                                                      | 변경 후 동작                                                                                                             |
|---------------------------------------------------------------|--------------------------------------------------------------------------------------------------------------------------|
| 같은 스코프(프로젝트 또는 `app`)의 형제 위젯들이 mount된 상태 | 한 위젯이 `setStoreToDoList()`를 호출하면 동일 스코프의 모든 구독자가 동기 호출되어 즉시 같은 상태로 리렌더              |
| 한 위젯이 unmount(memSaver) → 다른 위젯이 변경                | store의 in-memory state는 그대로 유지. 나중에 unmount된 위젯이 remount되면 store에서 즉시 최신값 픽업 (디스크 read 생략) |
| 앱 재시작                                                     | store는 비어 있음 → 첫 mount가 디스크에서 읽어 store hydrate. 이후는 위와 동일                                           |
| 위젯이 다른 프로젝트로 이동 (스코프 변경)                     | outer `<ToDoInner key={scope} />`가 remount → 새 스코프의 store entry 구독, 비어 있으면 디스크 read                      |

저장 경로 (`<appData>/freeter-swh/freeter-data/shared/to-do-list/<scope>/todo`)와 라우팅 로직 (`getWidgetApi.ts`의 to-do-list 분기)은
변경 없음.

### 비교

|                     | Before (#9, #10)                                                                                                               | After (#26)                                   |
|---------------------|--------------------------------------------------------------------------------------------------------------------------------|-----------------------------------------------|
| 라이브 sync 단계 수 | 7~8단계                                                                                                                        | 1단계 (모듈 변수 set + 구독자 호출)           |
| 의존하는 인프라     | `ipcSharedDataChangedChannel`, main의 `broadcastChanged`, `init.ts` 재emit, `window` CustomEvent, `useSharedDataChangedEffect` | 모듈 스코프 `Map` + `Set<Listener>`           |
| 동기화 범위         | 모든 BrowserWindow (이론상 cross-window)                                                                                       | 단일 renderer 안                              |
| 디스크 read 횟수    | 변경마다 1회 (broadcast 받은 모든 위젯이 reload)                                                                               | 첫 mount 1회 (이후는 store에서)               |
| 실패 모드           | 어느 한 단계라도 끊기면 silent                                                                                                 | 모듈 import 안 되면 즉시 크래시. 끊길 곳 없음 |

Cross-window 동기화 범위는 줄었으나 Freeter는 트레이 외 단일 메인 윈도우라 사실상 영향 없음.

### Note 위젯과의 차이

Note 위젯의 `sharedKeyId` 기반 동기화 (#8)는 그대로 IPC broadcast + `useSharedDataChangedEffect`을 사용. todo만 별도 store로 분기한 이유:

- Note는 사용자가 명시적으로 키를 만들어 옵트인 — 키 단위로 다양한 조합이 가능해서 일반화된 broadcast가 더 적합
- TodoList는 프로젝트 단위 자동 — 스코프가 한정적이라 in-memory Map이 깔끔하게 fit
- 한 메커니즘이 깨졌을 때 다른 위젯에 영향 안 가도록 격리

### 까다로웠던 포인트

1. **테스트 격리**: `states`가 모듈 스코프 `Map`이라 같은 spec 파일 안에서 테스트 간에 상태가 leak. `resetTodoListStore()` 헬퍼를 export하고 `beforeEach`
   에서 호출해서 각 테스트가 빈 store로 시작하게 함.
2. **초기 디스크 load의 race**: 같은 스코프 위젯 두 개가 거의 동시에 mount되면 둘 다 `getJson` 호출. 먼저 끝난 쪽이 store hydrate → 두 번째 await가 풀렸을 때는 이미
   다른 위젯이 사용자 입력으로 store를 갱신했을 수 있음. await 직후 `getTodoListState(scope) !== undefined` 한 번 더 체크해서 stale disk 데이터가 사용자 변경을
   덮어쓰지 않게 가드.
3. **TypeScript narrowing**: `toDoList`가 `ToDoListState | undefined`로 바뀌어서 JSX 분기를 `isLoaded ?` → `toDoList ?`로 바꿔야
   narrowing이 들어옴. 드래그 drop 핸들러는 deps에 `toDoList` 있어 자동 narrowing이 안 되니 함수 시작에 `if (!toDoList) return;` 추가.
4. **outer key wrapper 유지**: `<ToDoInner key={scope} />`는 이론상 hook이 scope deps로 처리할 수 있어 제거 가능하지만 —
   `activeItemEditorState`/`dragState` 같은 컴포넌트 로컬 상태가 스코프 전환 시 같이 리셋되어야 자연스러워서 그대로 둠.
5. **`useSyncExternalStore` 채택 + setState 메모이제이션** (셀프 리뷰에서 잡힘): 초기 구현은 `useState + useEffect + 수동 setLocal` 패턴이었는데
   hook이 매 렌더마다 새 `setState` arrow를 반환해서 `setToDoListAndSave`(deps: setState)도 매 렌더 새로 생성됨 → `updateActionBar` /
   `setContextMenuFactory` effect가 매 렌더 재실행되어 IPC 트래픽 증가. React 18+의 `useSyncExternalStore`로 교체하고 `setState`도
   `useCallback([scope])`로 안정화. concurrent rendering 환경에서 tearing도 자동 방지됨.
6. **per-widget → per-scope 디바운스** (`/simplify` 효율성 리뷰에서 잡힘): `useMemo(() => debounce(..., 500))`는 위젯 인스턴스마다 자기 타이머를 만들기
   때문에 같은 스코프 형제 위젯 두 개가 빠르게 토글하면 **각자 500ms 후에 setJson을 1번씩 호출**해 같은 공유 버킷에 디스크 쓰기가 2회 발생.
   `todoStore.getTodoListSaver(scope, doSave)`로 hoist해서 한 스코프 내 모든 토글이 같은 타이머를 reset → idle 500ms 후 단 1회 write. 최종 디스크
   상태는 어느 쪽이든 동일하지만 I/O 횟수 절반으로.

### 수정 파일

- **신규**: `src/renderer/widgets/to-do-list/todoStore.ts` (`useSyncExternalStore` 기반 store + hook + per-scope debounced
  saver + 테스트용 reset)
- **수정**: `src/renderer/widgets/to-do-list/widget.tsx` (`useSharedDataChangedEffect` 제거 → `useTodoListState` 사용, 초기 disk
  load만 useEffect에서 처리, sanitize 로직은 `state.ts`로 추출)
- **수정**: `src/renderer/widgets/to-do-list/state.ts` (`sanitizeLoadedToDoListState(raw): ToDoListState` 추가 — 위젯
  useEffect 안의 30줄 inline 검증/매핑을 순수 함수로 분리)
- **테스트**: `tests/renderer/widgets/to-do-list/widget.spec.ts` (`beforeEach`에 `resetTodoListStore()` + 형제 sync 시나리오 3개:
  같은 스코프 전파 / 다른 스코프 격리 / 두 번째 mount 시 디스크 read skip)
- **테스트 (신규)**: `tests/renderer/widgets/to-do-list/state.spec.ts` (`sanitizeLoadedToDoListState` 단위 테스트 5개 —
  non-object/잘못된 shape/items 안 항목 검증/extra prop 제거)

기존 `useSharedDataChangedEffect` 훅과 `init.ts`의 IPC 재emit, main의 `broadcastChanged`는 Note 위젯에서 계속 사용 중이라 손대지 않음.

**정정 (2026-10-05)**: 실제 함수 이름은 `getOrCreateTodoListSaver`다. `updateActionBar`와 `setContextMenuFactory`의 재등록이 늘리는 것은 IPC 트래픽이 아니라 위젯 셸의 로컬 state 갱신 (`setActionBarItemsViewMode` 등)과 그에 따른 셸 재렌더다.

---

## 27. Webpage 위젯 — `Alt+Home` 단축키: 시작 페이지로 이동 *(2026-05-12)*

Webpage 위젯에 포커스가 있을 때 `Alt+Home`을 누르면 액션바의 "Go to start page" 버튼과 동일한 동작 — 위젯 설정의 시작 URL로 이동.

### 인터페이스

| 입력       | 동작                                                                                   |
|------------|----------------------------------------------------------------------------------------|
| `Alt+Home` | 시작 페이지(`settings.url`)로 이동. 이미 시작 페이지에 있으면 no-op (`canGoHome` 검사) |

액션바 버튼 / 컨텍스트 메뉴 항목 라벨 (`Go to start page`)은 그대로 — #25 (`Alt+←/→`, `Ctrl+T`) 등 기존 단축키 시리즈도 라벨에 키 조합을 노출하지 않는 컨벤션을 따랐기
때문.

### 왜 이 키 조합?

- Firefox/Chrome의 "홈페이지로 이동" 관용 (`Alt+Home`)과 정확히 일치 — 학습 비용 없음.
- `Ctrl+Home`은 브라우저들이 "페이지 맨 위로 스크롤"에 쓰는 표준 동작이라 충돌. webview 안에서 스크롤 기대하는 사용자를 혼란시킬 수 있어 기각.
- `Home` 단독은 입력 필드 커서 이동·스크롤과 강하게 겹쳐 기각.

### 아키텍처

#24 zoom과 동일한 경로: **main `before-input-event` → IPC → `init.ts`에서 `window` CustomEvent로 재emit → widget이 자기
`webContentsId`만 매칭해서 처리**. 시작 URL이 renderer-side widget settings에 있어서 main이 직접 `loadURL`을 호출할 수 없기 때문에 IPC 우회가 필요.

| 단계               | 위치                                                                                                                            |
|--------------------|---------------------------------------------------------------------------------------------------------------------------------|
| 키 가로채기        | `src/main/infra/browserWindow/browserWindow.ts` — 기존 Alt+←/→ 분기 옆에 Alt+Home 추가 (`!ctrl && !meta && !shift` 가드 동일)   |
| IPC 채널           | `ipcGoHomeWebpageChannel(webContentsId)` — `src/common/ipc/channels.ts`                                                         |
| 채널 → CustomEvent | `src/renderer/init.ts`                                                                                                          |
| CustomEvent 핸들러 | `src/renderer/widgets/webpage/widget.tsx` — `webviewEl.getWebContentsId()`와 매칭, `canGoHome` 통과 시 `goHome(webviewEl, url)` |

### 까다로웠던 포인트

1. **`canGoHome` 게이트**: 액션바 버튼은 이미 시작 페이지에 있을 때 disabled 상태로 보이므로, 단축키도 같은 조건일 때 no-op이어야 일관됨. `goHome`은 단순 `loadURL`이라
   같은 URL이어도 페이지를 새로 로드해버림 → 의도치 않은 reload 방지를 위해 `canGoHome(webviewEl, url)` 검사 후에만 실행.
2. **#25 (Alt+←/→) 분기와의 공존**: 기존 Alt-only 가드 블록 (`!control && !meta && !shift`)에 `'Home'` 분기 한 줄만 추가. zoom 가드
   (`primaryMod = ctrl || meta; if (!primaryMod || alt) return;`) **앞**에 위치해서 Alt 단독 조합이 흘러들어옴.
3. **재사용된 webContentsId 매칭 패턴**: #24 zoom과 동일하게 widget useEffect에서 `getWebContentsId()`를 캐시해 detail.webContentsId와 비교 —
   같은 페이지에 여러 webpage 위젯이 있어도 키 누른 webview에만 반응.

### 수정 파일

- **수정**: `src/common/ipc/channels.ts` (`ipcGoHomeWebpageChannel` 채널 추가)
- **수정**: `src/main/infra/browserWindow/browserWindow.ts` (Alt+Home 분기)
- **수정**: `src/renderer/init.ts` (IPC → CustomEvent 재emit)
- **수정**: `src/renderer/widgets/webpage/widget.tsx` (CustomEvent 리스너 + `goHome` 실행)
- **신규**: `src/renderer/widgets/webpage/homeEvents.ts` (`WEBPAGE_GO_HOME_EVENT` 상수 + 디테일 타입)

---

## 28. Webpage 위젯 — 액션바 버튼 툴팁에 단축키 표기 *(2026-06-04)*

Webpage 위젯 액션바 버튼에 마우스를 올리면 호버 툴팁에 해당 기능의 키보드 단축키가 함께 표시된다. 예: "Go Back (Alt+←)", "Open in web browser (Ctrl+T)". 그동안
#24·#25·#27로 단축키를 계속 추가해왔지만 라벨에는 의도적으로 노출하지 않아 (이전 컨벤션) 사용자가 단축키 존재 자체를 알기 어려웠다 — 액션바를 단축키 치트시트로도 쓸 수 있게 방침을 바꿈.

### 인터페이스

단축키가 **실제로 바인딩된 버튼만** 힌트를 받는다. Copy current address·Auto-reload 토글은 바인딩이 없어 라벨 그대로. (Reload 행은 #29에서 단축키가 생기며 함께 추가됨.)

| 버튼                | 툴팁 (Win/Linux)                 | 툴팁 (macOS)                    |
|---------------------|----------------------------------|---------------------------------|
| Go to start page    | `Go to start page (Alt+Home)`    | 동일                            |
| Go Back             | `Go Back (Alt+←)`                | 동일                            |
| Go Forward          | `Go Forward (Alt+→)`             | 동일                            |
| Reload this page    | `Reload this page (F5 · Ctrl+R)` | `Reload this page (F5 · Cmd+R)` |
| Zoom out            | `Zoom out (Ctrl+-)`              | `Zoom out (Cmd+-)`              |
| Zoom in             | `Zoom in (Ctrl++)`               | `Zoom in (Cmd++)`               |
| Open in web browser | `Open in web browser (Ctrl+T)`   | `Open in web browser (Cmd+T)`   |

수정자 (modifier)는 OS를 따라간다 (`Cmd` on macOS, `Ctrl` 그 외). `Alt`는 양 플랫폼 동일. `+`/`-` 기호와 화살표는 브라우저 메뉴 관용을 그대로 차용.

### 아키텍처

- 단축키 힌트는 `actionBar.ts`의 `title` 필드에만 덧붙인다. 라벨 상수 (`labelGoBack` 등)는 **컨텍스트 메뉴와 공유**하므로 상수 자체는 건드리지 않음 — 액션바만 영향.
- `title`은 `ActionBar` 컴포넌트에서 버튼의 네이티브 HTML `title` 속성 (호버 툴팁)으로 렌더된다.
- OS 판별은 `widgetApi.process.getProcessInfo().isMac` (시작 시 1회 IPC 로드 후 동기 반환). 이를 위해 webpage 위젯 `requiresApi`에
  `'process'`를 추가.

### 까다로웠던 포인트

1. **라벨 상수 공유**: `labelGoBack` 등은 `actionBar.ts`와 `contextMenu.ts`가 함께 import. 상수를 고치면 우클릭 메뉴에도 단축키가 새어 들어가므로, 액션바의
   `title` 조립 시점에만 `withKeys()`로 감쌌다.
2. **`requiresApi`에 `process` 누락 → 테스트 mock 갱신**: 기존 `actionBar.spec.ts`의 `widgetApi` mock에는 `process`가 없어서
   `getProcessInfo()` 호출 시 깨짐. mock에 `process.getProcessInfo`를 추가하고 `isMac` 분기 테스트를 같이 넣음.

### 수정 파일

- **수정**: `src/renderer/widgets/webpage/index.ts` (`requiresApi`에 `'process'` 추가)
- **수정**: `src/renderer/widgets/webpage/actionBar.ts` (`withKeys` 헬퍼 + 버튼별 단축키 힌트)
- **테스트**: `tests/renderer/widgets/webpage/actionBar.spec.ts` (mock에 `process` 추가, 힌트/플랫폼 분기 검증 3건)

---

## 29. Webpage 위젯 — 키보드 단축키: 새로고침 (`F5` / `Ctrl/Cmd+R`) *(2026-06-04)*

Webpage 위젯에 포커스가 있을 때 `F5` 또는 `Ctrl/Cmd+R`로 페이지를 새로고침. 브라우저와 동일하게 **현재 확대 배율은 유지**한다. 그동안 새로고침은 액션바 버튼·컨텍스트 메뉴로만 가능했음.

### 인터페이스

| 입력         | 동작                                                                          |
|--------------|-------------------------------------------------------------------------------|
| `F5`         | webview 새로고침 (modifier 없음)                                              |
| `Ctrl/Cmd+R` | webview 새로고침. `Shift`는 제외 — `Ctrl+Shift+R`(하드 리로드 관용)은 비워 둠 |

- **줌 유지**: 두 단축키 모두 `wc.reload()`만 호출하므로 확대 배율이 그대로다. 브라우저 F5/Ctrl+R 및 컨텍스트 메뉴의 "Reload this page"와 일치.
- **액션바 Reload 버튼과의 차이**: 액션바 버튼은 의도적으로 줌을 100%로 리셋한 뒤 새로고침 ("start fresh", #24)하는데, 키보드 단축키는 줌을 유지한다. 즉 #28에서 버튼 툴팁에
  `(F5 · Ctrl+R)`를 표기하지만 키와 버튼의 동작이 줌 처리에서만 미묘하게 다르다 — 일상 사용 시 줌이 갑자기 리셋되는 게 더 거슬린다는 판단.

### 아키텍처

#25 (`Ctrl+T`, `Alt+←/→`)와 동일하게 **main `before-input-event`에서 전부 처리, IPC 없음** — webview의 webContents (`wc`)를 직접 들고 있어
`wc.reload()`면 충분.

| 단축키       | 위치/처리                                                                                                                                                                          |
|--------------|------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| `F5`         | `src/main/infra/browserWindow/browserWindow.ts` — modifier가 없어 zoom용 `primaryMod` 가드 **앞**(Alt 블록 옆)에 배치. `!control && !meta && !alt && !shift` 확인 후 `wc.reload()` |
| `Ctrl/Cmd+R` | 같은 파일, `Ctrl+T` 분기 옆. `input.code === 'KeyR' && !input.shift` (레이아웃 독립성 위해 `.code` 사용) 후 `wc.reload()`                                                          |

### 까다로웠던 포인트

1. **F5의 배치 순서**: 기존 핸들러는 `const primaryMod = ctrl || meta; if (!primaryMod || alt) return;`로 modifier 없는 키를 일찍 걸러낸다.
   F5는 modifier가 없으므로 이 가드 **앞**에 두지 않으면 도달하지 못함 — Alt 단독 블록 바로 뒤에 배치.
2. **`Ctrl+Shift+R` 회피**: 실제 브라우저에서 `Ctrl+Shift+R`은 캐시 무시 하드 리로드. 의미가 다르므로 `!input.shift`로 제외해 향후 하드 리로드 바인딩 여지를 남김.

### 수정 파일

- **수정**: `src/main/infra/browserWindow/browserWindow.ts` (F5 분기 + Ctrl/Cmd+R 분기)
- **수정**: `src/renderer/widgets/webpage/actionBar.ts` (#28의 Reload 버튼 툴팁에 `F5 · {mod}+R` 표기)
- **테스트**: `tests/renderer/widgets/webpage/actionBar.spec.ts` (Reload 툴팁 검증 반영)

---

## 31. File Explorer 위젯 — 즐겨찾기 폴더 트리 탐색 *(2026-06-05)*

자주 쓰는 폴더 몇 개를 등록해 두고 트리로 펼쳐 탐색하는 **File Explorer** 위젯을 새로 추가했다. 기존 `File Opener`는 "미리 지정한 경로 하나를 여는 버튼"이었던 반면, 이 위젯은 등록한
폴더들의 실제 디렉터리 구조를 트리로 보여주고 항목을 **더블클릭하면 OS 기본 앱/탐색기로 연다**(파일=연결 프로그램, 폴더=Explorer/Finder).

### 사용자 가시적 효과

- **즐겨찾기 (Favorites) 모델**: 한 폴더의 전부를 보여주는 게 아니라, 위젯 설정에서 **여러 폴더 경로를 등록**(File Opener의 다중 경로 UI와 동일한 add/삭제/폴더 선택)하면 그
  폴더들만 트리 루트에 뜬다. 예: `Downloads`·`Documents`를 등록하면 루트에 그 둘만 보이고, 각각을 펼쳐 하위를 탐색.
- **루트 라벨**: 등록 경로의 마지막 폴더명으로 표시 (`.../Downloads` → `Downloads`). 이름이 겹치면 ` (2)`, ` (3)`로 구분.
- **루트는 등록 순서 유지**: 트리 라이브러리는 기본적으로 형제 노드를 폴더 우선·알파벳순으로 자동 정렬하지만, **루트 (등록한 즐겨찾기 폴더)만은 설정에 적은 순서를 그대로** 표시한다
  (`Downloads`→`Documents`로 적으면 알파벳순 `Documents`가 앞으로 가지 않음). 폴더 안쪽 (하위 항목)은 그대로 라이브러리 기본 정렬 (폴더 우선 + 자연스러운 숫자 정렬).
- **지연 로딩 (lazy expand)**: 폴더를 펼치는 순간 그 폴더의 내용만 읽는다. 등록 폴더를 통째로 재귀 스캔하지 않으므로 `node_modules` 같은 거대 트리에서도 가볍다.
- **더블클릭 = 파일만 열기**: 파일을 더블클릭하면 OS 기본 앱으로 연다. **폴더는 더블클릭으로 열리지 않는다** — 폴더는 클릭으로 펼침/접힘만 한다 (더블클릭은 결국 싱글클릭 2번이라 "폴더
  더블클릭=탐색기 열기"로 두면 펼침과 충돌·깜빡임이 생김). 빠른 트리 탐색을 위해 폴더 토글과 파일 열기를 분리.
- **컨텍스트 메뉴**: 우클릭 시 종류별로 — 파일은 **Open**, 폴더는 **Open in File Explorer**(둘 다 OS 기본 핸들러로 열기) / 공통 **Copy Path**(절대경로 클립보드
  복사). 폴더를 탐색기로 여는 동작은 여기로 분리. 메뉴는 위젯 타일의 CSS `transform` 영향을 피하려 `document.body`로 포털해 클릭 좌표 (`anchorRect`)에 띄움.
- **파일 크기 표시 (설정 토글)**: 각 파일 행 우측 끝에 사람이 읽기 좋은 크기 (`1.4 KB`, `3 MB` …)를 row decoration으로 표시 (폴더는 없음). 설정의 **Show file
  sizes**(기본 켜짐)로 끌 수 있다. `readDir`가 파일 entry마다 `stat`으로 크기를 함께 반환 — 디렉터리 진입 (lazy) 시에만 읽으므로 비용은 펼친 폴더로 한정.
- **검색**: `Ctrl/Cmd+F`로 라이브러리 내장 검색창을 열어 필터 (`hide-non-matches` 모드 — 매치 안 되는 행 숨김). **제약 둘**: ① lazy 로딩이라 모델에 올라온 (=펼친)
  노드만 검색됨 (안 펼친 폴더 속 파일은 안 걸림). ② `@pierre/trees`(beta)의 검색·이름변경 입력이 **IME 조합 (`isComposing`)을 가드하지 않아** 한글/CJK 입력이 매 글자
  재필터·재렌더에 깨질 수 있음 (매칭 로직 자체는 `toLowerCase`+부분일치라 한글 OK). 전체 재귀 검색·IME 안전한 자체 검색창은 별도 과제로 보류.
- 등록된 폴더가 없으면 "설정에서 폴더를 추가하라"는 안내를 표시한다.
- **모양**: 트리는 `@pierre/trees`의 테마 변수 (`--trees-theme-*`)를 Freeter 테마 변수 (`--freeter-*`)에 바인딩해 **현재 Freeter 테마 (라이트/다크)를
  자동으로 따라간다** — 색 하드코딩·테마 선택 UI 없음 (CSS 변수가 트리 shadow DOM으로 상속). 행 밀도는 좁은 타일에 더 많이 보이도록 **Compact (행 24px)** 고정. 파일 타입
  아이콘은 내장 `standard` 세트 + **컬러 (`colored`)** 로 스캔하기 쉽게. 트리 기본 16px 좌우 거터는 `--trees-padding-inline-override: 0`(라이브러리 공식
  훅)으로 없애 행이 위젯 가장자리에 붙도록 함.

### 아키텍처

새 파일시스템 읽기 능력을 main↔renderer로 한 줄기 뚫고, 트리 UI는 `@pierre/trees`(beta) React 엔트리를 썼다.

| 레이어         | 추가                                                                                                                                                      |
|----------------|-----------------------------------------------------------------------------------------------------------------------------------------------------------|
| common         | `base/fs.ts`(`FsDirEntry`), `ipc/channels.ts`에 `fs-read-dir`·`fs-get-home-dir` 채널                                                                      |
| main           | `infra/fsProvider`(node `fs/promises.readdir` + `os.homedir`), `useCases/fs/{readDir,getHomeDir}`, `controllers/fs.ts`, `index.ts` 배선                   |
| renderer infra | `infra/fsProvider`(IPC invoke), WidgetApi에 **`fs` 모듈**(`readDir`/`getHomeDir`) 추가 — `getWidgetApi`·`init.ts` 배선                                    |
| widget         | `widgets/file-explorer/`(`index.ts`/`settings.tsx`/`widget.tsx`/`treeModel.ts`/icons), `widgets/index.ts` 등록. `requiresApi: ['fs','shell','clipboard']` |

`@pierre/trees`는 **path-first** 모델 — 각 행을 POSIX 경로 문자열로 식별하고 **후행 `/`로 디렉터리를 표시**한다 (문서에 없어 실측으로 확인). 절대 OS 경로 (Windows의
`\`·드라이브 문자)는 트리의 `/` 세그먼트 중첩을 깨므로, 트리 키는 이름 기반 상대 POSIX 경로로 만들고 `key → 절대경로` Map을 따로 들어 열 때 매핑한다 (`treeModel.ts`).

### 까다로웠던 포인트

1. **`@pierre/trees`는 ESM 전용** → webpack/TS (`moduleResolution: bundler`)에선 잘 동작하지만 jest (CJS)가 못 읽는다. 전역
   `customExportConditions`로 풀면 `synckit` 등 다른 ESM 의존성까지 줄줄이 깨졌다 (blast radius 過). 그래서 **Renderer jest 프로젝트에서만
   `moduleNameMapper`로 수동 mock**(`tests/__mocks__/pierreTrees*.js`)에 매핑 — 어차피 서드파티 트리 UI는 단위 테스트에서 목으로 두는 게 정석.
2. **행 활성화 (더블클릭) 콜백이 없음**: 라이브러리에 `onActivate`/`onOpen`류 행 콜백이 없어, 래퍼 `div`의 `onDoubleClick` → `model.getFocusedPath()`
   로 포커스된 행 경로를 읽어 연다.
3. **lazy 확장 감지**: 확장 이벤트가 따로 없고 `subscribe`는 제네릭 변경 통지뿐. 디렉터리 키 집합을 들고 있다가 변경 때마다 아직 안 읽은 디렉터리의
   `getItem(path).isExpanded()`를 확인해, 펼쳐졌으면 `readDir` 후 `model.add(...)`로 자식을 끼워 넣는다. `isExpanded`는
   `FileTreeDirectoryHandle`에만 있어 `'isExpanded' in item`으로 union을 좁힘 (`isDirectory()`는 타입 가드가 아님).
4. **jest mock 접근**: 스펙에서 `jest.requireMock`을 쓰면 mock 파일을 **자동 목 (automock)** 해버려 `__getModel()`이 `undefined`를 반환했다.
   moduleNameMapper로 매핑된 일반 `import`를 쓰면 위젯과 **같은 mock 인스턴스**를 받는다.
5. **컨텍스트 메뉴 위치**: 위젯 타일이 `transform: translate()`로 배치되므로 메뉴를 그냥 `position: fixed`로 두면 뷰포트가 아니라 타일 기준으로 앵커돼 엉뚱한 곳에 떴다.
   `createPortal(…, document.body)`로 transform 조상을 벗어나 `anchorRect.x/y`(=`clientX/Y`)에 고정. 라이브러리가 메뉴 내부 클릭을 "바깥 클릭"으로 보고
   닫지 않도록 포털 루트에 `data-file-tree-context-menu-root="true"` 필요.
6. **안정성·성능 (최종 점검)**: ① 즐겨찾기 재빌드 중 이전 트리의 lazy `readDir`가 늦게 끝나 새 트리에 stale 노드를 `add`하던 race를 `loadEpoch` 가드로 차단. ②
   rebuild 이펙트가 `paths` **배열 identity**에 의존하면 store가 새 배열을 줄 때마다 트리를 통째로 재빌드하므로, 내용 기반 `pathsKey`(문자열)로만 키잉. ③
   `subscribe` cadence를 컴파일본에서 실측 — 컨트롤러 `#emit()`는 **사용자 스크롤이 아니라 상태 변경 (펼침/선택/검색/add) 때만** 호출돼서, lazy 로더의 "변경 때마다 디렉터리
   스캔"은 고빈도가 아님 (헛최적화 회피).
7. **루트만 정렬 끄기**: `@pierre/trees`의 `sort` 옵션은 트리 전체 (루트+모든 자식)에 적용돼서, 커스텀 comparator로 "루트만 무정렬"을 구현하려면 자식 쪽 기본 정렬 (폴더
   우선 + **natural/numeric** 토큰 정렬, `file2`<`file10`)을 직접 재구현해야 했다 (미묘한 회귀 위험). 대신 라이브러리 컴파일본을 읽어
   `resetPaths(paths, { preparedInput })` 경로가 **presorted 입력은 검증·재정렬 없이 그대로 신뢰**함을 확인 → 루트는
   `preparePresortedFileTreeInput(...)`로 등록 순서 그대로 넣고 (`paths` 인자는 생략: 둘 다 주면 `paths`를 기본 정렬해 presorted와 일치하는지 검증하다
   throw), 자식은 `model.add`가 기존처럼 `sort:'default'`(natural)로 삽입. comparator 재구현 없이 자식 동작은 무변경.
   호출은 options만 받는 형태 `resetPaths({ preparedInput })`로 한다. 처음엔 `resetPaths(undefined, { preparedInput })`로 썼는데,
   1.0.0-beta.6부터 첫 인자가 배열이 아니면 그 인자를 options로 읽어 `undefined.preparedInput`에서 throw했다 (v2.8.0-swh.18~19에서 위젯이
   오류 화면으로 멈춤). 테스트는 `@pierre/trees`를 mock으로 대체하므로 이런 라이브러리 시그니처 변화는 잡지 못한다.

> 런타임 (beta 라이브러리)의 빈 폴더 펼침·컨텍스트 메뉴 배치 등 일부 동작은 단위 테스트가 mock 기반이라, 실제 Electron에서 스모크 검증함 (트리 표시·lazy 펼침·더블클릭 열기·우클릭 메뉴
> 위치·파일크기·검색창 모두 확인).

### 수정 파일

- **신규 (common)**: `src/common/base/fs.ts`
- **신규 (main)**: `src/main/application/interfaces/fsProvider.ts`, `src/main/infra/fsProvider/fsProvider.ts`,
  `src/main/application/useCases/fs/{readDir,getHomeDir}.ts`, `src/main/controllers/fs.ts`
- **신규 (renderer)**: `src/renderer/application/interfaces/fsProvider.ts`, `src/renderer/infra/fsProvider/fsProvider.ts`,
  `src/renderer/widgets/file-explorer/{index.ts,settings.tsx,widget.tsx,treeModel.ts,widget.module.scss,icons/*}`
- **수정**: `src/common/ipc/channels.ts`, `src/main/index.ts`, `src/renderer/base/widgetApi.ts`,
  `src/renderer/application/useCases/widget/getWidgetApi.ts`, `src/renderer/init.ts`, `src/renderer/widgets/index.ts`,
  `src/renderer/base/state/ui.ts`(팔레트 기본 목록 — 새 위젯은 레지스트리 등록만으론 Add Widget에 안 뜨고 이 하드코딩 배열에도 추가해야 함), `jest.config.js`
- **테스트**: `tests/main/{infra/fsProvider,application/useCases/fs,controllers/fs}*`,
  `tests/main/infra/mocks/fsProvider.ts`, `tests/renderer/{infra/fsProvider,widgets/file-explorer}*`,
  `tests/renderer/infra/mocks/fsProvider.ts`, `tests/renderer/application/useCases/widget/getWidgetApi.spec.ts`(fs 모듈),
  `tests/renderer/widgets/setupSut.tsx`(fs mock), `tests/__mocks__/pierreTrees*.js`

---

## 32. File Explorer 위젯 — 숨김 파일 토글 · 큰 폴더 읽기 성능 · 실패 폴더 재시도 *(2026-06-06)*

[#31](#31-file-explorer-위젯--즐겨찾기-폴더-트리-탐색-2026-06-05) File Explorer 위젯의 후속 개선 세 가지. 새 설정 하나와, 겉으로 잘 안 보이지만 체감되는 성능·정확성
개선이 둘.

### 사용자 가시적 효과

- **숨김 파일 토글 (설정)**: 설정에 **Show hidden files**(기본 **꺼짐**)를 추가했다. 켜기 전에는 `.git`·`.env` 같은 **점 (`.`)으로 시작하는 항목**이 트리에서
  숨는다. 토글하면 트리가 루트로 접혔다가 새 필터로 다시 읽는다 (드물게 바꾸는 설정이라 허용). **판정 기준은 POSIX의 "이름이 `.`로 시작" 관례 하나** — Windows의 *숨김 파일 속성*
  (FILE_ATTRIBUTE_HIDDEN)은 보지 않는다 (읽으려면 네이티브 바인딩이 필요해 의존성 추가를 피함). 즉 Windows에서 점 없이 숨김 속성만 걸린 파일은 여전히 보인다.
- **큰 폴더가 더 빠르게 열림**: **Show file sizes를 끄면** 폴더를 펼칠 때 파일마다 호출하던 `stat()`를 건너뛴다. 기존에는 크기를 표시하든 말든 항목 1개당 `readdir`+
  `stat` 두 번의 syscall이 나갔는데, 크기를 안 쓰면 `stat`을 생략해 파일 수천 개짜리 폴더에서 syscall이 절반으로 준다.
- **열다 실패한 폴더가 재시도된다**: 권한 거부·네트워크 드라이브 일시 끊김·읽는 중 폴더 삭제 등으로 펼치기가 실패하면, 기존에는 해당 폴더가 **"로드 완료"로 영구 표시돼 다시 펼쳐도 빈 채로 남았다**.
  이제 실패 시 로드 표시를 되돌려, 다음에 다시 펼치면 재시도한다.

### 아키텍처

- `readDir`에 **옵션 인자**를 한 줄기로 추가했다 — `ReadDirOptions { includeHidden?, includeSizes? }`(둘 다 생략 시 기존 동작: 전부 포함·크기 수집).
  common 타입 → IPC 채널 args → main (useCase·controller·fsProvider) → renderer (infra·WidgetApi `fs.readDir`) 전 구간에 전달.
- main `fsProvider`가 `includeHidden:false`면 `name.startsWith('.')` 항목을 거르고, `includeSizes:false`면 `stat`을 건너뛴다 (파일은
  `size:0`).
- 위젯은 설정값을 ref로 들고 lazy-load 시 `{ includeHidden: showHiddenFiles, includeSizes: showFileSize }`로 호출. `showHiddenFiles`/
  `showFileSize` 변경 시 rebuild 이펙트가 재실행돼 새 필터로 다시 읽는다.

### 까다로웠던 포인트

- **`stat` 게이팅은 크기 표시 설정에 종속**: 크기 표시가 켜져 있으면 여전히 `stat`이 필요하므로, 성능 이득은 "크기 끔 + 큰 폴더"에서만 난다. 무조건 끄지 않고 설정과 연동.
- **숨김 판정의 크로스플랫폼 한계를 의도적으로 수용**: 점-접두 관례만 쓰는 게 "틀린" 게 아니라, 의존성 없이 dev 워크플로 (대부분 dotfile)를 커버하는 실용적 선택. 설정 `moreInfo`와
  타입 주석에 한계를 명시.
- **실패 재시도와 epoch 가드의 상호작용**: 즐겨찾기가 재빌드되면 `loadedDirs`가 비워지므로, 실패 catch의 `loadedDirs.delete(key)`는 이미 비워진 Set에 대해 무해한
  no-op.

### 수정 파일

- **수정 (common)**: `src/common/base/fs.ts`(`ReadDirOptions`), `src/common/ipc/channels.ts`(`IpcFsReadDirArgs`)
- **수정 (main)**: `src/main/application/interfaces/fsProvider.ts`, `src/main/infra/fsProvider/fsProvider.ts`,
  `src/main/application/useCases/fs/readDir.ts`, `src/main/controllers/fs.ts`
- **수정 (renderer)**: `src/renderer/application/interfaces/fsProvider.ts`, `src/renderer/infra/fsProvider/fsProvider.ts`,
  `src/renderer/base/widgetApi.ts`, `src/renderer/application/useCases/widget/getWidgetApi.ts`,
  `src/renderer/widgets/file-explorer/{settings.tsx,widget.tsx}`
- **테스트**: `tests/main/{infra/fsProvider,application/useCases/fs,controllers/fs}*`,
  `tests/renderer/{infra/fsProvider,application/useCases/widget/getWidgetApi,widgets/file-explorer/{settings,widget}}*`

---

## 30. 데이터 저장 안정성·정합성 개선 *(2026-06-04)*

겉으로 드러나지 않지만 사용자 데이터를 지키는 저장 경로를 점검해 네 가지를 고쳤다. 모두 "데이터가 조용히 사라지거나 어긋나는" 종류의 문제다.

### 사용자 가시적 효과

1. **종료 직전 변경이 사라지지 않음**: 상태 저장은 마지막 변경 후 5초 debounce로 디스크에 쓰인다. 그래서 위젯 배치를 바꾸거나 창을 옮긴 뒤 5초 안에 앱을 닫으면 그 변경이 저장되지 않았다. 이제
   앱 종료 (`will-quit`) 및 창 unload (`beforeunload`) 시 대기 중인 저장을 즉시 flush한다 — 손실 가능 구간이 ~5초에서 종료 순간 수준으로 줄었다.
   **(후속, 2027-01-02)** 그래도 변경하고 1초 안에 끄면 저장이 끝나기 전에 앱이 꺼져 변경이 사라졌다. 이제 앱은 저장이 끝난 뒤에 꺼진다. 보통 0.1초쯤 더 걸리고, 디스크에 문제가 있어도 3초면 꺼진다.
2. **특수문자 키 데이터 정합성**: 파일 저장 시 키의 특수문자 (`:`, `/`, `*` 등)는 `_`로 치환해 파일명을 만드는데, 읽기 (`getText`)·삭제는 치환된 경로를 쓰면서 **쓰기 (
   `setText`)만 원본 키로 다른 경로에 저장**하고 있었다. 이런 키를 쓰는 데이터는 저장 후 다시 읽으면 보이지 않았다. 쓰기도 치환된 경로를 쓰도록 통일.
3. **삭제 누락/에러 전파**: 파일 삭제 (`deleteItem`)가 `await` 없이 호출돼 삭제 완료 전에 후속 동작 (broadcast 등)이 진행될 수 있었고, 존재하지 않는 파일 삭제 시
   unhandled rejection이 떠다녔다. `await rm(.., { force: true })`로 완료 보장 + 비존재 안전 처리.
4. **로드 실패 시 빈 화면 방지**: 영속 상태 로드 (`loadState`)가 예기치 못하게 reject하면 `onStoreReady`가 호출되지 않아 UI가 `isLoading` 상태로 영영 멈출 수
   있었다. catch를 추가해 실패 시 기본 상태로 UI가 뜨도록 함.

### 아키텍처

- `debounce` 헬퍼에 `flush()` 추가 (대기 중인 호출을 마지막 인자로 즉시 실행 후 타이머 정리). 기존 `cancel()`과 대칭.
- `StateStorage`/`Store` 인터페이스에 `flush()` 추가 → `createStateStorage`가 내부 debounced save를 노출, `createStore`가 이를 위임. main은
  `windowStore`를 `will-quit`에서, renderer는 `appStore`를 `beforeunload`에서 flush.
- `createStateStorage`가 그동안 무시하던 `debounceMsec` 인자를 실제로 사용하도록 수정 (기존엔 `5000` 하드코딩 — 모든 호출자가 5000을 넘겨 우연히 무해했음).
- `store.set`은 set 전후 상태를 `shallow` 비교해 **변경이 없으면 저장 (및 debounce 타이머 재설정)을 스킵**. dragOver처럼 동일 상태를 재설정하는 고빈도 경로의 불필요한
  작업을 줄임 (zustand는 이미 구독자 알림을 단락시키므로 리렌더에는 영향 없음).

### 까다로웠던 포인트

- **종료 flush는 "완벽한 동기 보장"이 아니다**: flush는 디스크 쓰기를 *발사*할 뿐 완료를 기다리지 않는다 (setText는 async, 미await). 완전 보장하려면 `before-quit`
  preventDefault + IPC 왕복 + 저장 완료 ack가 필요해 범위를 키우게 되므로, 손실 구간을 대폭 줄이는 best-effort로 한정했다.
- **`fileDataStorage` 테스트의 `node:original-fs`**: 이 모듈은 Electron 전용이라 Jest에서 로드 불가.
  `jest.mock('node:original-fs', () => jest.requireActual('node:fs'), { virtual: true })`로 우회 (lint의
  `no-require-imports` 때문에 `require` 대신 `jest.requireActual`).
- **렌더 성능은 대부분 이미 최적화돼 있었다**: 리스트 아이템 중 `WidgetLayoutItem`·`Palette`·`WorkflowSwitcher`는 이미 `memo`. `ShelfItem`만 누락이라
  일관성 차원에서 `memo` 추가. resize/scroll throttle은 `mouseup` 최종값 보정·`scrollLeft` 위치 계산 의존 때문에 회귀 위험 대비 이득이 불확실해 측정 기반 별도 과제로
  보류.
- **(후속, 2026-10-05) 같은 파일의 작업 순서 보장**: `createFileDataStorage`가 파일 경로별 대기열로 `getText`, `setText`, `deleteItem`을 호출 순서대로 실행한다. `writeFile`은 파일을
  먼저 비운 뒤 쓰므로, 쓰기 직후 같은 파일을 읽으면 빈 내용을 받을 수 있었다 (이 PC에서 같은 방식으로 실험하니 2,000회 중 2회). 위젯이 언마운트 flush 직후 바로 다시 마운트되는
  경우 (worktable과 셸프 사이 이동)에 이 경로가 생기고, 빈 내용을 본 상태에서 편집하면 전체 내용이 덮어써질 수 있었다. 수정 후 같은 실험은 2,000회 모두 새 내용을 읽었다.
  폴더 단위 작업 (`clear`, `getKeys`)과 폴더 복사 (`copyFileDataStorage`)는 순서 보장 밖이다.
- **(후속, 2026-10-05) 원자적 쓰기**: `setText`가 `<파일>.tmp`에 먼저 쓰고, 디스크에 flush (`sync`)한 뒤 `rename`으로 대상 파일을 바꾼다. 쓰기 도중 앱이 죽거나
  전원이 꺼지거나 디스크가 가득 차도 대상 파일이 잘리지 않는다. flush가 없으면 전원이 꺼질 때 이름 변경만 디스크에 남고 내용은 남지 않을 수 있다. Windows에서는 대상 파일이 다른
  곳에서 열려 있으면 `rename`이 실패한다 (백신 같은 다른 프로세스, 또는 대기열 밖에서 읽는 앱 자신의 `copyFileDataStorage`). 그때는 저장을 잃지 않도록 예전처럼 대상 파일에 직접
  쓴다. `.tmp`는 키가 될 수 없는 이름이고 (키의 `.`은 `_`로 바뀜), `getKeys`, `clear`, `copyFileDataStorage`가 제외한다. 복사가 `.tmp`를 포함하면, 진행 중인 쓰기가
  목록에 잡힌 `.tmp`를 `rename`으로 없애서 복사 전체가 `ENOENT`로 실패했다 (위젯 복제 때 데이터 누락). 이 PC 실험에서 제외 전 1,000회 중 20회, 제외 후 0회였다.
- **(후속, 2026-10-05) 읽지 못한 상태 파일의 백업**: 앱 상태나 창 상태 파일의 내용이 JSON이 아니거나, 마이그레이션이나 검증에 실패하면 기본값으로 시작한다. 이때 다음 저장이 원본을
  덮어써서 모든 프로젝트가 복구 불가능하게 사라졌다. 이제 `loadState`가 원본 텍스트를 데이터 폴더의 `<키>-corrupt-<밀리초 시각>` (예: `app-corrupt-1791234567890`)
  파일로 먼저 남긴다. 빈 파일은 남길 내용이 없어서 백업하지 않는다. 백업 파일은 자동으로 지우지 않는다.
- **(후속, 2026-10-05) 타이머 동작 중 저장 지연**: Timer·Pomodoro가 1초마다 헤더 동적 제목 (`ui.widgetDynamicTitles`, 저장 대상 아님)을 바꿀 때마다 `store.set`이
  `saveState`를 불러 5초 debounce가 다시 시작됐다. 그래서 타이머가 도는 동안 레이아웃 변경이 디스크에 저장되지 않았고, 정상 종료가 아니면 사라졌다. 이제 `saveState`가 저장할
  JSON을 만들어 마지막으로 넘긴 JSON과 같으면 debounce를 건드리지 않는다. 실제 앱 상태 (28KB)에서 JSON 생성은 1회 약 0.08ms다. 제목이 계속 바뀌는 Webpage 위젯에도 같은 해결이
  적용된다.

### 수정 파일

- **수정**: `src/common/helpers/debounce.ts` (`flush()` 추가)
- **수정**: `src/common/data/stateStorage.ts` (`debounceMsec` 존중 + `flush()` 노출)
- **수정**: `src/common/data/store.ts` (no-op set 게이팅, `loadState` catch, `flush()` 위임)
- **수정**: `src/common/application/interfaces/store.ts` (`flush` 추가)
- **수정**: `src/main/infra/dataStorage/fileDataStorage.ts` (`setText` 경로 통일, `deleteItem` await/force)
- **수정**: `src/main/index.ts` (`will-quit`에서 `windowStore` flush)
- **수정**: `src/renderer/init.ts` (`beforeunload`에서 `appStore` flush)
- **수정**: `src/renderer/ui/components/topBar/shelf/shelfItem.tsx` (`memo`)
- **테스트**: `tests/main/infra/dataStorage/fileDataStorage.spec.ts` (신규), `tests/common/helpers/debounce.spec.ts`,
  `tests/common/data/store.spec.ts`
- **(후속) 수정**: `src/main/infra/dataStorage/fileDataStorage.ts` (파일 경로별 대기열). **(후속) 테스트**: `tests/main/infra/dataStorage/fileDataStorageOrder.spec.ts` (신규)
- **(후속) 수정**: `src/main/infra/dataStorage/fileDataStorage.ts` (원자적 쓰기와 flush, `getKeys`·`clear`·`copyFileDataStorage`의 `.tmp` 제외),
  `src/common/data/stateStorage.ts` (원본 백업, 같은 JSON 저장 생략, 인자 타입 `DataStorage`), `src/renderer/data/appStateStorage.ts`,
  `src/main/data/windowStateStorage.ts` (인자 타입). **(후속) 테스트**: `tests/main/infra/dataStorage/fileDataStorage.spec.ts` (+4),
  `tests/main/infra/dataStorage/fileDataStorageOrder.spec.ts` (`open`, `rename` mock), `tests/common/data/stateStorage.spec.ts` (+3),
  `tests/main/data/windowStateStorage.spec.ts`, `tests/renderer/data/appStateStorage.spec.ts` (인자 타입)

---

## 33. 공유 상태 (shared state) 위젯 헛 리렌더 제거 *(2026-06-06)*

`requiresState`를 선언한 위젯 (현재 **Note** = `sharedDataKeys`, **File Opener** = `apps`)이 *자신과 무관한* 상태 변경에서도 매번 다시 그려지던 문제를
잡았다. (내부 성능 최적화 — 사용자에게 보이는 동작 변화는 없다.)

### 배경 / 문제

위젯 뷰모델은 `useAppState(state => createSharedState(state, requiresState))`로 공유 슬라이스를 구독한다. 그런데 `useAppState`의 기본 동등성은 **1단계
shallow**인데, `createSharedState`는 호출할 때마다 `{ apps: { appIds, apps } }`처럼 **새 래퍼 + 새 슬라이스 객체**를 만든다. shallow는 `.apps` 참조만
보는데 그게 매번 새 객체라 **항상 불일치** → store가 바뀔 때마다 (편집 모드 토글, 드래그오버, 리사이즈 등 초당 수십 회) 해당 위젯이 리렌더됐다. 보드에 Note를 여러 개 깔고 위젯 하나를
리사이즈하면 모든 Note가 매 mousemove마다 다시 그려졌다.

> 단, `requiresState`가 없는 (대다수) 위젯은 `createSharedState`가 `{}`를 반환하고 `shallow({}, {})`가 `true`라 영향이 없었다. 그래서 문제는 Note·File
> Opener 두 종류에 한정.

### 해결

`createSharedState` 결과 전용 동등 함수 `sharedStateEquals`(2단계 shallow — 각 슬라이스의 내부 필드를 참조로 비교)를 추가하고, 두 구독처를
`useAppState.useWithCustomEq(..., sharedStateEquals)`로 바꿨다.

### 까다로웠던 포인트 — "실시간성을 안 깨는가"의 증명

내부 참조로만 비교하면 *내용이 바뀌었는데 같은 참조라 stale하게 남는* 버그가 날 수 있다. 그래서 모든 공유 소스가 **불변 업데이트**(내용 변경 시에만 새 참조)임을 먼저 확인했다:

- `entities.apps` / `entities.sharedDataKeys` — `entityCollection.ts`의 모든 변경 함수가 `changed` 가드로 변경 시에만 새 컬렉션 반환,
  `entity.ts`의 `updateEntityState`도 `state.entities[key] !== newEntities`일 때만 새 state.
- `ui.apps.appIds` — `list.ts`의 `removeItemFromList`가 `slice()` 후 splice (원본 불변), 범위 밖이면 동일 참조.

따라서 참조가 바뀜 ⟺ 내용이 바뀜이 성립 → 내용 변경 시 즉시 리렌더 (stale 불가), 무관한 변경에서만 렌더 생략. 비용도 슬라이스 1~2개 × 필드 1~2개 비교라 리렌더보다 훨씬 싸 성능 저하 없음.
소비자 (`file-opener/settings.tsx`)도 `[sharedState.apps.appIds, sharedState.apps.apps]` 내부 참조에 의존하므로 이 동작과 정확히 일치.

### 수정 파일

- **수정 (renderer)**: `src/renderer/base/state/shared.ts`(`sharedStateEquals` 추가),
  `src/renderer/ui/components/widget/widgetViewModel.ts`,
  `src/renderer/ui/components/widgetSettings/widgetSettingsViewModel.ts`
- **테스트**: `tests/renderer/base/state/shared.spec.ts`(`sharedStateEquals` describe 추가)

---

## 34. 워크플로우 그리드 2배 촘촘하게 (16×8 → 32×16) *(2026-06-06)*

> 격자 칸 수와 최소 크기는 #121에서 원본으로 되돌렸다. 여백 4px과 가로 상한은 그대로다.

위젯을 배치하는 작업판 (worktable) 격자를 **가로 16칸×세로 8칸 → 32×16** 으로 잘게 쪼갰다. 각 칸이 절반 크기가 되어 위젯을 **더 정밀하게 (반칸 단위로) 배치·리사이즈**할 수 있다.

### 사용자 가시적 효과

- 위젯 이동·리사이즈 시 스냅 간격이 절반으로 줄어 미세 조정이 가능해진다.
- 위젯 타입별 **최소 크기 (minSize)도 ×2** 로 맞춰, 새 위젯의 기본 크기와 최소 크기는 *물리적으로 기존과 동일*하다 (= 모양은 그대로, 조정만 촘촘). minSize는 `1×1`→`2×2`,
  `2×1`→`4×2`. (후속: 버튼 하나짜리인 **link-opener·file-opener·commander·timer**는 굳이 클 필요가 없어 `1×1`로 다시 내림.)
- 칸 사이 **여백·바깥 패딩을 6px → 4px** 로 줄여, 촘촘해진 격자에 맞춰 위젯들이 시각적으로도 더 붙어 보이게 했다.
- **⚠️ 마이그레이션 없음 (의도적)**: 기존에 저장된 워크플로우의 위젯들은 옛 16×8 단위값을 그대로 들고 있어, 새 32×16 격자에서 **1/4 크기로 쪼그라들어 좌상단에 몰려 보인다.** 한 번
  수동으로 다시 배치/리사이즈하면 된다 (데이터 손실은 아님 — 단위 재해석일 뿐). 영속 상태 버전·migrate는 건드리지 않았다.

### 아키텍처

- 격자 칸 수는 컴파일타임 상수 `widgetLayoutVisibleCols`/`widgetLayoutVisibleRows` (`base/widgetLayout.ts`) 하나가 master. 칸 픽셀 크기는
  뷰포트를 이 수로 나눠 산출하므로 (`calcs.ts`), 상수만 바꾸면 격자 전체가 촘촘해진다.
- 위젯 `minSize`는 각 위젯 `index.ts`에 grid 단위로 선언되며 **위젯 추가 시 기본 크기도 겸한다**(`addWidgetToWorkflow`/`dropOnWorktableLayout`/
  `pasteWidgetToWorkflow`). 그래서 minSize를 같이 ×2 해야 "모양 유지 + 조정만 촘촘"이 성립.

### 까다로웠던 포인트

- **마이그레이션을 일부러 뺀 트레이드오프**: 정수 배율 (×2)이라 기존 좌표에 2를 곱하면 무손실로 모양 보존이 가능했지만, 사용자 요청으로 마이그레이션 없이 진행 — 기존 레이아웃은 수동 재조정 전제. 영속
  데이터 스키마는 그대로라 롤백도 안전.
- **margin/padding 6px → 4px**: 격자가 ×2로 촘촘해지면서 6px 여백이 상대적으로 두껍게 느껴져 4px로 축소 (`calcs.ts`). 픽셀 변환 로직은 단위 테스트가 없어 시각 조정만으로
  안전. 더 잘게 (×3↑) 갈 경우엔 추가 재검토 필요.
- **(후속) 가로 격자 상한 클램프**: 그리드 셀은 `viewport ÷ cols`라 반응형이지만, 위젯 rect가 `x+w > cols`로 저장되는 걸 막는 상한이 없었다 (이동·리사이즈 모두 하한만
  클램프). 칸이 절반 크기가 되며 모서리를 격자 밖으로 몇 칸 넘기기 쉬워졌고, 넓은 화면에선 티가 안 나다가 **좁은 해상도 (예: UHD→FHD)에서 위젯 오른쪽이 화면 밖으로 넘쳐** action bar
  (X·설정)가 안 보였다. `moveLayoutItem`(`_fixRect`에서 `x`를 `[0, cols-w]`로)과 `resizeLayoutItemByEdges`(오른쪽 모서리 성장폭을 `cols-x-w`로
  캡)에 가로 상한을 추가. **세로축은 의도적으로 그대로** — worktable은 세로 스크롤되고 collision-stacking이 화면 아래로 밀어내는 동작에 의존한다. 기존에 이미 격자를 넘겨 저장된
  위젯은 한 번 **이동**하면 안으로 들어온다 (별도 마이그레이션 없음). 리사이즈로는 확실히 들어오지 않는다: 왼쪽 모서리 리사이즈는 오른쪽 끝 (`x+w`)을 고정하고, 오른쪽 모서리
  리사이즈는 바깥으로 끌면 그대로이고 안쪽으로 끌어도 minSize 아래로는 줄지 않는다.
- **(후속, 2026-10-05) 전수 점검에서 찾은 잔여 버그 정리**
  - **바깥 여백 spacer가 6px 그대로**: 여백을 4px로 줄일 때 `.layout-item:after`(absolute 위젯 아래·오른쪽에 패딩을 만드는 투명 요소)는
    6px로 남아, 오른쪽·아래 끝에 붙은 위젯의 spacer가 뷰포트를 1~2px 넘었다. worktable이 휠·트랙패드에 그만큼씩 흔들렸고, 가로 상한 클램프
    이후 오른쪽 끝에 붙는 위젯이 늘면서 더 자주 보였다. 4px로 맞추고 `calcs.ts`의 `layoutPadding`과 서로 참조하는 주석을 달았다.
  - **넘친 위젯을 바깥으로 리사이즈하면 오히려 줄어듦**: `x + minSize.w > cols`이면 `maxRight`가 음수가 되어, 바깥으로 끌어도 위젯이 minSize까지 줄어들었다.
    `maxRight`를 0 이상으로 바닥 처리해 바깥으로 끌면 그대로, 안쪽으로 끌면 정상 축소. 드래그 미리보기의 `maxWPx`도 시작 폭 이상으로 맞췄다. 또 `moveLayoutItem`이
    x·y가 같으면 바로 반환해서 `_fixRect`의 폭 보정 (격자보다 넓은 위젯)을 버리던 것도 `w` 비교를 추가해 고쳤다.
  - **#34 이후 추가된 위젯 6종의 minSize 1×1**: minSize는 추가 시 기본 크기도 겸하는데, 32×16 격자의 1×1은 1280×800 창에서 본문이
    수십 px라 Calculator는 키패드가, 나머지는 숫자가 잘린 채로 생성됐다. 실제 화면에서 넣어보고 Calculator `3×5`, Clock·D-Day `3×2`,
    Pomodoro·Stopwatch·System Monitor `3×3`으로 올렸다. 이미 배치된 위젯은 그대로이고 다음 리사이즈 때만 새 최솟값이 적용된다.
  - **minSize 성장이 가로 상한을 넘던 문제**: 위처럼 minSize보다 작게 저장된 위젯이 오른쪽 끝에 붙어 있으면, 오른쪽 모서리 리사이즈가 minSize를 맞추느라 격자 밖으로 커졌다 (예:
    `x=31, w=1`, minSize 3 → `x+w=34`). 원래 격자 안에 있던 위젯은 넘친 만큼 `x`를 왼쪽으로 옮겨 오른쪽 끝을 격자 끝에 맞춘다. 드래그 미리보기도 같은 규칙이고, 미리보기 상한은
    실시간 `x` prop 대신 시작 위치 기준으로 계산한다 (진행 중 레이아웃을 따라 `x`가 바뀌기 때문). 단, 1칸 미만의 아주 작은 드래그는 미리보기에선 minSize까지 커져 보여도 확정값은
    그대로인 기존 불일치가 남아 있다 (델타 0이면 확정 계산이 건너뜀).

### 수정 파일

- **수정**: `src/renderer/base/widgetLayout.ts`(상수 32/16), 위젯 10종 `src/renderer/widgets/*/index.ts`(minSize ×2),
  `src/renderer/ui/components/worktable/widgetLayout/calcs.ts`(여백 6→4px)
- **테스트**: `tests/renderer/base/widgetLayout.spec.ts`,
  `tests/renderer/application/useCases/workflow/addWidgetToWorkflow.spec.ts`(32칸 기준 자동배치 좌표 정정)
- **(후속) 수정**: `widgetLayout.module.scss`(spacer 4px), `base/widgetLayout.ts`(`maxRight` 바닥·`moveLayoutItem` w 비교),
  `widgetLayoutItemViewModel.ts`(미리보기 폭 상한), 위젯 6종 `index.ts`(minSize)
- **(후속) 테스트**: `tests/renderer/base/widgetLayout.spec.ts`(넘친 위젯 리사이즈·이동 시 폭 보정·minSize 성장 시 왼쪽으로 확장)

---

## 35. Webpage 위젯 — 오디오 음소거 토글 *(2026-06-06)*

Webpage 위젯 액션바에 **음소거 버튼**을 추가했다. 음악·영상 사이트를 위젯으로 띄웠을 때 버튼 한 번으로 그 위젯의 소리만 끄고 켤 수 있다 (ZOOM-IN과 COPY-URL 사이에 배치). 그동안 안
쓰던 Chromium/webview 기능 (`setAudioMuted`)을 활용한 것.

### 사용자 가시적 효과

- 액션바의 스피커 아이콘 클릭 → 해당 위젯 음소거 (아이콘이 스피커+X로, 툴팁이 "Unmute audio"로 바뀜). 다시 누르면 해제.
- 음소거 상태는 같은 webContents 안에서 페이지 내비게이션·새로고침을 넘어 유지된다 (위젯 재시작 시에만 초기화).

### 아키텍처

- 상태는 위젯 컴포넌트의 `audioMuted`(세션 한정, 영속 X). 토글 시 effect가 `setAudioMuted(webview, muted)`로 적용 — `setAudioMuted`는
  webContents 수명 동안 유지되므로 reload마다 재적용할 필요가 없어, `webviewIsReady`/`audioMuted` 변경 시에만 적용.
- 액션바 버튼은 `createActionBarItems`에 **선택적 콜백**(`onToggleMute`)으로 주입 — 콜백이 없으면 (코어 버튼 단위 테스트 등) 버튼을 렌더하지 않아 기존 동작/테스트에 무영향.

### 수정 파일

- **신규**: `src/renderer/widgets/webpage/icons/{volume-on,volume-off}.svg`
- **수정**: `src/renderer/widgets/webpage/{actions.ts,actionBar.ts,widget.tsx,icons/index.ts}`
- **테스트**: `tests/renderer/widgets/webpage/actionBar.spec.ts`(MUTE 버튼 배치·라벨·토글)

---

## 36. Webpage 위젯 — 페이지 내 찾기 (Ctrl/Cmd+F) *(2026-06-06)*

Webpage 위젯에 **인페이지 검색**을 추가했다. 임베드한 페이지 안에서 텍스트를 찾을 수 있다 — 브라우저의 "페이지에서 찾기"와 같은 기능으로, Chromium webview의 `findInPage`/
`stopFindInPage`/`found-in-page`를 활용한 것.

### 사용자 가시적 효과

- **Ctrl/Cmd+F** 또는 액션바의 돋보기 버튼으로 위젯 우상단에 작은 **찾기 바**가 열린다.
- 입력하면 즉시 (증분) 검색·하이라이트, `n/m` 형태로 현재/전체 일치 수 표시.
- **Enter** = 다음, **Shift+Enter** = 이전, **Esc**(또는 ✕) = 닫기 (하이라이트 해제 후 페이지로 포커스 복귀).

### 아키텍처

- 찾기 바 UI·상태 (`findOpen`/`findQuery`/`findResult`)는 호스트 (위젯 컴포넌트)에 있고, 결과는 webview의 `found-in-page` 이벤트로 받는다. 증분 검색은
  `findQuery` 변경 시 effect가 `findInPage`를 호출 (쿼리가 비거나 닫히면 `stopFindInPage('clearSelection')`).
- **Ctrl/Cmd+F 가로채기**는 줌-휠과 동일한 방식 — guest에 keydown 리스너를 주입 (capture+preventDefault)하고 magic-prefix `console.log`로 호스트에
  신호 → `console-message`에서 찾기 바를 연다. guest가 포커스를 가진 상태에서 호스트가 키를 못 보는 문제를 우회.
- 액션바 FIND 버튼은 `createActionBarItems`에 선택적 콜백 (`onFind`)으로 주입 (ZOOM-IN과 MUTE 사이) — 콜백이 없으면 렌더 안 함 (기존 동작/테스트 무영향).

### 까다로웠던 포인트

- **count 리셋을 effect에서 빼냄**: 증분 검색 effect는 webview 동기화 (`findInPage`/`stopFindInPage`)만 하고 `setFindResult`는 호출하지 않는다
  (이펙트 내 setState 경고 회피). 표시는 `findQuery !== ''`로 게이팅하고, 닫을 때만 `closeFind`에서 카운트를 리셋.

### 수정 파일

- **신규**: `src/renderer/widgets/webpage/icons/search.svg`
- **수정**: `src/renderer/widgets/webpage/{widget.tsx,actions.ts,actionBar.ts,icons/index.ts,widget.module.scss}`
- **테스트**: `tests/renderer/widgets/webpage/actionBar.spec.ts`(FIND 버튼 배치·라벨·핸들러)

---

## 37. File Explorer 위젯 — 컨텍스트 메뉴에 "Open containing folder" · "Copy name" *(2026-06-06)*

[#31](#31-file-explorer-위젯--즐겨찾기-폴더-트리-탐색-2026-06-05) File Explorer 우클릭 메뉴에 두 항목을 추가했다. 둘 다 위젯이 이미 가진 API (`shell`/
`clipboard`)만 써서 새 배선 없이 붙인 것.

### 사용자 가시적 효과

- **Open containing folder**(파일에만 표시): 파일의 **상위 폴더를 OS 파일 관리자에서** 연다. 폴더는 기존 "Open in File Explorer"가 이미 그 역할을 하므로 파일
  항목에만 나온다.
- **Copy name**(파일·폴더 모두): 전체 경로 대신 **이름만**(마지막 경로 세그먼트) 클립보드에 복사. 기존 "Copy Path"와 나란히.

### 아키텍처

- 메뉴는 `widget.tsx`의 `renderContextMenu` 인라인. "Open containing folder"는 `shell.openPath(부모경로)`(폴더 경로를 openPath하면 파일 관리자에서
  열림), "Copy name"은 `clipboard.writeText(이름)`.
- 부모 경로 계산용 `dirnameOf(path)`를 `treeModel.ts`에 추가 (POSIX `/`·Windows `\` 모두 처리, 후행 구분자 무시). 이름은 기존 `basenameOf` 재사용.

### 수정 파일

- **수정**: `src/renderer/widgets/file-explorer/{treeModel.ts,widget.tsx}`
- **테스트**: `tests/renderer/widgets/file-explorer/treeModel.spec.ts`(`dirnameOf`)

---

## 38. Webpage 위젯 — 로드 실패 시 에러 오버레이 + 재시도 *(2026-06-06)*

페이지 로드가 실패했을 때 **조용히 빈 화면**으로 두던 동작을 고쳤다. 이제 위젯에 "This page couldn't be loaded" + 실패한 URL + **Retry** 버튼 오버레이를 띄운다.

### 사용자 가시적 효과

- 네트워크 끊김·잘못된 도메인·DNS 실패·연결 거부 등으로 **메인 프레임 로드가 실패**하면 오버레이가 뜬다. Retry로 곧바로 다시 시도.
- 새 로드가 시작되면 (주소 변경, 재시도, 자동 새로고침) 오버레이는 자동으로 사라진다.

### 까다로웠던 포인트

- **무엇을 "실패"로 볼지**: `did-fail-load`는 서브프레임 (깨진 iframe 하나)·사용자 중단 (`ERR_ABORTED`, code -3)에서도 발생한다. 위젯 전체를 가리지 않도록 **메인
  프레임 + code≠-3** 일 때만 오버레이를 띄운다. 원작 코드에 주석으로 비활성화돼 있던 핸들러를 이 기준으로 되살렸다.
- (참고) 같은 흐름에서 검토했던 컨텍스트 메뉴 "Copy image"는 `<webview>` 태그에 `copyImageAt`이 없어 (WebContents 전용) 보류 — 원작이 주석 처리해둔 이유와 동일.
  main IPC 배선이 필요해 별도 과제로 남김.

### 수정 파일

- **수정**: `src/renderer/widgets/webpage/{widget.tsx,widget.module.scss}`
- **테스트**: `tests/renderer/widgets/webpage/widget.spec.ts`(오버레이 표시·서브프레임/-3 무시·새 로드 시 해제)

---

## 39. Note 위젯 — 공유 노트 동기화 지연·누락 개선 *(2026-06-06)*

[#8](#8-note-위젯-공유-데이터-키-cross-workflow-sync) 같은 키를 공유하는 노트끼리 "간헐적으로 동기화가 안 된다"는 문제의 **수신 측 원인 세 가지**(N1·N2·N3)를 고쳤다.
plain text·마크다운 모드 모두 적용.

### 사용자 가시적 효과

- **포커스 중 변경을 놓치지 않음 (N1)**: 기존엔 노트에 **커서만 있어도** 다른 노트의 변경 알림을 그냥 버려서, 그 노트는 다음 변경 때까지 옛 내용으로 남았다. 이제 포커스 중 도착한 변경을
  기억해뒀다가 **포커스를 떠날 때 (blur) 반영**한다 (편집 중인 타이핑은 안 건드림).
- **마크다운 모드도 동기화됨 (N2)**: 마크다운을 켜면 보이는 편집기가 tinyMDE (별도 contenteditable)라, 기존엔 외부 변경이 textarea에만 반영되고 **화면 (tinyMDE)엔 안
  보였다**. 이제 외부 로드 시 에디터의 `setContent()`로 직접 갱신하고, 포커스/blur 감지도 tinyMDE 요소 (`editor.e`) 기준으로 처리해 N1/blur-flush가 마크다운에서도
  동작한다.
- **더 빠른 전파 (N3)**: 저장 디바운스를 **3초 → 800ms**로 줄이고, **필드를 떠나면 즉시 저장 (flush)**. 이전엔 "마지막 타이핑 후 3초"가 지나야 다른 노트에 반영돼 느리게
  느껴졌다.

### 까다로웠던 포인트

- **타이핑 클로버 방지와 일관성의 균형**: 변경을 포커스 중 *드롭*하면 stale, 무조건 *반영*하면 입력 클로버. 그래서 "포커스 중엔 보류 → blur 시 반영"으로 절충. `shouldSkip` 콜백이
  보류 플래그를 세우고, blur 핸들러가 (대기 중 저장 flush 후) 보류된 리로드를 수행.
- **마크다운 에디터 라이프사이클 정리**: 기존 마크다운 effect는 **deps가 없어 매 렌더마다 `new Editor`를 만들 수 있는** 구조였다. `isLoaded`(텍스트영역 마운트 후) 기준의
  deps 있는 effect로 바꿔 한 번만 생성하고, cleanup에서 에디터 DOM (React 트리 밖)·`focusout` 리스너를 정리하도록 했다.

### 수정 파일

- **수정**: `src/renderer/widgets/note/widget.tsx`(보류-리로드, blur flush, 800ms 디바운스, 마크다운 `setContent`·`editor.e`
  포커스·라이프사이클)
- **테스트**: `tests/renderer/widgets/note/widget.spec.ts`(800ms 디바운스·blur flush·포커스 중 보류 후 blur 반영·마크다운 `setContent`)

---

## 40. Note·To-Do List — 종료/언마운트 시 미저장 변경 flush *(2026-06-06)*

Note와 To-Do List의 디스크 저장은 디바운스 (노트 800ms, 투두 500ms)라, **변경 직후 그 시간 안에 앱을 닫거나 워크플로우를 전환하면** 마지막 변경이 디스크에 안 써지고 사라질 수 있었다
([#30](#30-데이터-저장-안정성정합성-개선-2026-06-04)에서 앱 전역 상태는 종료 시 flush하지만, 위젯별 디바운스는 별개였다).

### 사용자 가시적 효과

- 노트/투두를 바꾸고 **바로 앱을 종료**해도 마지막 변경이 보존된다. **워크플로우 전환 등으로 위젯이 언마운트**될 때도 마찬가지.

### 아키텍처

- 두 위젯에 `beforeunload`(앱 종료) 리스너 + 언마운트 cleanup에서 디바운스 saver의 `flush()`를 호출하는 effect를 추가. `flush()`는 대기 중인 호출이 있을 때만 즉시
  실행 (없으면 no-op)이라 불필요한 쓰기는 없다.
- 투두 saver는 scope (프로젝트/`'app'`)별 공유라 어느 형제 위젯에서 flush해도 같은 보류 쓰기를 비운다.
- **(후속, 2026-10-05) Spreadsheet에도 적용**: Spreadsheet 위젯 (#79)의 800ms 지연 저장 4개 (시트, 열 너비, 행 높이, 열 수 변화 `colDelta`)에도 같은 effect를 넣었다.
  Spreadsheet로 확인해 보니 언마운트만으로는 손실이 없었다 (대기 중인 저장이 언마운트 뒤에도 실행됨). 손실 경로는 앱 종료다 (`beforeunload` 뒤 renderer와 함께 타이머가 사라짐, 이 부분은 추정).
  언마운트 flush는 Note, To-Do와 같은 방식이다. 위젯이 바로 다시 마운트되면 그 읽기가 flush 쓰기 뒤에 실행되어야 새 내용을 읽으므로, 파일 저장소의 순서 보장 (#30 후속)을
  함께 넣었다.

### 수정 파일

- **수정**: `src/renderer/widgets/note/widget.tsx`, `src/renderer/widgets/to-do-list/widget.tsx`
- **테스트**: `tests/renderer/widgets/{note,to-do-list}/widget.spec.ts`(beforeunload flush)
- **(후속) 수정**: `src/renderer/widgets/spreadsheet/widget.tsx`. **(후속) 테스트**: `tests/renderer/widgets/spreadsheet/widget.spec.tsx`(beforeunload flush)

---

## 41. Webpage 위젯 다운로드 — 폴더 지정 (기본 OS Downloads, 설정에서 변경) *(2026-06-06)*

기존엔 Webpage 위젯에서 다운로드할 때마다 **OS 저장 대화상자**가 떴다. 이제 지정한 폴더로 **자동 저장**하며, 기본값은 **OS 기본 다운로드 폴더**다.

### 사용자 가시적 효과

- 다운로드가 대화상자 없이 다운로드 폴더로 바로 저장된다. 같은 이름이 있으면 브라우저처럼 `이름 (1).ext`로 번호가 붙는다.
- **앱 설정 (Application Settings) → Download folder**에서 폴더를 바꿀 수 있다. 비워두면 OS 기본 Downloads 폴더. "Browse…"로 폴더 선택, "Use
  default"로 기본값 복귀.

### 아키텍처

- **main**: `downloadManager`(`infra/downloads`)가 `app.on('session-created')`로 모든 세션 (앱 창 + webview 파티션)의
  `will-download`를 가로채 지정 폴더로 `setSavePath`. 윈도우 생성 전에 등록해 파티션 세션까지 포함. 파일명 충돌 dedupe는 순수 함수 `resolveUniqueSavePath`.
- **설정 전파**: 전역 설정이라 `mainHotkey`와 동일한 경로를 미러링 — `AppConfig.downloadDir`(영속) → 스토어 구독 (`initDownloadDir`)이 변경 시 IPC
  (`set-download-dir`)로 main의 `setDownloadDir`에 전달.
- **위젯별이 아니라 전역인 이유**: webview 다운로드는 파티션 (세션) 단위로 일어나고 여러 위젯이 세션을 공유할 수 있어, 위젯별 폴더는 충돌·복잡도가 큼.

### 까다로웠던 포인트

- `AppConfig`에 필드를 추가하면 모든 생성자에 파급되지만, 기본값은 `createUiState`·`fixtureAppConfig` 등 소수 지점에만 있어 안전하게 추가. 영속 상태 마이그레이션은 불필요
  (병합 시 기본값 `''`가 빈 자리를 채움).

### 수정 파일

- **신규 (main)**: `infra/downloads/downloadManager.ts`, `application/interfaces/downloadManager.ts`,
  `application/useCases/download/setDownloadDir.ts`, `controllers/download.ts`
- **신규 (renderer)**: `application/interfaces/downloadProvider.ts`, `infra/download/downloadProvider.ts`,
  `application/useCases/download/initDownloadDir.ts`
- **신규 (common)**: `ipc/channels.ts`의 `set-download-dir` 채널
- **수정**: `src/main/index.ts`, `src/renderer/init.ts`, `base/appConfig.ts`, `base/state/ui.ts`, `applicationSettings`
  (뷰모델·컴포넌트·scss)
- **테스트**: `resolveUniqueSavePath`·`setDownloadDir`·`initDownloadDir`, 설정 fixture 갱신

---

## 42. 워크플로우 배경 커스텀 — 전역 배경색 + 배경 이미지 *(2026-06-06)*

작업판 (worktable) 배경을 **앱 전역 설정**에서 커스텀할 수 있다. 단색 배경색과/또는 배경 이미지를 지정할 수 있고, 둘 다 비우면 테마 기본 배경.

### 사용자 가시적 효과

- **Application Settings**에 "Workflow background color"(컬러 피커 + Use default), "Workflow background image"(파일 선택 + 표시
  모드 + Clear), **"Workflow background opacity"(0–100% 슬라이더)** 를 추가.
- 배경 이미지 표시 모드: **Fill (cover) / Fit (contain) / Center / Tile**.
- **투명도**: 커스텀 배경 (색+이미지)의 불투명도를 조절. 낮추면 테마 기본 배경이 비쳐 보인다.
- 위젯 뒤 (투명한 widgetLayout 아래)에 적용되어 위젯 가독성은 유지.

### 아키텍처

- **전역인 이유**: 워크플로우별이 아니라 앱 전역. webview 다운로드 폴더와 마찬가지로 전역이 단순·일관 (워크플로우별로 다른 배경의 실익이 적고 설정 분산만 늘어남).
- **렌더링**: 커스텀 배경을 worktable 안의 **전용 레이어 div**(절대배치·`pointer-events:none`·위젯 뒤)에 적용. 색은 `backgroundColor`, 이미지는
  `backgroundImage` + 모드별 `size/repeat/position`, 투명도는 그 레이어의 `opacity`. **레이어를 분리한 이유**: worktable 루트에 직접 `opacity`를 주면
  그 위의 위젯들까지 흐려지기 때문 — 배경 레이어에만 opacity를 줘 위젯은 또렷하게 유지. worktable 루트의 테마 배경은 그대로라, 반투명 커스텀 배경이 테마와 자연스럽게 섞인다.
- **이미지 로딩 (data URL)**: 로컬 이미지 파일을 렌더러에서 바로 못 쓰므로 (CSP), **favicon과 동일하게 main이 파일을 읽어 base64 data URL로 IPC 전달**
  (`fs-get-image-data-url`). main `fsProvider.getImageDataUrl`이 확장자→MIME 매핑 + 20MB 상한. worktable 뷰모델이 경로 변경 시 비동기로 data
  URL을 받아 적용.
- **설정 저장**: `AppConfig`(전역, 영속)에 `bgColor`/`bgImage`/`bgImageMode`. 마이그레이션 불필요 (병합 시 기본값).

### 까다로웠던 포인트

- **로컬 이미지 표시**: `file://`은 커스텀 프로토콜 오리진의 CSP에서 막히고, 앱 커스텀 프로토콜은 번들 파일만 서빙. 그래서 검증된 data-URL 경로 (favicon 방식) 채택 — 추가 보안
  표면·CSP 변경 없음.

### 수정 파일

- **신규 (common)**: `ipc/channels.ts`의 `fs-get-image-data-url` 채널
- **신규 (main)**: `application/useCases/fs/getImageDataUrl.ts`. `infra/fsProvider`·`controllers/fs`·`index.ts`에 배선
- **신규 (renderer)**: `application/useCases/fs/getImageDataUrl.ts`. `infra/fsProvider`·`init.ts`에 배선
- **수정**: `base/appConfig.ts`(`bgColor`/`bgImage`/`bgImageMode`/`bgOpacity`), `base/state/ui.ts`, `worktable`
  (뷰모델·컴포넌트·scss), `applicationSettings`(뷰모델·컴포넌트)
- **테스트**: worktable 배경 레이어 (색·이미지·투명도) 적용, main `fsProvider.getImageDataUrl`, fs 컨트롤러, 설정 fixture 갱신

---

## 43. 리사이즈 중 위젯 투명도 0.5 → 0.8 *(2026-06-06)*

위젯을 리사이즈하는 동안 위젯이 50%까지 투명해져 내용이 잘 안 보이던 것을 **80% (0.8)** 로 완화했다. 리사이즈 중 위젯은 그리드에 스냅되지 않은 라이브 좌표로 떠 있어 그 아래 "스냅될 자리
(고스트)"를 보여주려고 반투명 처리하는데 (upstream 기본값 0.5), 너무 흐려 위젯 내용 식별이 어려웠다. 고스트는 여전히 살짝 비치되 위젯은 또렷하게.

### 수정 파일

- **수정**: `src/renderer/ui/components/app/uiTheme/themes/{light,dark}.ts`(`widgetLayoutItemResizingOpacity`)

---

## 44. 위젯 모서리 살짝 둥글게 (4px) *(2026-06-06)*

위젯 테두리가 직각이라 다소 딱딱해 보이던 것을 **4px 라운드**로 살짝 둥글렸다.

- 외곽 박스 (`.layout-item`)에 `border-radius`를 주고, 내부 위젯 (`.widget`)에 같은 `border-radius` + `overflow:hidden`을 줘 헤더·본문이 둥근
  모서리에 맞게 클립되도록 함.
- `.layout-item`의 하단 패딩 트릭 (`:after` 스페이서)·리사이즈 핸들은 `.widget` 바깥이라 클립 영향 없음.

### 수정 파일

- **수정**: `src/renderer/ui/components/worktable/widgetLayout/widgetLayout.module.scss`,
  `src/renderer/ui/components/widget/widget.module.scss`

---

## 45. 워크플로우 바 위치 선택 — 위/아래/좌/우 + 사이드 너비 조절 *(2026-06-06)*

워크플로우 탭 바 (프로젝트 스위처·편집 토글·팔레트가 함께 있는 그 바)를 **위/아래/왼쪽 (기본)/오른쪽** 중 원하는 위치에 둘 수 있다. 좌/우 (사이드)일 때는 세로 패널이 되고 **너비를 조절**할 수
있다. (기본값은 왼쪽 사이드. 이 기능과 기본값 변경이 같은 릴리스 `v2.8.0-swh.4`에 처음 들어가 `top`을 저장한 배포판이 없으므로, swh.3 이하에서
업그레이드한 설치도 왼쪽 사이드로 바뀐다.)

### 사용자 가시적 효과

- **Application Settings → "Workflow bar position"** 에서 Top / Bottom / Left / Right 선택. 좌/우면 너비 (px) 입력칸이 함께 나온다.
- 좌/우일 때 바는 세로 사이드 패널, 탭은 세로로 쌓이고, 본문 (Worktable)이 나머지를 채운다.
- 좌/우 사이드일 때 **에딧 모드에서 바와 본문 사이 경계를 마우스로 드래그**해 너비를 실시간 조절할 수 있다 (120~600px로 클램프, 자동 저장). 일반 모드에서는 설정의 너비 입력칸으로만 조절 (실수로
  끌리는 것 방지).

### 아키텍처

- 전역 설정 `AppConfig.workflowBarPos`('top'|'bottom'|'left'|'right')·`workflowBarWidth`(px).
- **레이아웃**: `app.tsx`가 위치와 상관없이 `[바, 리사이저, 본문]`을 같은 순서로 `.body-layout` 하나에 담고, 방향만 CSS로 바꾼다 (top=`column`,
  bottom=`column-reverse`, left=`row`, right=`row-reverse`). 리사이저 자리는 안 쓸 때 `false`로 비워 둔다. (처음엔 위/아래를 Fragment로,
  좌/우를 가로 행으로 따로 렌더했는데, 그러면 위치를 바꿀 때 React가 Worktable을 통째로 다시 만들어 webview 위젯이 모두 새로고침됐다. 아래 후속 참고.)
- **세로 바**: `workflowSwitcher`가 좌/우면 `is-vertical` 클래스 (+ 인라인 width)로 `flex-direction:column`·세로 탭·테두리 방향 (좌=오른쪽
  테두리/우=왼쪽 테두리)을 전환. 아래는 `is-bottom`으로 테두리만 위로.
- **드래그 리사이저**: `.body-layout` 안 바와 본문 사이에 얇은 스플리터 (`.workflow-bar-resizer`, `cursor:col-resize`). `mousedown` 시 시작 X·시작
  width·방향 (left=+1/right=−1)을 ref에 저장하고 `window` `mousemove`로 `setWorkflowBarWidthUseCase(시작width + 방향×ΔX)`를 호출 → store
  갱신·자동 저장. `mouseup`에 리스너 해제. 너비 클램프 (120~600)·반올림·동일값 무시는 use case에서.

### 까다로웠던 포인트

- 드래그 중 매 `mousemove`마다 store를 갱신하지만, 디스크 저장은 store의 디바운스에 맡기고 재렌더는 메모이즈된 컴포넌트에 한정돼 비용이 작다. 별도 로컬 상태 없이 단일 진실 소스 (store)
  로 단순화.
- **webview 이벤트 가로채기**: 드래그가 일반 모드 (바 상시 표시)에서 일어나므로, 커서가 살아있는 `<webview>` 위젯 위를 지나면 Electron webview가 `mousemove`/
  `mouseup`을 삼켜 드래그가 멈추거나 "끼이는" 문제가 생긴다. 드래그 중에만 전체 화면 투명 오버레이 (`.resize-overlay`,
  `position:fixed; inset:0; z-index:9999`)를 호스트 문서에 띄워 모든 마우스 이벤트가 호스트로 들어오게 했다 (#38 로드 오류 오버레이가 webview 위에 떠는 것과 동일
  원리). 일관된 리사이즈 커서·텍스트 선택 방지도 덤.
- **리사이저가 worktable 왼쪽 여백을 먹던 버그**: 리사이저에 넓은 클릭 영역을 주려고 `width:1px; margin:0 -2px`를 썼더니 flex 주축에서 순수 차지 공간이 −3px가 되어,
  worktable이 바 쪽으로 3px 끌려가 좌측 위젯 여백이 4px→1px로 좁아졌다 (상단은 영향 없어 비대칭으로 보임). 리사이저를 `width:0`(여백 0)로 만들고 클릭 영역은 영역 밖으로 넘치는
  `::before` 의사요소로 제공 (의사요소도 호스트의 마우스 핸들러를 트리거하므로 레이아웃 공간 없이 넓은 히트 타깃 확보). worktable이 바에 딱 붙어 4px 여백 복원.
- **바 크기 변화 시 그리드 미반영**: 그리드 셀 크기는 worktable 실측값 (`useElementRect`)으로 계산하는데, 이 훅이 `window.resize`와 마운트 시에만 재측정했다. 바를
  사이드로 옮기거나 너비를 드래그하면 worktable 크기가 창 리사이즈 없이 바뀌므로 그리드가 옛 치수로 남아 위젯이 어긋났다. `ResizeObserver`를 추가해 worktable 크기가 바뀔 때마다
  재측정 (드래그 중 실시간 리플로우 포함). jsdom엔 `ResizeObserver`가 없어 `typeof` 가드.
  - **(후속) 처음 넣은 ResizeObserver는 실제로 동작하지 않았다**: `WidgetLayout`은 첫 렌더에 placeholder `<div>`를, 마운트 뒤엔 Fragment로
    감싼 다른 `<div>`를 반환한다 (upstream부터 있던 구조). DOM 노드가 교체되는데 observer는 마운트 때 한 번만 붙어 떨어져 나간 placeholder를
    계속 보고 있었다. jsdom엔 `ResizeObserver`가 없어 테스트로는 드러나지 않았고, 위치 변경은 리마운트 때문에 우연히 재측정돼 고쳐진 것처럼
    보였다. `useElementRect`가 매 커밋 `ref.current`를 비교해 요소가 바뀌면 다시 observe하도록 고쳤다 (같은 요소면 아무것도 안 하므로 일반
    재렌더 비용 없음, 마운트 직후 재렌더는 그대로 유지). 실제 앱에서 드래그 후 그리드가 새 폭에 맞춰지는 것을 확인했다. 단, 창이 다른 창에
    가려져 렌더링이 멈춘 상태에선 ResizeObserver도 다음 프레임까지 미뤄진다 (Chromium 동작).
- `right`는 `.body-layout`이 `row-reverse`라 DOM 순서 `[바, 리사이저, 본문]`이 시각적으로 `[본문, 리사이저, 바]`로 뒤집힌다 — 리사이저가 양쪽 모두
  바의 안쪽 경계에 정확히 위치하므로 위치 분기 불필요, 드래그 방향만 부호 (`dir`)로 처리.
- **(후속, 2026-10-05) 전수 점검에서 찾은 잔여 버그 정리**
  - **위치 변경 시 리마운트**: 위 "레이아웃" 항목대로 트리를 하나로 고정. Top↔Left, Top↔Bottom을 바꿔도 webview가 다시 로드되지 않는다.
  - **너비 입력칸에 직접 입력 불가**: 키를 칠 때마다 120~600으로 clamp해서 "300"을 치면 "3"이 곧바로 120이 됐다. 입력 중 문자열은 로컬 state로 들고, 범위 안의 값일 때만
    설정에 반영하고, blur 때 clamp해 확정한다. OK 클릭은 입력칸 blur가 먼저 일어나므로 범위 밖 값이 저장되지 않는다.
  - **드래그 중 mouseup 유실**: 드래그 중 Alt+Tab·전역 단축키로 포커스가 빠지면 mouseup을 못 받아, 버튼을 뗀 뒤에도 너비가 커서를 따라가고 오버레이가 다음 클릭을 먹었다.
    `mousemove`에서 `buttons`에 왼쪽 버튼이 없으면 종료, `window` `blur`에도 종료. 왼쪽 버튼이 아닌 mousedown으로는 드래그를 시작하지 않는다.
  - **리사이저 잡는 영역이 절반**: 바 (z-index 2)가 리사이저 (1)의 `::before` 중 바 쪽 절반을 덮어 3px만 잡혔다. 리사이저를 3으로 올림.
  - **팔레트 드롭다운**: 섹션이 문서 흐름 안에서 펼쳐져, 아래 바에서는 창 밖으로 나가 보이지 않았고 사이드 바에서는 바 안에 갇혀 탭 목록을 밀어냈다. 섹션을 `.palette`
    기준 absolute로 띄우고, 아래 바이거나 사이드 바의 아래쪽 (탭 목록 뒤)에 있을 때는 `dropUp`으로 위로 펼친다. 세로 바 자체의 `overflow` 클리핑은 빼고 탭 목록이 스스로 스크롤한다.
    위로 펼칠 땐 `max-height`를 `min(500px, 60vh)`로 줄여, 최소 높이 (600px) 창에서도 검색창이 창 위로 잘리지 않는다.
  - **세로 바 세부 스타일**: 긴 워크플로우 이름이 `nowrap` 그대로라 잘리던 것을 줄바꿈으로, 바가 좁을 때 프로젝트 select (`min-width:140px`)가
    Manage Projects 버튼을 밀어내 잘리던 것을 select가 먼저 줄어들도록, 아래 바에서 선택 탭이 창 가장자리 쪽으로 열려 보이던 것을 위 (worktable) 쪽으로 열리도록 고쳤다.
  - **빈 상태 안내 문구의 "above"**: 바가 왼쪽·오른쪽·아래일 때 방향이 틀려서 방향 표현을 뺐다.
  - 확인: 프로덕션 빌드를 띄워 위/아래/좌/우·폭 120px·드래그 리사이즈를 스크린샷으로 확인했다.

### 수정 파일

- **신규**: `application/useCases/applicationSettings/setWorkflowBarWidth.ts`(너비 갱신 use case)
- **수정**: `base/appConfig.ts`(`workflowBarPos`/`workflowBarWidth`), `base/state/ui.ts`, `init.ts`(use case 조립), `app`
  (컴포넌트·뷰모델·scss), `workflowSwitcher`(컴포넌트·뷰모델·scss), `applicationSettings`(컴포넌트), `ui/hooks/useElementRect.ts`
  (ResizeObserver)
- **테스트**: `setWorkflowBarWidth.spec.ts`(클램프·반올림·동일값 무시), `workflowSwitcher.spec.tsx`(세로 패널 width 적용/미적용),
  `app.spec.tsx` 및 설정 fixture 갱신
- **(후속) 수정**: `ui/hooks/useElementRect.ts`(요소 교체 시 재observe), `app`(컴포넌트·scss: 단일 트리, 리사이저 버튼·blur 처리·z-index),
  `applicationSettings`(너비 입력 컴포넌트), `palette`(컴포넌트·scss: absolute·`dropUp`), `workflowSwitcher`(컴포넌트·scss),
  `worktable.tsx`·`widgetLayout.tsx`(안내 문구), `base/appConfig.ts`(주석)
- **(후속) 테스트**: `useElementRect.spec.tsx`(요소 교체 시 재observe·언마운트 disconnect), `app.spec.tsx`(위치 변경 시 같은 인스턴스 유지,
  리사이저 버튼·mouseup 유실·blur), `applicationSettings.spec.tsx`(너비 직접 입력·blur clamp)

---

## 46. Web Query 기본 엔진 확충 (Naver·YouTube·Namuwiki·Perplexity 등) *(2026-06-06)*

Web Query 위젯의 **Query Engine** 드롭다운 (빌트인 검색 엔진 목록)에 자주 쓰는 항목들을 기본 제공으로 추가했다. 더 이상 Custom Engine으로 직접 URL을 넣지 않아도 된다.

| 엔진               | URL 템플릿                                                                           |
|--------------------|--------------------------------------------------------------------------------------|
| Naver              | `https://search.naver.com/search.naver?query=QUERY`                                  |
| Naver (Maps)       | `https://map.naver.com/p/search/QUERY`                                               |
| Naver (Shopping)   | `https://search.shopping.naver.com/ns/search?query=QUERY` (네이버스토어)             |
| Naver (Stock)      | `https://stock.naver.com/domestic/stock/QUERY/price` (QUERY=종목 코드, 예 005930)    |
| Naver (Dictionary) | `https://dict.naver.com/#/search?query=QUERY` (통합 사전; 국어만 `ko.`/영어만 `en.`) |
| Naver (News)       | `https://search.naver.com/search.naver?where=news&query=QUERY`                       |
| Namuwiki           | `https://namu.wiki/Search?q=QUERY`                                                   |
| Daum               | `https://search.daum.net/search?q=QUERY`                                             |
| Kakao Map          | `https://map.kakao.com/?q=QUERY`                                                     |
| YouTube            | `https://www.youtube.com/results?search_query=QUERY`                                 |
| ChatGPT            | `https://chatgpt.com/?q=QUERY`                                                       |
| Claude             | `https://claude.ai/new?q=QUERY`                                                      |
| Perplexity         | `https://www.perplexity.ai/search?q=QUERY`                                           |
| Google Scholar     | `https://scholar.google.com/scholar?q=QUERY`                                         |
| Google Translate   | `https://translate.google.com/?sl=auto&tl=ko&text=QUERY&op=translate`                |
| Papago             | `https://papago.naver.com/?sk=auto&tk=ko&st=QUERY`                                   |
| Aladin             | `https://www.aladin.co.kr/search/wsearchresult.aspx?SearchWord=QUERY`                |
| Kyobo Book         | `https://search.kyobobook.co.kr/search?keyword=QUERY`                                |

> QUERY는 `encodeURIComponent`로 인코딩돼 치환되므로 공백·한글 문장 (번역)·종목명도 안전. 단 Naver (Stock)는 검색이 아니라 종목 **코드**로 가격 페이지에 직행하는 형식이라
> 6자리 코드를 입력해야 한다 (placeholder로 안내). 한국어 맞춤법 검사기는 전부 입력 박스형 인터랙티브라 URL 쿼리로 결과에 못 가 추가 불가.

기존 엔진 배열 (`engines`)에 항목만 추가하는 순수 가산 변경 — `enginesById`는 자동 파생되고, 기존 위젯은 엔진 id로 참조하므로 영향 없음. (목록 정렬에 맞춰 Naver는 Google
다음, YouTube는 맨 끝에 배치.)

### 수정 파일

- **수정**: `widgets/web-query/settings.tsx`(`engines` 배열에 3개 추가)

---

## 47. Web Query 위젯: 한 위젯에 여러 검색창 *(2026-06-06)*

기존엔 Web Query 위젯 하나당 검색 1개였는데, 이제 **한 위젯에 여러 검색창을 세로로 쌓을** 수 있다. 각 줄은 자기 엔진으로 독립 검색하고, placeholder로 무슨 검색인지 (엔진명/설명)
표시된다. "Google / Naver / GitHub …"를 한 위젯에 모아두는 식.

### 사용자 가시적 효과

- 위젯 본문이 **검색창 목록**(세로 스택)으로 바뀌고, 줄이 많으면 본문이 스크롤된다. 각 줄은 그 줄의 엔진/URL로 따로 검색.
- 빌트인 엔진의 placeholder가 **엔진 이름까지 포함**(예: 그냥 "Search"가 아니라 "Search Google")해서 검색창이 여러 개일 때 구분된다. 동작 문구가 이미 엔진명을 포함하면 중복 안
  함 (예: "Search Wikipedia").
- 설정 화면은 **항목당 한 줄짜리 가로 레이아웃**: `#N  ↑ ↓  [엔진]  [(커스텀이면)설명/URL]  [쿼리 템플릿]  ✕`. 항목을 추가해도 세로로 길어지지 않는다. 빌트인 엔진 항목은 설명/URL이
  자동이라 칸을 숨겨 더 짧게. 맨 아래 **+ Add query**. 모드 (Browser/Webpages)는 위젯 단위로 유지.

### 아키텍처

- `Settings`를 단일 `{mode, engine, descr, query, url}`에서 `{mode, entries: QueryEntry[]}`로 변경.
  `QueryEntry = {id, engine, descr, query, url}`.
- 위젯은 `entries`마다 `QueryRow`(자체 입력 상태 보유)를 렌더 → 줄별 독립 제출. 엔진/URL/placeholder 계산은 `computeEntry`로 분리 (기존 단일 로직과 동일).
- 에디터는 항목 리스트를 추가/삭제/순서이동 (swap)·항목별 엔진 선택으로 관리. 각 입력 id에 `entry.id`를 붙여 라벨 연결을 고유화.

### 까다로웠던 포인트

- **무중단 마이그레이션**: 기존 위젯은 옛 단일 형태로 저장돼 있다. `createSettingsState`가 `entries` 배열이 없고 `engine/descr/url/query` 중 하나라도 문자열이면
  옛 형태로 보고 `entries:[{그 값}]`으로 감싼다. 별도 마이그레이션 코드·버전 업 없이 로드 시 정규화 → 기존 위젯·데이터 손실 0.
- 엔트리 `id`는 없으면 생성 (`crypto.randomUUID`, jsdom 대비 폴백)하고 있으면 보존 → 첫 저장 후 안정화. React key·항목 타깃팅에 사용.

### 수정 파일

- **신규**: `widgets/web-query/settings.module.scss`(가로 항목 레이아웃 — settings-screen-panel의 `width:240px;display:block`을
  specificity로 오버라이드)
- **수정**: `widgets/web-query/settings.tsx`(모델·정규화·가로 에디터·`enginePlaceholder`), `widgets/web-query/widget.tsx`(다중 행
  렌더·엔진명 포함 placeholder), `widgets/web-query/widget.module.scss`(세로 스택)
- **테스트**: `web-query/fixtures.ts`(엔트리 기반 fixture), `settings.spec.ts`·`widget.spec.ts` 재작성 (정규화·마이그레이션·다중 엔트리·추가/삭제/순서)

---

## 48. Top Bar 위젯 팝업 크기 조절 + worktable 크기 유지 *(2026-06-06)*

위젯을 Top Bar (shelf)에 올리면 hover 시 뜨는 팝업이 **모든 위젯에 300×150px로 고정**돼 있어 worktable에서 키워둔 위젯도 작게 보였다. 이제 **위젯별로 팝업 크기를 저장**
하고, worktable에서 올릴 때 그 크기로 시작하며, 에딧 모드에서 드래그로 조절할 수 있다.

### 사용자 가시적 효과

- **(B) worktable → Top Bar로 위젯을 드래그하면** 그 시점의 worktable 픽셀 크기로 팝업 크기가 초기화된다 (150 ~1200 × 80~900으로 클램프). 팔레트/붙여넣기로 올린
  위젯은 기본값 300×150.
- **(C) 에딧 모드에서 팝업 우하단 모서리를 드래그**해 크기를 조절하고, 그 크기가 영구 저장된다. 워크플로우 바 너비 리사이저와 **일관되게 에딧 모드에서만** 수정 가능.

### 아키텍처

- `WidgetListItem`에 `w?`/`h?`(px) 추가 (없으면 기본값). shelf 상태는 영구 저장 대상이라 자동 저장된다.
- **(C)** `setShelfItemSize` use case (클램프·반올림·동일값 무시). `shelfItem`이 에딧 모드에서 리사이즈 핸들 렌더 → `window` mousemove로 실시간 갱신.
- **(B)** worktable 드래그 시작 (`onItemDragStart`)에서 `getBoundingClientRect`로 픽셀 크기를 캡처해
  `dragDrop.from.worktableLayout.sizePx`에 저장 → `dropOnTopBarList`가 shelf 항목 생성 시 `w/h`로 시드 (클램프).

### 까다로웠던 포인트

- shelf 팝업은 평소 `:hover`/`:focus-within`으로만 보이는데, 리사이즈 드래그 중 커서가 탭 밖으로 나가면 팝업이 숨어 드래그가 끊긴다. 드래그 중엔 `is-resizing` 클래스로
  **강제 표시**하고, 전체화면 투명 오버레이로 webview 위에서도 이벤트가 끊기지 않게 했다 (#38·#45와 동일 원리).
- worktable 크기는 그리드 단위라 px 변환에 뷰포트가 필요 → use case (상태 레벨)에서 못 구한다. 그래서 렌더러의 드래그 시작 시점에 실측 px를 캡처해 드래그 상태로 전달하는 방식으로 해결.

### 후속 보완

- **팝업이 창 밖으로 넘치지 않게 클램프 보완**: 기존엔 팝업의 좌측 x좌표만 창 안으로 보정하고 너비·높이는 그대로여서, 저장된 팝업이 현재 창보다 크면 (창을 줄였을 때 등) 오른쪽/아래로 삐져나갔다. 이제
  *표시* 크기를 창 경계 안으로 클램프한다 (저장 크기는 유지 → 창이 다시 커지면 원래 크기로 복원). 클램프 수학은 순수 함수 `clampShelfPopupBox`로 분리해 단위 테스트.
- **리사이즈 드래그 리스너 누수 수정 (내부)**: 드래그 도중 (마우스 떼기 전) 컴포넌트가 언마운트되면 `window`의 `mousemove`/`mouseup` 리스너가 정리되지 않던 문제를 언마운트
  cleanup으로 해소.

### 수정 파일

- **신규**: `application/useCases/shelf/setShelfItemSize.ts`
- **수정**: `base/widgetList.ts`(`w`/`h`), `base/state/ui.ts`(`sizePx`), `init.ts`, `topBar/shelf`
  (viewModel·item·shelf·scss; 후속: `clampShelfPopupBox` 클램프 + 리스너 cleanup), `dragDrop/dragWidgetFromWorktableLayout.ts`·
  `dropOnTopBarList.ts`, `widgetLayoutViewModel.ts`(px 캡처)
- **테스트**: `setShelfItemSize.spec.ts`(신규), `dropOnTopBarList.spec.ts`(sizePx 시드), `shelf.spec.tsx`(deps + 언마운트 리스너 정리),
  `shelfItemViewModel.spec.ts`(신규: 클램프)

---

## 49. 손상된 영구 상태 (persistent state) 안전 폴백 *(2026-06-07)*

디스크에 저장된 앱/윈도우 상태 파일 (`freeter-data`)이 손상되었거나 구조가 깨졌을 때, 깨진 데이터를 그대로 불러와 UI가 잘못 뜨거나 마이그레이션이 터지는 대신 **기본값으로 안전하게 폴백**한다.
매 변경마다 자동 저장하는 구조라 한 번 깨진 상태가 다시 저장돼 굳는 것을 막는 의미도 있다.

### 사용자 가시적 효과

- 정상 사용 시엔 변화 없음. 평소에는 드러나지 않지만, 데이터 파일이 손상된 경우 (수동 편집, 부분 기록, 디스크 손상 등) 앱이 깨진 상태로 뜨지 않고 초기 상태로 복구되어 계속 사용 가능하다.

### 아키텍처

- `createStateStorage`에 선택적 검증기 `validatePersistentState?`를 추가. `loadState`는 (1) 버전 래퍼 (`isVersionedObject`) 확인 후, (2)
  `migrate`/unwrap을 `try/catch`로 감싸 손상 데이터가 던지면 `null` 반환, (3) 검증기가 있고 통과하지 못하면 `null` 반환 → 상위 store가 기본값으로 시작.
- 검증기는 마이그레이션 *후* 형태를 검사: `isPersistentWindowState`(7개 숫자/불리언 필드), `isPersistentAppState`(`entities`·`ui`가 plain
  object). 현재 버전의 형태만 보므로 정상 데이터를 거르지 않는다.

### 까다로웠던 포인트

- `createStateStorage`는 제네릭이라 영구 상태의 형태를 모른다 → 형태 검증을 호출부에서 주입하는 검증기로 위임. store 레벨엔 이미 `loadState` 실패 시 기본값 폴백하는
  `.catch`가 있었지만, **구조는 정상이나 내용이 깨진** 데이터는 통과하던 빈틈을 이 검증기가 메운다.
- 이전부터 `store.spec.ts`에 `it.skip`으로 막혀 있던 "invalid data면 기본값 유지" 테스트가 검증 로직 부재로 의미가 없던 것을, 실제로 영구 상태를 병합하는 merge로 바꿔
  **검증 동작을 실증하도록 살림**. `stateStorage.spec.ts`의 주석 처리된 TODO 테스트도 검증/throw 케이스로 부활.

### 수정 파일

- **수정**: `common/data/stateStorage.ts`(검증기·try/catch), `main/base/state/window.ts`(`isPersistentWindowState`),
  `renderer/base/state/app.ts`(`isPersistentAppState`), `main/data/windowStateStorage.ts`·
  `renderer/data/appStateStorage.ts`(검증기 주입)
- **테스트**: `stateStorage.spec.ts`(검증/throw), `store.spec.ts`(skip 해제), `window.spec.ts`·`app.spec.ts`(검증기),
  `windowStateStorage.spec.ts`·`appStateStorage.spec.ts`(인자), `fixtures/stateStorage.ts`(validate 지원)

---

## 50. 위젯 카운트 표시 — To-Do 완료/전체, Note 단어/글자 *(2026-06-07)*

위젯 하단에 작은 상태바를 두어 한눈에 분량을 파악할 수 있게 했다.

### 사용자 가시적 효과

- **To-Do List**: 하단에 `완료 / 전체`(예: `1 / 3 done`, 비었으면 `No items`)를 표시.
- **Note**: 하단에 `단어 수 · 글자 수`(예: `3 words · 13 chars`)를 표시. 입력하면 (약간의 디바운스 뒤) 실시간 갱신.
- 둘 다 위젯에 이름을 지정해도 항상 보인다 (헤더 타이틀이 아니라 위젯 본문 하단 바). 좁거나 낮은 Note에서는 숨긴다 (#121).

### 아키텍처

- 표시를 위젯 **본문 내부 로컬 상태**로 계산 — 앱 스토어 (`ui.widgetDynamicTitles`)를 건드리지 않아 동적 타이틀 경로의 저장/리렌더 부하가 없다.
- **To-Do**: 카운트는 discrete 액션 (추가/체크/삭제)에서만 바뀌므로 렌더 시 동기 계산. 뷰포트를 flex 컬럼으로 감싸 스크롤 영역과 카운트 바를 분리.
- **Note**: textarea가 uncontrolled (`defaultValue`+ref, 키 입력당 리렌더 회피)라, 카운트 `setState`를 **250ms 디바운스**해 그 설계를 유지.
  plain·markdown (TinyMDE) 모드 모두 하단 18px 여백을 둬 바를 띄운다.

### 까다로웠던 포인트

- Note 글자 수를 `setDynamicTitle`(헤더)로 하면 **키 입력마다 앱 스토어 write**가 발생해 부적절 → 로컬 상태 + 디바운스로 해결.
- Note는 markdown 모드에서 `:global .TinyMDE`가 절대배치 (bottom:0)라, 카운트 바 자리를 위해 textarea와 TinyMDE 양쪽의 `bottom`을 함께 조정해야 했다.

### 수정 파일

- **수정**: `widgets/to-do-list/widget.tsx`·`widget.module.scss`, `widgets/note/widget.tsx`·`widget.module.scss`
- **테스트**: `to-do-list/widget.spec.ts`(카운트·빈 목록), `note/widget.spec.ts`(로드 카운트·타이핑 갱신)

---

## 51. 새 위젯: D-Day *(2026-06-07)*

목표일까지/이후의 날짜 수를 세는 **디데이 위젯**을 추가. 시험·마감·기념일 같은 카운트다운을 워크플로우에 올려둘 수 있다.

### 사용자 가시적 효과

- 한 위젯에 **여러 개의 디데이**를 둘 수 있다 (설정에서 라벨 + 날짜를 행으로 추가/삭제/순서이동). 위젯에는 `라벨 … D-카운트`가 목록으로 표시된다.
- 한국식 표기: 목표일은 **D-DAY**, 이전은 **D-30**, 이후는 **D+15**. 당일 항목은 강조색으로 표시.
- 자정이 지나면 카운트가 **자동으로 갱신**된다 (앱을 켜둔 채 날짜가 바뀌어도 정확).
- 설정의 **"날짜 표시" 토글**을 켜면 각 카운트 아래에 실제 날짜+요일 (`2026-07-07 (화)`)이 표시된다 (기본 꺼짐). 요일 표기는 OS 로케일을 따라간다 (한글/영문 자동).

### 아키텍처

- `_template` 스캐폴드를 복사해 만든 표준 위젯 (`widgets/d-day/`). 데이터 저장·`requiresApi` 불필요 (설정의 날짜만 사용).
- 멀티 엔트리 설정 에디터는 Web Query (#47)의 add/remove/reorder 패턴을 그대로 따른다.
- 날짜 계산은 순수 함수 `formatDDay`/`formatDateWithWeekday`로 분리 — **로컬 캘린더 일자 기준**으로 차이를 계산 (부분 시간·DST가 결과를 흔들지 않음). 요일은
  `toLocaleDateString(locale, {weekday:'short'})`로 로케일 적용. `widgets/index.ts`에 등록.

### 까다로웠던 포인트

- `type="date"` 입력은 항상 유효 날짜를 주지만, 디스크에서 로드된 설정은 손상될 수 있어 `createSettingsState`에서 `parseLocalDate`로 **실제 유효성**까지 검사 (형식만
  맞는 `2026-99-99` 같은 값도 제거).
- 자정 롤오버: 매초/매분 갱신은 낭비라, 다음 로컬 자정에 한 번 `setState`하도록 effect가 스스로 재예약한다.

### 수정 파일

- **신규**: `widgets/d-day/`(`index.ts`·`settings.tsx`·`settings.module.scss`·`widget.tsx`·`widget.module.scss`·`dDay.ts`·
  `icons/`)
- **수정**: `widgets/index.ts`(등록)
- **테스트**: `d-day/dDay.spec.ts`(계산·유효성), `settings.spec.ts`(sanitize·에디터), `widget.spec.tsx`(표시)

---

## 52. 새 위젯: Stopwatch *(2026-06-07)*

기존 Timer (카운트다운)와 짝이 되는 **스톱워치 (카운트업)** 위젯. 0부터 경과 시간을 1/100초까지 표시한다.

### 사용자 가시적 효과

- **시작 → 일시정지/재개 → 리셋**. (Timer엔 없는) 일시정지/재개가 스톱워치의 핵심이라 기본 제공.
- 표시 형식 `mm:ss.cc`, 1시간을 넘으면 `h:mm:ss.cc`.
- Timer와 동일하게 **위젯 상태**라 워크플로우 전환/재시작 시 초기화된다 (영구 저장 안 함). 설정 없음.

### 아키텍처

- `_template` 기반 표준 위젯 (`widgets/stopwatch/`). 데이터 저장·`requiresApi` 불필요.
- 경과 시간은 **항상 `Date.now()` 기준으로 계산**(`accumulated + (now - startTs)`) — 틱이 느려지거나 누락돼도 시계가 **드리프트하지 않는다**. 실행 중에만 ~30ms
  간격으로 갱신해 1/100초가 부드럽게 흐르고, 멈추면 타이머를 정리한다.
- 표시 포맷은 순수 함수 `formatStopwatch(ms)`로 분리 (테스트 가능).

### 까다로웠던 포인트

- 일시정지/재개: 누적 경과 (`accumulatedRef`)와 현재 구간 시작시각 (`startTsRef`)을 분리해, 재개 시 `startTs`만 새로 잡으면 자연히 이어진다.
- `tabular-nums`로 자릿수 폭을 고정해 1/100초가 바뀔 때 숫자가 흔들리지 않게 했다.

### 수정 파일

- **신규**: `widgets/stopwatch/`(`index.ts`·`settings.tsx`·`widget.tsx`·`widget.module.scss`·`stopwatch.ts`·`icons/`)
- **수정**: `widgets/index.ts`(등록)
- **테스트**: `stopwatch/stopwatch.spec.ts`(포맷), `widget.spec.tsx`(시작·일시정지·재개·리셋)

---

## 53. Webpage 자동 리로드 — 포커스 중엔 멈추는 방식으로 변경 *(2026-06-07)*

Webpage 위젯의 자동 리로드가 **사용자가 그 페이지를 쓰고 있지 않을 때만** 동작하도록 바뀌었다. 폼 입력 중에 시간이 됐다고 강제로 새로고침돼 입력이 날아가던 동작을 없앴다.

### 사용자 가시적 효과

- 그 webview에 **포커스가 들어오면** 자동 리로드 카운트다운이 **즉시 멈추고 초기화**된다 (편집 중 강제 리로드 없음).
- **포커스가 빠지는 순간부터** 설정 간격이 새로 카운트되어, 포커스가 나가 있는 동안 간격마다 계속 리로드한다.
- 즉 "보고만 있거나 비활성일 때는 주기적으로 갱신, 내가 만지는 동안은 안 건드림".

### 아키텍처

- 기존: `setInterval`이 포커스와 무관하게 무조건 `webview.reload()` 호출.
- 변경: 자동 리로드 effect가 webview 요소의 `focus`/`blur`를 듣는다 — `blur` 시 인터벌 (재)시작, `focus` 시 인터벌 정리 (초기화). 마운트 시 포커스가 없으면 바로 시작.

### 까다로웠던 포인트

- 게스트 (webview) 안을 클릭/입력하면 호스트의 `<webview>` 요소가 포커스를 받아 `focus`/`blur` DOM 이벤트가 뜨는 점을 이용 — 별도 프로세스인 게스트의 입력 상태를 호스트에서
  감지하는 깔끔한 신호. (Note 위젯이 "포커스 중엔 외부 변경을 미룬다"와 같은 결의 접근.)

### 수정 파일

- **수정**: `widgets/webpage/widget.tsx`(자동 리로드 effect)
- **테스트**: `webpage/widget.spec.ts`(비포커스 시 주기 리로드 / 포커스 시 정지 / 카운트다운 중 포커스 취소 / blur 시 재시작)

---

## 54. Timer 위젯: 일시정지/재개 + 남은시간 헤더 표시 *(2026-06-07)*

- 실행 중 **Pause/Resume** 추가 (남은 시간 보존). 기존엔 Reset (처음부터)만 가능했다 — Stopwatch엔 있는데 Timer엔 없던 비대칭 해소.
- 실행/일시정지 중 남은 시간을 **위젯 헤더 (dynamic title)에 표시**해, 위젯이 작거나 배경 워크플로우에 있어도 남은 시간이 보인다 (유휴 시 해제).

**수정 파일**: `widgets/timer/widget.tsx`·`widget.module.scss` / **테스트**: `timer/widget.spec.ts`(pause/resume)

---

## 55. 새 위젯: Pomodoro *(2026-06-07)*

작업/휴식 카운트다운을 자동으로 번갈아 도는 뽀모도로 타이머. 각 전환 시 소리 (Timer의 사운드 인프라 재사용), 시작·일시정지/재개·리셋, 완료한 작업 세션 수 (🍅) 표시. 남은 시간은 헤더에도 표시.

**신규**: `widgets/pomodoro/`(설정에서 작업/휴식 분·사운드·볼륨) / **수정**: `widgets/index.ts` / **테스트**: `pomodoro/`(설정·위젯 phase 전환)

---

## 56. 새 위젯: Clock (멀티 타임존 = 세계시계) *(2026-06-07)*

현재 시각 표시. 한 위젯에 **여러 시계 (라벨 + IANA 타임존)**를 둘 수 있어 단일 시계이자 세계시계로 동작. 12/24시간·초·날짜 표시 토글. `Intl.DateTimeFormat`로 로케일·타임존
처리 (잘못된 타임존은 로컬로 폴백).

**신규**: `widgets/clock/`(`clock.ts` 순수 포맷 분리) / **수정**: `widgets/index.ts` / **테스트**: `clock/`(포맷·유효성·위젯)

---

## 57. 새 위젯: Calculator *(2026-06-07)*

간단한 4칙연산 계산기. 버튼 + 키보드 입력, `±`·`%`·백스페이스, 0 나누기 시 Error 표시. `eval` 없이 **순수 상태머신 (reducer)**으로 구현해 안전·테스트 용이.

**신규**: `widgets/calculator/`(`calc.ts` reducer 분리) / **수정**: `widgets/index.ts` / **테스트**: `calculator/`(reducer·위젯)

---

## 58. 에딧 모드 위젯 액션바 "..." 메뉴에 설정·삭제 추가 *(2026-06-07)*

에딧 모드에서 위젯이 작으면 액션바 (설정·삭제·"...")가 잘려 버튼에 닿기 어려웠다. 이제 **"More Actions..." 메뉴 안에도 Widget Settings·Delete Widget**을 넣어 (+
기존 Copy Widget), 공간이 부족해도 항상 접근 가능.

**수정 파일**: `ui/components/widget/widgetViewModel.ts`(`showMoreActions`에 env 전달 + 항목 추가) / **테스트**: `widget.spec.tsx`
(More 메뉴 항목)

---

## 59. Web Query: 검색 기록 *(2026-06-07)*

검색창에서 제출한 최근 검색어를 **위젯별로 저장**하고 (최대 15개, 중복 제거·최신 우선), 입력 시 네이티브 자동완성 (`<datalist>`)으로 다시 고를 수 있다. 한 위젯의 여러 검색창이 기록을 공유.

까다로웠던 포인트: 입력에 `list`(datalist)를 달면 ARIA role이 `textbox`→`combobox`로 바뀐다 (자동완성 입력의 표준). 기능엔 영향 없고 관련 테스트의 role 단언을
`combobox`로 맞췄다.

**수정 파일**: `widgets/web-query/widget.tsx`(기록 상태·datalist), `widgets/web-query/index.ts`(`requiresApi`에 `dataStorage`
추가) / **테스트**: `web-query/widget.spec.ts`(기록 저장·로드·중복제거, role)

---

## 60. 새 위젯: System Monitor (CPU/RAM) *(2026-06-07)*

내 컴퓨터의 **CPU·RAM 사용량을 실시간**으로 보여주는 위젯. 2초마다 갱신, 막대 그래프 + 퍼센트, RAM은 사용량/전체 (예: `8.0 GB / 16.0 GB`)도 표시.

### 아키텍처 (지금까지 위젯 중 유일하게 메인 프로세스 작업)

시스템 메트릭은 렌더러 (샌드박스)에서 못 읽으므로 **메인 프로세스 IPC**를 거친다 — 클린 아키텍처대로 전 구간 배선:

- **공유**: `common/base/systemStats.ts`(타입), `common/ipc/channels.ts`(`get-system-stats` 채널)
- **메인**: `systemStatsProvider`(`node:os`의 cpus/totalmem/freemem; CPU%는 직전 샘플과의 누적 cpu times 차이로 계산) → `getSystemStats`
  use case → `systemStats` 컨트롤러 → `index.ts` 등록
- **렌더러**: `systemStatsProvider` infra (IPC invoke) → **새 위젯 capability `systemStats`** 를 `WidgetApi`에 추가하고
  `getWidgetApi`/`init.ts`에 배선 → 위젯이 `widgetApi.systemStats.getStats()`로 폴링

### 까다로웠던 포인트

- 새 capability를 추가하면 `WidgetApi`의 필수 필드가 되므로, 테스트 하니스 (`setupSut`)와 `getWidgetApi.spec`의 mock에도 `systemStats`를 더해야 타입체크가
  통과한다.
- CPU%는 순간값이 아니라 **샘플 간 구간 사용률** — provider가 직전 cpu times를 들고 있다가 다음 호출과의 차이로 계산.

### 수정 파일

- **신규 (메인)**: `application/interfaces/systemStatsProvider.ts`, `infra/systemStatsProvider/`,
  `application/useCases/systemStats/getSystemStats.ts`, `controllers/systemStats.ts`
- **신규 (공유/렌더러)**: `common/base/systemStats.ts`, `renderer/application/interfaces/systemStatsProvider.ts`,
  `renderer/infra/systemStatsProvider/`, `widgets/system-monitor/`(`systemMonitor.ts` 포맷 분리)
- **수정**: `common/ipc/channels.ts`, `main/index.ts`, `renderer/base/widgetApi.ts`, `renderer/.../getWidgetApi.ts`,
  `renderer/init.ts`, `widgets/index.ts`, `base/state/ui.ts`(팔레트)
- **테스트**: `system-monitor/`(포맷·위젯), `main/.../getSystemStats.spec.ts`, `getWidgetApi.spec`·`setupSut`(capability)

---

## 61. File Explorer: 액션바 유틸 버튼 (새로고침 · 전부 접기) *(2026-06-15)*

File Explorer 위젯 액션바에 유틸 버튼 두 개 추가.

- **새로고침 (Refresh)**: 파일시스템을 다시 읽어 트리를 갱신. 디렉터리 내용은 첫 펼침 때 읽고 `loadedDirs`에 캐시되므로, 외부에서 파일이 추가·삭제돼도 그동안은 반영되지 않았다. 이 버튼이
  그 공백을 메운다. (트리는 즐겨찾기 루트 상태로 돌아가고, 다시 펼치면 디스크에서 새로 읽음.)
- **전부 접기 (Collapse all)**: 깊게 펼쳐 둔 트리를 한 번에 즐겨찾기 루트 상태로 되돌린다.

### 아키텍처

- 아이콘 `icons/refresh.svg`(원형 화살표), `icons/collapse-all.svg`(이중 ^ 셰브론) → `icons/index.ts` export.
- **새로고침**: 기존에 effect 안에 있던 루트 재빌드 로직 (설정 변경 시 트리를 루트로 리셋 + 캐시 clear)을 `rebuildRoots` 콜백으로 추출해, 설정-변경 effect와 버튼이 함께
  호출. `loadEpoch` 증가로 진행 중이던 지연 로드 결과는 버려진다.
- **전부 접기**: 위젯이 이미 들고 있는 `dirTreePaths` 맵을 순회하며 `@pierre/trees`의 `FileTreeDirectoryHandle.collapse()` 호출. 루트만이 아니라
  **알려진 모든 디렉터리**를 접어, 루트를 다시 펼쳐도 그 하위가 접힌 상태로 보인다.
- note 위젯과 동일한 `widgetApi.updateActionBar(...)` 패턴으로 등록. 폴더 미설정 시 빈 배열을 넘겨 버튼을 숨김.

### 까다로웠던 포인트

- **전부 접기**는 접기만 하고 `loadedDirs`는 건드리지 않는다 — 자식 노드는 트리에 그대로 남아 재펼침이 즉시 (재읽기 없이) 이뤄지고, 지연 로드 effect가 이미 있는 경로를 다시 `add`하는
  중복도 피한다. 반대로 **새로고침**은 의도적으로 캐시를 비워 디스크를 다시 읽는다 — 두 버튼의 캐시 처리가 정반대.
- `getItem`은 파일/디렉터리 union을 반환하므로 `'collapse' in item`으로 디렉터리 핸들만 좁혀서 호출.

### 수정 파일

- **신규**: `widgets/file-explorer/icons/collapse-all.svg`, `widgets/file-explorer/icons/refresh.svg`
- **수정**: `widgets/file-explorer/icons/index.ts`, `widgets/file-explorer/widget.tsx`

---

## 62. 로컬 사용 통계 (Analytics) + AI-ready Export *(2026-06-17)*

Freeter 사용 패턴을 **로컬에만** 수집해 보여주고, AI가 바로 해석할 수 있는 형태로 내보내는 기능. 기본 **OFF**, 명시적 동의 (opt-in) 시에만 동작하며, **키 내용 등 콘텐츠는 일절
저장하지 않는다**(키 입력은 횟수만 카운트).

### 사용자 관점

- **동의 토글**: 설정 → "Usage analytics (local only)" Off/On. 켜기 전엔 한 줄도 수집하지 않음.
- **수집 항목**: 어떤 프로젝트/워크플로를 언제·얼마나 썼는지 (포커스 기준 체류 시간), 앱 포그라운드 활성 시간, 세션 수, 활성 (비유휴) 시간, 키 입력 **횟수**·활성 타이핑 시간.
- **Analytics 화면**: 메뉴 **View → Analytics**(`Ctrl/Cmd+Shift+A`). 설정 화면과 동일한 위상의 독립 모달. 총 활성 시간·세션·키 입력·타이핑 카드, 일별 활성 시간
  바, 워크플로별 사용 시간 Top N, 시간대별 활동 히트맵.
- **데이터 통제**: 화면에서 **Export…**(자기서술적 JSON 번들 저장) · **Delete all**(전체 삭제, 확인 다이얼로그) · **Reload**.
- **AI-ready Export**: `manifest`(스키마 버전·타임존·필드 사전·이벤트 타입 설명·주의사항) + `entities`(id→현재 이름 스냅샷, 개명/삭제돼도 의미 보존) + `events`
  (raw 로그) + `daily`(일별 집계) + `readme`(사람·AI 겸용 안내 + 권장 프롬프트)를 한 파일에 담아, 맥락 없이도 LLM이 해석 가능.

### 아키텍처

- **저장 격리**: `freeter-data/telemetry/`에 별도 FileDataStorage로 보관 (앱/위젯 데이터와 분리, 사용자가 파일째 삭제 가능). main에 전용 use case 5종 +
  컨트롤러 + IPC 채널 5종, renderer infra `telemetryDataStorage`.
- **수집 코어** `telemetryCollector`(stateful): 전환은 use case를 고치지 않고 **appStore.subscribe**로 current project/workflow 변화를 한
  곳에서 포착. 앱 포커스/블러는 main `win.on('focus'/'blur')` → IPC `app-focus-changed`. DOM 활동 리스너
  (keydown/mousedown/wheel/throttled mousemove) + visibilitychange 백업. heartbeat (60s)·flush (15s) 타이머,
  blur/beforeunload flush. `telemetryBuffer`가 일자별 키로 append하며 read-modify-write를 promise 체인으로 직렬화.
- **집계**: raw 이벤트 → `DailyRollup`을 **읽을 때 계산**(on-read; 항상 정확, 데이터량 작음). 화면용 순수 요약 `telemetrySummary` +
  `formatDuration`.
- **Analytics 화면**: 범용 modalScreens 시스템에 `analytics`(About식 void 스크린) 한 칸 추가 — `openModalScreen`/`closeModalScreen` 그대로,
  특수 처리 없음.
- **Export 쓰기**: 임의 경로 쓰기용 `fsProvider.writeTextFile` 신설 (main/renderer 양쪽 + IPC `fs-write-text-file`), 저장 다이얼로그로 경로 선택
  후 기록.

### 까다로웠던 포인트

- **유휴 trim**: blur/유휴 시 active 구간을 "마지막 활동 시각"까지로 보수적으로 종료해 시간 과대 계상을 방지. 장시간 연속 활동은 heartbeat가 분할해 시간대 버킷 정확도 유지.
- **워크플로 presence를 포커스에 종속**: 야간 방치로 인한 시간 부풀림 차단. 같은 워크플로 blur→focus 시 `workflow_open`을 재발행하지 않음 (rollup은
  `workflow_close.durationMs`만 합산하므로 무관).
- **콘텐츠 미저장은 설계 불변식**: 키는 횟수만 (`activity_tick.count`), webview 내부 입력은 캡처 대상 아님 (외부 콘텐츠). 영구 비범위로 문서화.
- **이름 해석 분리**: 저장은 id만, export 시점에 현재 이름 스냅샷을 함께 담아 개명/삭제에도 의미 복원.

### 수정 파일

- **신규 (공통)**: `common/base/telemetry.ts`
- **신규 (main)**: `application/useCases/telemetryDataStorage/{getText,setText,deleteItem,clear,getKeys}.ts`,
  `controllers/telemetryDataStorage.ts`, `application/useCases/fs/writeTextFile.ts`
- **신규 (renderer)**: `base/{telemetryRollup,telemetrySummary,telemetryExport}.ts`,
  `infra/dataStorage/telemetryDataStorage.ts`, `infra/telemetry/telemetryBuffer.ts`,
  `application/telemetry/{telemetryCollector,startTelemetry}.ts`,
  `application/useCases/telemetry/{readTelemetryEvents,getTelemetryRollups,getTelemetryEntities,exportTelemetryData,clearTelemetryData}.ts`,
  `application/useCases/analytics/{openAnalytics,closeAnalytics}.ts`,
  `ui/components/analytics/{analytics.tsx,analyticsViewModel.ts,analytics.module.scss,index.ts}`
- **수정 (main)**: `index.ts`, `infra/browserWindow/browserWindow.ts`, `infra/fsProvider/fsProvider.ts`,
  `application/interfaces/fsProvider.ts`, `controllers/fs.ts`
- **수정 (공통)**: `common/ipc/channels.ts`
- **수정 (renderer)**: `base/appConfig.ts`, `base/state/ui.ts`, `application/interfaces/fsProvider.ts`,
  `infra/fsProvider/fsProvider.ts`, `application/useCases/appMenu/initAppMenu.ts`,
  `ui/components/applicationSettings/applicationSettings.tsx`, `ui/components/app/appViewModel.ts`, `init.ts`
- **테스트**: `tests/main/.../telemetryDataStorage`, `tests/renderer/.../telemetry*`, `tests/renderer/.../analytics`,
  `tests/renderer/base/telemetry{Rollup,Summary,Export}.spec.ts` 등

---

## 63. 활동 타임라인 — "오늘 뭐 했지"를 위한 의미 단위 기록 *(2026-06-17)*

62번의 통계가 "얼마나"라면, 이건 "무엇을"이다. 키 입력을 통째로 수집 (키로깅)하는 대신, **이미 의미가 있는 위젯 행동만** 골라 타임라인으로 남긴다. 동의 (62번과 동일한 단일 토글) 시에만 동작.

### 사용자 관점

- **기록 대상 4종**: Web Query **검색어**, Webpage **방문 페이지 제목/URL**, File Explorer·File Opener로 **연 파일**, To-Do **완료 항목**. (노트
  본문은 본인이 직접 적은 것이라 의도적으로 제외.)
- **Analytics 화면**에 "활동 타임라인" 섹션 추가: 날짜별로 묶어 시간·종류 (검색/방문/파일/완료)·내용·워크플로를 시간 역순으로 표시.
- **Export 번들에 자동 포함** → AI에게 "오늘 일지 써줘 / 이번 주 뭐 했는지 요약해줘"가 바로 됨. (검색어·페이지·파일·완료가 맥락으로 들어가므로.)
- 동의 OFF면 한 건도 기록 안 함. 키 입력 내용·노트 본문은 여전히 비수집.

### 아키텍처

- **이벤트 모델 확장**: `web_search`/`page_visit`/`file_open`/`todo_done` 타입 + `text`(검색어·제목·파일명·할일) / `detail`(URL·전체경로) 필드.
  `isTelemetryActivityEvent` 헬퍼.
- **widget API에 `logActivity(type, {text, detail})` 추가** (setDynamicTitle과 동일 플러밍): widgetApi.ts → getWidgetApi.ts
  (미리보기는 no-op) → widgetViewModel이 widget.id를 자동 태깅 → `logTelemetryActivityUseCase` → collector.recordActivity (현재
  prj/wfl로 태깅, 동의 게이트).
- **collector를 컴포지션 루트로 승격**: `init.ts`에서 collector를 한 번 만들어 (a) 앱 리스너 (`startTelemetry`)와 (b) 위젯 활동 API가 **같은 인스턴스**(같은
  버퍼·flush)를 공유. `startTelemetry`는 collector를 주입받도록 리팩토링.
- **위젯 5곳 훅**: web-query (검색 submit), to-do (완료 시), file-explorer (더블클릭·컨텍스트 Open), file-opener (열기 버튼), webpage
  (navigate 시 URL 변할 때만 — `lastLoggedUrlRef`로 디듀프).
- **타임라인 빌더** `telemetryTimeline.ts`(순수): 활동 이벤트만 필터 + 워크플로명 해석 + 날짜·시각 역순. Analytics 뷰모델이 rollup과 함께 raw 이벤트도 읽어 구성.

### 까다로웠던 포인트

- **collector 인스턴스 공유**가 핵심: 위젯 활동과 앱 리스너가 따로 collector를 만들면 버퍼가 갈려 flush가 어긋난다. 그래서 getWidgetApiUseCase 생성보다 **먼저**
  collector를 만들어 양쪽에 주입 (생성 순서 의존).
- **webpage page_visit 디듀프**: `page-title-updated`/`did-navigate`/`did-navigate-in-page`가 한 페이지에 여러 번 발화 → URL이 바뀔 때만 1건
  기록.
- **프라이버시 문구 갱신**: "콘텐츠 미저장"이 더 이상 전부 참이 아니므로 설정 설명·export manifest/README를 "키 입력·노트 본문은 비수집, 단 활동 (검색·페이지·파일·할일)은 동의 시
  기록"으로 정정.

### 수정 파일

- **신규 (renderer)**: `base/telemetryTimeline.ts`, `application/useCases/telemetry/logTelemetryActivity.ts`
- **수정 (공통)**: `common/base/telemetry.ts`(활동 타입·필드·헬퍼)
- **수정 (renderer)**: `base/widgetApi.ts`, `application/useCases/widget/getWidgetApi.ts`,
  `ui/components/widget/widgetViewModel.ts`, `application/telemetry/{telemetryCollector,startTelemetry}.ts`,
  `ui/components/analytics/{analytics.tsx,analyticsViewModel.ts,analytics.module.scss}`, `base/telemetryExport.ts`,
  `ui/components/applicationSettings/applicationSettings.tsx`, `init.ts`, 위젯 5종 (`web-query`/`to-do-list`/
  `file-explorer`/`file-opener`/`webpage`)
- **테스트**: `telemetryTimeline.spec.ts`, `telemetryCollector.spec.ts`(활동 케이스 추가), widgetApi/getWidgetApi/widget 스펙 시그니처
  갱신

---

## 64. OS 전역 활동 모니터링 — 앱·창 사용 시간 + 유휴/잠금 *(2026-06-17)*

63번이 "Freeter 안에서 뭘 했나"라면, 이건 **Freeter가 켜진 동안 컴퓨터에서 뭘 했나**. 동의 (63·62와 동일한 단일 토글) 시에만, 100% 로컬. 키 입력 "내용"·노트 본문은 여전히
비수집 — 키로거가 아니라 *어떤 앱/창에 얼마나*를 잡는다.

### 사용자 관점

- **포그라운드 앱·창 추적**: 지금 어떤 프로그램 (VS Code·Chrome 등)·어떤 창 제목에 있는지 5초 주기로 감지해, 앱이 바뀔 때 직전 구간을 `os_window`(앱·창·체류시간)로 기록 →
  Analytics에 **앱별 사용 시간 Top N**.
- **시스템 유휴/잠금/절전**: `powerMonitor`로 자리 비움·복귀를 잡아 (기본 3분 유휴 시 구간 종료) 시간 과대계상 방지. lock/unlock/suspend/resume는
  `system_event`로 타임라인에 표시.
- Analytics 타임라인에 앱 전환·시스템 이벤트가 함께 흐르고, export 번들에도 포함 (`os_window`/`system_event`, `daily.perAppMs`).
- 동의 OFF면 모니터가 시작되지 않고 **PowerShell 프로세스 자체가 안 뜬다**(부팅 스모크로 확인).

### 아키텍처

- **네이티브 의존성 0**: main에서 장수 PowerShell 1개 (user32 P/Invoke 루프)가 포그라운드 {앱,제목}을 JSON 한 줄씩 stdout으로. 패키징 안전.
- **collector 재사용**: main이 감지→IPC (`os-activity-event`)→renderer의 `collector.recordActivity`로 흘려보내, 기존 동의
  게이트·버퍼·flush·export를 그대로 탄다. main은 데이터를 *기록*하지 않고 신호만 보냄 (기록은 renderer가 동의 확인 후).
- **start/stop은 renderer가 주도**: 동의 변경을 `appStore.subscribe`로 감지해 `set-os-monitoring` IPC로 main 모니터를 켜고 끔.
  `osActivityMonitor`는 주입형 (reader/powerMonitor/now/emit)이라 단위 테스트 가능.
- `DailyRollup.perAppMs` 추가, summary `topApps`, 타임라인에 `os_window`/`system_event` 포함.

### 까다로웠던 포인트

- **PowerShell 자식 프로세스 누수 방지**(Windows는 부모 사망 시그널이 없음): ① `app.will-quit`에서 stop, ② `process.on('exit')` 최후 킬, ③ PS 루프에
  **부모 PID 워치독**(부모가 사라지면 self-exit) — 크래시/강제종료에도 고아가 안 남게 3중.
- **idle 종료 클램프**: 유휴 시작 추정 시각이 구간 시작보다 앞서면 음수 duration이 안 나오게 클램프 (테스트로 고정).
- **flush 내구성**: 디스크 쓰기 실패 시 배치를 잃지 않도록 `pending`에 되돌림 (언핸들드 리젝션 제거).
- **포커스 종속 금지**: "Freeter가 백그라운드일 때 다른 앱 추적"이 핵심이라, Freeter blur 시 모니터를 멈추면 안 됨 (검토 중 나온 잘못된 최적화 제안을 기각).
- 검증: 4개 lens (정확성·성능·안정성·프라이버시) 병렬 리뷰로 발견한 실제 결함 (Analytics 이중 읽기, flush 내구성, PS 고아, emit broadcast 예외, 언마운트 setState)을
  수정. 프라이버시 리뷰는 위반 0 (동의 게이트 전 경로 차단, 키 내용·노트 미수집, 네트워크 없음, PS 정적 스크립트).

### 수정 파일

- **신규 (main)**: `infra/osActivity/foregroundWindow.ts`, `application/osActivity/osActivityMonitor.ts`,
  `application/useCases/osActivity/setOsMonitoring.ts`, `controllers/osActivity.ts`
- **신규 (renderer)**: `infra/osActivity/osMonitoring.ts`
- **수정 (공통)**: `common/base/telemetry.ts`(os_window/system_event 타입·라벨, perAppMs), `common/ipc/channels.ts`
- **수정 (main)**: `index.ts`(powerMonitor·모니터 배선·will-quit·exit 정리)
- **수정 (renderer)**:
  `application/telemetry/{telemetryCollector(durationMs·flush 내구성),startTelemetry(OS 이벤트 수신·동의 토글)}.ts`,
  `base/{telemetryRollup,telemetrySummary,telemetryExport}.ts`,
  `ui/components/analytics/{analytics.tsx,analyticsViewModel.ts(단일 읽기·언마운트 가드)}`,
  `ui/components/applicationSettings/applicationSettings.tsx`, `application/useCases/telemetry/readTelemetryEvents.ts`
  (날짜 키 검증)
- **테스트**: `tests/main/application/osActivity/*`, `tests/main/application/useCases/osActivity/*`,
  rollup/summary/viewModel 갱신

---

## 65. Analytics 기록 즉시 반영 + 실시간 활성 시간 *(2026-06-18)*

64번까지 넣고 보니 "기록이 안 쌓이는" 것처럼 보이는 문제가 있었다. 원인과 수정:

- **원인**: Analytics 화면은 디스크에 저장된 이벤트만 읽는데, 방금 한 활동은 아직 메모리 버퍼에 있었다. 버퍼→디스크 flush는 15초 주기·창 blur·앱 종료 때만 일어나는데,
  Analytics는 앱 내부 모달이라 열어도 blur가 안 나 flush가 안 됐다 → 방금 한 활동이 화면에 안 보임.
- **수정 1 (즉시 반영)**: Analytics를 열거나 Reload할 때 **읽기 직전에 flush**하도록 함 (`flushTelemetryUseCase`). 버퍼에 있던 이벤트가 바로 보인다.
- **수정 2 (실시간 활성 시간)**: 읽기 직전에 현재 진행 중인 활성 구간을 "경계 마감"(`collector.markActiveBoundary`)해, 아직 안 닫힌 활성 시간도 *지금까지의 분량*만큼 반영.
  15초 타이머 flush는 순수 저장만 유지 (이벤트 폭증 방지) — 경계 마감은 화면을 열 때만.

### 까다로웠던 포인트

- 경계 마감은 `[구간시작, now]`를 방출하고 시작점을 now로 리셋해 **중복·누락 없이** 이어붙임. 유휴 상태면 마지막 활동 시각까지만 방출 (과대계상 방지).
- 동의 토글은 OK/저장을 눌러야 적용됨 (Cancel이면 미적용) — 저장 로직 자체는 정상.

### 수정 파일

- **신규**: `application/useCases/telemetry/flushTelemetry.ts`
- **수정**: `application/telemetry/telemetryCollector.ts`(markActiveBoundary),
  `ui/components/analytics/analyticsViewModel.ts`(읽기 전 flush), `init.ts`
- **테스트**: collector/flush/viewModel 스펙 갱신

---

## 66. Web Query 최근 검색어 지우기 *(2026-06-22)*

Web Query 위젯은 제출한 검색어를 위젯별로 최대 15개까지 기억해 입력창 드롭다운 (`datalist`)으로 다시 제안한다. 그런데 네이티브 `datalist`는 항목을 지우는 방법이 없어, 한번 쌓인 최근
검색어를 사용자가 비울 길이 아예 없었다.

- **동작**: 위젯 **컨텍스트 메뉴**에 *Clear recent searches* 항목을 추가. 누르면 그 위젯의 최근 검색어 기록을 한 번에 비운다 (드롭다운 즉시 갱신 + 디스크 반영). 기록이 없을 땐
  항목이 보이지 않는다.
- **범위**: 위젯 인스턴스 단위. 개별 항목 삭제나 전역 토글은 범위에서 제외 (최소 구현).

### 까다로웠던 포인트

- 컨텍스트 메뉴 팩토리는 React 밖에서 실행되므로, 비우기 동작은 `historyRef`/`setHistory`/`dataStorage`를 함께 건드리는 콜백으로 넘겨 상태와 디스크·드롭다운이 한 번에
  동기화되게 함.
- "기록 있을 때만 표시"는 팩토리가 **메뉴를 열 때** `historyRef.current`를 읽도록 해, 검색어가 바뀔 때마다 팩토리를 재등록하지 않아도 정확하게 반영.

### 수정 파일

- **신규**: `widgets/web-query/contextMenu.ts`
- **수정**: `widgets/web-query/widget.tsx`(clearHistory + setContextMenuFactory 배선)
- **테스트**: `tests/renderer/widgets/web-query/widget.spec.ts`(비우기/미표시 케이스)

---

## 67. Webpage 위젯 탭 지원 *(2026-07-16)*

Webpage 위젯 하나에 여러 URL을 등록해 브라우저처럼 탭으로 전환할 수 있다. 별도 위젯을 만들지 않고 기존 Webpage 위젯을 확장했으므로, 기존 위젯은 설정 그대로 동작한다.

- **동작**: 설정에 **Tabs** 항목을 추가 — commander/link-opener처럼 행 단위 편집 UI (행마다 URL 입력 + 이름 입력 + 삭제 버튼, "Add a tab" 버튼). URL이 총
  2개 이상이면 **위젯 헤더 (타이틀바)가 탭 바로 바뀌고**(액션바는 그대로 오른쪽), 기존 URL 필드가 첫 탭이 된다 (URL 필드 옆에도 탭 이름 입력이 있음). 탭 라벨은 사용자 지정 이름 → 페이지
  타이틀 → 호스트명 순, 위젯 헤더의 동적 타이틀은 활성 탭을 따라간다. URL이 1개 이하면 지금과 완전히 동일 (탭 바 없음, 이름 없는 헤더).
- **상태 유지**: 비활성 탭의 `<webview>`를 언마운트하지 않고 `visibility: hidden` + `inert`로만 숨겨 (업스트림이 비활성 워크플로를 숨기는 것과 동일한 계약), 탭을 오가도
  스크롤·입력·로그인 상태가 유지된다. 세션 파티션은 위젯 단위 그대로 (같은 위젯의 탭끼리 세션 공유).
- **의도된 차이 (별개 위젯 2개 대비)**: ① 탭들은 세션을 공유한다 — Widget 세션 범위도 위젯 단위라 탭 간 격리는 없음 (실제 브라우저 탭과 같은 의미론). ② 액션바·컨텍스트 메뉴·헤더 타이틀·
  `exposeApi`(web-query의 Webpages 모드 타깃 포함)는 **활성 탭 기준** — 위젯당 하나뿐인 표면이므로. ③ Inject CSS/JS·User Agent·Auto-Reload 등 설정은
  모든 탭에 공통 적용 (위젯 설정이므로). 그 외 (자동 새로고침 카운트다운, 페이지 내 찾기, 로드 실패 오버레이, 단축키 라우팅, 활동 기록)는 탭별로 독립 동작해 별개 위젯과 동등하다.

### 까다로웠던 포인트

- `Webview` 내부가 `updateActionBar`/`setContextMenuFactory`/`exposeApi`/`setDynamicTitle`을 위젯 단위로 등록하므로, 탭 여러 개가 동시에 마운트되면
  서로 덮어쓴다. 활성 탭에만 실제 `widgetApi`를 주고 비활성 탭에는 no-op으로 게이팅한 API를 주입해 해결 — 활성 전환 시 함수 identity가 바뀌면서 기존 effect들이 자연스럽게
  재등록된다.
- 동적 타이틀만은 게이팅으로 부족했다. 탭 전환 시 비활성화되는 탭의 effect cleanup (`setDynamicTitle(null)`)이 새 활성 탭의 발행 **뒤에** 실행되는 순서가 존재해 타이틀이
  지워질 수 있다. 그래서 멀티탭 모드에선 모든 탭의 `setDynamicTitle`을 no-op으로 만들고, 각 탭이 `onTitleInfo` 콜백으로 타이틀을 보고하면 부모 (`WidgetComp`)가 활성
  탭의 타이틀을 단독으로 발행한다.
- `display: none`은 Electron `<webview>`를 언로드시키는 것으로 알려진 함정이라, `visibility: hidden` + absolute 겹치기로 숨김.
- (후속) 탭 바를 위젯 본문 상단에서 **헤더로 이동**: 탭 바는 위젯 셸 (`ui/components/widget`)이 그리므로, 위젯 → 셸로 탭을 전달할 채널이 필요했다. 액션바가 이미 쓰는
  `widgetApi.updateActionBar` 핸들러 패턴을 그대로 따라 `widgetApi.setHeaderTabs({tabs, active, onSelect} | null)`를 추가 — viewModel의
  로컬 state로 흘러가 헤더가 이름 대신 탭을 렌더한다. 편집 모드에선 헤더가 드래그 핸들이므로 탭 대신 이름을 유지.
- (후속) **같은 URL을 여러 탭에 등록하면 한 탭에서 페이지를 이동할 때 나머지 탭도 같이 이동하는 버그**. 탭들이 세션 파티션을 공유하다 보니 동일 origin 게스트끼리
  SharedWorker/BroadcastChannel을 공유하고, Notion처럼 이를 써서 탭 간 상태를 동기화하는 앱이 문자 그대로 함께 움직였다. 우리 렌더러 코드와 main의 단축키 라우팅은 전부
  `webContentsId` 단위라 용의선상에서 제외됐고, 남는 레버는 파티션뿐. **중복 URL 탭에만** 파티션 접미사 (`:dup1`, `:dup2`…)를 붙여 세션을 분리했다 — 첫 등장 탭의 파티션
  문자열은 한 글자도 바뀌지 않으므로 중복이 없는 기존 설정은 완전 무영향이고, 대가는 중복 탭이 별도 세션이라 로그인을 따로 해야 한다는 점 (의도된 트레이드오프: 같은 URL을 두 번 등록했다는 건 따로
  보겠다는 뜻). 함께 `tabInfos` 키를 URL에서 탭 키로 바꿔, 중복 탭이 서로의 타이틀·파비콘·음소거 아이콘을 덮어쓰던 문제도 해결.
- (후속) 탭 이름의 `URL | 이름` 파이프 문법을 폐기하고 구조화 설정으로 교체: `tabs`를 `{url, name}[]`로, URL 필드 이름은 `urlName` 설정으로 분리. 파이프 파싱은 URL에
  리터럴 `|`가 있으면 잘라먹는 문제가 있었다 — 이제 파싱은 `createSettingsState`의 1회성 레거시 마이그레이션에만 남고 (파이프 형식 저장분 변환), `urlName`이 저장된 이후에는
  재파싱하지 않는다. 함께 탭 타이틀 캐시를 인덱스 키에서 URL 키로 바꿔, 중간 탭 삭제 시 남은 탭이 삭제된 탭의 타이틀을 물려받던 버그도 수정.

### 수정 파일

- **수정**: `widgets/webpage/settings.tsx`(tabs 설정 + 행 단위 편집 UI), `widgets/webpage/widget.tsx`(다중 Webview·API 게이팅·헤더 탭
  발행), `widgets/webpage/widget.module.scss`, `base/widgetApi.ts`·`application/useCases/widget/getWidgetApi.ts`·
  `ui/components/widget/*`(setHeaderTabs 채널 + 헤더 탭 렌더)
- **테스트**: `tests/renderer/widgets/webpage/widget.spec.ts`(탭 발행·전환·클램프·커스텀 이름·타이틀 유지 등 8케이스), `settings.spec.ts`(탭 행 편집
  4케이스), `fixtures.ts`, `setupSut.tsx`·`base/widgetApi.spec.ts`·`getWidgetApi.spec.ts`(시그니처 반영),
  `ui/components/widget/widget.spec.tsx`(헤더 탭 렌더·클릭·편집 모드 폴백 2케이스)

---

## 68. 설정 화면 폼 컨트롤 전체 폭 사용 *(2026-07-17)*

설정 화면 (위젯·워크플로우·앱 설정, 프로젝트/앱 매니저)의 우측 폼 패널에서 input/select/textarea가 `240px` 고정폭이라, 패널은 넓은데 폼만 좁게 몰려 있고 오른쪽이 빈 공간으로 남았다.
공통 스타일 (`settingsScreen.module.scss`)의 고정폭을 `width: 100%`로 바꿔 폼 컨트롤이 패널 폭을 전부 쓰도록 했다. 다섯 화면 모두 이 공통 클래스를 쓰므로 한 줄 수정으로 일괄
적용된다.

### 수정 파일

- **수정**: `ui/components/basic/settingsScreen/settingsScreen.module.scss`

---

## 69. Webpage 탭 사용성 개선 — 활성 탭 기억·파비콘·로딩 표시 *(2026-07-17)*

67번 (Webpage 탭 지원)의 후속 개선 3종. 모두 멀티탭 모드에서만 동작하며 단일 URL 위젯은 영향 없음.

- **활성 탭 기억**: 마지막으로 선택한 탭 인덱스를 위젯별 dataStorage (`activeTab` 키)에 저장하고, 마운트 시 복원. 앱을 재시작해도 보던 탭이 유지된다. 복원은 비동기라 사용자가 그 사이
  탭을 클릭하면 사용자 선택이 이긴다 (복원값 무시). 탭 개수가 줄어든 경우는 기존 클램프 로직이 처리.
- **탭 파비콘**: 각 탭의 `<webview>`가 보고하는 `page-favicon-updated` 이벤트로 파비콘 URL을 받아 탭 라벨 왼쪽에 14px 아이콘으로 표시. 탭이 여러 개일 때 텍스트보다 빨리
  식별된다.
- **탭 로딩 표시**: 탭의 페이지가 로딩 중이면 파비콘 자리에 회전 스피너를 표시 (브라우저 탭 관례). `did-start-loading`/`did-stop-loading` 이벤트 기반.
- **(후속) 오디오 탭 표시**: 소리를 내는 탭의 라벨 오른쪽에 스피커 아이콘 (🔊), 음소거된 탭엔 음소거 아이콘을 표시 (음소거가 재생보다 우선). webview의
  `media-started-playing`/`media-paused` 이벤트를 `onTabInfo` 채널에 실어 보고하고, `WidgetHeaderTabs` 탭 항목의 `audioIcon`(SVG 문자열) 필드로
  발행 — 셸이 `SvgIcon`으로 렌더한다.
- **(후속) 탭 바 오버플로 수정**: 탭이 위젯 폭을 넘으면 스크롤바가 숨겨져 있어 (26px 헤더) 밀려난 탭에 마우스로 도달할 방법이 없었다. 탭 바 위에서 세로 휠을 가로 스크롤로 변환하고, 활성 탭이
  바뀌면 `scrollIntoView`로 보이게 했다. 함께 Inject JS의 `executeJavaScript` 호출에 `.catch`를 붙여 사용자 JS 문법 오류가 unhandled rejection으로
  새지 않게 수정.

아키텍처: 기존 탭별 `onTitleInfo` 콜백을 `onTabInfo`(부분 patch 방식) 하나로 통합해 타이틀·파비콘·로딩을 같은 채널로 부모 (`WidgetComp`)에 보고하고, 부모는 URL 키 레코드
(`tabInfos`)에 병합해 `setHeaderTabs`로 발행한다. `WidgetHeaderTabs` 탭 항목에 `icon`/`loading` 필드를 추가하고 셸 (`ui/components/widget`)이
렌더. webpage 위젯의 `requiresApi`에 `dataStorage` 추가.

### 수정 파일

- **수정**: `widgets/webpage/widget.tsx`, `widgets/webpage/index.ts`(requiresApi), `base/widgetApi.ts`(WidgetHeaderTabs
  icon/loading), `ui/components/widget/widget.tsx`·`widget.module.scss`
- **테스트**: `tests/renderer/widgets/webpage/widget.spec.ts`(저장·복원·경합·파비콘·로딩 4케이스),
  `tests/renderer/ui/components/widget/widget.spec.tsx`(파비콘/스피너 렌더 1케이스)

---

## 70. Webpage 커스텀 액션 버튼 (북마크릿) *(2026-07-17)*

Webpage 위젯 설정에 **Custom Actions** 항목을 추가 — 행마다 이름 + JavaScript 코드 (+삭제 버튼, "Add an action" 버튼). 등록하면 위젯 액션바에 버튼이 생기고,
클릭할 때마다 현재 페이지에서 그 JS를 실행한다 (브라우저 북마크릿과 같은 개념). "모두 읽음 처리", 특정 요소 클릭, 뷰 토글 같은 반복 작업을 버튼 하나로 줄이는 용도.

- JS가 비어 있는 행은 버튼을 만들지 않고, 이름이 비면 `Custom action N`으로 표시. 실행 오류는 무시 (`.catch`).
- 멀티탭 모드에선 액션바가 활성 탭 소유이므로 커스텀 액션도 활성 탭에서 실행된다.
- 설정 편집 UI·디바운스 계약은 탭 행 편집과 동일 패턴. 아이콘은 commander의 exec-command.svg를 복사 (`run-script.svg`).

### 수정 파일

- **수정**: `widgets/webpage/settings.tsx`, `widgets/webpage/actionBar.ts`, `widgets/webpage/widget.tsx`,
  `widgets/webpage/icons/`(run-script.svg 추가)
- **테스트**: `tests/renderer/widgets/webpage/actionBar.spec.ts`, `settings.spec.ts`, `fixtures.ts`

---

## 71. HTTP Basic Auth 지원 *(2026-07-17)*

Basic/Digest 인증 (프록시 인증 포함)으로 보호된 페이지를 Webpage 위젯에서 열 수 있게 했다. 지금까지는 main 프로세스에 `app.on('login')` 핸들러가 없어 Electron이 인증
요청을 그대로 취소 — 사내 툴, 스테이징 서버, 공유기/NAS 관리 페이지 등이 자격증명 입력 기회도 없이 빈 401로 끝났다.

- **동작**: 인증 챌린지가 오면 부모 창에 모달로 작은 로그인 창 (호스트:포트, realm 표시 + 아이디/비밀번호 입력)을 띄우고, 입력하면 인증을 계속, 취소/창 닫기/Esc면 원래대로 실패시킨다.
- **아키텍처**: `src/main/infra/httpAuth/httpAuth.ts` 단일 모듈, `index.ts`에서 `registerHttpAuthHandler()` 한 줄로 등록
  (downloadManager 선례를 따름). 프롬프트 창은 preload 번들 없이 data URL로 로드하고, 결과는 webpage 위젯의 줌/찾기와 같은 마커 prefix `console.message`
  시그널링으로 회수. 서버가 보내는 host/realm은 HTML 이스케이프 처리. 판단 로직 (`createLoginHandler`)은 프롬프트 주입식으로 분리해 단위 테스트.

### 수정 파일

- **신규**: `src/main/infra/httpAuth/httpAuth.ts`
- **수정**: `src/main/index.ts`
- **테스트**: `tests/main/infra/httpAuth/httpAuth.spec.ts`

---

## 72. 위젯 소소 개선 3종 — Timer 알림·Link Opener 기록·Note 단어 수 *(2026-07-17)*

위젯 전반 스캔에서 나온 소규모 버그·불일치 묶음.

- **Timer 데스크톱 알림**: 위젯 설명 ("notifies you when time is up")과 달리 실제론 사운드만 있었고, `createSettingsState`에는 인터페이스에도 없는 죽은
  `endDesktop` 필드가 남아 있었다 (미완성 흔적). 필드를 정식으로 살려 설정에 "Desktop Notification" 체크박스 (기본 켬)를 추가하고, 타이머 종료 시 OS 알림
  (`new Notification`)을 띄운다.
- **Link Opener 활동 기록**: file-opener (`file_open`)·web-query (`web_search`)·webpage (`page_visit`)는 활동 타임라인에 기록하는데
  link-opener만 누락. 링크를 열 때 URL별로 `page_visit`(text=호스트, detail=URL)을 기록해 일관성 확보.
- **Note 단어 수 CJK 보정**: 단어 수가 공백 분리 기반이라 한자·가나 텍스트는 통째로 1단어로 집계됐다. 한자·가나는 글자당 1단어로 세고 (워드프로세서 관례) 나머지는 기존 공백 기준 유지 —
  한국어는 띄어쓰기를 쓰므로 기존과 동일하게 집계된다.

### 수정 파일

- **수정**: `widgets/timer/settings.tsx`·`widget.tsx`, `widgets/link-opener/widget.tsx`, `widgets/note/widget.tsx`
- **테스트**: `tests/renderer/widgets/timer/widget.spec.ts`·`settings.spec.ts`·`fixtures.ts`, `link-opener/widget.spec.ts`,
  `note/widget.spec.ts`

---

## 73. 타이머 계열 실행 상태 영속화 *(2026-07-17)*

Timer·Stopwatch·Pomodoro의 실행 상태가 React state뿐이라 위젯 재마운트 (프로젝트 전환 등)나 앱 재시작 시 돌아가던 타이머가 리셋되던 것을, 위젯별 dataStorage (`state`
키)에 저장해 복원하도록 했다.

- **Timer**: 실행 중이면 종료 시각 (절대 타임스탬프)을 저장 — 복원 시 앱이 꺼져 있던 시간만큼 차감된 잔여 시간으로 이어서 돌아간다. 일시정지는 잔여 ms로 복원. 앱이 꺼진 사이 만료된 타이머는
  소급 사운드/알림 없이 대기 상태로 복원.
- **Stopwatch**: 누적 시간 + 현재 구간 시작 타임스탬프를 저장 — 실행 중이었다면 꺼져 있던 시간도 계속 흐른 것으로 집계 (실제 스톱워치 의미론).
- **Pomodoro**: 페이즈·종료 시각·일시정지 잔여·완료 세션 수를 저장. 꺼진 사이 페이즈가 끝났으면 놓친 페이즈 전환을 재생하지 않고 세션 수만 유지한 채 대기 상태로 복원 (ponytail 주석으로
  한계 명시).
- 공통: 복원은 마운트 시 1회 비동기이며, 그 전에 사용자가 버튼을 누르면 사용자 조작이 우선한다 (webpage 활성 탭 복원과 같은 패턴). 세 위젯의 `requiresApi`에 `dataStorage`
  추가.

### 수정 파일

- **수정**: `widgets/timer/widget.tsx`·`index.ts`, `widgets/stopwatch/widget.tsx`·`index.ts`,
  `widgets/pomodoro/widget.tsx`·`index.ts`
- **테스트**: `tests/renderer/widgets/timer/widget.spec.ts`(복원 3케이스+저장 1), `stopwatch/widget.spec.tsx`(복원 2),
  `pomodoro/widget.spec.tsx`(복원 2+저장 1)

---

## 74. 위젯 팔레트 검색 + 접근성 *(2026-07-17)*

편집 모드의 Add Widget 팔레트에 **검색 인풋**을 추가 — 위젯 이름으로 즉시 필터링되고, 결과가 없으면 "No widgets found" 안내가 뜬다. 팔레트 드롭다운은 CSS hover 기반이라 검색
중 마우스가 벗어나면 닫히는 문제가 있는데, `:focus-within` 규칙을 추가해 입력 중에는 열려 있게 했다. 같은 규칙 덕에 Add/Paste 탭이 키보드 포커스로도 열린다 (트리거 span에
`role="button"`·`aria-haspopup` 부여).

### 수정 파일

- **수정**: `ui/components/palette/palette.tsx`·`palette.module.scss`
- **테스트**: `tests/renderer/ui/components/palette.spec.tsx`(검색 필터 1케이스)

---

## 75. 리스트형 위젯 설정 순서 변경 통일 *(2026-07-17)*

web-query·d-day·clock에는 있는 항목 순서 변경이 commander (커맨드라인)·link-opener (URL)·file-opener (파일/폴더 경로)·file-explorer (루트 폴더)에는
없어서, 순서를 바꾸려면 내용을 손으로 맞바꿔 타이핑해야 했다. 네 위젯의 각 행에 ↑/↓ (Move Up/Down) 액션 버튼을 추가 — 첫/마지막 행에서는 비활성화. 위 화살표 아이콘이 없어 기존
`arr-down-14.svg`를 뒤집은 `arr-up-14.svg`를 추가하고 둘 다 `appModules`로 노출했다.

### 수정 파일

- **신규**: `ui/assets/images/appIcons/arr-up-14.svg`
- **수정**: `widgets/commander/settings.tsx`, `widgets/link-opener/settings.tsx`, `widgets/file-opener/settings.tsx`,
  `widgets/file-explorer/settings.tsx`, `ui/assets/images/appIcons/index.ts`, `widgets/appModules.ts`
- **테스트**: 각 위젯 `settings.spec.ts`에 이동 케이스 4건

---

## 76. 앱/프로젝트 매니저 목록 검색 + 빈 상태 안내 *(2026-07-17)*

App Manager와 Project Manager의 좌측 목록에 **이름 검색 인풋**을 추가 (항목이 2개 이상일 때만 표시). 일치 항목이 없으면 "No apps/projects found", 목록 자체가 비어
있으면 "No apps/projects yet — use Add … below to create one" 안내를 보여준다. 필터는 컴포넌트 로컬 상태의 표시용 필터라 저장 데이터에는 영향이 없다. 한계: 필터가 걸린
상태의 드래그 재정렬은 보이는 항목 기준으로만 동작 (코드 주석에 명시).

### 수정 파일

- **수정**: `ui/components/appManager/appManagerList/appManagerList.tsx`·`.module.scss`,
  `ui/components/projectManager/projectManagerList/projectManagerList.tsx`·`.module.scss`
- **테스트**: `tests/renderer/ui/components/appManager.spec.tsx`·`projectManager.spec.tsx`(빈 상태·검색 각 2케이스)

---

## 77. 위젯 기능 3종 — Pomodoro 긴 휴식·Stopwatch 랩·Calculator 복사 *(2026-07-18)*

- **Pomodoro 긴 휴식**: 설정에 **Long Break** 항목 추가 — "Every N work sessions"(2~6, 기본 4, 끄기 가능)마다 짧은 휴식 대신 긴 휴식 (기본 15분)으로 전환.
  긴 휴식 여부는 별도 상태가 아니라 완료 세션 수 (`doneWork`)에서 파생되므로 일시정지·복원을 거쳐도 어긋나지 않는다. 진행 화면·헤더 타이틀에 "Long Break"로 표기.
- **Stopwatch 랩**: 실행 중 **Lap** 버튼으로 랩 기록. 목록은 최신이 위이고 각 행에 랩 구간 시간과 그 시점의 총 시간을 함께 표시. Reset이 랩도 지우며, 랩 목록은 실행 상태와 함께
  dataStorage에 저장돼 재시작 후에도 유지된다 (73번의 영속화에 편승).
- **Calculator 복사**: 디스플레이 클릭 또는 Ctrl/Cmd+C로 표시된 값을 클립보드에 복사 (0.8초간 "Copied" 표시). 기존에 `c` 키가 Clear라서 Ctrl 조합을 먼저 검사한다.
  `requiresApi`에 `clipboard` 추가.

### 수정 파일

- **수정**: `widgets/pomodoro/settings.tsx`·`widget.tsx`, `widgets/stopwatch/widget.tsx`·`widget.module.scss`,
  `widgets/calculator/widget.tsx`·`index.ts`
- **테스트**: `tests/renderer/widgets/pomodoro/widget.spec.tsx`·`fixtures.ts`, `stopwatch/widget.spec.tsx`,
  `calculator/widget.spec.tsx`

---

## 78. Analytics 기간 필터 *(2026-07-18)*

Analytics 화면 상단에 **기간 선택**(전체/최근 30일/최근 7일, 기본 전체)을 추가. 요약 카드·타임라인·일별/워크플로별/앱별/시간대별 통계가 모두 선택한 기간 기준으로 다시 계산된다. 필터는 표시
단계가 아니라 **읽기 단계**에서 적용 — `readTelemetryEventsUseCase`가 이미 갖고 있던 `fromDate` 파라미터를 활용해 기간 밖의 일자 파일은 아예 읽지 않으므로, 기록이 수개월
쌓여도 좁은 기간 조회가 가볍다. 기간을 빠르게 전환할 때 이전 조회가 늦게 도착해 새 결과를 덮어쓰지 않도록 로드 시퀀스 토큰을 추가. 함께 타임라인 제목의 "오늘 무엇을 했나"를 "무엇을 했나"로 수정 (실제로는
전체 일자를 보여주고 있었음).

### 수정 파일

- **수정**: `ui/components/analytics/analyticsViewModel.ts`·`analytics.tsx`·`analytics.module.scss`
- **테스트**: `tests/renderer/ui/components/analytics/analyticsViewModel.spec.ts`(기간 변경 재조회 1케이스), `analytics.spec.tsx`(뷰모델
  시그니처 반영)

---

## 79. Spreadsheet 위젯 *(2026-08-25)*

표 형태로 숫자와 메모를 다루는 새 위젯. 셀에 값을 입력하고 `=`로 시작하는 수식을 쓰면 계산 결과가 보인다. 셀에 커서를 두면 원본 수식이, 벗어나면 계산값이 표시되는 일반적인 스프레드시트 동작.
엑셀·구글시트와 Ctrl+C/V가 그대로 통하고, 클립보드에는 계산값이 아니라 **원본 텍스트**가 실려서 수식이 왕복해도 살아남는다. 열 개수는 설정에서 1 ~26 (A~Z), 행은 그리드 하단 버튼으로 필요한
만큼 추가한다. 데이터는 note 위젯과 같은 방식으로 입력이 멈춘 뒤 0.8초에 `dataStorage`에 JSON으로 저장된다.

### 지원 수식

사칙연산·괄호·거듭제곱 (`^`, 우결합), 셀 참조 (`A1`)와 범위 (`A1:C10`), 비교 (`= <> < > <= >=`), 문자 결합 (`&`), 함수 `SUM` `AVERAGE`(=`AVG`)
`MIN` `MAX` `COUNT` `ABS` `ROUND` `IF`. 범위를 그대로 넘길 수 있는 건 집계 함수뿐이다. 오류는 셀에 `#VALUE` `#DIV/0` `#NAME` `#REF` `#CIRC`
`#ERROR`로 표시되고, 그 셀을 참조하는 셀에도 같은 코드가 전파된다.

### 아키텍처

- 그리드는 `react-datasheet-grid`(MIT, 4.x). 가상화·키보드 이동·엑셀 복붙·컨텍스트 메뉴를 여기서 받는다. 셀 컴포넌트만 직접 만들어 `focus` 여부로 원본/계산값을 갈아 끼운다.
- 수식 엔진 `formula.ts`는 자체 구현 (토크나이저 + 재귀하강 파서, AST 없이 파싱하며 바로 평가). 수식 라이브러리는 함수 수백 개와 수 MB를 끌고 오는데 실제로 쓰는 건 대여섯 개라 넣지
  않았다.
- 참조는 lazy 평가 + 캐시라 한 번의 `evaluateGrid` 호출에서 각 셀이 최대 한 번만 계산된다. 평가 중인 셀 집합 (`visiting`)으로 순환참조를 감지해 스택 오버플로 대신 `#CIRC`를
  낸다.

### 까다로웠던 포인트

- **타입 좁히기 함정**: `isErrorValue(v): v is string`을 `string`으로 이미 좁혀진 값에 쓰면 else 분기가 `never`가 되어 `.trim()`이 컴파일 에러. 술어를 떼고
  `boolean`으로 되돌렸다.
- **CSS를 .tsx에서 못 가져옴**: `tests/renderer/tsconfig.json`의 `paths`에 `"*": ["../../*"]`가 있어 모든 bare specifier가 저장소 루트로
  매핑된다. 그래서 `react-datasheet-grid/dist/style.css`는 실제 파일이 존재하는데 타입이 없다는 이유로 TS2307/TS2882가 난다. 스타일시트를
  `widget.module.scss` 안 `:global { @import ... }`로 옮겨 해결했다 (덤으로 `.dsg-*`가 위젯 안으로 스코프된다).
- **렌더 중 ref 변경**: 계산 결과를 ref에 담아 컬럼 정의를 고정하려 했으나 `react-hooks/set-state-in-effect` 계열 룰에 걸린다. 계산 결과를 그냥 `columnData`에
  넣고 컬럼 배열을 매 평가마다 재생성하도록 바꿨다 — 열 개수만큼의 작은 객체라 비용이 없다.
- **열을 줄이면 데이터가 사라질 뻔했다**: `normalize`가 행을 `cols` 길이로 잘라내는데, 그 잘린 배열이 그대로 그리드의 `value`이자 `onChange`로 돌아와 디스크에 저장된다. 열을
  6→3으로 줄이고 아무 글자나 치는 순간 D~F열이 영구 삭제되는 구조였다. 지금은 자르지 않고 `Math.max(cols, row.length)`로 늘리기만 한다 — 컬럼 정의는 `cols`개뿐이라 화면에는 안
  나오지만 값은 살아 있고, 숨은 열을 가리키는 수식도 계속 동작한다.
- **rdg 셀 컴포넌트 계약 2가지를 빠뜨렸다**: 라이브러리 기본 셀 (`textColumn`)과 대조해보고 찾았다. ① 셀 `<input>`에 `tabIndex={-1}`이 없으면 그리드가 직접 처리하는
  Tab 이동 대신 브라우저가 인풋 사이를 탭한다. ② `deleteValue`를 정의하지 않으면 rdg 기본값이 항등 함수라 Delete/Backspace가 **아무 일도 하지 않는다**.
- **단항 마이너스와 `^`의 결합 순서**: 수학 관례는 `-2^2 = -4`지만 Excel·구글시트는 `4`다 (부호가 거듭제곱보다 강하게 묶인다). 비교 대상이 엑셀이므로 엑셀 쪽에 맞췄다 — 부호 처리를
  `power()` 위가 아니라 아래 (`signed()`)로 내렸다.
- **캐시 키 패킹 오버플로**: 셀 참조 정규식이 알파벳 3글자 (최대 18278열)를 허용하는데 `evaluateGrid`의 캐시 키가 `row * 16384 + col`이었다. 오른쪽 끝 열이 다음 행의 셀과
  같은 키가 되어 엉뚱한 값을 돌려줄 수 있었다. 열 상한을 엑셀과 같은 16384로 막았다.
- **실사용에서 드러난 치명적 결함 2건 (테스트로는 못 잡았다)**: jsdom엔 레이아웃이 없어 가상화 그리드가 셀을 하나도 그리지 않는다. 그래서 초기 테스트는 "컨테이너가 존재한다" 수준이었고 아래 둘을
  모두 통과시켰다. `react-resize-detector`와 요소 크기 측정을 목으로 대체하고 나서야 셀이 렌더되어 재현·수정할 수 있었다.
  - **입력한 값이 셀을 벗어나면 사라졌다.** 상태 (`rows`)에는 정상 저장되는데 화면만 빈 값이었다. 원인은 계산 결과를 rdg의 `columnData`로 전달한 것 — rdg는 컬럼 배열을
    메모이제이션해서 셀이 **새 `rowData`와 낡은 `columnData`를 동시에** 받는 상황이 생긴다. 편집 중엔 `rowData`(원본)를 보여주니 멀쩡하다가, 포커스를 잃고 `columnData`의
    계산값을 보는 순간 옛날 빈 값이 나왔다. 계산 결과를 React context로 옮겨 해결했다. context는 렌더 시점에 읽히므로 낡을 수 없다. 덤으로 `columns` 배열이 열 개수에만 의존하게
    되어 타이핑마다 재생성되지 않는다.
  - **위젯을 키워도 14행까지만 보였다.** `boxRef`를 로딩 완료 후에만 렌더되는 div에 걸어둬서, 마운트 시점의 `useEffect`가 `null`을 만나 ResizeObserver가 **한 번도
    붙지 않았다**. `height`가 계속 0 → `undefined` → rdg 기본값 400px → (400-26)/26 = 14.4행. ref를 항상 렌더되는 바깥 div로 옮겼다.
- **회귀 테스트가 헛돌지 않는지 확인했다**: 두 수정을 각각 일부러 되돌려 해당 테스트가 실제로 실패하는지 검증했다. 크기 테스트는 처음에 20행으로 썼는데, 내용이 박스보다 작으면 그리드가 내용 높이로
  줄어들어 `height` 값이 드러나지 않아 **고장을 내도 통과했다**. 60행으로 바꿔서 유효하게 만들었다.
- **팔레트 등록 누락**: 위젯을 `widgets/index.ts`에만 넣으면 "Add Widget" 목록에 안 뜬다. `base/state/ui.ts`의 하드코딩된 `palette.widgetTypeIds`에도
  넣어야 하는데, 이건 `tests/renderer/widgets/registry.spec.ts`가 이미 잡아준다.
- `react-datasheet-grid`가 끌고 오는 `react-resize-detector@7.1.2`는 React 19에서 삭제된 `findDOMNode`를 import해 빌드 경고가 뜬다. 다만 그 코드는
  클래스 HOC (`withResizeDetector`) 경로에만 있고 그리드는 `useResizeDetector` 훅만 쓰므로 실행 시 호출되지 않는다.

### 수정 파일

- **신규**: `widgets/spreadsheet/index.ts`·`widget.tsx`·`settings.tsx`·`formula.ts`·`widget.module.scss`·`icons/`
- **수정**: `widgets/index.ts`(등록), `base/state/ui.ts`(기본 팔레트), `package.json`(`react-datasheet-grid` 추가)
- **테스트**: `widgets/spreadsheet/formula.spec.ts`(수식 엔진 13케이스 — 우선순위·결합순서, 범위 집계, 오류 코드, 순환참조, 오류 전파, 열 상한, 참조 셀 숫자 변환),
  `tests/renderer/widgets/spreadsheet/widget.spec.tsx`(8케이스 — `normalize` 데이터 보존 2건, 값 유지·수식 표시·의존 셀 재계산·Delete·그리드
  높이·손상 데이터. 크기 측정을 목으로 대체해 실제 셀을 렌더한다)

---

## 80. 개발 실행과 설치 배포판 완전 분리 *(2026-08-25)*

저장소에서 띄우는 실행 (`yarn dev`, `yarn prod:run`)이 설치된 배포판과 **데이터·세션·단일 인스턴스 잠금을 모두 따로** 쓴다. 개발판 창 제목과 작업표시줄 이름은
`Freeter-SWH (dev)`로 표시된다. 둘을 동시에 띄울 수 있고, 개발 중 프로젝트를 만들거나 지워도 실제 사용 중인 데이터에 닿지 않는다. 개발판을 두 개 띄우는 것은 여전히 막힌다 — 잠금을 없앤 게
아니라 변종별로 쪼갠 것이다.

### 무엇이 겹치고 있었나

- **데이터 폴더**: `appDataDir`이 `appData/freeter-swh/freeter-data`로 하드코딩돼 있어 양쪽이 같은 파일을 읽고 썼다.
- **단일 인스턴스 잠금**: `requestSingleInstanceLock()`의 잠금은 `userData` 폴더 안에 산다. 패키징 안 된 Electron은 `userData`를 package.json
  `name`(`freeter-swh`)에서, 설치본은 productName (`Freeter-SWH`)에서 만드는데 **윈도우 경로는 대소문자를 구분하지 않아 같은 폴더**였다. 그래서 배포판이 떠 있으면
  개발판은 창도 못 띄우고 종료되고 배포판 창만 앞으로 나왔다.

### 까다로웠던 포인트

- **접미사가 필수다**: 위 이유로 `freeter-swh`와 `Freeter-SWH`는 윈도우에서 같은 경로다. 이름을 다르게 짓는 것만으론 안 되고 `-dev` 같은 실제로 다른 토큰이 필요하다.
- **호출 순서**: `setPath('userData')`는 잠금 요청보다 먼저여야 하고, `setName`은 `setPath` **뒤**여야 한다. `setName`이 `userData` 기본 경로 계산에도
  쓰이기 때문이다.
- **`setName`만으론 창 제목이 안 바뀐다**: `browserWindow.ts`의 `title: 'Freeter-SWH'`는 초기값일 뿐이고, 렌더러 HTML의 `<title>`이 로드되면서 창 제목을
  덮어쓴다. 개발 실행에서만 `page-title-updated`를 `preventDefault()`해서 제목을 고정했다. 배포판은 기존 동작 그대로다.
- **판별은 `NODE_ENV`가 아니라 `app.isPackaged`**: `yarn prod:run`은 프로덕션 빌드지만 설치본이 아니다. `isPackaged`를 쓰면 저장소에서 띄우는 모든 실행이 자동으로
  분리된다.
- **설치본 경로는 건드리지 않았다**: `setPath`를 `!app.isPackaged`일 때만 호출한다. 처음엔 양쪽 모두 명시 경로로 통일하려 했는데, 그러면 대소문자를 구분하는 macOS·리눅스에서 기존
  설치본의 세션·캐시 위치가 바뀐다. 개발 편의를 위해 배포판 사용자의 상태를 옮길 이유가 없다.

### 수정 파일

- **수정**: `main/index.ts`(`dataDirName`·`setPath`·`setName`, `appDataDir`이 상수 사용),
  `main/infra/browserWindow/browserWindow.ts`(창 제목을 `app.getName()` 기반으로, 개발 실행만 `page-title-updated` 차단)

---

## 81. Spreadsheet 위젯 2차 — 수식 참조 선택·열 너비·숫자 서식·수식 입력줄 *(2026-08-25)*

79번 위젯을 실제로 쓸 수 있는 수준으로 끌어올린 작업. 사용자 피드백에서 나온 치명적 결함 2건 (79번 항목에 기록)을 고친 뒤 이어진 기능 확장이다.

### 수식 참조 선택 (방향키로 셀 찍기)

`=`를 치고 방향키를 누르면 셀 참조가 텍스트에 써진다. 엑셀·구글시트의 그 동작이다.

- 발동 조건: 텍스트가 `=`로 시작하고 **끝이 참조가 올 수 있는 자리**일 때 — 연산자, 여는 괄호, 쉼표, 콜론, 또는 맨 앞의 `=`. (`acceptsRef`)
- 연속으로 누르면 커서가 이동하며 **직전에 쓴 참조를 교체**한다 (`=A1` → `=B1`). 새로 붙이지 않는다.
- 연산자를 치면 선택이 끝나고, 다음 방향키가 새 참조를 시작한다. `=A1+A1` 같은 식이 방향키만으로 만들어진다.
- 참조가 올 수 없는 자리 (그냥 숫자 입력 중)에서는 방향키가 **평소대로 셀 이동**한다. 기존 동작을 건드리지 않는다.

구현 난이도는 낮았다. 핵심은 rdg가 키 이벤트를 `document`에서 듣는다는 점 — 셀 인풋의 `onKeyDown`에서 `stopPropagation()`으로 가로채면 그리드가 활성 셀을 옮기지 못한다.
나머지는 정규식 문자열 조작이다. 선택 커서는 렌더에 관여하지 않으므로 state가 아니라 ref에 담았다.

**한계**: 참조 중인 셀에 테두리 하이라이트가 없다. rdg가 외부에서 셀을 강조할 방법을 주지 않는다. 대신 수식 텍스트에 참조 이름이 즉시 보이므로 피드백 자체는 있다.

### 열 너비·행 높이 조절 — 시도했고, 접었다

구현해서 브라우저에서 실측까지 했으나 **라이브러리 한계로 되돌렸다.** 기록을 남긴다:

- 헤더 `title`이 ReactNode를 받는 점을 이용해 열 오른쪽 끝에, 거터에 행 아래쪽 끝에 그립을 만들었다. 좌표·히트테스트·드래그 계산은 모두 정확했다 (행 26px → 46px, 옆 행 영향 없음까지
  확인).
- 그런데 **rdg는 컬럼 `basis`와 행 높이를 마운트 시점에만 반영한다.** 실행 중에 바꾸면 값은 컴포넌트까지 도달하는데 레이아웃이 따라오지 않는다. rdg 내부를 계측해 확인했다 — 우리 배열은
  `basis: 298`인데 rdg가 들고 있는 배열은 여전히 `basis: 0`이었고, `React.memo`의 얕은 비교로는 설명되지 않는 거동이었다.
- 우회책으로 드래그 종료 시 `key`를 바꿔 그리드를 한 번 리마운트해봤다. 행 높이는 정상 적용됐지만, **리마운트 후 rdg가 컨테이너 폭 측정을 영영 잃고 모든 열이 100px (내부 fallback)로
  무너졌다.** 설치 시 경고가 떴던 `react-datasheet-grid → react-resize-detector@7.1.2`(peer: React 16~18, 이 앱은 React 19) 불일치가 유력하다.
- 결론: 이 그리드 위에서는 리사이즈를 신뢰성 있게 붙일 수 없다. 일단 그립·상태·저장 키·Row Height 설정을 모두 제거했다. **마운트 때만 먹는 설정은 없느니만 못하다.** → 이 판단이 82번의
  라이브러리 교체로 이어진다.

### 숫자 서식·수식 입력줄

- 설정에 **Decimal Places**(Auto 또는 0~6)와 **Thousands Separator** 추가. 표시만 바꾸고 저장값·계산 정밀도는 그대로다. `Infinity`는 `#NUM`으로 표시한다.
- 설정 **Formula Bar**(기본 켜짐): 그리드 위에 선택 셀 이름과 원본 텍스트를 보여주고 거기서 편집할 수 있다. 좁은 열에서 긴 수식을 읽을 유일한 방법이다.

### 까다로웠던 포인트

- **수식 입력줄 클릭이 셀 선택을 해제했다**: 입력줄은 그리드 바깥이라 rdg가 "바깥 클릭"으로 보고 `onActiveCellChange(null)`을 쏜다. 그대로 반영하면 입력줄을 클릭하는 순간 대상 셀이
  사라져 입력이 무효가 된다. `cell`이 null이 아닐 때만 기억하도록 바꿨다 — 마지막 선택 셀이 유지되는 건 엑셀과도 같은 동작이다.
- **수식 입력줄 타이핑도 그리드가 가로챘다**: `document` 키 핸들러가 인쇄 가능한 키를 보고 "활성 셀 편집 시작"으로 처리해 포커스를 셀로 빼앗아 갔다. 입력줄에서도
  `stopPropagation()`이 필요하다.
- **jsdom으로는 못 잡는 버그가 계속 나왔다**: 위젯을 실제 브라우저에 띄우는 일회용 하네스 (webpack 엔트리 + 정적 서버)를 만들어 `getBoundingClientRect`·
  `elementFromPoint`로 좌표를 실측하고 나서야 그립이 글자 옆에 붙어 있다는 것, 경계 밖 4px이 옆 셀에 덮여 클릭이 안 된다는 것을 알 수 있었다. **레이아웃 문제는 레이아웃이 있는 곳에서만
  검증된다.**
- **테스트 하네스**: jsdom엔 레이아웃이 없어 가상화 그리드가 셀을 안 그린다. `react-resize-detector`를 목으로 대체하고 `getBoundingClientRect`·
  `clientHeight` 등을 고정값으로 덮어야 셀이 렌더된다. 단, 모든 요소가 같은 사각형을 반환하므로 **그리드의 좌표 기반 셀 히트 테스트가 항상 A1을 고른다** — 다른 셀은 클릭이 아니라 방향키로
  이동해야 한다.
- 신규 회귀 테스트 3건 (참조 선택 2, 입력줄 편집 1)은 각각 수정을 되돌려 실제로 실패하는지 확인했다.

### 수정 파일

- **수정**: `widgets/spreadsheet/widget.tsx`(참조 선택·리사이즈·입력줄·서식), `settings.tsx`(설정 3개 추가), `widget.module.scss`
- **테스트**: `tests/renderer/widgets/spreadsheet/widget.spec.tsx`(18케이스로 확대 — `makeFormatter` 4건, 참조 선택 3건, 수식 입력줄 2건, 열
  리사이즈 1건 추가)

---

## 82. Spreadsheet 위젯 3차 — 그리드 라이브러리를 버리고 직접 구현 *(2026-08-25)*

79~81번에서 `react-datasheet-grid` 위에 올린 스프레드시트를 **`<table>` 기반 자체 구현으로 교체**했다. 의존성이 하나 줄었고 (`react-datasheet-grid` 및 전이
의존성 5개 제거), 81번에서 포기했던 열 너비·행 높이 조절이 동작한다.

### 왜 버렸나

세 번 연속으로 라이브러리가 벽이 됐다.

1. **계산 결과가 낡은 채로 셀에 전달**(79번) — 컬럼 배열을 메모이제이션해서 새 `rowData`와 낡은 `columnData`가 만나 입력값이 사라졌다. context로 우회.
2. **열 너비·행 높이가 마운트 때만 반영**(81번) — 실행 중 변경은 값이 도달해도 레이아웃이 따라오지 않았다. 리마운트로 우회하려 하니 컨테이너 폭 측정을 영영 잃고 모든 열이 100px로 무너졌다.
3. **가상화 때문에 jsdom에서 셀이 하나도 안 그려짐** — 크기 측정을 목으로 덮어야 겨우 테스트가 가능했고, 그마저 모든 요소가 같은 사각형을 반환해 좌표 기반 동작은 검증할 수 없었다.

근본 원인은 "남의 그리드를 바깥에서 조종"하는 구조였다. 게다가 `react-datasheet-grid`가 끌고 오는 `react-resize-detector@7.1.2`는 peer가 React 16~18인데 이
앱은 React 19다.

### 새 구조

- **레이아웃은 CSS가 직접 한다.** 열 너비는 `<colgroup><col style={{width}}>`, 행 높이는 `<tr style={{height}}>`. 값을 바꾸면 브라우저가 곧바로 반영한다 —
  누구에게도 "크기가 바뀌었다"고 알릴 필요가 없다.
- **인풋은 화면에 하나뿐이다.** 평소 셀은 `<td>` 안의 텍스트이고, 편집 중인 셀에만 `<input>`이 생긴다. 셀 수만큼 인풋이 있던 구조가 사라졌다.
- **키보드는 스크롤 컨테이너 한 곳**(`tabIndex=0`)에서 받는다. document 레벨 리스너가 없으니 수식 입력줄이나 참조 선택과 이벤트를 다툴 일이 없다.
- **편집 중 값은 draft에 따로 둔다.** 커밋된 값으로만 시트를 평가하므로, `=SU`까지 쳤을 때 참조하는 셀들이 `#NAME`으로 깜빡이던 것이 없어졌다.
- 순수 로직 (선택 사각형, TSV 변환, 붙여넣기 패치, 숫자 서식, 참조 판정)은 `grid.ts`로 분리해 DOM 없이 테스트한다.

### 되찾은 기능

열 너비 드래그, 행 높이 드래그 (행별), 드래그 선택, Shift+방향키 범위 선택, 범위 복사/잘라내기/붙여넣기 (TSV), 범위 Delete, 행 추가 버튼, 선택 영역에 대응하는 머리글 하이라이트.

### 까다로웠던 포인트

- **편집을 끝내면 포커스가 `<body>`로 떨어진다.** 편집 인풋이 언마운트되면서 생기는 일이고, 그 뒤 키 입력이 전부 허공으로 간다. 커밋 시 스크롤 컨테이너로 포커스를 돌려주되, **편집 인풋이 현재
  포커스를 갖고 있을 때만** 그렇게 한다 (수식 입력줄에서 커밋할 때 포커스를 빼앗지 않도록).
- **키 입력이 리렌더보다 빠를 수 있다.** `7{ArrowDown}8{Enter}`를 빠르게 넣으면 핸들러가 낡은 draft를 보고 같은 값을 두 번 커밋하며 새 글자를 흘린다. draft와 선택 상태를
  ref로 미러링해 핸들러가 렌더 타이밍과 무관하게 동작하도록 했다. 두 ref 모두 이벤트 핸들러에서만 쓴다 (렌더 중 ref 쓰기는 린트가 막는다).
- **그립은 머리글 셀 안쪽에 완전히 들어가야 한다.** 경계 밖으로 내밀면 sticky인 옆 머리글에 덮여 클릭이 닿지 않는다. 브라우저에서 `elementFromPoint`로 확인했다.
- **검증 방식을 바꿨다.** 위젯을 실제 브라우저에 띄우는 일회용 하네스 (webpack 엔트리 + 정적 서버)로 좌표를 실측했다. 열 90→160px, 행 24→42px (옆 행 불변), 그립 24개 전부
  히트테스트 통과, 헤더 sticky, `=` 뒤 ArrowUp이 `=A1`을 쓰는 것까지 브라우저에서 확인했다. 하네스는 저장소에 남기지 않았다.
- 가상화가 없어져서 **jsdom에서 시트가 온전히 렌더된다.** 크기 목·좌표 우회 없이 사용자가 하듯 클릭·타이핑·드래그로 테스트한다.

### 존재하지 않는 CSS 변수 — 조용히 아무 일도 안 일어난다

선택한 셀의 외곽선이 안 보인다는 제보로 드러났다. 스타일시트가 `var(--freeter-accentColor)`와 `var(--freeter-errorColor)`를 쓰고 있었는데 **테마에 그런 키가 없다.**
정의되지 않은 커스텀 속성이 들어가면 그 선언 전체가 무효가 되어, `outline: 2px solid var(--없음)`은 외곽선을 **아예 안 그린다**. 에러도 경고도 없다.

어떻게 놓쳤나: 처음에 `grep -rho -- "--freeter-[A-Za-z0-9]*" src/renderer`로 변수 목록을 확인했는데, 그 시점에 **이미 내가 쓴 파일이 검색 대상에 포함**돼 있었다.
내가 발명한 이름이 목록에 있으니 존재하는 줄 알았다. 자기 출력을 근거로 자기를 검증한 셈이다.

실제 테마는 `ui/components/app/uiTheme/themes/{light,dark}.ts`의 객체이고, 런타임에 `document.documentElement.style.setProperty`로
주입된다. 강조색의 실제 키는 `primary`(`#005FB8` / dark `#2488db`)이고 **에러색은 아예 없어서** 위젯 로컬 SCSS 변수로 두었다. `buttonBorder`도 같은 이유로 존재하지
않아 `componentBorder`로 바꿨다.

재발 방지로 `theme.spec.ts`를 추가했다 — 스타일시트에서 `var(--freeter-x)`를 모두 뽑아 `uiThemes.light`/`dark` 양쪽에 그 키가 실재하는지 검사한다. 붙이자마자
`buttonBorder`를 잡아냈다.

하네스도 고쳤다. 가짜 색상값 대신 **앱의 실제 테마 객체**를 주입하고 `?theme=dark`로 전환한다. 라이트/다크 양쪽에서 활성 외곽선·범위 틴트·에러색·테두리를 실측했다.

### 후속 수정 (같은 날)

- **참조 선택에 표시가 없었다.** `=` 뒤 방향키로 셀을 찍어도 어느 셀을 가리키는지 화면에 아무 단서가 없었다 (81번에서 rdg가 외부 강조를 허용하지 않아 포기했던 부분이다 — 자체 구현으로 오면서
  가능해졌다). 가리키는 셀에 **점선 강조**를 넣었다. 실선인 활성 셀과 구분되어 "선택됨"이 아니라 "찍는 중"으로 읽힌다.
- **Escape를 누르면 포커스가 사라졌다.** 커밋 경로에만 포커스 반환을 넣고 취소 경로에는 빠뜨린 탓이다. 편집기를 닫는 경로를 `closeEditor(commit)` 하나로 합쳐 Enter든 Escape든
  같은 처리를 타게 했다.

### 수정 파일

- **신규**: `widgets/spreadsheet/grid.ts`(순수 로직)
- **수정**: `widgets/spreadsheet/widget.tsx`(전면 재작성), `widget.module.scss`(전면 재작성), `settings.tsx`(Row Height 복원),
  `package.json`(`react-datasheet-grid` 제거)
- **테스트**: `tests/renderer/widgets/spreadsheet/grid.spec.ts`(신규 14케이스), `theme.spec.ts`(테마 변수 실재 검사), `widget.spec.tsx`
  (전면 재작성 16케이스 — 입력·수식·참조 선택·범위 선택/삭제·복사/붙여넣기·수식 입력줄·열/행 리사이즈·행 추가·손상 데이터)

---

## 83. Spreadsheet 위젯 4차 — 상대/절대 참조, 채우기, 참조 자동 이동 *(2026-08-25)*

"최소로 만들지 말고 엑셀과 똑같은 편집 경험을 달라"는 요구에 따른 첫 배치. 여기까지 오면 **수식이 위치를 따라 움직인다** — 스프레드시트와 편집 가능한 표를 가르는 지점이다.

### 되는 것

- **절대 참조** `$A$1`·`$A1`·`A$1`. `$`가 붙은 쪽은 수식이 이동해도 고정된다.
- **참조 자동 이동**: `=A1+B1`을 한 행 아래로 복사하면 `=A2+B2`가 된다. 복사·붙여넣기, 채우기 핸들 드래그, Ctrl+D/R 모두 동일하게 적용된다.
- **채우기 핸들**: 선택 영역 오른쪽 아래 모서리의 작은 사각형을 끌면 위아래·좌우로 채워진다. 드래그 중 대상 범위가 점선으로 미리 보인다.
- **연속 데이터 인식**: `1, 3`을 잡고 내리면 `5, 7, 9`. 등차수열이면 이어가고, 아니면 패턴을 반복한다. 값 하나만 잡으면 복제한다 (엑셀 기본값과 동일). 위로 채우면 역방향으로 이어진다.
- **Ctrl+D / Ctrl+R**: 선택 영역의 첫 행/첫 열을 나머지에 채운다.
- 범위를 벗어나는 참조는 수식 텍스트에 `#REF`로 박힌다 (엉뚱한 셀을 가리키지 않는다).

### 구조

- `translateRefs(text, dRow, dCol)` — 수식 텍스트의 참조만 골라 이동시킨다. 문자열 리터럴 안 (`"A1"`)과 함수명 (`SUM(`)은 건드리지 않는다. `LOG10(`처럼 참조로도
  읽히는 이름은 **뒤에 `(`가 오면 함수로 판정**한다 (엑셀과 같은 해소 규칙).
- 토크나이저가 `$`와 `#REF` 같은 에러 리터럴을 인식하도록 확장했다.
- 앱 내부 복사는 클립보드에 `text/x-freeter-sheet`로 **출처 좌표**를 함께 싣는다. 붙여넣을 때 그 차이만큼 참조를 이동시킨다. 외부 (엑셀 등)에서 온 텍스트는 이 타입이 없으므로 문자
  그대로 들어간다.

### 까다로웠던 포인트

- **채우기가 실제 마우스로만 실패했다.** jsdom 테스트는 통과하는데 브라우저에서 아무 일도 안 일어났다. 브라우저에 프로브를 심어 확인하니 이벤트는 정확히 다 오고 있었다 (핸들 mousedown → 셀
  mouseover 연속 → mouseup). 원인은 **mouseup이 마지막 `setFillBox` 커밋보다 먼저 실행되는 것** — 편집 draft에서 겪은 것과 같은 경쟁 조건이다. 대상 범위도 ref로
  미러링해 해결했다. jsdom 테스트가 통과한 이유는 `fireEvent`가 `act()`로 감싸져 매 이벤트마다 상태를 flush하기 때문이고, 그래서 **이 버그는 jsdom으로 잡을 수 없다.**
- **수식 입력줄도 같은 병을 앓고 있었다.** 브라우저에서 측정하다 우연히 드러났다 — 셀을 클릭하고 곧바로 입력줄에 타이핑하면 **직전에 선택했던 셀에 써졌다.** 렌더된 `active` 대신
  `selRef.current.focus`를 쓰도록 고쳤다. 사람 손으로는 클릭과 타이핑 사이에 시간이 있어 잘 드러나지 않지만, 같은 종류의 결함이다.
- 요약하면 **"이벤트 핸들러에서 렌더 상태를 읽지 말 것"** 이 이 위젯의 반복 주제다. 키 입력, 편집 draft, 선택, 채우기 범위, 수식 입력줄까지 다섯 번째 같은 원인이었다.

### 수정 파일

- **수정**: `widgets/spreadsheet/formula.ts`(`$` 참조·에러 리터럴·`translateRefs`), `grid.ts`(`fillTarget`·`fillFrom`·연속 데이터 인식),
  `widget.tsx`(채우기 핸들·Ctrl+D/R·클립보드 출처), `widget.module.scss`
- **테스트**: `formula.spec.ts`(+7 — 절대 참조, 참조 이동, `#REF`), `grid.spec.ts`(+9 — 채우기 방향/시리즈/역방향/수식), `widget.spec.tsx`(+4 —
  핸들 드래그, Ctrl+D, 내부/외부 붙여넣기)

---

## 84. Spreadsheet 위젯 5차 — 실행 취소, 행/열 삽입·삭제, 엑셀식 탐색 *(2026-08-25)*

83번에 이어 "엑셀과 똑같은 편집 경험"의 나머지 두 배치. 여기까지가 편집 경험의 목표선이다.

### 배치 2 — 되돌리기와 구조 변경

- **실행 취소·재실행** (`Ctrl+Z` / `Ctrl+Y` / `Ctrl+Shift+Z`, 최대 100단계). 셀 값뿐 아니라 **열 너비·행 높이·열 개수·선택 영역까지** 한 스냅샷으로 되돌린다.
- **행/열 삽입·삭제** — 우클릭 메뉴에서. 삽입/삭제 지점 뒤의 참조는 함께 밀리고, **삭제된 줄을 가리키던 참조는 `#REF`가 된다.** 이동 (복사)과 달리 `$` 잠금도 보호해주지 않는다 — 그 셀은
  실제로 다른 곳으로 갔기 때문이다.
- **우클릭 메뉴**는 앱의 네이티브 메뉴 (`setContextMenuFactory`)를 쓴다. 잘라내기·복사·붙여넣기는 네이티브 role이라 키보드 단축키와 **같은 클립보드 이벤트 하나**로 수렴한다.
- 열 개수는 설정값에 **증감분 (`colDelta`)을 더한 값**이다. 위젯은 설정을 직접 못 고치므로, 삽입/삭제는 이 증감분만 움직인다. 설정을 바꾸면 그 위에서 다시 계산된다.

### 배치 3 — 탐색과 표시

- `Ctrl+방향키`로 데이터 블록 끝까지 점프 (빈 칸이면 다음 블록으로), `Ctrl+A` 전체 선택, `Home`/`Ctrl+Home`, `End`/`Ctrl+End`, `PageUp`/`PageDown`
  (뷰포트 높이에서 계산).
- **머리글 클릭으로 열/행 전체 선택**, 머리글을 가로질러 드래그하면 범위 선택.
- **열 경계 더블클릭 = 자동 맞춤**. 캔버스에 시트 폰트로 텍스트 폭을 재서 가장 넓은 셀에 맞춘다 (열마다 레이아웃을 강제하지 않는다).
- **함수명 자동완성** — `=SU`까지 치면 후보가 뜨고 `Tab`이 첫 후보를 괄호까지 완성한다. 목록은 수식 엔진의 `FUNCS` 키에서 나오므로 함수를 추가하면 자동으로 따라온다.
- **텍스트 넘침** — 오른쪽 칸이 비어 있으면 긴 텍스트가 넘쳐 보인다. 숫자와 오류는 넘치지 않는다 (자기 열에 있어야 읽힌다).

### 까다로웠던 포인트

- **`table-layout: fixed`인데 열 폭이 무시됐다.** 긴 텍스트가 든 열이 지정보다 넓어졌다. 테이블에 `width`가 없으면 Chrome이 **첫 행의 min-content까지 테이블을
  넓히고** 그 여분을 그 열에 준다. 테이블 폭을 (거터 + 열 폭 합)으로 명시해 고정했다. 브라우저에서 재보기 전에는 보이지 않는 종류의 버그다.
- **더블클릭이 오지 않았다.** 리사이즈 그립의 `mousedown`에서 `preventDefault()`를 부르고 있었는데, **Chrome은 mousedown의 기본 동작이 취소되면 뒤따르는
  `dblclick`을 만들지 않는다.** 같은 그립에 걸어둔 자동 맞춤이 영영 실행되지 않았다. 시트는 이미 `user-select: none`이라 막을 것도 없어서 `preventDefault()`를 뺐다.
  합성 `dblclick`은 잘 동작했기 때문에 **실제 마우스로 눌러보기 전까지 드러나지 않았다.**
- **입력한 숫자가 숫자로 취급되지 않았다.** 시트는 입력값을 원문 그대로 보관하므로 (`007`의 0을 지키려고) `123`은 문자열이다. 그래서 우측 정렬도, 넘침 제외도 계산 결과에만 적용되고 있었다.
  `isNumeric`으로 판정을 통일했다 — 표시는 여전히 원문이고, 정렬과 넘침만 숫자 취급한다.
- 컨텍스트 메뉴 액션은 React 이벤트 밖에서 호출되므로 테스트에서 `act()`로 감싸야 상태가 반영된다.

### 수정 파일

- **수정**: `widgets/spreadsheet/formula.ts`(`mapRefs` 공통화, `adjustRefs`, `FUNCTION_NAMES`), `grid.ts`(`applyLineOp`·
  `blockJump`·`lastUsedCell`·`completions`·`isNumeric`), `widget.tsx`(히스토리·행열 연산·컨텍스트 메뉴·탐색·자동맞춤·자동완성·넘침·테이블 폭),
  `widget.module.scss`
- **테스트**: `grid.spec.ts`(+11), `widget.spec.tsx`(+16) — 실행 취소 3, 행열 연산 6, 탐색 4, 자동완성 2, 넘침·정렬 3 등

---

## 85. Spreadsheet 위젯 6차 — 정렬, 필터, 선택 영역 집계 *(2026-08-25)*

편집 경험 (83~84번)을 마친 뒤 합의한 데이터 기능 세 가지.

### 1. 정렬

셀을 선택하고 우클릭 → `Sort A → Z` / `Sort Z → A`. 선택한 셀의 **열이 기준**이다.

- 대상은 **연속된 데이터 블록**(Excel의 current region). 빈 행을 만나면 멈추므로 아래쪽의 다른 표를 끌고 가지 않는다.
- **머리글 자동 감지** — 첫 행이 전부 텍스트이고 아래에 숫자가 있으면 고정한다. 틀리면 `Data Has Header Row` 체크박스로 뒤집고, 그 선택은 저장된다.
- **행 단위로 움직인다.** 인접 열이 함께 따라가 레코드가 흐트러지지 않는다.
- **수식이 자기 행을 따라간다.** `=A1*2`가 3행으로 가면 `=A3*2`가 된다. 영역 **밖**의 수식은 건드리지 않는다 — 그것들은 위치를 가리키고 그 위치는 그대로 있다.
- 순서: 오름차순은 숫자 → 텍스트 → 빈칸, 내림차순은 **텍스트 → 숫자 → 빈칸**. 처음엔 내림차순에서도 숫자를 앞에 뒀는데, 엑셀 Z→A는 전체 순서가 뒤집힌다. **빈칸만 예외로 항상 마지막**이다.

### 2. 필터

우클릭 → `Filter` 체크로 켜면 데이터 블록의 머리글 각 칸에 `▾` 버튼이 생긴다.

- 드롭다운은 **직접 그렸다**(`filterMenu.tsx`). 네이티브 메뉴로는 검색창과 스크롤되는 체크박스 목록을 만들 수 없다.
- 값 체크박스 + 검색 + 조건 하나 (숫자 열이면 `= > ≥ < ≤ between`, 텍스트 열이면 `contains / starts with / equals`).
- 걸러진 행은 **숨긴다**(삭제가 아니다). **행 번호는 원래 번호를 유지**해 숨겨진 구간이 눈에 보인다.
- 필터가 실제로 거르고 있는 열은 버튼이 강조된다. 상태는 저장된다.
- 숨김은 **탐색·복사·잘라내기·지우기에 모두 반영**된다. 방향키는 숨은 행을 건너뛰고, 복사는 보이는 행만 담는다.

### 3. 선택 영역 집계

두 칸 이상 선택하면 하단에 `Count / Sum / Average / Min / Max`가 뜬다. 한 칸일 때는 **바 자체가 없다** — 타일에 남는 공간이 없다. 필터로 숨은 행은 집계에서 빠진다.

### 까다로웠던 포인트

- **드롭다운이 셀에 잘렸다.** `.sheet td { overflow: hidden }`이 `.menu-open { overflow: visible }`보다 **특이성이 높아** 조용히 무시됐다 (`0,1,1`
  vs `0,1,0`). `td.menu-open`으로 올려 해결. **같은 이유로 84번의 텍스트 넘침 (`.spill`)도 여태 동작하지 않고 있었다** — 화면으로 확인하기 전까지 몰랐다.
- **필터 버튼의 `▾`가 깨져 보였다.** 소스는 정상 UTF-8이었고, 하네스 HTML에 `<meta charset>`이 없어서 생긴 **하네스 전용** 현상이었다. 앱의 `index.ejs`에는 있다.
  하네스에도 넣었다.
- 브라우저 탭이 몇 번 멈췄는데, 매번 **이전 조사에서 망가진 렌더러 프로세스를 같은 출처 이동이 재사용**한 것이었다. 새 탭에서는 재현되지 않았다. 기능 문제로 오진할 뻔했다 — 의심스러우면 탭부터 새로 열
  것.
- 정렬 테스트에서 범위 확인용으로 중간에 빈 행을 넣었다가 정렬이 잘렸다. 빈 행은 **영역 경계**라 의도한 동작이 맞았고, 그 케이스를 따로 테스트로 남겼다.

### 수정 파일

- **신규**: `widgets/spreadsheet/filterMenu.tsx`
- **수정**: `grid.ts`(`dataRegion`·`looksLikeHeader`·`sortRegion`·필터 판정·`hiddenRows`·`uniqueValues`·`selectionStats`,
  `toTsv`/`clearBox`에 가시성 인자), `widget.tsx`, `widget.module.scss`
- **테스트**: `grid.spec.ts`(+14), `widget.spec.tsx`(+10)

---

## 86. Spreadsheet 위젯 7차 — A~AZ · 1,000행, 행 가상화, 더블체크 수정 5건 *(2026-08-25)*

### 기본 크기를 실사용 규모로

- 열 기본값 **6 → 26 (A~Z)**, 상한 256. 열 이름은 `Z` 다음 `AA`, `AB`도 만든다.
- 행 기본값 **20 → 100**. 둘 다 설정에서 바꿀 수 있다 (열 1 ~256, 행 1~100,000).

처음엔 A~AZ × 1,000행으로 잡았다가 A~Z × 100행으로 줄였다. 작업에 충분하면서 한눈에 들어오는 크기고, 더 필요하면 설정 한 칸이다. 가상화는 그대로 두었다 — 사용자가 행을 크게 잡으면 그때
필요하고, 없으면 그 순간 앱이 멎는다.

### 기존 위젯도 넓어지게 (마이그레이션)

위젯 설정은 **인스턴스마다 저장**되고 `createSettingsState`가 저장된 값을 존중하므로, 기본값만 올려서는 **이미 놓아둔 위젯이 6열 그대로**다. 실제로 그렇게 나왔다.

처음엔 "`rows` 키가 없으면 옛 위젯"으로 추론했는데 **틀렸다.** 저장 파일을 직접 열어보니 그 위젯은 이미 `{"cols":6,"rows":1000,...}` 였다 — 행 설정을 추가한 직후 앱이 한 번
저장되면서 옛 `cols`와 새 `rows`가 같이 굳은 것이다. 추론한 신호가 만들어지자마자 무효가 돼 있었다. **데이터를 보고 정했어야 할 것을 코드만 보고 추론한 결과다.**

지금은 설정에 **명시적 버전 스탬프 (`v`)** 를 넣는다. 스탬프가 없거나 낮으면 현재 기본값을 한 번 적용하고, 이후 저장부터는 스탬프가 붙어 의도적으로 고른 크기가 존중된다. 실제 저장값으로 시뮬레이션해
확인했다 — `v` 없는 위젯도, `v:1`로 한 번 넓어졌던 위젯도 모두 `cols:26, rows:100`으로 수렴한다.

### 빈 시트가 통째로 저장되던 문제

한때 기본값이 52열 × 1,000행 = 52,000셀이었고, 전부 `""`로 직렬화하면 약 160KB였다. 편집할 때마다 그만큼 다시 쓴다. 저장 직전에 **뒤쪽 빈 행·빈 칸을 잘라내도록**
(`trimSheet`) 했다. 불러올 때 다시 채우므로 나머지 코드는 차이를 모른다. 빈 시트는 이제 `[]` 두 글자다.

### 그래서 가상화가 필요해졌다

52열 × 1,000행 = **52,000셀**. 전부 DOM에 넣으면 키 한 번에 수 초가 걸린다. 82번에서 "필요해지면 `<tbody>` 윈도잉이 업그레이드 경로"라고 적어둔 그 지점에 도달했다.

- **행 윈도잉**: 화면에 보이는 행 ±8줄만 렌더하고, 위아래를 스페이서 `<tr>` 두 개로 채워 스크롤바가 전체 높이를 그대로 나타내게 한다. 행 높이가 제각각일 수 있으므로 누적 오프셋 배열을 만들고 이진
  탐색으로 첫 행을 찾는다. 필터로 숨은 행은 애초에 이 목록에서 빠진다.
- **행 단위 메모이제이션**: 윈도잉만으로도 여전히 ~1,500셀이 남아 방향키 한 번에 전부 재렌더됐다. 행을 `memo` 컴포넌트로 뽑고 **모든 prop을 원시값이나 그 행의 겉모습이 바뀔 때만 변하는
  값**으로 정리했다. 결과: 20회 이동에 DOM 변경 **6건**(그전엔 1,500셀 재렌더).
- **`display` 지연 계산**: 셀 표시 문자열 전체 배열은 필터가 켜졌을 때만 만든다. 필터 목록·조건 매칭에만 쓰이고, 셀은 자기 값을 스스로 포맷한다.

측정 주의: 백그라운드 탭은 **타이머가 1초로 클램프되고 렌더링 스텝도 스로틀링된다.** 한때 편집 한 번에 1,900ms가 나왔는데 전부 타이머 아티팩트였고, 프로그램으로 `scrollTop`을 바꿔도
**scroll 이벤트가 발화하지 않아** 가상화가 고장난 것처럼 보였다. 실제 마우스 휠로 스크롤하니 정상이었다. 자동화로 재는 지연·스크롤 값은 믿지 말 것.

### 활성 셀을 따라가는 스크롤 (더블체크에서 발견)

**없었다.** 방향키로 화면 밖까지 내려가도 스크롤이 따라오지 않았다. 가상화 이전에는 "안 보이지만 DOM에는 있는" 상태라 그럭저럭 넘어갔지만, 윈도잉이 들어온 뒤로는 **셀이 DOM에 아예 없어** 편집기도
뜨지 않는다. 선택이 바뀔 때마다 활성 셀을 화면 안으로 밀어 넣도록 했다. 고정된 머리글 행과 거터 열이 위·왼쪽을 덮으므로 그만큼을 여백으로 계산한다.

### 더블체크에서 나온 수정 5건

필터가 기존 기능과 맞물리는 지점을 훑어 실제 결함을 찾았다.

1. **필터를 되돌릴 수 없었다.** `Ctrl+Z`가 필터 변경을 통과했다. 스냅샷에 `filters`를 넣고 `saveFilters`가 `remember()`를 부르게 했다.
2. **정렬이 필터를 무시했다.** 숨은 행까지 섞어버렸다. 계획서에 적어놓고 구현하지 않았던 부분이다. 이제 **보이는 행만 자기들끼리** 자리를 바꾸고 숨은 행은 제자리에 남는다.
3. **붙여넣기가 숨은 행에 썼다.** 이제 보이는 행으로만 한 줄씩 내려가며 넣는다.
4. **열을 삽입/삭제해도 필터가 따라오지 않았다.** 필터는 열 번호로 저장되므로 열이 밀리면 엉뚱한 열을 거른다. 키를 함께 이동시키고, 삭제된 열의 필터는 버린다.
5. **`Ctrl+D`가 한 칸만 선택했을 때 아무 일도 안 했다.** 엑셀은 위 칸에서 끌어온다. `Ctrl+R`은 왼쪽 칸에서.

### 수정 파일

- **수정**: `widgets/spreadsheet/widget.tsx`(행 컴포넌트 분리·윈도잉·수정 5건), `grid.ts`(`sortRegion`/`applyPatch`에 가시성 인자),
  `settings.tsx`(열 52·행 1000)
- **테스트**: `widget.spec.tsx`(+9 — 가상화 2, 스크롤 추종 2, 더블체크 5), `settings.spec.ts`(신규 5 — 기본값·버전 마이그레이션·스탬프·클램프),
  `grid.spec.ts`(+3 — `trimSheet`), 기존 테스트는 뷰포트 스텁과 작은 행 수로 조정

**정정 (2026-10-05)**: 제목의 "A~AZ · 1,000행"과 수정 파일 목록의 "열 52·행 1000"은 첫 구현 값이다. 최종 기본값은 본문대로 A~Z (26열) × 100행이다 (`DEFAULT_COLS = 26`, `DEFAULT_ROWS = 100`, `SETTINGS_VERSION = 2`).

---

## 87. Analytics를 브라우저 리포트로 전면 개편 *(2026-10-04)*

62~65번의 Analytics는 Freeter 안의 모달이었고, 숫자와 원시 이벤트 나열에 그쳤다. 실제 데이터 (105일, 39MB, 이벤트 21만 7천 건)로 보니 문제가 세 겹이었다.

- **느림**: 기본 기간이 '전체'라 열 때마다 39MB를 IPC로 읽고, 활동 타임라인 약 11만 줄을 가상화 없이 DOM에 그렸다.
- **해석 불가**: 하루에 `page_visit` 821건 (SPA URL 이동), `os_window` 1,406건 중 515건이 10초 미만. 원시 나열로는 "오늘 뭘 했나"가 안 보였다.
- **지표 정의**: "세션 수"는 `app_focus` 횟수라 하루 수백 회로 의미가 없었고, 대표 "활성 시간"은 Freeter 창이 앞에 있던 시간뿐이었다 (09-11 기준 Freeter 3.7h, 컴퓨터
  전체 10.9h).

### 사용자 관점

- **View → Analytics** (`Ctrl/Cmd+Shift+A`)를 누르면 **기본 브라우저**에 리포트가 열린다. 모든 조작은 브라우저 페이지에서 한다. 수집 동의가 꺼져 있어도 열린다 (동의는
  *수집*을 막는 것이고, 동의를 끈 사람도 이미 쌓인 데이터를 보거나 지울 수 있어야 하므로).
- **기간**: From/To 날짜 직접 입력 + 퀵 버튼 **7일·30일·90일·6개월·1년** (기본 7일). 모든 수치는 **같은 길이의 직전 기간 대비** 증감을 함께 보여준다.
- **개요**: 컴퓨터 사용 시간 (OS 앱 기준. 3분 넘게 입력이 없거나 잠긴 뒤의 시간은 빠지지만, Windows가 `Idle`·`LockApp`이라는 앱으로 보고한 구간은 포함된다. 실데이터 7일 기준
  Idle 33m, LockApp 15m)과 Freeter 활성 시간을 **나란히**, 집중 시간, 최장 작업 블록, 시간당 앱 전환, 키 입력.
- **일별**: 날짜별 두 시간 막대와 집중 시간·전환 빈도. 날짜를 누르면 하루 회고로 이동.
- **집중·방해 패턴**: 시간대별 사용량/전환 빈도 히트맵, 10초 미만 창 비율, 1분 안에 다녀간 앱 (끼어듦) 순위.
- **배분**: 프로젝트별 시간 (펼치면 워크플로), 컴퓨터 전체 앱별 시간, 각각 직전 기간 대비.
- **하루 회고**: 그날의 **작업 블록** 목록 (같은 앱 연속 구간 + 1분 미만 짧은 외출은 접어서 "끼어듦 N회"로 표시, 25분 이상은 집중 블록으로 강조, 블록 사이 5분 넘는 공백은 "자리 비움"),
  검색어·연 파일·완료한 할 일·방문 사이트 (호스트별 묶음)·잠금/절전.
- **Export…** 는 선택 기간을 같은 AI-ready JSON 번들로 바로 다운로드, **Delete all** 은 페이지에서 확인 후 전체 삭제, **새로고침**은 저장된 기록을 다시 읽는다.
  Freeter 안의 활동은 flush 주기상 최대 15초 늦고, 지금 앞에 있는 앱 (리포트를 보는 브라우저 포함)의 시간은 그 구간이 끝나야 (다른 앱으로 전환) 기록된다. 프로젝트·워크플로 이름 스냅샷은
  메뉴에서 다시 열 때 갱신된다.
- 저장 형식은 **그대로**다. 기존에 쌓인 데이터를 변환 없이 읽는다.

### 아키텍처

- **브라우저가 로컬 파일을 직접 못 읽는다**: `file://`로 연 페이지는 `fetch`로 로컬 파일을 읽을 수 없다. 그래서 main이 `127.0.0.1` 랜덤 포트에 작은 HTTP 서버
  (`infra/analyticsServer`)를 띄워 페이지 번들과 텔레메트리 원본 파일을 읽기 전용으로 내준다. 첫 실행 때 켜지고 앱 종료 때 내려간다.
- **API**: `api/events?from&to` (기간 내 일자 파일을 **파싱 없이 문자열로 이어 붙여** 응답, main은 이벤트 단위 작업 0. 쓰기 도중 잘린 파일이나 배열이 아닌 파일은 괄호 검사로
  걸러 빈 날로 내보내, 하루치 손상이 리포트 전체를 깨지 않게 함), `api/entities` (renderer가 열 때 넘겨준 id→이름 스냅샷), `api/clear` (POST).
- **계산은 전부 브라우저에서**: 새 순수 모듈 `base/telemetryInsights.ts` (작업 블록, 집중/전환 지표, 프로젝트 배분, 하루 활동 요약, 날짜 범위)와 기존
  `computeDailyRollup`·`summarizeTelemetry`·`buildTelemetryExport`를 재사용한다.
- **페이지 번들**: `src/renderer/analyticsPage/` (React), 별도 `webpack.analytics.config.js` → `build/analytics/`. `yarn dev`는
  watch, `yarn prod`는 함께 빌드.
- renderer의 `openAnalyticsUseCase`는 flush (진행 중 활성 구간 마감 포함) → 이름 스냅샷과 함께 `open-analytics` IPC. 모달 화면·뷰모델과 그것만 쓰던 use
  case (read/rollups/export/clear, 타임라인 빌더)는 제거.

### 까다로웠던 포인트

- **보안**: 방문 URL·창 제목이 담긴 데이터를 루프백으로 내보내므로 ① Host 헤더가 정확히 `127.0.0.1:<port>`가 아니면 403 (DNS rebinding 차단) ② 모든 경로 첫 세그먼트에
  실행마다 바뀌는 48자 랜덤 토큰, 없으면 404 ③ CORS 미허용 ④ 페이지 CSP `default-src 'none'`·`script-src 'self'` ⑤
  `Referrer-Policy: no-referrer` (토큰이 URL에 있으므로) ⑥ 정적 파일은 슬래시 없는 파일명 + 허용 확장자만. 화면의 URL·제목은 React 텍스트로만 렌더한다.
- **`os_window`의 `wflId`는 쓰면 안 된다**: 기록 시점에 Freeter에서 선택돼 있던 워크플로일 뿐이라 (09-11 기준 1,406건 전부 태깅) 배분에 쓰면 다른 앱 시간이 엉뚱한 워크플로로
  간다. 배분은 `perWorkflowMs` (Freeter 체류)만 쓴다.
- **작업 블록 접기**: 같은 앱으로 돌아왔을 때 스택을 거슬러 올라가, 그 사이 다른 앱들 (A · B · A 든 A · B · C · A 든)의 합이 1분 미만이면 하나의 블록으로 접는다. 외출은 바깥 블록
  기준 한 번으로 센다 (처음엔 중첩 외출을 두 번 세는 버그를, 리뷰에선 바로 앞 블록만 봐서 두 앱을 거친 외출을 못 접는 공백을 잡았다).
- **시간대 버킷**: 한 시간을 넘는 세그먼트는 시각 경계에서 나눠 담는다. 유휴로 닫힌 세그먼트는 최대 약 3분 늦게 기록되므로 위치가 그만큼 밀릴 수 있다 (블록·시간 단위에선 무시 가능).
- **서버 수명**: 시작 도중 stop이 와도 시작 Promise를 기다렸다 닫아 포트가 새지 않게 했고, keep-alive 연결도 함께 끊는다.
- **실측** (실제 105일 데이터, 파싱·계산은 Node에서 측정, 브라우저 DOM 렌더 시간은 미측정): 7일 보기 (직전 7일 포함 14일분, 2.8MB) 서버 응답 27ms, 파싱+계산 약 50ms. 1년
  보기 (전체 39.8MB) 서버 응답 0.27초, 파싱+계산 약 0.35초.
- Export가 브라우저로 옮겨가면서 쓰는 곳이 없어진 `fs-write-text-file` IPC (renderer가 임의 경로에 파일을 쓰던 통로)도 제거했다.

### 수정 파일

- **신규 (main)**: `infra/analyticsServer/analyticsServer.ts`, `application/interfaces/analyticsServer.ts`,
  `application/useCases/analytics/openAnalyticsInBrowser.ts`, `controllers/analytics.ts`
- **신규 (renderer)**: `analyticsPage/{index.tsx,index.ejs,analyticsPage.tsx,analyticsPage.module.scss}`,
  `base/telemetryInsights.ts`, `infra/analytics/analytics.ts`
- **신규 (빌드)**: `webpack.analytics.config.js`, `package.json` (`dev:analytics`/`prod:analytics`)
- **수정**: `common/ipc/channels.ts`, `common/base/telemetry.ts` (`TelemetryDay` 이동), `main/index.ts`,
  `main/controllers/fs.ts`, `main/infra/fsProvider/fsProvider.ts`, `renderer/init.ts`,
  `application/useCases/analytics/openAnalytics.ts`, `ui/components/applicationSettings/applicationSettings.tsx` (설명
  문구), `base/state/ui.ts`, `ui/components/app/appViewModel.ts`, `infra/fsProvider/fsProvider.ts`, main·renderer
  `application/interfaces/fsProvider.ts`, `useCases/telemetry/flushTelemetry.ts` (주석)
- **삭제**: `ui/components/analytics/*`, `useCases/analytics/closeAnalytics.ts`,
  `useCases/telemetry/{readTelemetryEvents,getTelemetryRollups,exportTelemetryData,clearTelemetryData}.ts`,
  `base/telemetryTimeline.ts`, `main/application/useCases/fs/writeTextFile.ts`
- **테스트**: `tests/main/infra/analyticsServer/analyticsServer.spec.ts` (신규),
  `tests/renderer/base/telemetryInsights.spec.ts` (신규), `tests/renderer/analyticsPage/analyticsPage.spec.tsx` (신규),
  `tests/renderer/application/useCases/analytics/analytics.spec.ts` (재작성), 삭제된 코드의 스펙 제거,
  `tests/{main,renderer}/infra/mocks/fsProvider.ts`·`tests/main/controllers/fs.spec.ts` (writeTextFile 제거 반영)

---

## 88. Webpage 위젯 외부 열기 URL의 스킴 제한 *(2026-10-05)*

Webpage 위젯 안의 웹 페이지가 OS로 여는 주소의 스킴을 검사한다. `http`, `https`, `mailto`만 기본 브라우저 (메일은 메일 앱)로 열리고, 나머지는 아무 일도 하지 않는다.

### 사용자 관점

- 앱 코드가 주소를 넘기는 경로 4곳이 대상이다: 새 탭 링크와 `window.open` (#13), `Ctrl/Cmd+T` (#25), 액션바와 우클릭 메뉴의 "Open in web browser", 링크 우클릭의
  "Open link in web browser".
- 페이지가 직접 여는 경로도 대상이다: 같은 프레임 이동 (target 없는 링크, `location.href` 변경)으로 여는 앱 프로토콜도 같은 규칙으로 막힌다.
- `file:` 링크나 `slack://`, `zoommtg:`, `msteams:` 같은 앱 프로토콜을 여는 페이지 동작은 이제 무시된다. 화면 알림은 없다. 예를 들어 Zoom 웹 페이지의 "Launch Meeting"처럼
  `zoommtg:`로 앱을 여는 버튼은 위젯 안에서 앱을 실행하지 않는다 (실제 사이트로는 확인하지 않음). 이런 페이지는 `Ctrl/Cmd+T`로 시스템 브라우저에서 열면 된다.
- Link Opener, Web Query, 앱 메뉴는 그대로다. 사용자가 직접 등록한 주소라서 `obsidian://` 같은 앱 딥링크도 계속 열린다.
- 앱 내부 팝업 (OAuth 로그인 창 등)과 알림, 카메라, 마이크 같은 다른 권한은 그대로다.

### 아키텍처

- 새 헬퍼 `common/helpers/isAllowedExternalUrl.ts`: `new URL(url).protocol`이 `http:`, `https:`, `mailto:`이면 true, 파싱 실패나 다른 스킴이면 false.
- 4개 경로: main `infra/browserWindow/browserWindow.ts`의 새 탭 분기와 `Ctrl+T` 분기, renderer `widgets/webpage/actions.ts`의 `openCurrentInBrowser`와
  `openLinkInBrowser`가 이 검사를 통과한 주소만 넘긴다.
- 같은 프레임 이동: 새 `main/infra/permissions/permissionHandler.ts`의 `registerPermissionHandler`가 기본 세션과 이후 생기는 모든 세션 (`session-created`)에
  `setPermissionRequestHandler`를 건다. `openExternal` 요청은 `externalURL`이 검사를 통과할 때만 승인하고, 다른 권한은 Electron 기본값처럼 모두 승인한다
  (`shouldGrantPermission`). `main/index.ts`가 창과 webview를 만들기 전에 등록한다 (download manager와 같은 방식).

### 까다로웠던 포인트

- **`sanitizeUrl`은 스킴을 거르지 않는다**: `new URL()` 파싱 여부만 본다. #13과 #25는 이 함수가 `javascript:`, `file:`을 막는다고 적었지만 실제로는 통과했다. Webpage 위젯은
  `allowpopups`를 켜므로, `target="_blank"` 링크를 한 번 클릭하면 `file:` 주소가 `shell.openExternal`까지 갈 수 있었다 (코드 경로 기준, 실행으로 확인하지 않음).
- **같은 프레임 이동은 권한 요청으로 처리된다**: 페이지가 앱 프로토콜로 이동하면 Chromium이 세션 권한 요청 `openExternal`을 내고 `externalURL`에 대상 주소를 담는다. 앱에는
  처리기가 없었고, Electron은 처리기가 없으면 모든 권한 요청을 자동 승인한다 (Electron 보안 문서 5번). Electron 42.3.3 숨김 창 실험으로 일반 창과 `<webview>`
  (`persist:` 파티션) 모두에서 요청이 생기는 것과, 새 처리기가 webview 파티션 세션에서 요청을 거부하는 것을 확인했다.
- **처리기는 세션마다 하나**: webview 파티션은 별도 세션이라 기본 세션에만 걸면 적용되지 않는다. 그래서 `session-created`로 모든 세션에 건다. 다른 코드가 같은 세션에
  `setPermissionRequestHandler`를 다시 호출하면 이 처리기를 덮어쓴다.
- **검사 위치는 신뢰 경계**: `sanitizeUrl`이나 main `openExternalUrlUseCase`에 넣으면 모든 호출자에 걸린다. 그러면 Link Opener의 앱 딥링크처럼 사용자가 의도한 주소까지 막힌다. 그래서
  게스트 페이지에서 온 주소가 지나는 곳에만 넣었다.
- **`mailto:` 허용**: 메일 앱만 열고 코드를 실행하지 않는다. 막으면 지금 되는 메일 링크가 사라진다. 버린 대안은 `http`, `https`만 허용하는 안과, 막는 대신 확인 대화상자를
  띄우는 안 (코드가 늘고 경로마다 정책이 달라짐)이다.
- `browserWindow.ts`에는 테스트 하네스가 없다. main 쪽 두 곳은 헬퍼 단위 테스트와 코드 확인으로 검증했다.

### 수정 파일

- **신규**: `src/common/helpers/isAllowedExternalUrl.ts`, `src/main/infra/permissions/permissionHandler.ts`
- **수정**: `src/main/infra/browserWindow/browserWindow.ts`, `src/renderer/widgets/webpage/actions.ts`, `src/main/index.ts`
- **테스트**: `tests/common/helpers/isAllowedExternalUrl.spec.ts` (신규), `tests/main/infra/permissions/permissionHandler.spec.ts` (신규),
  `tests/renderer/widgets/webpage/actions.spec.ts` (+3)
- **문서**: `docs/dev/pitfalls.md`, `docs/dev/overview.md`, `docs/dev/features-widgets.md`, `docs/dev/decisions.md`

## 89. macOS 빌드·배포 중단 *(2026-10-05)*

릴리스부터 macOS 설치 파일 (`dmg`)을 만들지 않는다. GitHub 릴리스 자산은 Linux `tar.xz`, Windows `msi`·`zip` 3개가 된다. 앱 동작은 바뀌지 않는다.

### 왜

- 이 포크의 사용자는 Windows만 쓴다. macOS 결과물은 쓰는 사람이 없다.
- CD의 OS별 작업은 같은 태그에 초안 릴리스가 여러 개 생기지 않도록 직렬로 돈다 (`cd.yml` 주석, swh.10). 그래서 macOS 작업 시간이 릴리스 시간에 그대로 더해졌다.

### 까다로웠던 포인트

- **소스의 macOS 분기는 남겼다**: `src`에서 `darwin`이나 `isMac`이 나오는 줄은 11개 파일에 25줄이고, 대부분 짧은 조건문이다. 이 밖에 Mac 터미널 인자 함수
  (`main/base/apps/terminal.ts`) 같은 Mac 전용 코드가 조금 더 있다. 지워도 얻는 것이 적고, upstream 병합 때 같은 파일에서 충돌만 늘어난다.
- **mac에서 직접 패키징하면 기본값을 쓴다**: `mac` 설정이 없으므로 mac에서 `yarn package`를 돌리면 electron-builder 기본 target과 Electron 기본 아이콘으로
  패키징될 것이다 (추정, mac에서 실행해 확인하지 않음).
- **README의 지원 운영체제 목록**: 소스의 macOS 분기가 남아 있으므로 macOS 줄을 지우지 않았다. (후속, 2026-10-05) 이 줄을 "설치 파일 없음, 직접 빌드는
  확인하지 않음"으로 바꿨다. README의 "설치 파일" 절과 GUIDE의 설치 안내도 이 포크의 GitHub Releases 기준 (Windows `msi`·`zip`, Linux `tar.xz`)으로 고쳤다.
  두 문서는 그전까지 "이 포크는 소스에서 직접 빌드해야 한다"고 적고 있었다.

### 수정 파일

- **수정**: `.github/workflows/cd.yml` (`darwin` job 삭제, 직렬화 주석 갱신), `electron-builder.config.js` (`mac`, `dmg` 삭제)
- **삭제**: `resources/darwin/` (`freeter.icns`, `dmgBg.png`, `dmgBg@2x.png`)
- **문서**: `docs/dev/procedures.md`, `docs/dev/overview.md`, `docs/dev/decisions.md` (D59)
- **(후속) 문서**: `README.md` (지원 운영체제, 설치 파일, 빌드 결과 설명), `docs/GUIDE.md` (설치·실행)

## 90. Webpage 위젯의 인증 창·팝업 제한 *(2026-10-05)*

웹 페이지가 앱 안에 띄우는 창을 줄이고, 띄운 창이 어느 사이트의 것인지 보이게 한다. 코드베이스 전체 점검에서 나온 보안 항목이다.

### 사용자 관점

- **HTTP 인증 창** (#71): 페이지를 열거나 이동할 때 서버가 로그인을 요구하면 전처럼 창이 뜬다. 회사 proxy 인증도 그대로다. 페이지 안의 이미지, fetch 요청 같은
  하위 리소스가 401을 내면 이제 창을 띄우지 않고 그 요청만 실패한다. 한 위젯에는 인증 창이 한 번에 하나만 뜬다. iframe의 페이지 이동은 navigation으로 보고 창을
  띄울 것이다 (추정, 실행으로 확인하지 않음). 멀티탭 위젯은 탭마다 별도 webview라서 이 제한도 탭마다 적용된다.
- **내부 팝업** (#13): OAuth 로그인 창 같은 팝업의 제목 표시줄에 앱 이름 대신 사이트 origin (`https://accounts.google.com` 등)이 보인다. 페이지가 제목을 바꿀
  수 없고, 팝업 안에서 다른 사이트로 이동하면 제목도 바뀐다.
- 위젯 탭 (webview) 하나 아래에서 동시에 열 수 있는 팝업은 5개다. 6번째 요청은 조용히 무시된다. 탭의 webview가 다시 마운트되면 개수도 다시 센다.
- 팝업 안에서 다시 여는 창도 위젯과 같은 규칙을 따른다. 새 탭 링크는 기본 브라우저로, 진짜 팝업은 앱 안 창으로 열린다.

### 아키텍처

- `main/infra/httpAuth/httpAuth.ts` `createLoginHandler`: `details.isRequestForNavigation`이나 `authInfo.isProxy`가 아니면 `preventDefault()`를
  부르지 않고 돌아간다. Electron은 처리되지 않은 인증 요청을 취소한다. 열린 창은 webContents 단위 `WeakSet`으로 추적한다.
- `main/infra/browserWindow/browserWindow.ts`:
  - webview 게스트에 걸던 새 창 핸들러를 `attachWindowOpenHandler(opener, popups)`로 뺐다. `did-create-window`에서 새 팝업에도 같은 함수를 건다.
  - `popups.open`은 게스트 하나와 그 아래 모든 팝업이 공유하는 카운터다 (`maxPopupsPerGuest` = 5).
  - 팝업 제목은 `popupTitle(url)` (origin, 없으면 URL)이다. `page-title-updated`를 막고 `did-navigate`에서 갱신한다.
  - 팝업 webPreferences에 `sandbox`, `contextIsolation`, `nodeIntegration: false`, `webviewTag: false`를 명시한다.
  - 앱 창 자신에는 `setWindowOpenHandler(() => deny)`를 건다.

### 까다로웠던 포인트

- **거부 방법**: 인증 요청을 거부할 때 `callback()`을 부르지 않고 `preventDefault()`도 부르지 않는다. 그러면 Electron 기본 동작이 요청을 취소한다. 창이 열려 있는
  동안 들어온 두 번째 요청도 같은 방법으로 취소한다. 기다리게 하면 앞 창이 닫힐 때까지 요청이 걸려 있다.
- **제목 고정**: 팝업은 주소 표시줄이 없고 앱 아이콘을 단다. 페이지가 제목을 바꿀 수 있으면 가짜 로그인 화면을 앱 대화상자처럼 보이게 할 수 있다.
- **앱 창의 새 창**: 앱 페이지의 `href="#"` 링크를 가운데 클릭하면 자식 창이 열릴 수 있었다. 자식 창은 opener의 webPreferences를 상속하므로 preload를 가진
  두 번째 앱 페이지가 될 수 있다 (추정, 실행으로 확인하지 않음). 앱 페이지는 `window.open`을 쓰지 않으므로 모두 거부한다.
- 같은 점검에서 IPC 발신자 검증에 scheme 검사 (`freeter-file:`)를 더했다. 사용자에게 보이는 변화는 없다.

### 수정 파일

- **수정**: `src/main/infra/httpAuth/httpAuth.ts`, `src/main/infra/browserWindow/browserWindow.ts`, `src/main/infra/ipcMain/ipcMainEventValidator.ts`,
  `src/main/index.ts`
- **테스트**: `tests/main/infra/httpAuth/httpAuth.spec.ts` (+2), `tests/main/infra/ipcMain/ipcMainEventValidator.spec.ts` (+1)
- **문서**: `docs/dev/decisions.md` (D29 변경, D60 신규), `docs/dev/pitfalls.md`, `docs/dev/overview.md`, `docs/dev/features-widgets.md`

## 91. Markdown Editor 위젯 *(2026-10-05)*

폴더 하나를 지정하면 그 안의 Markdown 문서를 트리로 보여 주고, 선택한 문서를 탭으로 열어 WYSIWYG로 편집하는 위젯이다. Orca 같은 단일 창 도구에서 Claude가 만든
Markdown 문서를 다른 모니터에서 읽고 고치려는 용도로 만들었다. 에디터는 [MDXEditor](https://mdxeditor.dev/) 4.3.2다.

### 사용자 관점

- **설정**: 폴더 경로 1개. 왼쪽 트리는 그 폴더의 하위 폴더와 `.md`, `.markdown` 파일만 보여 준다. 이름이 `.`으로 시작하는 항목은 숨긴다.
- **트리**: 폴더는 펼칠 때 읽는다. 2초마다 최상위 폴더와 펼친 폴더를 다시 읽어, 다른 앱이 만든 파일과 지운 파일을 반영한다. 트리와 에디터 사이 경계선 (splitter)을 끌거나,
  경계선에 포커스를 두고 ←/→ 키로 트리 너비를 바꾼다. 너비는 위젯 데이터에 저장되어 앱을 다시 켜도 남는다.
- **탭**: 트리에서 파일을 클릭하면 새 탭으로 열린다. 이미 열린 파일이면 그 탭으로 간다. × 버튼이나 가운데 클릭으로 닫는다. 열린 탭과 활성 탭은 위젯 데이터에
  저장되어 앱을 다시 켜도 남는다. 탭을 바꿔도 각 탭의 실행 취소 기록이 남는다.
- **자동 저장**: 입력을 멈추고 0.5초 뒤에 파일에 쓴다. 탭을 바꾸거나 닫을 때, 위젯이 사라질 때, 창을 닫을 때는 기다리지 않고 바로 쓴다.
- **외부 변경 반영**: 활성 탭은 1초마다 파일의 수정 시각을 본다. 다른 앱이 내용을 바꾸면 다시 읽어 에디터에 넣는다. 아직 저장되지 않은 내 편집이 있으면 그 편집을
  버리고 외부 내용을 따른다 (사용자 결정). 숨은 탭은 다시 활성화될 때 같은 확인을 한다.
- **에디터 오류**: 에디터가 문서를 그리다 실패하면 (예: 표 셀 안의 `<br>`) 그 탭만 원문을 읽기 전용 텍스트로 보여 주고 Retry 버튼을 띄운다.
- **안내 문구**: 파일이 지워지면 "This file no longer exists", 저장이 실패하면 "Could not save", 에디터가 모르는 문법이 있으면 읽기 전용 안내가 뜬다.
  10 MB를 넘는 파일과 읽을 수 없는 파일은 열지 않는다. 그런 탭은 보이는 동안 1초마다 다시 읽어, 파일이 생기거나 작아지면 저절로 열린다. 폴더를 읽을 수 없으면
  트리 위에 안내가 뜨고, 2초마다 다시 읽어 폴더가 생기면 저절로 불러온다.
- **편집 방식**: 툴바는 없다. Markdown 단축 입력 (`# `, `- `, `**굵게**` 등)과 Ctrl+B, Ctrl+I로 서식을 넣는다.

### 아키텍처

- **새 IPC 3개** (`fs-read-text-file`, `fs-write-text-file`, `fs-get-mtime`): main `fsProvider`가 처리한다. 읽기와 쓰기는 `isMarkdownPath`
  (`src/common/base/fs.ts`)를 통과한 경로만 받는다. 쓰기는 이미 있는 파일만 덮어쓴다 (새 파일을 만들지 않는다). 읽기는 10 MB까지다. 같은 파일의 읽기와 쓰기는
  경로별 큐로 순서를 지킨다.
- **원자적 쓰기 재사용**: `fileDataStorage.ts`에 있던 `writeFileAtomic`과 경로별 큐를 `src/main/infra/utils/atomicFile.ts`로 옮겨 (`createInOrder`) 위젯
  데이터 저장과 Markdown 저장이 함께 쓴다. 위젯 데이터 저장의 동작은 같다.
- **위젯 API**: `fs` 모듈에 `readTextFile`, `writeTextFile`, `getMtime`을 더했다. 위젯은 `requiresApi: ['fs', 'dataStorage']`.
- **위젯 파일** (`src/renderer/widgets/markdown-editor/`):
  - `widget.tsx`: 트리 (`@pierre/trees`), 탭 줄, 탭마다 `DocEditor` 하나. 트리 상태는 폴더 기준 상대 키 → 절대 경로 Map과 폴더별 자식 키 Set이다. 주기 갱신은
    새 목록과 이전 목록의 차이를 `model.batch`의 `add`, `remove`로 한 번에 넣는다.
  - `docEditor.tsx`: MDXEditor 하나와 저장, 외부 변경 확인. 디스크 내용과 수정 시각 (`diskText`, `diskMtime`)을 기억해 자기 저장과 외부 변경을 구분한다.
  - `tabs.ts` (`openTab`, `closeTab`, `parseTabsState`), `treeModel.ts` (File Explorer의 키 도우미 사본 + Markdown 필터).
- **MDXEditor 설정**: `suppressHtmlProcessing: true`, 플러그인은 제목, 목록, 인용, 구분선, 링크, 표, 이미지, frontmatter, 코드 블록 (CodeMirror,
  언어 자동 로드 끔), Markdown 단축 입력.

### 까다로웠던 포인트

- **열기만 해도 파일이 바뀌는 문제**: MDXEditor는 문서를 읽은 직후 정규화한 Markdown으로 `onChange`를 한 번 부른다. 이것을 저장하면 열기만 한 파일의 목록 기호,
  강조 기호, 표 간격이 바뀐다. 두 번째 인자 `initialMarkdownNormalize`가 `true`이면 저장하지 않는다.
- **첫 편집의 diff**: 실제로 편집하면 파일 전체가 MDXEditor 형식으로 다시 쓰인다. git으로 관리하는 폴더에서는 편집한 줄보다 큰 diff가 생긴다. 막을 방법이 없는
  에디터 구조다.
- **줄바꿈 형식**: MDXEditor는 항상 LF로 내보내고 문서 끝을 `trim`한다. 그대로 쓰면 CRLF 파일의 모든 줄과 끝 줄바꿈이 바뀐다. `matchFileFormat`이 디스크 내용
  (`diskText`)의 줄바꿈 형식과 끝 줄바꿈을 따라 고친 뒤 저장한다.
- **MDX 파싱**: MDXEditor 기본값은 MDX 문법 (`mdxJsx`, `mdxMd`)으로 읽는다. `suppressHtmlProcessing`으로 일반 Markdown 파서를 쓴다. 실제
  MDXEditor로 문법 9종을 두 설정에서 열어 본 결과다 (2026-10-05, 별도 Electron 실험 창).

  | 문법                              | HTML 처리 끔 (채택) | HTML 처리 켬 (기본값) |
  |-----------------------------------|---------------------|-----------------------|
  | `a<b`, `x <= y`                   | 편집 가능           | 읽기 전용             |
  | `{curly}`, 표 안의 `` `<T>` ``    | 편집 가능           | 편집 가능             |
  | `<!-- 주석 -->`, `<details>` 블록 | 읽기 전용           | 편집 가능             |
  | 닫히지 않은 `<appData>`, 문장 안 `<br>` | 읽기 전용     | 읽기 전용             |
  | 표 셀 안 `<br>`                   | 원문 텍스트 (#92 전에는 앱 전체가 사라짐) | 읽기 전용 |

  어느 설정도 `<br>`을 편집 가능하게 열지 못한다. 문장 속 비교 기호가 더 흔하다고 보고 HTML 처리를 끈 채로 둔다.
- **파싱 오류 시 조용한 미저장**: MDXEditor는 파싱 오류가 있어도 화면을 그리지만 `onChange`를 보내지 않는다. 그대로 두면 편집이 저장되지 않는데 사용자는 모른다.
  `onError`에서 대기 중인 저장을 취소하고 탭을 읽기 전용으로 바꾼다.
- **외부 반영과 실행 취소**: `setMarkdown`은 실행 취소 기록을 지우지 않고 `onChange`도 부르지 않는다. 그래서 외부 내용으로 다시 읽은 뒤 Ctrl+Z를 누르면 이전
  내용으로 돌아가고, 그 내용이 저장되어 외부 변경을 덮는다.
- **쓰는 중의 확인**: 저장이 진행 중이면 파일 수정 시각이 이미 바뀌었는데 `diskMtime`은 옛 값이다. 이때 확인하면 자기 저장을 외부 변경으로 오인해 입력 중인 내용을
  덮을 수 있다. 진행 중인 쓰기 수 (`writesInFlight`)가 0일 때만 확인한다. 확인이 읽기를 기다리는 동안 저장이 시작해서 끝나기까지 하면, 읽기는 저장 전 내용을
  돌려주는데 `writesInFlight`는 다시 0이다. 그래서 시작한 쓰기 횟수 (`writesStarted`)도 확인 전후로 비교한다 (더블체크에서 발견).
- **설정 화면 미리보기**: 위젯 설정 화면은 같은 위젯 id와 저장소로 위젯을 한 번 더 그린다. 미리보기가 저장된 탭을 복원하면 에디터가 두 벌 마운트되고, 미리보기에서
  바꾼 탭과 너비가 위젯 상태를 덮는다. 미리보기 (`env.isPreview`)는 빈 탭으로 시작하고 아무것도 저장하지 않는다. 미리보기에서 연 파일의 편집은 실제 파일에 저장된다.
- **팝업 위치**: MDXEditor는 팝업 (링크 대화상자 등)을 `document.body`에 붙인 별도 컨테이너에 그리고, 거기에도 `className`을 단다. 그래서 테마 변수 재정의는
  `.mdx.mdx` (클래스 두 번)로 라이브러리 자체 정의보다 우선하게 했다. 팝업이 body에 있으므로 위젯 타일의 `transform` 문제도 생기지 않을 것이다 (추정, 앱 실행으로
  확인하지 않음).
- **표 셀의 HTML로 앱 전체가 사라짐**: 표 셀에 `<br>`이 있는 문서를 열면 작업판의 위젯이 모두 사라졌다 (실제 사용 중 보고). MDXEditor는 표 셀을 셀
  에디터에서 따로 파싱하고, 지원하지 않는 문법이면 `onError` 대신 예외를 던진다. 앱에 error boundary가 없어 React가 화면 전체를 내렸다. 탭마다
  `DocErrorBoundary`를 두어, 그 탭만 원문을 읽기 전용 텍스트로 보여 주고 Retry 버튼을 띄운다. 이 탭에서는 편집할 수 없다.
- **너비 조절**: 처음에는 CSS `resize: horizontal`을 썼다. 이 방식은 트리 영역 오른쪽 아래의 작은 모서리만 잡을 수 있고 경계선은 끌 수 없어서, 실제 사용에서
  "너비 조절이 안 된다"는 보고가 나왔다. pointer capture를 쓰는 splitter로 바꿨다.
- **트리 클릭**: 트리 행은 shadow DOM 안에 있다. 클릭 이벤트의 `composedPath()`에서 `data-item-type="file"` 행을 찾아 `data-item-path`로 파일을 연다.
  포커스 경로를 쓰면 빈 곳을 클릭해도 이전 파일이 다시 열릴 수 있다 (추정).
- **번들 크기**: renderer 번들이 1.35 MB에서 2.66 MB로 커졌다. CodeMirror 언어 정의가 지연 로드 청크 116개 (합계 1.27 MB)로 빌드에 들어가지만, 언어 자동
  로드를 껐으므로 실행 중에는 읽지 않는다 (2026-10-05 `yarn prod:renderer` 측정).
- **파일 속성 보존**: 원자적 쓰기는 임시 파일을 대상 위로 `rename`하므로, 그대로 두면 심볼릭 링크 (예: `AGENTS.md → CLAUDE.md`)가 일반 파일로 바뀌고
  Linux의 권한 비트가 umask 기본값으로 바뀐다. main은 `realpath`로 링크 대상에 쓰고, 원래 파일의 `mode`를 임시 파일에 준다. 쓰기 순서 큐도 실제 경로로
  묶는다. MDXEditor의 `trim()`이 지우는 UTF-8 BOM은 `matchFileFormat`이 되살린다 (더블체크에서 발견). 하드 링크는 여전히 끊어진다.
- **임시 파일**: 원자적 쓰기는 같은 폴더에 `문서.md.tmp`를 잠깐 만든다. 트리는 Markdown 파일만 보여 주므로 나타나지 않지만, 다른 도구가 그 폴더를 감시하면 볼 수 있다.

### 수정 파일

- **신규**: `src/renderer/widgets/markdown-editor/` (`index.ts`, `settings.tsx`, `widget.tsx`, `docEditor.tsx`, `tabs.ts`, `treeModel.ts`,
  `widget.module.scss`, `icons/`), `src/main/infra/utils/atomicFile.ts`, `src/main/application/useCases/fs/readTextFile.ts`, `writeTextFile.ts`,
  `getMtime.ts`, `tests/__mocks__/mdxEditor.js`
- **수정**: `src/common/base/fs.ts`, `src/common/ipc/channels.ts`, `src/main/application/interfaces/fsProvider.ts`,
  `src/main/infra/fsProvider/fsProvider.ts`, `src/main/infra/dataStorage/fileDataStorage.ts`, `src/main/controllers/fs.ts`, `src/main/index.ts`,
  `src/renderer/application/interfaces/fsProvider.ts`, `src/renderer/infra/fsProvider/fsProvider.ts`, `src/renderer/base/widgetApi.ts`,
  `src/renderer/application/useCases/widget/getWidgetApi.ts`, `src/renderer/widgets/index.ts`, `src/renderer/base/state/ui.ts`, `src/renderer/styles.d.ts`,
  `jest.config.js`, `package.json` (`@mdxeditor/editor` devDependency)
- **테스트**: `tests/renderer/widgets/markdown-editor/` (`docEditor.spec.tsx`, `widget.spec.tsx`, `tabs.spec.ts`, `treeModel.spec.ts`, `settings.spec.ts`),
  `tests/main/infra/fsProvider/fsProvider.spec.ts`, `tests/main/controllers/fs.spec.ts`, `tests/renderer/infra/fsProvider/fsProvider.spec.ts`,
  `tests/renderer/application/useCases/widget/getWidgetApi.spec.ts`, 각 mock (`tests/main/infra/mocks/fsProvider.ts`,
  `tests/renderer/infra/mocks/fsProvider.ts`, `tests/renderer/widgets/setupSut.tsx`, `tests/renderer/global.d.ts`)

## 92. 위젯 오류 격리 *(2026-10-05)*

위젯 하나가 렌더 중 오류를 내면 작업판의 위젯이 모두 사라지던 문제를 막는다. Markdown Editor (#91)에서 표 셀의 `<br>` 때문에 화면 전체가 사라진 일로 드러났다.

### 사용자 관점

- 오류가 난 위젯 자리에만 "This widget stopped because of an error."와 오류 메시지, Retry 버튼이 나온다. 다른 위젯과 셸 (헤더, 액션바, 편집 모드)은
  그대로 동작한다.
- Retry를 누르거나 그 위젯의 설정을 저장하면 위젯을 다시 그린다.

### 아키텍처

- `src/renderer/ui/components/widget/widgetErrorBoundary.tsx` `WidgetErrorBoundary`: 클래스 컴포넌트. `getDerivedStateFromError`로 메시지를 잡고,
  `resetKey` (`widget.settings`)가 바뀌면 `getDerivedStateFromProps`에서 오류를 지운다.
- `src/renderer/ui/components/widget/widget.tsx`: 위젯 본문과 미리보기의 `WidgetComp`를 감싼다.

### 까다로웠던 포인트

- 이전에는 앱 어디에도 error boundary가 없었다. React 19는 잡히지 않은 렌더 오류가 나면 루트 전체를 내리므로, 위젯 하나의 버그가 앱 화면 전체의 버그가 됐다.
- boundary는 렌더와 effect의 오류만 잡는다. 이벤트 핸들러와 Promise 안의 오류는 전처럼 콘솔에만 남고 화면을 내리지 않는다.

### 수정 파일

- **신규**: `src/renderer/ui/components/widget/widgetErrorBoundary.tsx`
- **수정**: `src/renderer/ui/components/widget/widget.tsx`, `src/renderer/ui/components/widget/widget.module.scss`
- **테스트**: `tests/renderer/ui/components/widget/widget.spec.tsx` (+1)
- **문서**: `docs/dev/features-widgets.md`, `docs/dev/pitfalls.md`

## 93. Webpage 위젯 탭 순서 변경 *(2026-10-07)*

Webpage 위젯의 멀티탭 (#67) 순서를 설정 화면에서 바꿀 수 있게 한다. 이전에는 순서를 바꾸려면 탭을 지우고 URL을 다시 입력해야 했다.

### 사용자 관점

- 위젯 설정의 Tabs 목록에서 각 행의 위·아래 화살표 버튼 (Move Up, Move Down)으로 탭을 한 칸씩 옮긴다. 첫 행의 위 버튼과 마지막 행의 아래 버튼은 비활성이다.
- 헤더 탭 바도 바뀐 순서를 따른다. 이미 열려 있던 탭은 새로고침되지 않고 스크롤, 입력, 로그인 상태를 유지한다.
- 맨 위 URL 칸은 항상 첫 탭이며 이동 대상이 아니다.
- 마지막 활성 탭은 위치 번호로 저장된다. 그래서 순서를 바꾼 뒤에는 같은 위치의 다른 탭이 활성 탭으로 보일 수 있다.

### 아키텍처

- `settings.tsx` `moveTab`: Commander, File Explorer 설정과 같은 `MOVE-UP`/`MOVE-DOWN` 액션 패턴이다. 기존 `updateTabs`로 즉시 저장한다 (디바운스 없음).
- `widget.tsx` `paneOrder`: 탭 패널을 탭 순서가 아니라 탭 키가 처음 나타난 순서로 그린다. 새 키는 뒤에 붙고 지운 키는 빠진다. 이전 순서는 state에 두고 렌더 중에
  갱신한다 (React의 "이전 렌더 정보 저장" 패턴).

### 까다로웠던 포인트

- 탭 패널의 key는 이미 탭 키라서 순서를 바꿔도 리마운트는 없다. 그러나 React는 순서가 바뀐 형제를 `insertBefore`로 옮기고, 옮긴 `<webview>`는 다시 로드된다.
  프로젝트의 Electron으로 webview 2개를 띄워 하나를 옮겨 보니, 옮긴 쪽만 `did-start-loading`이 다시 왔고 게스트에 심은 전역 변수가 사라졌다.
- 처음에는 키 정렬 순서로 그리려 했다. 그러면 기존 테스트와 첫 렌더의 DOM 순서가 탭 순서와 달라져서, 첫 등장 순서를 기억하는 방식으로 바꿨다.
- 처음 구현은 `useRef`를 렌더 중에 고쳤는데 `react-hooks/refs` 경고가 5개 늘었다. state 패턴으로 바꿔 경고 수를 기준선으로 돌렸다.
- 같은 URL을 쓰는 두 탭의 자리를 바꾸면 탭 키 (`:dupN`)와 세션 파티션은 위치를 따라가고 이름만 바뀐다. 첫 등장 탭이 평범한 파티션을 쓰는 #67 규칙을 지키기 위해서다.

### 수정 파일

- **수정**: `src/renderer/widgets/webpage/settings.tsx`, `src/renderer/widgets/webpage/widget.tsx`
- **테스트**: `tests/renderer/widgets/webpage/settings.spec.ts` (+1), `tests/renderer/widgets/webpage/widget.spec.ts` (+1)
- **문서**: `docs/dev/features-widgets.md`, `docs/dev/pitfalls.md`

## 94. 위젯 설정 편집기 일관성 정리 *(2026-10-07)*

같은 성격의 설정이 위젯마다 다른 제목과 다른 배치로 보이던 것을 맞춘다. 같은 코드를 위젯마다 복사해 둔 곳은 공통 부품으로 합친다. 이 정리 중에 Timer와 Pomodoro의 0% 볼륨 버그를 발견해 함께 고쳤다.

### 사용자 관점

- **Timer, Pomodoro 종료 사운드**: 두 위젯의 설정 블록이 같은 모양이 된다.

  | 항목 | 이전 Timer | 이전 Pomodoro | 이후 (두 위젯 공통) |
  |------|------------|---------------|---------------------|
  | 사운드 제목 | Play Sound When Timer Ends | Phase-End Sound | End Sound |
  | 볼륨 제목 | End Sound Volume | Sound Volume | End Sound Volume |
  | Test Sound 버튼 | 볼륨 행 | 사운드 행 | 사운드 행 |

- **0% 볼륨**: 이전에는 End Sound Volume에서 0%를 고르면 Timer는 80%, Pomodoro는 70%로 저장됐다. 이제 0%가 그대로 저장된다.
- **설정 제목 표기**: File Explorer의 "File sizes", "Hidden files"와 Commander의 "Command-lines"가 다른 위젯과 같은 Title Case ("File Sizes",
  "Hidden Files", "Command-Lines")가 된다.
- Clock, D-Day, Web Query 설정 화면의 모양은 바뀌지 않는다 (스타일 소스만 합쳤다).

### 후속: 문구 통일

같은 날 저장 데이터와 로직은 그대로 두고 화면 문구만 맞췄다.

| 항목 | 이전 | 이후 |
|------|------|------|
| 설명 아이콘 (`moreInfo`) | Timer, Pomodoro는 없음. Note는 Shared Data에만 있음 | Timer, Pomodoro, Note, Clock Format, D-Day Date에 추가해 모든 블록에 있음 (End Sound 두 블록은 `EndSoundSettings` 한 곳) |
| 체크박스 라벨 | To-Do List "Move It To Bottom" | "Move it to bottom" (다른 체크박스와 같은 Sentence case) |
| placeholder 동사 | Webpage "Type a URL", "Type CSS", "Type JS", "Type User Agent string", Commander "Set a directory path" | "Enter ..." (다른 위젯과 같음) |
| 목록 ✕ 버튼 접근성 이름 | Clock, D-Day, Web Query "Remove clock #1" 등 | "Delete clock #1" 등 (`SettingActions`의 "Delete URL" 등과 같은 동사) |
| 빈 상태 문구 | "Command-lines not specified.", "Files not specified", "URLs not specified", "Webpage URL not specified." | "No command-lines configured. Add command-lines in the widget settings." 형식 (File Explorer, Markdown Editor와 같음). Webpage는 "No URL configured. Enter a URL in the widget settings." |


### 아키텍처

- `src/renderer/widgets/timer/endSoundSettings.tsx` `EndSoundSettings`: End Sound와 End Sound Volume 블록, 볼륨 목록, Test Sound 재생 (`useAudioFile`)을 담는다.
  위젯은 `idPrefix`만 넘기므로 컨트롤 id (`timer-endSound`, `pomodoro-endSoundVol` 등)는 이전과 같다. `endSoundOptions`도 이 파일로 옮겼다. Pomodoro는 이미
  timer 폴더의 모듈을 쓰고 있어서 같은 폴더에 두었다.
- `src/renderer/widgets/_settingEntries.scss`: Clock, D-Day, Web Query의 `.entries`/`.entry`/`.num`/`.add` 규칙을 모은 scss partial이다. 각 위젯의
  `settings.module.scss`가 `@use`하므로 규칙은 그 CSS 모듈 안에서 컴파일되고 클래스 이름도 위젯마다 따로 유지된다. 필드 너비 규칙만 각 위젯에 남는다.
- `_template` 편집기가 `SettingBlock`을 쓴다. 새 위젯이 처음부터 다른 편집기와 같은 모양으로 시작한다.
- 규칙: 설정 블록 제목은 Title Case (`docs/dev/decisions.md` D62).
- 저장되는 설정 형태와 `createSettingsState`는 바꾸지 않았다. 마이그레이션은 없다.

### 까다로웠던 포인트

- 0% 버그의 원인은 `Number(e.target.value) || 80`이다. `0`은 falsy라서 fallback으로 바뀐다. 공통 컴포넌트는 `Number.isNaN`으로 검사하고, NaN이면 현재 값을
  유지한다. 같은 패턴이 남은 곳 (Timer 시간, Pomodoro 시간과 긴 휴식, Webpage Auto-Reload)은 목록에 0이 없거나 fallback이 0이라서 안전하다.
- 세 scss의 덮어쓰기 대상이 조금씩 달랐다 (D-Day는 `input[type=date]`, Web Query는 `select`). partial은 합집합을 쓴다. 각 위젯에 없는 컨트롤을 가리키는 선택자는
  효과가 없다. 바꾸기 전후의 sass 컴파일 결과를 비교해 이 점을 확인했다.
- 두 가지 목록 방식 (Clock, D-Day, Web Query의 텍스트 버튼과 다른 위젯의 `SettingActions` 아이콘)은 이번에 합치지 않았다. 합치면 접근성 이름 (`Delete D-day #1`
  등)과 spec이 바뀐다.

### 수정 파일

- **신규**: `src/renderer/widgets/timer/endSoundSettings.tsx`, `src/renderer/widgets/_settingEntries.scss`
- **수정**: `src/renderer/widgets/timer/settings.tsx`, `src/renderer/widgets/pomodoro/settings.tsx`, `src/renderer/widgets/file-explorer/settings.tsx`,
  `src/renderer/widgets/commander/settings.tsx`, `src/renderer/widgets/_template/settings.tsx`,
  `src/renderer/widgets/{clock,d-day,web-query}/settings.module.scss`
- **테스트**: `tests/renderer/widgets/timer/settings.spec.ts` (사운드 제목 쿼리 변경, +1), `tests/renderer/widgets/pomodoro/settings.spec.ts` (+1),
  `tests/renderer/widgets/commander/settings.spec.ts` (제목 텍스트 변경)
- **후속 수정 (문구 통일)**: `src/renderer/widgets/{note,to-do-list,webpage,clock,d-day,web-query}/settings.tsx`, `src/renderer/widgets/timer/endSoundSettings.tsx`,
  `src/renderer/widgets/{commander,file-opener,link-opener,webpage}/widget.tsx`
- **후속 테스트**: `tests/renderer/widgets/{d-day,web-query}/settings.spec.ts` (Delete 이름), `tests/renderer/widgets/{commander,file-opener,link-opener,webpage}/widget.spec.ts`
  (빈 상태 문구)
- **문서**: `docs/dev/features-widgets.md`, `docs/dev/procedures.md`, `docs/dev/decisions.md`, `docs/dev/pitfalls.md`

## 95. Webpage 위젯 알림 클릭 시 위젯으로 전환 *(2026-10-09)*

Webpage 위젯 안의 웹앱 (예: Telegram Web)이 띄운 Windows 알림을 클릭하면, 그 위젯이 있는 프로젝트와 워크플로우로 전환하고 알림을 띄운 탭을 활성화한 뒤 Freeter 창을 앞으로 가져온다.

### 사용자 관점

- 이전에는 알림을 클릭해도 Freeter 화면이 바뀌지 않았다. 다른 프로젝트나 워크플로우를 보고 있으면 사용자가 직접 위젯을 찾아가야 했다.
- 이제 알림을 클릭하면 위젯의 프로젝트와 워크플로우로 전환한다. 멀티탭 위젯이면 알림을 띄운 탭이 활성 탭이 되고, 그 탭 선택은 다른 탭 클릭과 같이 저장된다.
- 모든 Webpage 위젯에 적용된다 (Slack, Gmail 웹 등). 주입한 리스너는 페이지 자체의 클릭 처리를 막거나 대신하지 않는다.
- 숨겨지거나 최소화된 Freeter 창도 앞으로 가져온다 (트레이의 Show와 같은 경로).
- 셸프 위젯은 화면을 전환하지 않고 창만 앞으로 가져온다 (항상 보이는 위치다). Service Worker가 띄운 알림은 대상이 아니다.

### 아키텍처

- `src/renderer/widgets/webpage/widget.tsx` `notificationClickInjectionJs`: `dom-ready`에 주입한다. 페이지의 `window.Notification`을 하위 클래스로 바꿔
  알림마다 click 리스너를 붙이고, 클릭되면 `__FREETER_WEBPAGE_NOTIFICATION_CLICK_<난수>__` 마커를 `console.log`로 보낸다. 줌·찾기와 같은 `console-message` 신호
  방식이다 (#24, #36). 하위 클래스라서 `instanceof`, `permission`, `requestPermission`이 그대로 동작한다.
- 호스트의 `handleConsoleMessage`가 마커를 받으면 `widgetApi.revealWidget()`을 부르고, 멀티탭이면 부모가 넘긴 `onSelectTab(tabIdx)`로 탭을 고른다.
- `WidgetApiCommon.revealWidget` (`src/renderer/base/widgetApi.ts`): 새 공통 함수다. `getWidgetApi.ts`가 호출 시점의 상태에서 위젯이 든 워크플로우와 프로젝트를
  찾아 (`findWidgetWorkflowId`, `findWorkflowProjectId`) `switchWorkflowUseCase` → `switchProjectUseCase` 순서로 부르고, 마지막에 `showBrowserWindowUseCase`로 창을 띄운다 (트레이 Show와 같은 IPC, main은 `win.show()`).
  창은 전환 뒤에 띄워서 이미 위젯 화면이 된 상태로 나타난다. 워크플로우를 먼저 지정해야 프로젝트 전환이
  그 프로젝트가 열어 두었던 다른 워크플로우를 거치지 않는다 (Memory Saver가 언로드한 워크플로우의 불필요한 재로드 방지). 미리보기에서는 no-op이다.

### 까다로웠던 포인트

- 먼저 실제 Telegram Web에서 측정했다. 알림은 Service Worker가 아니라 페이지의 `new Notification`으로 만들어지고, Windows 알림 클릭이 페이지의 `click`
  이벤트로 전달됐다. 둘 중 하나라도 아니면 페이지 주입으로는 클릭을 잡을 수 없었다.
- 멀티탭에서 탭마다 `() => selectTab(i)`를 넘기면 렌더마다 새 함수가 되어 `console-message` effect가 다시 돈다. 그 effect는 액션바를 갱신하므로 렌더가
  반복될 수 있다. 안정된 `selectTab`과 탭 번호를 따로 넘긴다.
- 비활성 탭은 no-op API를 받지만 `revealWidget`은 no-op 대상이 아니다. 숨은 탭의 알림이 이 기능의 주된 경우다.
- 마커 위조: 게스트 페이지는 아무 문자열이나 로그로 찍을 수 있다. 고정 마커라면 어떤 페이지든 한 줄로 Freeter의 프로젝트·워크플로우를 바꾸고 창을 앞으로
  가져올 수 있었다. 마커에 앱 실행마다 바뀌는 난수 (`crypto.getRandomValues`)를 붙이고, 주입 스크립트는 주입 시점의 `console.log`를 잡아 둔다. 그래서
  주입 뒤에 `console.log`를 바꾼 페이지도 마커를 보지 못한다 (Electron 실험으로 확인). 한계: dom-ready 전에 `console.log`를 바꾼, Freeter를 노린
  페이지는 마커를 읽을 수 있다.
- 창 표시를 넣은 이유: 처음 사용자 보고는 "알림을 클릭하면 Freeter가 열린다"였지만, 측정 때 클릭에서는 화면 변화가 없었다. 페이지의 `window.focus()`에 기대지 않고
  앱이 직접 창을 띄운다. `showBrowserWindowUseCase`는 앱 창 렌더러에서 IPC로 보내므로 sender 검증 (`createIpcMainEventValidator`)을 그대로 통과한다.
  2026-10-09에 프로젝트의 Electron (42.11.10)으로 따로 실험해 확인한 것: `win.show()`는 최소화된 창을 복원하고, 숨긴 창을 다시 보이고, 같은 앱의 다른 창
  뒤에 있던 창에 포커스를 준다. 실제 `<webview>` 게스트에서 주입 스크립트가 클릭 마커를 한 번만 보내고 페이지의 `onclick`도 실행됐다.
  확인하지 못한 것: 다른 앱의 창이 앞에 있을 때 Windows 포그라운드 제한으로 작업 표시줄만 깜빡일 가능성. 알림 클릭 직후에는 Windows가 포그라운드 권한을
  주는 것으로 보인다 (추정. 처음 사용자 보고에서 클릭으로 Freeter가 열렸음).

### 수정 파일

- **수정**: `src/renderer/widgets/webpage/widget.tsx`, `src/renderer/base/widgetApi.ts`, `src/renderer/application/useCases/widget/getWidgetApi.ts`,
  `src/renderer/init.ts` (`showBrowserWindowUseCase` 생성을 `getWidgetApiUseCase` 앞으로 옮김)
- **테스트**: `tests/renderer/application/useCases/widget/getWidgetApi.spec.ts` (+3, 공통 함수 목록에 `revealWidget`), `tests/renderer/widgets/webpage/widget.spec.ts` (+2),
  `tests/renderer/widgets/setupSut.tsx` (mock 추가)
- **문서**: `docs/dev/features-widgets.md`, `docs/dev/pitfalls.md`

## 96. Markdown Editor·Pomodoro·Stopwatch 제거 *(2026-10-24)*

Markdown Editor, Pomodoro, Stopwatch 위젯을 제거했다. Add Widget 목록에서 세 위젯이 사라지고, 기존 배치는 `Unknown widget type`으로 표시된다. 기존 배치는 편집 모드에서 삭제할 수 있다. Note의 마크다운 편집과 Timer는 유지한다.

### 아키텍처

세 위젯의 구현, 아이콘, 전용 테스트와 등록을 제거했다. Markdown Editor만 사용하던 `@mdxeditor/editor`와 전이 의존성, Jest mock, 스타일 선언도 제거했다. 전용 파일 API (`readTextFile`, `writeTextFile`, `getMtime`)는 WidgetApi부터 main provider와 IPC 채널까지 제거했다. File Explorer의 폴더 조회와 배경 이미지 읽기, 공통 원자적 저장 유틸리티는 유지한다.

### 까다로웠던 포인트

- 위젯 등록만 제거해도 기존 `initAppStateWidgets`가 미등록 타입의 설정을 보존하고 셸이 안내를 표시한다. 미등록 위젯에도 편집 모드의 액션바를 표시해 직접 삭제할 수 있게 했다. 자동 마이그레이션으로 배치나 데이터를 삭제하지 않는다. 원본 Markdown 파일과 위젯 저장 데이터도 변경하지 않아 코드 변경을 되돌릴 수 있다.
- Note는 별도의 `tiny-markdown-editor`를 사용한다. 이 의존성은 유지한다.
- Pomodoro가 사용하던 사운드·시간 포맷 모듈은 Timer가 계속 사용한다. 공통 위젯 오류 격리도 유지한다.

**수정 파일**

- **삭제**: `src/renderer/widgets/{markdown-editor,pomodoro,stopwatch}/`, `src/main/application/useCases/fs/{readTextFile,writeTextFile,getMtime}.ts`, `tests/__mocks__/mdxEditor.js`
- **수정**: `src/renderer/widgets/index.ts`, `src/renderer/base/state/ui.ts`, `src/renderer/base/widgetApi.ts`, main·renderer의 fs provider와 인터페이스, `src/main/controllers/fs.ts`, `src/main/index.ts`, `src/common/{base/fs,ipc/channels}.ts`, `getWidgetApi.ts`, Timer 주석, `package.json`, `yarn.lock`, Jest 설정과 스타일 타입 선언, `src/renderer/ui/components/widget/widget.tsx`
- **테스트**: 세 위젯의 전용 테스트 삭제, fs controller·provider·WidgetApi 테스트와 mock에서 제거된 API 정리, `tests/renderer/ui/components/widget/widget.spec.tsx` (제거된 세 타입의 삭제 버튼 검증)
- **문서**: `README.md`, `docs/GUIDE.md`, `docs/dev/{README,features-widgets,overview,decisions,pitfalls}.md`

## 97. 포크 기능의 경합·저장 오류 수정과 성능 최적화 *(2026-10-24)*

원본 `v2.8.0-beta` 이후 변경을 점검하고, 재현한 데이터 경합·계산 오류·자원 낭비를 수정했다. 저장 형식과 기존 사용자 데이터는 바꾸지 않는다.

### 사용자 관점

- **동시 다운로드**: 다른 탭이나 세션에서 같은 이름을 동시에 받아도 `a.txt`, `a (1).txt`처럼 분리한다. 아직 파일이 생성되지 않았더라도 진행 중인 경로를 예약하며 완료·취소·실패 때 해제한다. 다른 프로그램이 같은 경로에 쓰는 작업까지 예약하지는 않는다.
- **저장소 삭제**: 저장 중 전체 삭제를 실행하면 앞선 저장이 끝난 뒤 삭제한다. 이전 저장이 뒤늦게 완료되어 삭제한 키를 되살리지 않는다. 삭제 뒤 요청한 새 저장은 정상적으로 남는다.
- **Webpage 메모리 누수**: Memory Saver로 위젯을 내렸다 다시 올릴 때 이전 화면이 메모리에 쌓이던 참조 연결을 끊었다. 전역에 등록하는 API를 작은 외부 factory로 만들고 언마운트 때 해제한다. Note Markdown 편집기의 document 리스너도 함께 정리한다.
- **저장 실패 보호**: 실제 쓰기 실패를 성공으로 처리하지 않는다. 최신 미저장 값을 메모리에 보관하고 5초 간격으로 총 3회 시도한다. 그 뒤 자동 재시도는 멈추고 새 저장·종료 flush에서 재개한다. 앱 상태 읽기나 손상 원본 백업이 실패하면 저장을 차단하고 안내한다. 디스크 문제가 지속될 때 앱을 종료하면 메모리의 미저장 값은 보장할 수 없다.
- **위젯 읽기 실패**: 메모·할 일·표·타이머의 읽기 실패를 빈 데이터로 취급하지 않는다. Web Query는 검색을 계속 허용하되 읽지 못한 기록을 덮지 않는다.
- **위젯 복제**: 복사 실패를 빈 복제본 생성으로 처리하지 않고 작업을 중단한다. 원본·대상 폴더의 진행 중인 저장과 복사의 순서를 보장한다.
- **Note 동기화**: 외부 변경을 읽는 중 사용자가 입력하거나 더 최신 읽기가 시작되면 오래된 읽기 결과를 버린다. 늦은 응답이 새 입력과 글자 수를 덮지 않는다.
- **Spreadsheet IF**: 선택하지 않은 분기의 0 나눗셈과 순환 참조 때문에 선택한 결과까지 오류가 되는 문제를 고쳤다. 조건 자체의 오류는 유지한다.
- **Spreadsheet 숫자 표시**: 설정별 `Intl.NumberFormat`을 재사용한다. 셀마다 로케일 포맷 설정을 다시 만드는 비용을 줄인다. 표시 문자열과 필터의 비교 값은 유지한다.
- **파비콘 요청**: HTTP 오류나 Content-Length 초과 응답의 본문을 취소한다. 사용할 수 없는 응답을 계속 받으면서 연결과 버퍼를 붙잡는 비용을 줄인다.
- **사용 통계 전환**: 워크플로·프로젝트를 바꾸기 전에 기존 id로 활성 구간을 마감한다. 이전 화면에서 보낸 시간과 키 입력이 다음 화면으로 넘어가지 않는다. 유휴 상태의 자동 전환은 새 활성 구간을 시작하지 않는다.
- **사용 통계 동의**: 수집을 켜거나 끌 때 시간 경계와 입력 횟수를 초기화한다. 수집을 끄고 있던 동안의 활동이 켠 뒤의 기록에 섞이지 않는다.

### 아키텍처

- main의 다운로드 관리자가 활성 경로 집합을 관리한다. Windows 예약 키는 절대 경로와 소문자로 정규화한다.
- `createFileDataStorage`는 파일별 대기열과 공유 폴더 장벽을 조합한다. 삭제·목록·복사는 앞선 작업을 기다리고 뒤의 작업을 막는다. 복사는 원본·대상 폴더를 함께 예약하며 같은 경로의 여러 저장소 인스턴스도 순서를 공유한다.
- `writeFileAtomic`은 일시적인 rename 잠금만 최대 4회 시도한다. 원본 파일에 직접 덮어쓰는 fallback을 없애고 실패를 IPC로 전달한다. 변경 검사 캐시는 성공한 쓰기만 반영하고 오래된 비동기 결과를 배제한다.
- 위젯 저장은 `withJson(withWriteRetry(setTextOnlyIfChanged(raw)))` 순서다. 앱 상태의 읽기·백업은 재시도 래퍼 밖에서 실패를 확인하여 기본값으로 원본이 덮이지 않게 한다.
- Note Markdown 편집기는 DOM 제거 대신 `destroy()`로 document 리스너까지 정리한다.
- Note는 읽기 세대 번호로 오래된 응답을 배제한다. Spreadsheet는 IF의 분기 평가를 지연하고 숫자 포맷 함수를 설정 변경 때만 만든다.
- `syncCurrent`는 현재 id 변경 전에 활성 구간을 마감한다. `startTelemetry`의 동의 구독은 새 `syncConsent`를 호출한다. 이미 동의한 상태에서 수집한 pending 이벤트는 유지한다.

### 까다로웠던 포인트

- 단순한 디스크 존재 확인은 다운로드 예약을 대신하지 못한다. 아직 파일이 생성되지 않은 동시 시작을 테스트해야 한다.
- `clear`를 파일별 대기열에만 넣으면 다른 키의 쓰기를 기다리지 못한다. 앞선 작업을 스냅샷으로 잡고 뒤에 접수된 작업에는 별도 장벽을 적용한다.
- Note는 포커스 여부를 읽기 시작 시점에만 검사하면 부족하다. 실제 응답이 도착하기 전에 사용자가 입력할 수 있다.
- IF는 미선택 분기를 계산하지 않아도 수식 문법은 검사해야 한다. 계산 오류와 잘못된 문법을 구분한다.
- 통계의 동의 게이트가 이벤트 추가만 막으면, 메모리에 누적된 비동의 구간이 나중에 기록될 수 있다.
- 성능 수치는 합성 숫자 26,000개를 포맷한 개별 함수 측정이다. 앱 전체 응답 속도나 실제 Electron 화면의 프레임 속도로 해석하지 않는다. 이 PC의 Node에서 실제 변경 전후 모듈을 각각 세 번 실행한 확인값은 705/695/729ms → 18/18/18ms였다 (고정 소수 2자리, 천 단위 구분자).

### 추가 재검토 (2026-10-25)

- 복제 준비 중 새로 생긴 다른 키의 미저장 값도 확인한다. 시작 시점의 키들만 성공했다고 오래된 디스크 내용을 복사하지 않는다.
- 앱 상태 저장 실패 뒤에도 마지막 요청 JSON을 유지한다. 타이머 제목 같은 런타임 변경이 재시도 횟수를 초기화하여 계속 쓰는 문제를 막는다. 실제 영속 값 변경이나 명시적 flush는 재시도를 재개한다.
- 프로젝트 관리자에서 복제한 뒤 삭제 표시한 대상은 복사하지 않는다. 취소한 복제의 디스크 오류 때문에 전체 저장이 중단되는 회귀를 막는다.
- 타이머 복원 전에 Start를 누르고 읽기가 실패하면 실행 중인 타이머도 정지한다. 오류 화면 뒤에 숨은 타이머가 알림을 울리지 않게 한다.
- Note는 편집을 시작한 저장소에 지연 저장한다. 공유 키 A에서 B로 바꿀 때 A의 마지막 입력이 B의 기존 내용을 덮는 문제를 막고, 삭제한 공유 키의 늦은 저장은 무시한다.
- 공유 키 삭제 시작부터 모든 저장소 clear와 상태 반영이 끝날 때까지 해당 키의 지연 쓰기를 막는다. 삭제 실패 시 차단을 해제하고 다시 편집할 수 있게 한다.

- 추가 재검토의 최종 검증: Jest 300 suites / 2,098 tests 통과, 세 surface 타입 검사·프로덕션 빌드 통과, lint 오류 0개(기존 경고 6개). 아래 메모리 수치는 Webpage 누수 수정 후의 1차 실측 기록이며, 후속 경합 수정은 별도 회귀 테스트로 검증했다.

### 검증과 Electron 실측 (2026-10-25)

- 1차 검증: 전체 Jest 300 suites / 2,089 tests, 세 surface 타입 검사, 프로덕션 빌드 통과. ESLint 오류 0개, 기존 경고 6개. 빌드는 번들 크기 경고 3개를 유지한다.
- Windows Electron 42.11.10 / Chromium 148.0.7778.280, 임시 데이터 프로필, 프로덕션 빌드. 두 워크플로우에 각각 Spreadsheet(1,000×26), Note, Webpage(로컬 두 탭), System Monitor, Clock, D-Day, Timer, To-Do, Calculator, File Explorer를 배치했다. Memory Saver 0, telemetry 꺼짐, 창 숨김·background throttling 해제 조건이다.
- 약 20초 워밍업 후 1초 간격 180회 전환, 90초 대기. 변경 전 298초, 후 295초 실행했다. 아래 최종 값은 대기 후 강제 GC 기준이다.

| 지표 | 수정 전: 초기 → 최종 | 수정 후: 초기 → 최종 |
|---|---:|---:|
| 호스트 JS heap (MiB) | 6.67 → 39.22 | 6.77 → 9.72 |
| DOM 노드 | 3,481 → 502,231 | 3,481 → 9,023 |
| 이벤트 리스너 | 269 → 8,889 | 269 → 365 |
| 최종 프로세스 / webContents | 6 / 3 | 6 / 3 |

- 수정 후 노드는 100회까지 3,481, 120·140회에는 11,791이었다. 최종 대기 구간에서는 9,023을 유지했다. 초기값과 완전히 같다는 결론이 아니라 매 전환에 비례한 누적 증가를 없앤 결과다. 수정 후 대기 CPU 지표(`app.getAppMetrics()` 프로세스 합)는 평균 약 0.16%였다.
- 변경 전후 전체 working set의 초기값부터 차이가 있었고 일부 이전 측정에는 별도 분리 프로브도 함께 실행했다. 전체 메모리·CPU의 개선율은 이 실행으로 단정하지 않는다. 숨김 창·로컬 페이지 결과이므로 실제 외부 사이트의 화면 지연이나 수시간 사용을 대신하지 않는다.
- 수집한 앱 예외·renderer 종료 이벤트는 없었다. 양쪽 실행의 stderr에는 webview 교체 시 Chromium Mojo 메시지가 있었다. 이 수치를 근거로 모든 내부 진단이 없었다고 주장하지 않는다.
- 로컬 원본 기록: `%TEMP%/freeter-runtime-audit-sWMSsH/report.json`(전), `%TEMP%/freeter-runtime-audit-vPSNVv/report.json`(후). 실행 스크립트는 `%TEMP%/freeter-runtime-audit.cjs`, 참조 분석 heap은 `%TEMP%/freeter-runtime-audit-eUnEkf/heap.heapsnapshot`이다. 임시 파일이므로 저장소에 포함하지 않는다.

**수정 파일**

- **수정**: `src/main/infra/{downloads/downloadManager,dataStorage/fileDataStorage,iconProvider/iconProvider}.ts`, `src/renderer/application/telemetry/{startTelemetry,telemetryCollector}.ts`, `src/renderer/widgets/note/widget.tsx`, `src/renderer/widgets/spreadsheet/{formula,grid}.ts`
- **추가 수정**: `src/common/{data/stateStorage,data/store,infra/dataStorage/setTextOnlyIfChanged}.ts`, `src/main/infra/utils/atomicFile.ts`, `src/renderer/init.ts`, `src/renderer/data/appStateStorage.ts`, `src/renderer/widgets/webpage/widget.tsx`, 복제 use case와 위젯 로더.
- **신규**: `src/common/infra/dataStorage/withWriteRetry.ts`.
- **테스트**: 원자적 쓰기·실패 전파·재시도·복사 순서·위젯 읽기 실패 회귀 테스트, main의 다운로드·저장소·아이콘 테스트, Note 테스트, Spreadsheet 수식·포맷 테스트, telemetryCollector 테스트 보강. `tests/renderer/application/telemetry/startTelemetry.spec.ts` 신규.
- **문서**: `docs/dev/{features-core,features-widgets,overview,pitfalls,decisions,procedures}.md`, `README.md`

## 98. System Monitor 지표 확장 *(2026-10-27)*

System Monitor 위젯이 CPU·RAM 외에 새 의존성 없이 얻을 수 있는 지표를 함께 표시한다. 기존 CPU·RAM 표시는 그대로다.

### 사용자 관점

| 행 | 표시 | 출처 |
|---|---|---|
| CPU | 전체 %와 막대 아래 코어별 세로 막대 (코어가 2개 이상일 때) | main `os.cpus()` |
| RAM | 기존과 같음 | main `os.totalmem`·`freemem` |
| Disk | 시스템 드라이브 사용률과 `사용량 / 전체` (읽기 실패 시 숨김) | main `fs.statfsSync` |
| Freeter | 앱 전체 프로세스 (Webpage 위젯 포함)의 CPU %와 메모리 | main `app.getAppMetrics()` |
| Battery | 잔량 %와 `Charging`/`On battery` (배터리가 있을 때만) | renderer `navigator.getBattery()` |
| Uptime | `3d 4h 12m` 형식의 시스템 가동 시간 | main `os.uptime()` |

행이 늘어 작은 위젯에서는 내용이 세로로 스크롤된다. 지표별 표시/숨김 설정은 없다.

### 아키텍처

- `SystemStats`에 `cpuCorePercents`, `appCpuPercent`, `appMemBytes`, `disk`, `uptimeSec`을 더했다. IPC 채널과 capability (`systemStats`)는 그대로다.
- main provider는 `getAppMetrics` 함수를 인자로 받는다. `index.ts`가 `() => app.getAppMetrics()`를 넘기므로 테스트는 electron을 mock하지 않는다.
- 배터리는 renderer에서 읽는다. `useBattery`가 `getBattery()`를 한 번 얻고 이벤트로 갱신하므로 폴링하지 않는다.
- 새 값도 기존 500ms 재사용 창 안에서 계산하므로 위젯이 여러 개여도 `getAppMetrics()`·`statfsSync()` 호출은 샘플당 1회다.

### 까다로웠던 포인트

- **Electron 단위 (Electron 42 실측)**: `percentCPUUsage`는 이미 전체 코어 기준 비율이다. 16코어 PC에서 코어 하나를 2초 동안 바쁘게 돌리면 약 5.9%가 나왔다. 그래서 코어 수로 나누지 않는다. `workingSetSize`는 KB다.
- **배터리 없음 판별**: Chromium은 배터리가 없는 PC를 "충전 중, 100%, chargingTime 0"으로 보고한다 (이 PC에서 실측). 완충 상태로 전원에 연결된 노트북도 같은 값이라 함께 숨겨진다. 의존성 없이 둘을 구별할 방법이 없다.
- **디스크 범위**: 시스템 드라이브 하나만 읽는다. 모든 드라이브를 순회하면 끊긴 네트워크 드라이브에서 호출이 멈출 수 있다고 판단했다 (추론).
- **스크롤과 가운데 정렬**: flex 컨테이너의 `justify-content: center`는 내용이 넘치면 위쪽을 스크롤로 닿을 수 없게 자른다. `safe center`로 바꿨다.
- `os.loadavg()`는 Windows에서 항상 `[0, 0, 0]`이라 넣지 않았다.

**수정 파일**

- **수정**: `src/common/base/systemStats.ts`, `src/main/infra/systemStatsProvider/systemStatsProvider.ts`, `src/main/index.ts`, `src/renderer/widgets/system-monitor/{index.ts,settings.tsx,systemMonitor.ts,widget.tsx,widget.module.scss}`
- **테스트**: `tests/main/infra/systemStatsProvider/systemStatsProvider.spec.ts` (코어별·앱 합산·디스크 실패), `tests/renderer/widgets/system-monitor/{systemMonitor,widget}.spec.ts(x)` (가동 시간 포맷, 새 행, 배터리 표시/숨김)
- **문서**: `README.md`, `docs/GUIDE.md`, `docs/dev/{features-widgets,overview,decisions}.md`

## 99. AI 제어 통로: freeter CLI와 MCP *(2026-11-07)*

> #122에서 제거했다. 아래는 기록이다.

실행 중인 Freeter를 외부 AI 에이전트 (Claude Code, Codex 등)가 다룰 수 있게 했다. 에이전트는 `freeter` CLI를 셸 명령으로 실행하거나, `freeter mcp`를 MCP 서버로 연결한다. 쓰기 작업은 Freeter가 확인 상자로 허용을 받은 뒤에만 실행한다. AI 인프라 설계 (`docs/specs/2026-11-07-ai-infra-design.md`)의 단계 1이다. 채팅, 터미널 위젯 같은 화면은 아직 없다.

### 사용자 관점

| 명령 | 동작 |
|---|---|
| `freeter actions [--json]` | 에이전트가 할 수 있는 작업 목록 |
| `freeter run <작업> [--input <JSON>]` | 작업 실행. 결과는 JSON으로 출력 |
| `freeter guide` | 에이전트용 사용법 (작업 목록 포함) |
| `freeter mcp` | stdio MCP 서버 (도구 이름은 `.`을 `_`로 바꾼 작업 id) |

- 작업 목록:
  - 읽기: `app.describe`, `widget.get`, `app.getSettings`
  - 프로젝트: `project.create/rename/delete/switch` (마지막 프로젝트는 지울 수 없다)
  - 워크플로: `workflow.create/rename/delete/switch`
  - 위젯: `widget.add/rename/delete/move/updateSettings` (설정 값은 위젯 타입의 `createSettingsState`가 검증한다)
  - 앱 설정: `app.updateSettings` (테마, 배경, 워크플로 바 위치와 폭, 다운로드 폴더). 사용 통계 동의 (`telemetry`), 전역 단축키, Memory Saver는 AI가 바꾸지 못한다.
  - 위젯 내용과 동작 (`<위젯 타입>.<작업>`): To-Do List 항목 조회·추가·완료·수정·삭제, Note 읽기·바꾸기·덧붙이기, Spreadsheet 셀 읽기·쓰기, Webpage 이동, Link Opener·File Opener 열기, Commander 명령 실행, Web Query 검색, Timer 시작·일시정지·재개·초기화.
- 위젯 작업은 위젯이 화면에 올라와 있을 때만 실행된다. 확인 상자에는 실행될 내용 (링크, 명령줄과 폴더)이 그대로 나온다. 사용자가 그 Note나 셀을 편집 중이면 AI 쓰기는 거절된다.
- 쓰기 작업마다 `An AI agent (via <출처>) wants to: <내용>` 확인 상자가 뜬다. 버튼은 Allow, Deny이고 기본값은 Deny다. 120초 안에 답이 없으면 상자를 닫고 거절한다. 창이 숨겨져 있으면 먼저 보인다.
- 확인 상자는 실행될 내용을 모두 보인다: 저장될 설정 값 (위젯 타입의 검증을 거친 뒤 바뀌는 값), 열 링크와 파일 전부, 실행할 명령줄. 4000자를 넘으면 자르지 않고 거절한다. Allow 뒤 문구를 다시 만들어, 기다리는 사이 내용이 바뀌었으면 실행하지 않는다. 요청한 쪽의 연결이 끊기면 (Ctrl+C, 에이전트 취소) 그 요청의 상자를 닫는다. 설정 창이 열려 있으면 쓰기를 거절한다 (그 창의 Save가 되돌리기 때문).
- 종료 코드: 0 성공, 1 작업 실패 (거절 포함), 2 사용법 오류, 3 Freeter 미실행.
- 설치본은 `<설치 폴더>\resources\bin\freeter.cmd` (Linux는 `resources/bin/freeter`)로 실행한다. 시스템 PATH에는 넣지 않는다. 저장소 실행은 `node build/cli.js`와 환경 변수 `FREETER_AI_ENDPOINT`를 쓴다.

### 화면 없이 먼저 만든 인프라

- **에이전트 실행기** (2026-11-09 제거, #100 참고): Freeter가 설치된 `claude`나 `codex`를 직접 실행해 AI Chat 위젯에 연결하던 부분이다. AI Chat과 함께 지웠다.
- **앱 안 터미널**: node-pty로 셸을 실행한다 (IPC `pty-*`). 셸에는 AI 제어 연결 정보와 (설치본에서) `freeter` 명령 폴더가 들어가, 그 안에서 실행한 에이전트도 Freeter를 다룰 수 있다.
- 두 기능을 쓰는 화면은 #100 (Terminal 위젯, AI Chat 위젯)이다. 한 줄 질문 화면은 아직 없다.

### 아키텍처

- **제어 서버 (main)**: `node:net`으로 Windows named pipe (`\\.\pipe\freeter-swh-<appDataDir 해시 12자>`) 또는 Linux 소켓 (`<appDataDir>/ai/control.sock`, 0600)을 연다. 줄 단위 JSON-RPC 2.0, 메서드는 `actions.list`, `actions.run` 두 개다. 연결 정보는 `<appDataDir>/ai/endpoint.json` (`pipe`, `token`, `pid`)에 쓰고 종료 때 지운다. 토큰은 실행마다 새로 만든다.
- **실행 위치 (renderer)**: 앱 상태와 use case가 renderer에 있으므로 main은 요청을 `ai-action-request` 알림으로 넘기고, renderer가 `ai-action-response` invoke로 답한다. main → renderer 요청-응답 방식은 이번에 처음 생겼다. 응답 대기는 150초.
- **작업 목록**: `AiAction` (`id`, `description`, `kind`, `inputSchema`, `parse`, `describe`, `run`). `parse`가 신뢰 경계의 입력 검증이고, `inputSchema`는 에이전트에게 보여 주는 문서다. 작업은 기존 sub use case를 조합한다.
- **확인 장치 (main)**: OS 메시지 상자에 `signal`을 넘겨 120초 뒤 실제로 닫는다. 확인은 한 번에 하나씩 차례로 띄운다.
- **CLI**: `build/cli.js`는 main webpack의 두 번째 entry다. `electron`을 import하지 않으므로 일반 Node와 `ELECTRON_RUN_AS_NODE=1`로 띄운 Freeter 실행 파일 양쪽에서 돈다. 래퍼는 `extraResources`로 `resources/bin`에 들어간다. MCP는 SDK 없이 직접 구현했다 (initialize, ping, tools/list, tools/call).

### 까다로웠던 포인트

- **확인 중복**: 기존 `deleteWorkflow`, `deleteWidget` use case는 자체 확인 상자를 띄운다. AI 작업이 이를 쓰면 확인이 두 번 뜬다. 그래서 `deleteWorkflowsSubCase`, `deleteWidgetsFromWidgetLayoutSubCase`를 직접 쓴다.
- **typecheck 사각지대**: `yarn test:typecheck`는 `tests/<surface>/tsconfig.json`만 검사한다. 테스트가 import하지 않는 `src/renderer/init.ts`는 검사되지 않고, production webpack 빌드도 타입 검사를 하지 않는다. `init()`에서 `createUseCases()` 안의 지역 변수를 참조한 실수가 런타임 `ReferenceError`로만 드러났다.
- **PowerShell과 GUI 실행 파일**: PowerShell에서 `Freeter-SWH.exe`를 직접 실행하면 출력과 종료 코드를 받지 못했다. `.cmd` 래퍼를 거치면 cmd와 PowerShell 모두 정상이다 (실측).
- **비정상 종료 뒤 남은 endpoint.json**: 죽은 pipe에 연결이 거절되므로 CLI는 "Freeter is not running"과 종료 코드 3으로 끝난다.
- **대기열의 확인과 시간 초과**: 확인 시간 제한을 상자가 뜬 때부터 세면, 앞 상자 뒤에서 기다린 요청은 bridge가 150초 시간 초과를 알린 뒤에도 Allow될 수 있다. 그러면 클라이언트는 실패로 알았는데 작업이 실행된다. 그래서 시간 제한은 요청이 도착한 때부터 센다 (최종 리뷰에서 발견).
- **끊긴 소켓과 MCP**: Node에서 destroy된 소켓에 쓰면 `'error'` 이벤트가 없어 호출이 끝나지 않는다. CLI는 끊긴 연결의 호출을 즉시 실패로 돌려주고, 오래 실행되는 `freeter mcp`는 다음 호출에서 `endpoint.json`을 다시 읽어 재연결한다. `tools/list`는 실패를 빈 목록 대신 오류로 돌려준다.
- **Linux 첫 실행**: 소켓 파일의 `ai/` 폴더를 listen 전에 만든다. 처음에는 endpoint 파일을 쓸 때만 폴더를 만들어서 첫 실행부터 계속 시작에 실패했다 (최종 리뷰에서 발견, CI의 Linux에서만 테스트가 돈다).
- **전체 코드 리뷰 (`/code-review max`)에서 고친 것**: 복제한 위젯이 원본의 exposedApi를 물려받아 AI 작업이 원본에서 실행됨, 정수 키로 확인 문구 앞을 채워 `injectedJS`를 숨길 수 있음, 확인 대기 중 바뀐 명령이 실행됨, 끊긴 요청의 확인 상자가 남음, Project Manager Save가 AI 변경을 되돌림, Spreadsheet 먼 행 쓰기로 앱 멈춤, Note의 없는 공유 키로 저장 중단, PowerShell에서 `--input` JSON 따옴표 손실, Web Query가 화면의 다른 워크플로 페이지를 이동, 창 포커스가 없는데도 Note 쓰기 거절, `freeter mcp` 연결 수명, 시작·새로고침 중 150초 대기, 실행기 stdin 오류와 exit 순서, 터미널 PATH 키 중복.
- **Codex 승인 정책**: `codex exec`는 MCP 도구 호출을 기본으로 막는다. `-c mcp_servers.<이름>.default_tools_approval_mode="approve"`가 필요하다. 확인은 Freeter가 받으므로 자동 승인으로 둬도 된다.
- **(후속, 2026-11-13) 시작 직후부터 닫혀 있던 AI 통로**: swh.28 설치본에서 모든 요청이 `not_ready`로 끝났다. 앱을 재시작해도 같았다. main은 앱 창의 `did-start-loading`마다 통로를 닫았고, 앱 화면은 ai-ready를 시작할 때 한 번만 보낸다. 앱 화면이 ai-ready를 보낸 뒤에도 이 이벤트가 와서 통로가 다시 열리지 않았다. 이제 앱 화면이 사라질 때만 닫는다. 새 문서가 main frame에 들어선 때 (`did-navigate`)와 화면 프로세스가 죽은 때 (`render-process-gone`)다. 이동 시작 (`did-start-navigation`)은 쓰지 않는다. 앱 창은 `will-navigate`로 일부 이동을 막으므로, 이동이 시작돼도 화면이 그대로일 수 있다 (코드 리뷰에서 발견). 닫을 때 진행 중인 요청은 timeout을 기다리지 않고 바로 `failed`로 끝나고, 확인 상자도 닫힌다. `not_ready`는 "아무것도 실행되지 않음"을 뜻하는데, Allow된 작업은 실행되고 응답만 사라졌을 수 있어서다. 앱 창이 없어 요청을 보내지 못하면 바로 `not_ready`로 끝난다. 이벤트 선택은 `closeAiWhenAppPageGoes` 테스트가 고정한다. `did-start-loading`을 일으킨 쪽은 확인하지 못했다 (Webpage 위젯이나 하위 frame의 로딩으로 추정). 수정한 빌드에서는 Webpage 위젯이 페이지를 불러오고 이동한 뒤에도 `app.describe`가 성공했다.

**수정 파일**

- **신규**: `src/common/ai/protocol.ts`, `src/main/infra/aiControlServer/{aiControlServer,endpoint}.ts`, `src/main/application/ai/aiActionBridge.ts`, `src/main/application/useCases/ai/confirmAiAction.ts`, `src/main/controllers/ai.ts`, `src/main/cli/{index,cli,mcp}.ts`, `src/renderer/base/ai/aiAction.ts`, `src/renderer/application/interfaces/aiControlProvider.ts`, `src/renderer/infra/aiControlProvider/aiControlProvider.ts`, `src/renderer/application/useCases/ai/runAiRequest.ts`, `src/renderer/application/useCases/ai/actions/{appActions,widgetActions,inputs}.ts`, `resources/bin/{freeter,freeter.cmd}`, `.gitattributes`
- **신규 (후속 단계)**: `src/renderer/application/useCases/ai/actions/{projectActions,settingsActions,widgetTypeActions}.ts`, `src/renderer/base/ai/widgetAiAction.ts`, `src/renderer/widgets/aiTrigger.ts`, `src/renderer/widgets/{to-do-list,note,spreadsheet,webpage,link-opener,file-opener,commander,web-query,timer}/aiActions.ts`, `src/common/ai/agent.ts`, `src/main/application/ai/aiAgentRunner.ts`, `src/main/infra/aiAgent/{agentCommand,agentEvents}.ts`, `src/main/application/terminal/terminalHost.ts`, `src/main/controllers/pty.ts`
- **수정**: `src/common/ipc/channels.ts`, `src/main/index.ts`, `src/renderer/init.ts`, `src/renderer/base/widgetType.ts`, 위 9개 위젯의 `index.ts`·`widget.tsx`, `webpack.main.config.js`, `electron-builder.config.js`, `package.json` (`node-pty`)
- **테스트**: `tests/common/ai/protocol.spec.ts`, `tests/main/infra/aiControlServer/*`, `tests/main/application/ai/aiActionBridge.spec.ts`, `tests/main/application/useCases/ai/confirmAiAction.spec.ts`, `tests/main/controllers/ai.spec.ts`, `tests/main/cli/{cli,mcp}.spec.ts`, `tests/renderer/application/useCases/ai/**`
- **문서**: `README.md`, `docs/GUIDE.md`, `docs/dev/{overview,decisions,pitfalls,features-core}.md`

## 100. Terminal 위젯 *(2026-11-09)*

앱 안에서 셸을 실행하는 위젯을 추가했다. 그 안에서 Claude Code·Codex를 실행하면 `freeter` 명령 (#99)으로 Freeter를 다룬다.

### 사용자 관점

- **Terminal 위젯** (`terminal`): 위젯 안에서 셸 (Windows는 PowerShell, 그 밖은 `$SHELL`)을 실행한다.
  - 설정: 셸 프로그램, 시작 폴더 (비우면 사용자 홈), 시작 명령 (셸이 뜬 뒤 입력할 명령, 예 `claude`).
  - 탭: 헤더의 +로 셸을 더 열고, 탭의 x로 닫는다 (편집 모드가 아니어도 된다; 마지막 탭은 닫지 않는다). 탭 이름은 셸이 정한 제목 (예: Claude Code), 없으면 `Shell 1`, `Shell 2`. 선택하지 않은 탭의 셸도 계속 돌고, 고르면 마지막 화면이 다시 보인다. 탭 목록은 앱을 다시 시작하면 하나로 돌아간다.
  - 액션 바: Restart Shell (선택한 탭에 적용).
  - 셸은 위젯 화면보다 오래 산다. Memory Saver가 워크플로를 내려도 셸은 계속 돌고, 돌아오면 마지막 화면을 다시 그린다.
  - 셸 안에는 AI 제어 연결 정보와 (설치본에서) `freeter` 명령이 들어 있어, 그 안의 Claude Code·Codex도 Freeter를 다룰 수 있다.
- **AI Chat 위젯은 넣었다가 뺐다** (2026-11-09): 설치된 Claude Code·Codex와 대화하는 위젯이었다 (swh.24에 포함). 실제로 써 보니 같은 CLI를 Terminal에서 쓰는 쪽이 훨씬 나아서 제거했다. 함께 지운 것: 에이전트 실행기 (#99의 `aiAgentRunner`, CLI별 프로토콜, `ai-agent-*` IPC), 위젯 API `aiAgent`, 의존성 `marked`. 이미 추가한 AI Chat 위젯은 "Unknown widget type"으로 보이고 지울 수 있다. 대화 기록 파일은 위젯 데이터 폴더에 남는다.

### 아키텍처

- 헤더 탭 (`setHeaderTabs`)에 선택 항목 `onAdd`·`addTitle` (탭 끝의 +)과 `onClose` (탭마다 x)를 더했다. Webpage처럼 넘기지 않는 위젯은 그대로다.
- 위젯 API 모듈 `pty` (`PtyProvider`). provider는 앱 수명 동안 IPC 리스너를 채널마다 하나 두고 터미널 id별 구독자에게 나눠 준다 (`subscribers`).
- 화면은 xterm.js (`@xterm/xterm` 6, `@xterm/addon-fit`, `@xterm/addon-webgl`). 모듈 수준 `sessionByWidget` (탭의 세션 키 → 터미널 id)이 셸을 화면과 분리한다.
- main: node-pty로 셸을 실행하고 (`terminalHost`), 터미널마다 화면 사본 (`@xterm/headless` 6, `@xterm/addon-serialize`)을 둔다. 키 입력은 `send`, 출력은 조용하던 뒤 첫 조각은 바로, 이어지는 조각은 16ms에 한 번 보낸다.

### 까다로웠던 포인트

- **설정 화면의 미리보기**: 위젯 설정 화면은 같은 위젯 id로 위젯 본문을 미리 그린다. Terminal 미리보기가 실제 셸에 붙으면 셸 크기가 미리보기 크기로 바뀌고, 닫은 뒤 원래 위젯은 크기를 되돌리지 않는다. 그래서 미리보기에서는 안내 문구만 그린다 (실제 앱 검증 중 발견).
- Terminal 성능 (2026-11-09, Paseo의 터미널 방식): 다시 붙을 때 쓰던 1MB 문자열을 조각마다 `(buffer + data).slice(-1MB)`로 갱신해서, main이 조각마다 최대 1MB를 복사했다. 측정 (TUI 같은 170바이트 조각 20,000개): 조각당 약 460~520µs에서 headless xterm으로 약 6~7µs. 함께 바꾼 것: 출력은 조용하던 뒤 첫 조각을 바로 보내고 이어지는 조각은 16ms에 한 번 (키 입력의 echo가 기다리지 않음; 뷰는 어차피 프레임마다 그리므로 더 잘게 나누지 않음), 키 입력은 `invoke` 대신 `send`, 그리기는 WebGL (안 되면 DOM, 뷰가 닫힐 때 컨텍스트를 돌려줌). 화면 사본은 스크롤백 1000줄이고 (120열 하나에 약 1.5MB, 추정), 직렬화와 크기 변경은 앞선 출력의 해석이 끝난 뒤 한다 (headless xterm은 쓰기를 나중에 나눠 해석한다; 바로 직렬화하면 빈 화면이었다). 비용: 모든 출력을 main이 해석한다 (TUI 조각당 약 6µs, 측정). Paseo의 별도 worker 프로세스와 밀림 대처 스냅숏은 넣지 않았다.
- **Start 버튼 제거** (2026-11-09): 처음 있던 Start Claude Code, Start Codex 버튼은 지웠다. node-pty는 Windows에서 앞에 있는 프로그램을 알려 주지 않아 셸 프롬프트를 출력으로 추측했는데, 추측이 틀리면 실행 중인 Claude Code에 `claude`가 입력됐다. 직접 입력하거나 시작 명령으로 같은 일을 한다.
- **설치 직후 환경** (2026-11-09): 설치 프로그램 (`msiexec`)이 띄운 Freeter는 사용자 PATH가 없고 `system32`에서 시작해서, Terminal 셸이 `claude`를 찾지 못하고 `system32`에서 시작했다. Windows main은 시작할 때 레지스트리의 PATH를 합치고 (`infra/env/windowsPath.ts`), 시작 폴더가 빈 Terminal은 사용자 홈에서 시작한다.
- **붙여넣기** (2026-11-09): xterm은 Ctrl+V를 셸에 `^V`로 보내서 붙여넣기가 되지 않았다. Ctrl+V는 브라우저의 붙여넣기로, 선택한 글이 있을 때의 Ctrl+C는 복사로 넘긴다 (Windows Terminal과 같다).
- **다시 붙는 화면과 탭 이름**: 출력에 번호를 붙여, 화면 사본을 기다리는 동안 나온 출력이 사라지거나 두 번 그려지지 않는다 (탭 전환마다 다시 붙는다). 탭 이름은 main의 화면 사본이 받은 셸 제목을 쓰므로, 보이지 않는 탭도 이름이 바뀐다.
- **AI가 띄운 Terminal**: "항상 허용"으로 확인 없이 실행된 쓰기가 새로 보이게 한 Terminal은 셸을 스스로 시작하지 않는다 (Restart Shell로 시작; decisions D77). 셸이 시작되는 도중 삭제된 위젯의 셸은 끝낸다. Restart Shell은 삭제 정리와 달리 위젯을 삭제로 표시하지 않는다.
- **리뷰**: AI Chat과 함께 `/code-review high`를 30여 회 돌렸다. 회차별 수정은 git 이력에, 남은 이유는 decisions (D76, D77)와 pitfalls에 있다. 사용자 결정 (2026-11-09): "항상 허용"에서 삭제는 묻지 않는다 (Terminal 삭제가 실행 중인 셸을 끝내는 것 포함), 다른 컴퓨터 경로 판정은 모든 문자열에 적용, upstream preload의 `removeListener` 결함 수정.

**수정 파일**

- **신규**: `src/renderer/widgets/terminal/{index.ts,settings.tsx,widget.tsx,widget.module.scss,icons/}`, `src/renderer/application/interfaces/ptyProvider.ts`, `src/renderer/infra/{ptyProvider,subscribers}/`, `src/renderer/application/useCases/widget/initWidgetDeleteHooks.ts`, `src/main/infra/terminal/headlessMirror.ts`, `src/main/infra/env/windowsPath.ts`, `src/common/helpers/escapeHtml.ts`, 의존성 `@xterm/xterm`, `@xterm/addon-fit`, `@xterm/addon-webgl`, `@xterm/headless`, `@xterm/addon-serialize`
- **수정**: `src/main/application/terminal/terminalHost.ts`, `src/main/controllers/pty.ts`, `src/main/index.ts`, `src/renderer/base/widgetType.ts` (`onDeleted`), `src/renderer/base/widgetApi.ts`, `src/renderer/application/useCases/widget/getWidgetApi.ts`, `src/renderer/init.ts`, `src/renderer/widgets/index.ts`, `src/renderer/base/state/ui.ts` (팔레트), `src/renderer/preload/index.ts`
- **삭제 (AI Chat 제거)**: `src/renderer/widgets/ai-chat/`, `src/renderer/infra/aiAgentProvider/`, `src/main/application/ai/{aiAgentRunner,agentEventCoalescer}.ts`, `src/main/infra/aiAgent/`, `src/common/ai/agent.ts`와 그 테스트
- **테스트**: `tests/renderer/widgets/terminal/`, `tests/renderer/infra/{ptyProvider,subscribers}/`, `tests/main/infra/{terminal,env}/`, `tests/main/application/terminal/terminalHost.spec.ts`, `tests/renderer/preload/index.spec.ts`

## 101. Spreadsheet 위젯 제거 *(2026-11-10)*

Spreadsheet 위젯을 제거했다. Add Widget 목록에서 사라지고, 이미 배치한 Spreadsheet는 `Unknown widget type`으로 표시된다. 편집 모드에서 삭제할 수 있다. 직접 구현한 표가 계속 기능이 모자랐고, 표 작업은 전용 앱이 낫다 (사용자 판단).

위젯의 구현 (수식 엔진, 그리드, 필터 메뉴), 아이콘, 테스트, 등록과 팔레트 항목을 제거했다. AI 작업 `spreadsheet.getCells`, `spreadsheet.setCells`도 위젯 타입과 함께 사라졌다. 이 위젯만 쓰던 외부 의존성은 없었다. AI가 타입이 지워진 위젯의 설정을 바꾸려 하면 `widget.updateSettings`가 "위젯 없음" 대신 "위젯 타입 없음"을 돌려준다. #96과 같이 기존 배치와 설정, 위젯 저장 데이터 (`widgets/<id>`)는 지우지 않으므로 코드 변경을 되돌리면 다시 쓸 수 있다.

**수정 파일**

- **삭제**: `src/renderer/widgets/spreadsheet/`, `tests/renderer/widgets/spreadsheet/`
- **수정**: `src/renderer/widgets/index.ts`, `src/renderer/base/state/ui.ts` (팔레트), `src/renderer/application/useCases/ai/actions/widgetActions.ts`, `jest.config.js` (src 안 spec이 없어져 renderer `roots`에서 `src/renderer/` 제거)
- **테스트**: `tests/renderer/widgets/theme.spec.ts` (Spreadsheet 전용이던 테마 변수 검사를 모든 위젯 SCSS로 넓힘), `tests/renderer/application/useCases/ai/actions/widgetActions.spec.ts`

## 102. Terminal 셸 선택, 링크, 확대·축소 *(2026-11-10)*

Terminal 위젯의 헤더에서 + 옆 ▾를 누르면 이 PC에서 찾은 셸 목록이 메뉴로 뜬다 (Windows: PowerShell 7, Windows PowerShell, 명령 프롬프트, Git Bash, WSL 중 있는 것). 고른 셸로 새 탭이 열리고, 그 탭의 Restart Shell도 같은 셸로 시작한다. +는 전처럼 설정의 셸로 탭을 연다. 설정의 Shell이 비어 있으면 Windows는 PowerShell 7 (`pwsh.exe`)이 있을 때 그것을 쓰고, 없으면 전처럼 Windows PowerShell을 쓴다. 출력의 URL은 Ctrl+클릭으로 기본 브라우저에서 연다. 그냥 클릭은 글 선택이다 (Windows Terminal과 같다). 설정 화면에서 Shell과 Start Folder 칸의 회색 안내 문구가 서로 바뀌어 있던 것도 바로잡았다.

확대·축소: Ctrl+= (또는 Ctrl++), Ctrl+-, Ctrl+마우스 휠로 글자 크기를 바꾸고, Ctrl+0으로 설정의 Font Size로 돌아간다 (Windows Terminal과 같다). 바꾼 크기는 위젯의 모든 탭에 적용되고 앱을 닫을 때까지 유지된다. 기본 크기는 새 설정 Font Size (기본 13, 6~48)이고, 바꾸면 셸을 다시 시작하지 않아도 바로 적용된다.

- main은 셸 목록이 처음 필요할 때 (기본 셸로 탭을 열거나 ▾ 메뉴를 그릴 때) 한 번 찾는다. 앱 시작은 기다리지 않는다. 레지스트리 PATH를 합친 뒤라서 (`infra/terminal/detectShells.ts`). PowerShell 7은 PATH와 `Program Files\PowerShell\7`, Git Bash는 `Program Files`, `Program Files (x86)`, `%LOCALAPPDATA%\Programs`의 `Git\bin\bash.exe`, WSL은 `System32\wsl.exe`가 있고 설치된 배포판이 있을 때 (`HKCU\...\Lxss`의 하위 키; `wsl.exe`는 Windows 11에 기본으로 있다). 그 밖의 OS는 `$SHELL`과 `/etc/shells` 중 있는 파일을 이름마다 하나씩 (merged-/usr의 `/bin/bash`와 `/usr/bin/bash`), tmux·screen·rbash 같은 셸 아닌 항목은 뺀다. ▾ 메뉴의 목록은 renderer가 한 번만 받아 둔다. 목록은 새 IPC `pty-shells`와 위젯 API `pty.shells()`로 넘긴다.
- 헤더 탭 API에 `addMenu` (메뉴 항목)를 더했다. 헤더가 ▾를 그리고 기존 OS 메뉴 (`showContextMenuUseCase`)로 띄운다.
- 확대·축소는 모듈 수준 `zoomByWidget` (위젯별, 설정 크기와의 차이)에 둔다. 위젯은 자기 설정을 바꾸지 못하므로 (설정 화면만 바꾼다) 저장하지 않는다. 키는 xterm의 `attachCustomKeyEventHandler`, 휠은 화면 상자에서 capture 단계로 받아 xterm의 스크롤과 페이지 확대보다 먼저 막는다. 크기를 바꾸면 `fit` 뒤 셸에 새 크기를 보낸다. Ctrl+-는 셸에 `^_`로 가지 않는다 (Windows Terminal과 같다). `^_` (readline·emacs의 undo, nano의 줄 이동)는 Ctrl+Shift+- (Ctrl+_)로 보낸다. Ctrl+휠은 휠 거리 100px (마우스 한 칸)마다 한 단계라서, 작은 이벤트를 많이 보내는 터치패드 핀치도 한 번에 끝까지 가지 않는다. 가로 휠은 확대·축소하지 않는다. 확대·축소는 지금 보이는 크기에서 한 단계 움직인다 (최대 크기를 넘게 올렸거나 기본 크기를 바꾼 뒤에도 한 번 누르면 바로 바뀐다). Font Size 칸은 입력 중에 범위로 자르지 않고, 범위 안의 값만 저장한다.
- 링크는 `@xterm/addon-web-links` 0.12.0. 위젯의 `requiresApi`에 `shell`을 더해 `openExternalUrl`로 연다.
- OSC 8 링크 (Claude Code처럼 프로그램이 글에 주소를 붙인 링크)도 Ctrl+클릭으로 연다. 보이는 글과 주소가 다를 수 있어 주소를 보여 주는 확인 상자 (Open Link, Cancel이 기본)를 거친다. 주소는 프로그램이 정하므로 `new URL(uri).href`로 정규화해 보여 주고 그 주소로 연다 (도메인은 punycode, 글자 방향 문자와 폭 없는 문자는 퍼센트 인코딩). 그대로 보여 주면 이런 문자로 다른 사이트처럼 읽히게 만들 수 있다. 전에는 그냥 클릭에 xterm 기본 확인 상자 ("Do you want to navigate to ...")가 떴고, 확인해도 메인 창이 `window.open`을 거부해 열리지 않았다 (xterm `linkHandler` 옵션).

**까다로웠던 포인트**

- 감지는 PATH를 합친 뒤에 해야 한다. 설치 프로그램이 띄운 앱은 사용자 PATH가 없어서, 먼저 감지하면 PATH에만 있는 pwsh를 놓친다.
- 알려진 설치 폴더만 본다. 다른 곳에 설치한 셸은 설정의 Shell 칸으로 쓸 수 있다. Git Bash는 인자 없이 띄우므로 로그인 셸이 아니다 (`~/.bashrc`는 읽는다).

**수정 파일**

- **신규**: `src/main/infra/terminal/detectShells.ts`, 의존성 `@xterm/addon-web-links`
- **수정**: `src/common/ipc/channels.ts`, `src/main/controllers/pty.ts`, `src/main/index.ts`, `src/renderer/base/widgetApi.ts`, `src/renderer/infra/ptyProvider/ptyProvider.ts`, `src/renderer/ui/components/widget/{widget.tsx,widgetViewModel.ts}`, `src/renderer/widgets/terminal/{index.ts,settings.tsx,widget.tsx}`
- **테스트**: `tests/main/infra/terminal/detectShells.spec.ts`, `tests/main/controllers/pty.spec.ts`, `tests/renderer/widgets/terminal/{widget,settings}.spec.ts`, `tests/renderer/ui/components/widget/widget.spec.tsx`

## 103. UI 접근성·가독성 정리 *(2026-11-11)*

전체 renderer UI를 layout, 접근성, 색, 글꼴, 문구, 모션 기준으로 검토하고 발견 항목을 고쳤다. 고친 내용:

- **이름과 포커스**: 프로젝트 선택 상자, 위젯 헤더의 탭 목록과 action bar에 스크린 리더용 이름을 붙였다. Calculator는 키보드로 포커스하면 포커스 링이 보인다. 설정 화면과 About은 스크린 리더에 대화상자 (`role="dialog"`, 제목이 이름)로 알려지고, 열면 포커스가 화면 안으로 가고, 닫으면 포커스가 연 버튼으로 돌아간다. About은 Esc로 닫힌다 (설정 화면은 Esc로 닫지 않는다: Cancel은 편집을 버린다). 위젯의 action bar (Settings, Delete, Maximize 등)는 Tab으로 갈 수 있다: 숨길 때 `visibility: hidden` 대신 `opacity: 0`과 `pointer-events: none`을 써서 버튼이 Tab 순서에 남고, 포커스가 가면 보인다. Edit Mode (위젯 본문이 inert)와 포커스를 받는 내용이 없는 위젯 (Clock 등)도 키보드로 간다. 숨은 동안은 마우스를 받지 않아 오른쪽 위 리사이즈 핸들을 가리지 않는다. Add Widget과 Paste Widget도 키보드로 쓸 수 있다: 각 트리거 바로 뒤에 그 목록이 와서 Tab이 트리거에서 검색칸과 항목으로 이어지고 (이전에는 트리거끼리만 오가 검색칸에 닿지 않았다), 항목에서 Enter나 Space를 누르면 클릭처럼 추가 (또는 붙여넣기)하고, Esc는 열린 목록을 닫는다.
- **이름과 도움말**: 회색 안내 문구 (placeholder)만 있던 입력란 (To-Do 추가·편집, Web Query, Note, Webpage 찾기, Note의 새 키, 설정의 두 번째 이후 명령·폴더·경로·URL 칸)에 사라지지 않는 이름을 붙였다. 글자가 보이는 버튼은 그 글자가 이름이다 (음성 제어로 보이는 대로 부를 수 있다; Timer 시작 버튼은 "Start 05:00"). 설정의 ? 도움말은 Tab으로 가서 읽을 수 있고 (키보드 포커스 때 글로도 보인다), label 밖으로 옮겨 컨트롤 이름에 섞이지 않는다.
- **숫자와 글꼴**: Timer, Note 글자 수, To-Do 개수, Webpage 찾기 카운터는 고정 폭 숫자 (`tabular-nums`)라서 바뀔 때 흔들리지 않는다. 모든 글꼴 스택에 `'Malgun Gothic', sans-serif`를 붙여 한국어가 정해진 글꼴로 보인다 (번들 Roboto에는 한글이 없다).
- **구조**: Projects·Apps 목록은 tab 안에 이름만 두고 action 버튼은 tab 옆에 둔다 (tab의 내용은 스크린 리더에 버튼으로 읽히지 않는다). 검색칸과 Add 버튼은 tablist 밖으로 옮겼다. Analytics 히트맵은 그림 (`role="img"`)으로, 사용이 많은 시간과 전환이 잦은 시간 세 개씩을 글로 알려 준다.
- **끌지 않고 옮기기**: 마우스로 끌어야만 하던 일을 메뉴와 버튼으로도 할 수 있다 (키보드는 컨텍스트 메뉴 키 또는 Shift+F10). Edit Mode에서 워크플로우 탭의 메뉴에 Move Left/Right (세로 바는 Up/Down), 셸프 항목의 메뉴에 Move Left/Right, 위젯의 메뉴와 More Actions에 Move (Left/Right/Up/Down)와 Resize (Wider/Narrower/Taller/Shorter, 한 칸씩)가 생겼다. To-Do 항목 메뉴에 Move Up/Down, Projects와 Apps 목록의 항목마다 위·아래 화살표 버튼이 생겼다.
- **가려지거나 잘리는 내용**: 탭이 헤더를 채워도 + 와 ▾가 hover action bar 아래로 가려지지 않는다 (탭이 있는 헤더는 action bar 자리를 끝에 남긴다). 워크플로우 아래쪽에 보이는 16행 밖의 위젯이 있으면 아래 가장자리에 얇은 줄이 보인다 (끝까지 스크롤하면 사라진다). 시간대가 많은 Clock의 위쪽 항목, 좁은 Webpage의 찾기 칸이 잘리지 않는다. 탭이 많아 스크롤되어도 Add Workflow 버튼은 바 끝에 붙어 보인다 (`position: sticky`). 작은 Timer는 Pause·Reset이 양옆으로 잘리지 않고 줄을 바꾸거나 스크롤되며, Webpage 로드 오류 화면의 Retry도 짧은 위젯에서 잘리지 않는다. 잘린 탭 이름, 위젯 이름, Add Widget 목록의 이름, Clock·D-Day 라벨, Analytics 창 제목 목록은 마우스를 올리면 전체가 보인다.
- **아이콘과 모션**: 위젯 헤더의 + / ▾ / 닫기와 Webpage 찾기 바의 ↑ / ↓ / 닫기를 글자 대신 앱 SVG 아이콘 (`add`, `arr-up`, `arr-down`, 새 `close-14.svg`)으로 그린다. 옆 action bar 아이콘과 굵기와 크기가 같다. ▾는 + 바로 옆에 붙어 한 묶음으로 보인다. 위젯 이동·크기 변경의 transition은 `all` 대신 `transform`, `width`, `height`만 움직이고 (테마 색 전환이 번지지 않는다), OS의 "동작 줄이기" (`prefers-reduced-motion: reduce`)가 켜져 있으면 위젯 이동과 System Monitor 막대가 움직임 없이 바뀐다. 로딩 스피너는 그대로 돈다 (진행 중이라는 표시라서).
- **Terminal 색**: Terminal 설정에 Theme (Dark / Light / Follow App, 기본 Dark)이 생겼다. 기본은 전처럼 어두운 바탕이고, Follow App이면 앱의 밝은·어두운 테마를 따른다 (swh.26에서는 설정 없이 앱 테마를 따라, 밝은 테마에서 흰 바탕이 되었다). 저장하면 열린 터미널에 바로 적용된다. 프로그램이 쓴 글자는 어떤 배경 위에서도 4.5:1 이상으로 보인다 (xterm `minimumContrastRatio: 4.5`가 칸마다 실제 배경에 맞춰 글자색을 옮긴다; 이전 기본 팔레트의 파랑은 검은 바탕에서 3.5:1). 팔레트도 기본 배경 위 글자색을 4.5:1 이상에서 시작한다. 오류 문구와 미리보기 문구도 테마 색을 쓴다. 새 공유 상태 슬라이스 `uiTheme` (`requiresState`)으로 테마를 받는다.
- **용어 통일**: 위젯·워크플로우 삭제 확인은 "Delete the "X" widget?" / "... workflow and all its widgets?"와 버튼 Delete Widget / Delete Workflow (Cancel이 기본)로 묻는다. 확인 상자는 한 helper (`confirmDialog`)를 쓴다. 설정 화면의 Ok는 OK로, 앱 설정 제목은 다른 설정처럼 Title Case로 (예: Download Folder), File Explorer 메뉴 (Open Containing Folder, Copy Name, Collapse All)와 추가 버튼 (Add URL, Add Tab, Add Command)도 Title Case로 맞췄다. Commander는 "command-line" 대신 Command, "Execute" 대신 Run, "Directory" 대신 Folder (Working Folder)를 쓴다. 말줄임표는 대화상자를 여는 명령에만 `…` 한 글자로 붙인다 (Add Widget·Paste Widget·Paste Workflow 하위 메뉴와 More Actions에서는 뺐다). Help 메뉴의 외부 링크는 원본 Freeter로 가므로 "Original Freeter ..."라고 부른다 (이전 "Check for updates..."는 이 포크의 업데이트 확인처럼 읽혔다). Analytics 페이지는 한국어로 통일했다 (시작·끝, 내보내기…, 사용 통계 모두 삭제). 사용 통계 모두 삭제는 브라우저 confirm (OK가 기본 버튼) 대신 페이지 안에서 묻고, 취소에 포커스가 있다 (Enter로 지워지지 않는다).
- **작은 다듬기**: 위젯의 둥근 모서리는 바깥 테두리보다 1px 작다 (3px). 팔레트·설정·About·Projects·Apps의 스크롤은 그 안에서 끝난다 (`overscroll-behavior: contain`). 팔레트 드롭다운은 고대비 모드에서도 테두리가 보인다. System Monitor 막대는 크기 대신 `transform`으로 움직인다. 화면 언어를 `<html lang="en">`으로 알린다. 로드하지 않는 굵기 600은 실제로 그려지는 700으로 적었다. 한국어 사용자 글 (To-Do 항목, 워크플로우 이름)은 낱말 중간이 아니라 띄어쓰기에서 줄을 바꾼다 (`word-break: keep-all`). 24~26px 제목은 가는 300 대신 400으로 쓴다. 완료한 To-Do 항목은 hover 때 나오는 삭제 버튼에 글 끝이 가리지 않는다. 설정의 회색 안내 문구는 지시 대신 예시를 보여 준다 (`https://example.com`, `e.g. npm run dev`). 도움말의 문법 오류를 고쳤다.
- **문구**: 제거된 위젯은 "Unknown widget type" 아래에 Edit Mode에서 지우라는 안내를 보여 준다. Analytics를 열지 못할 때 영어 안내와 다음 행동을 보여 준다. To-Do의 Delete Completed Items는 지울 개수를 묻고 확인한 뒤에만 지운다.
- **색 대비**: 테마에 불투명 글자색 `textSecondary`, `accentText`, `dangerText`를 더했다 (밝은·어두운 테마 모두 배경 대비 4.5:1 이상). 투명도를 넣은 색 (`componentColor60`, `primary60` 등)을 글자에 쓰던 Note·To-Do의 아래 줄, Calculator 연산자 키, D-Day 오늘 표시, 빈 화면 안내 문구, Note의 마크다운 표시 (어두운 테마에서 1.5:1이던 `#0000ff` 포함)를 새 색으로 바꿨다. Analytics 어두운 테마의 눌린 버튼은 흰 글자 대비가 4.5:1 이상인 채움색을 쓴다. 입력란·select·textarea·체크박스와 Calculator 키의 테두리는 배경 대비 3:1 이상 (밝은 `#909090`, 어두운 `#808080`; 이전 1.2~1.6:1)이고, 구분선은 그대로 연하다 (`textareaBorder`). System Monitor 막대는 알파 색 (1.7~1.8:1) 대신 불투명 `accentText`로 그린다. 어두운 테마 About의 링크는 4.41:1에서 `#3794FF` (5.37:1)로, Clock·D-Day·System Monitor의 작은 보조 글자와 설정 목록 번호는 투명도 대신 `textSecondary`로 그린다. 정의되지 않은 변수에 기대던 그림자와 테두리 (File Explorer 메뉴, Webpage 찾기 바, Calculator 키)는 새 `popupShadow`와 기존 토큰을 쓴다.

- 끌지 않는 이동은 새 use case `moveWorkflow`, `moveShelfItem`, `nudgeLayoutItem`이 한다. `nudgeLayoutItem`은 드래그와 같은 레이아웃 함수 (`moveLayoutItem`, `resizeLayoutItemByEdges`)를 써서 격자 경계, 위젯 타입의 최소 크기, 겹친 위젯 밀어내기가 드래그와 같다. Projects·Apps는 기존 순서 변경 use case에 한 칸 옮긴 목록을 넘긴다 (검색 중에도 전체 목록 기준).
- 위젯 API에 `confirm(message, okLabel)`을 더했다. 앱의 OS 메시지 상자 (`dialogProvider.showMessageBox`)로 묻는다. `window.confirm`은 renderer 스레드를 막아 다른 위젯이 모두 멈추므로 쓰지 않는다. 미리보기 위젯에서는 항상 false.
- 아래 가장자리 줄은 `scrollHeight`를 재지 않고 레이아웃 데이터 (`max(y+h)`와 보이는 행 수 16)로 구한 위젯 끝 위치와 스크롤 위치로 정한다. 위젯 이동은 transition이 있어서 그 순간 잰 `scrollHeight`는 늦다. 스크롤바는 upstream이 일부러 숨긴 것이라 (커밋 a8461d4) 그대로 둔다.

**까다로웠던 포인트**

- Delete Completed Items는 확인을 묻는 사이에 다른 위젯 (같은 공유 키)이나 AI 액션이 항목을 완료로 바꿀 수 있다. 그래서 물을 때의 id 중 아직 완료인 것만 지우고, 메뉴는 렌더 시점의 목록 대신 store의 현재 목록을 읽는다 (렌더 시점 목록으로 저장하면 그사이 추가된 항목이 사라진다).
- +가 있는 탭 헤더 (Terminal)는 탭 목록, +, ▾, action bar를 한 flex 줄로 놓는다 (탭 바는 `display: contents`). action bar는 숨어도 자리를 차지해서 hover 때 탭이 움직이지 않는다 (워크플로우 탭 바도 같은 방식). 줄어들 때는 스크롤되는 탭 목록 (`min-width: 0`)이 먼저 줄어서 + 와 ▾, action bar 버튼이 잘리지 않는다 (탭 목록이 0이 되고도 모자라면 오른쪽 끝이 잘린다). 드래그·리사이즈 중 (`dont-show-action-bar`, 앱 전체에 붙는다)에도 자리는 그대로 둔다. 비우면 그동안 모든 탭 위젯의 탭이 움직인다. +가 없는 탭 헤더 (Webpage)는 자리를 남기지 않는다: 가릴 +가 없고, 탭 폭을 잃을 이유가 없다.

**수정 파일**

- **신규**: `src/renderer/ui/assets/images/appIcons/close-14.svg`, `src/renderer/application/useCases/{workflowSwitcher/moveWorkflow,shelf/moveShelfItem,worktable/nudgeLayoutItem}.ts`, `src/renderer/helpers/confirmDialog.ts`, `src/renderer/widgets/terminal/theme.ts`
- **수정**: `src/renderer/base/widgetApi.ts`, `src/renderer/application/useCases/widget/getWidgetApi.ts`, `src/renderer/base/state/shared.ts` (`uiTheme` 슬라이스), `src/renderer/application/useCases/{widget/deleteWidget,workflowSwitcher/deleteWorkflow,appMenu/initAppMenu}.ts`, `src/common/base/dialog.ts` (`noLink`), `src/renderer/index.ejs`, `src/renderer/ui/components/{app,applicationSettings,projectManager,appManager,workflowSwitcher,topBar/shelf}/*`, 위젯 10여 개의 `settings.tsx`·`widget.tsx`·`widget.module.scss` (commander, file-explorer, file-opener, link-opener, web-query, timer, terminal 포함), `src/renderer/init.ts`, `src/renderer/application/useCases/analytics/openAnalytics.ts`, `src/renderer/ui/components/{widget,palette,projectSwitcher,about,basic/{actionBar,modalScreen,settingsScreen},worktable/widgetLayout}/*`, `src/renderer/ui/components/app/uiTheme/themes/{light,dark}.ts`, `src/renderer/widgets/{calculator,clock,d-day,note,to-do-list,webpage}/*`, `src/renderer/analyticsPage/*`, `src/renderer/widgets/system-monitor/widget.module.scss`, `src/renderer/widgets/appModules.ts` (`SvgIcon`, `close14Svg`)
- **테스트**: `tests/renderer/application/useCases/{workflowSwitcher/moveWorkflow,shelf/moveShelfItem,worktable/nudgeLayoutItem}.spec.ts` (신규), `tests/renderer/widgets/to-do-list/contextMenu.spec.ts` (신규), `tests/renderer/ui/components/basic/modalScreen.spec.tsx` (신규), `tests/renderer/ui/components/basic/names.spec.tsx` (신규), `tests/renderer/widgets/terminal/theme.spec.ts` (신규), `tests/renderer/ui/components/app/uiTheme/contrast.spec.ts` (신규: 두 테마의 글자 4.5:1, 컨트롤 경계 3:1을 계산해 지킨다), `tests/renderer/widgets/to-do-list/widget.spec.ts`, `tests/renderer/ui/components/widget/widget.spec.tsx`, `tests/renderer/ui/components/worktable/widgetLayout.spec.tsx`, `tests/renderer/application/useCases/widget/getWidgetApi.spec.ts`, `tests/renderer/widgets/setupSut.tsx`

## 104. Webpage 페이지 번역 *(2026-11-12)*

Webpage 위젯의 action bar에 번역 버튼 ("文A" 아이콘, 툴팁 Translate to Korean)이 생겼다. 오른쪽 클릭 메뉴에도 같은 항목이 있다. 누르면 페이지의 글자가 그 자리에서 한국어로 바뀐다. 레이아웃, 링크, 이미지, 스타일은 그대로다. 번역이 켜진 동안 버튼은 눌린 모양 (`aria-pressed`, Edit Mode 토글과 같은 스타일)으로 보이고, 다시 누르면 원문으로 돌아간다. 메뉴 항목은 눌린 모양이 없어서 이름이 Show original로 바뀐다. 실패 알림은 오류 색 (`--freeter-dangerText`)으로 보인다. 생성형 AI는 쓰지 않는다: 크롬 번역과 같은 Google 번역 서버를 쓴다.

- 번역은 탭 (webview)마다 따로 켠다. 켠 동안 같은 origin (scheme, host, port) 안에서 다른 페이지로 가면 새 페이지도 번역한다. 다른 origin으로 가면 번역이 꺼진다 (`www.`나 하위 도메인이 달라도 다르다): 이후의 사내 페이지나 로그인 페이지 글자를 묻지 않고 밖으로 보내지 않기 위해서다. 번역 도중 페이지가 바뀌어도 다른 origin의 글자는 보내지 않는다. origin이 없는 페이지 (file:, data:)는 URL 전체로 비교한다.
- 페이지가 나중에 그리는 글자 (SPA의 새 화면, 무한 스크롤, 채팅)도 번역한다. 페이지가 글자를 바꾸면 0.5초 조용해진 뒤 (계속 바뀌는 페이지는 2초 안에) 새 글자만 번역한다.
- 코드 (`code`, `pre`, `kbd`, `samp`), 입력란 (`input`, `textarea`, `select`, contenteditable), `script`·`style`, SVG·MathML, `translate="no"`·`.notranslate` 아래 글자는 번역하지 않는다. 한 덩어리가 4000자를 넘는 글자도 그대로 둔다.
- 번역 중에는 왼쪽 아래에 "Translating..."이 보인다. 서버 오류, 응답 없음 (15초), 로딩 중이 아닌 페이지의 스크립트 오류이면 페이지를 원문으로 되돌리고 "Couldn’t translate this page"를 4초 보여 준다.
- 한 번 번역한 문장은 앱이 켜져 있는 동안 main이 기억한다 (최대 5000개). 같은 글자를 다시 쓰는 페이지는 요청을 다시 보내지 않는다.
- 한 번에 최대 20묶음 (글자 노드 약 10000개)까지 번역한다. 그보다 긴 페이지의 나머지는 페이지 글자가 다시 바뀔 때 이어서 번역한다.
- 번역할 글자는 Google 서버 (`translate.googleapis.com`)로 간다. 크롬 번역과 같은 조건이다.

구조:

- **페이지 쪽** (`src/renderer/widgets/webpage/translate.ts`): `executeJavaScript`로 넣는 세 스크립트. collect는 `TreeWalker`로 글자 노드를 모아 한 묶음 (최대 500개, 50000자)을 돌려주고 `window.__freeterTranslate.pending`에 둔다. apply는 그 노드의 `nodeValue`만 바꾼다 (HTML로 넣지 않는다). 노드 앞뒤 공백은 직접 보존한다. restore는 바꾼 노드 중 페이지가 그 뒤 건드리지 않은 노드만 원문으로 돌린다. 첫 collect가 `MutationObserver`를 붙이고, 글자가 생기면 `console.log` 표식 (`TRANSLATE_MUTATION_MARKER`)으로 위젯에 알린다 (확대·찾기와 같은 신호 방식).
- **위젯** (`widget.tsx`): `runTranslate`가 collect → `widgetApi.translate.translateTexts` → apply를 묶음이 빌 때까지 (최대 20번) 돈다. webview마다 한 번에 하나만 돌고, 도는 중에 온 요청 (새 페이지, 새 글자)은 `again`으로 이어서 돈다.
- **main** (`translate-texts` IPC): `translateTextsUseCase`가 입력을 검사하고 (문자열 배열, 500개, 합계 50000자, 하나 4000자 상한; `src/common/base/translate.ts`), `translateProvider`가 Google 무료 엔드포인트 (`translate_a/t?client=gtx`)에 POST한다. 요청은 Electron `net.fetch`라서 시스템 프록시를 따른다. 100문장 또는 본문 40KB씩 나눠 동시에 보낸다. 500문장 (각 약 60자)을 잰 결과, 5개 동시 요청은 120~190ms, 차례로 보내면 510~750ms, 한 요청은 170ms~3.3초였다 (2026-11-12). 새 위젯 API 모듈 `translate`를 Webpage의 `requiresApi`에 넣었다.

**까다로웠던 포인트**

- Google 번역 웹사이트 위젯 (`element.js`)을 페이지에 넣는 방식은 버렸다. 페이지의 CSP가 외부 스크립트를 막는 사이트 (GitHub 등)에서 동작하지 않는다. 크롬은 분리된 실행 공간 (isolated world)에서 돌려 CSP를 피하지만, 그 안에서도 스크립트가 `<script>` 태그를 만들면 페이지 쪽에서 실행되어 다시 막힌다 (추정). 요청을 main에서 보내면 CSP와 CORS가 상관없다.
- 서비스는 입력을 HTML로 읽는다. `<b>` 같은 글자가 사라지므로 `format=html`로 보내며 `&`, `<`, `>`를 escape하고, 응답의 엔티티 (`&quot;` 등)를 풀어서 넣는다. 앞뒤 공백은 잘라서 돌려주므로 노드의 앞뒤 공백을 따로 붙인다 (안 그러면 인라인 요소 사이 단어가 붙는다).
- 많은 사이트가 배포판에서 `console.log`를 빈 함수로 바꾼다. 그러면 신호가 오지 않아 나중에 그린 글자가 번역되지 않는다. dom-ready에서 `console.log`를 먼저 잡아 두고 (`translateLogCaptureJs`) 신호에 쓴다.
- 페이지가 떼었다가 다시 붙이는 노드 (탭 패널, 가상 목록)도 원문으로 돌려야 한다. 그래서 바꾼 노드 목록 (`done`)에서 떨어진 노드를 지우지 않는다. 대신 오래 켜 둔 페이지는 지워진 글자 노드를 Show original이나 페이지 이동 때까지 붙잡는다.
- apply가 바꾼 글자도 `MutationObserver`에 잡힌다. apply 끝에 `takeRecords()`로 버려야 번역이 끝없이 반복되지 않는다. 숫자만 바뀌는 변화 (시계, 카운터)는 신호를 보내지 않는다.
- 번역 서버가 실패하면 일부만 번역된 페이지를 남기지 않고 원문으로 돌린다. 사용자가 이미 끈 뒤에 늦게 온 실패는 알리지 않는다.
- 실제 webview에서 사이트별 동작은 확인하지 못했다 (작업 환경에서 Electron 창을 띄울 수 없었다). 페이지 스크립트는 jsdom에서, 서버 응답 형태는 실제 엔드포인트에서 확인했다 (2026-11-12).

**수정 파일**

- **신규**: `src/common/base/translate.ts`, `src/main/application/interfaces/translateProvider.ts`, `src/main/application/useCases/translate/translateTexts.ts`, `src/main/controllers/translate.ts`, `src/main/infra/translateProvider/translateProvider.ts`, `src/renderer/application/interfaces/translateProvider.ts`, `src/renderer/infra/translateProvider/translateProvider.ts`, `src/renderer/widgets/webpage/translate.ts`, `src/renderer/widgets/webpage/icons/translate.svg`
- **수정**: `src/common/ipc/channels.ts`, `src/main/index.ts`, `src/renderer/base/widgetApi.ts`, `src/renderer/application/useCases/widget/getWidgetApi.ts`, `src/renderer/init.ts`, `src/renderer/widgets/webpage/{index.ts,widget.tsx,actionBar.ts,contextMenu.ts,actions.ts,icons/index.ts}`
- **테스트**: `tests/main/infra/translateProvider/translateProvider.spec.ts`, `tests/main/application/useCases/translate/translateTexts.spec.ts`, `tests/main/controllers/translate.spec.ts`, `tests/renderer/widgets/webpage/translate.spec.ts` (신규), `tests/renderer/widgets/webpage/{widget,actionBar}.spec.ts`, `tests/renderer/widgets/setupSut.tsx`, `tests/renderer/application/useCases/widget/getWidgetApi.spec.ts`

## 105. File Explorer 하위 폴더 검색 *(2026-11-13)*

File Explorer의 검색이 펼치지 않은 하위 폴더까지 찾는다. 검색창에서 한글을 입력해도 글자가 깨지지 않는다.

- `Ctrl+F` 또는 action bar의 Search 버튼 (돋보기)을 누르면 트리 위에 검색창이 열린다. 입력이 0.25초 멈추면 등록한 폴더 전체 (모든 하위 폴더)에서 이름에 검색어가 들어간 파일과 폴더를 찾는다. 대소문자는 구분하지 않는다.
- 결과는 트리 대신 목록으로 보인다. 각 줄은 이름과 위치 (`Documents/2026/q3`처럼 등록 폴더 이름부터)를 보여 준다. 위·아래 화살표로 고르고 Enter나 더블클릭으로 연다. 파일은 기본 앱으로, 폴더는 탐색기로 열린다. `Esc`를 누르면 검색창이 닫히고 트리로 돌아간다.
- 결과는 200개까지 보여 준다. 이 한도에 걸리면 "Showing the first N matches. Type more to narrow the search."라고 알린다.
- 디스크 작업을 제한하려고 한 번에 50,000개 항목까지만 확인한다. 이 한도에 걸리면 결과가 0개여도 "No matches." 대신 "Stopped early: ... Register smaller folders to search everything."이라고 알린다. 검색어를 늘려도 확인하는 항목은 같으므로 좁히라고 안내하지 않는다.
- 다음 검색 결과가 올 때까지 이전 결과 목록을 그대로 두고 "Searching…"을 보여 준다 (목록이 깜빡이지 않음).
- (후속, 2026-11-13) 결과 줄에도 트리와 같은 오른쪽 클릭 메뉴가 있다: Open (폴더는 Open in File Explorer), Open Containing Folder (파일), Copy Path, Copy Name. 키보드에서는 결과를 고르고 `Shift+F10`이나 메뉴 키로 연다. 메뉴의 `Esc`는 메뉴만 닫고 검색창으로 돌아간다. 트리 메뉴와 결과 메뉴는 같은 `EntryMenuButtons` 컴포넌트를 쓴다.
- (후속, 2026-11-13) AI 작업 `file-explorer.search { widgetId, query }`: AI 에이전트가 같은 검색을 쓴다. 결과는 `{ hits: [{ name, path, isDirectory, location }], limit }`이다. 읽기 작업이라 확인 상자가 없다. 위젯은 `exposeApi({ fileExplorer: { search } })`로 지금 설정 (폴더, 숨김 파일)의 검색을 내보낸다. 위젯이 메모리 세이버로 내려가 있으면 `not_ready`다. 찾은 파일 이름과 경로는 에이전트의 회사로 전송된다 (Note 본문을 읽을 때와 같다). AI 검색도 검색창과 같은 대기열 (`searchRunRef`)을 거쳐, main의 탐색이 한 번에 하나만 돈다.
- (후속, 코드 리뷰) 결과 메뉴는 창 가장자리에서 창 안으로 당겨 그리고 (`useLayoutEffect`로 그리기 전에), 스크롤하거나 포커스가 메뉴 밖으로 나가면 닫힌다. 결과 줄의 오른쪽 클릭은 `stopPropagation`한다. 위젯 틀이 같은 이벤트로 편집 모드 메뉴 (위젯 삭제·복사)를 함께 띄웠다.
- "Show hidden files" 설정을 따른다. 끈 상태에서는 `.`으로 시작하는 항목과 그 안을 찾지 않는다.

구조:

- main `fsProvider.search`가 등록 폴더들을 얕은 단계부터 차례로 (너비 우선) 읽는다. `node_modules`처럼 깊고 큰 폴더가 한도를 다 쓰기 전에 모든 등록 폴더의 위쪽 단계를 먼저 본다. 같은 단계의 폴더는 16개씩 동시에 읽는다. 이름과 검색어는 NFC로 맞추고 소문자로 비교한다.
- 결과의 `limit`은 멈춘 한도 (`results`, `scanned`, 없으면 null)다. 결과마다 등록 폴더 아래 위치 (`folder`)를 main이 `path.relative`로 계산해 보낸다.
- 겹치는 등록 폴더 (`C:\Work`와 `C:\Work\Docs`, 같은 폴더 두 번)는 폴더마다 한 번만 읽는다. 같은 파일이 두 번 나오지 않는다.
- 위젯은 검색을 한 번에 하나만 보낸다. main의 탐색은 중간에 멈출 수 없으므로, 띄엄띄엄 입력해도 탐색 여러 개가 동시에 돌지 않게 앞 검색이 끝난 뒤 최신 입력만 보낸다.
- `searchFiles` use case가 신뢰 경계다. 등록 폴더 목록 (문자열 배열, 100개 이하, 빈 값 없음)과 검색어 (200자 이하)를 검사하고, 한도 (`fsSearchMaxResults`, `fsSearchMaxScanned`)를 정한다.
- IPC `fs-search` → 위젯 API `fs.search(roots, query, opts)`. 결과의 `rootIndex`로 위젯이 위치 글자를 만든다 (`treeModel.ts` `hitLocation`).
- 위젯은 라이브러리 검색을 끈다 (`search: false`). 검색창은 일반 `<input>`이고 결과 목록은 `listbox`다 (`aria-activedescendant`로 고른 줄을 알린다).

**까다로웠던 포인트**

- 라이브러리 (`@pierre/trees`) 검색은 이미 불러온 (펼친) 노드만 거른다. 입력란도 IME 조합 (`isComposing`)을 막지 않아 한글이 글자마다 다시 걸러지며 깨졌다 (CHANGES #31). 그래서 트리를 거르는 대신 디스크를 직접 찾는 검색으로 바꿨다.
- 한글 조합을 끝내는 Enter나 화살표가 결과를 열거나 옮기면 안 된다. 검색창의 keydown은 `isComposing`이면 무시한다.
- macOS는 파일 이름을 분해형 (NFD)으로 돌려준다. 입력한 한글 (NFC)과 그대로 비교하면 맞지 않으므로 둘 다 NFC로 바꾼다.
- `readdir`의 `withFileTypes` 항목은 링크 자체를 설명한다. 그래서 링크된 폴더는 폴더로 보이지 않고, 들어가지 않는다 (링크로 도는 무한 반복 방지).
- 느린 이전 검색의 답이 나중에 오면 버린다. 답에 검색어와 설정을 묶은 키를 붙여, 지금 입력과 키가 다르면 "Searching…"으로 본다.
- 결과 줄을 클릭하면 포커스가 검색창을 떠나 화살표, Enter, Esc가 듣지 않았다. 줄의 `mousedown` 기본 동작을 막아 포커스를 검색창에 둔다. Esc로 닫을 때는 포커스를 위젯 (`tabIndex=-1`)으로 옮겨 `Ctrl+F`가 다시 동작하게 한다.
- 선택한 줄로의 스크롤은 선택이나 목록이 바뀔 때만 한다. 렌더마다 하면 사용자가 휠로 내린 목록이 되돌아간다.
- 위 항목들은 코드 리뷰 (`/code-review high`)에서 찾았다.

**수정 파일**

- **신규**: `src/main/application/useCases/fs/searchFiles.ts`, `src/renderer/widgets/file-explorer/icons/search.svg`, `src/renderer/widgets/file-explorer/aiActions.ts` (후속)
- **수정**: `src/common/base/fs.ts`, `src/common/ipc/channels.ts`, `src/main/application/interfaces/fsProvider.ts`, `src/main/infra/fsProvider/fsProvider.ts`, `src/main/controllers/fs.ts`, `src/main/index.ts`, `src/renderer/application/interfaces/fsProvider.ts`, `src/renderer/infra/fsProvider/fsProvider.ts`, `src/renderer/base/widgetApi.ts`, `src/renderer/application/useCases/widget/getWidgetApi.ts`, `src/renderer/widgets/file-explorer/{widget.tsx,widget.module.scss,treeModel.ts,icons/index.ts}`
- **테스트**: `tests/main/application/useCases/fs/searchFiles.spec.ts` (신규), `tests/main/infra/fsProvider/fsProvider.spec.ts`, `tests/main/controllers/fs.spec.ts`, `tests/renderer/infra/fsProvider/fsProvider.spec.ts`, `tests/renderer/application/useCases/widget/getWidgetApi.spec.ts`, `tests/renderer/widgets/file-explorer/{widget.spec.tsx,treeModel.spec.ts}`, mock (`tests/{main,renderer}/infra/mocks/fsProvider.ts`, `tests/renderer/widgets/setupSut.tsx`)

## 106. 새 버전 알림 *(2026-11-13)*

설치한 Freeter가 새 버전이 나온 것을 알려 준다. 시작하고 10초 뒤, 그리고 켜 둔 동안 하루에 한 번 GitHub에서 이 포크의 최신 릴리스를 확인한다. 지금 버전보다 새 버전이면 OS 알림 ("Freeter-SWH 2.8.0-swh.30 is available")을 띄우고, 알림을 누르면 그 릴리스의 다운로드 페이지가 브라우저에서 열린다.

- 같은 버전은 한 번만 알린다. 알림을 넘긴 사용자에게 매일 다시 묻지 않는다. 더 새 버전이 나오면 다시 알린다.
- 자동으로 설치하지는 않는다. 릴리스가 MSI·zip이고 자동 업데이트에 필요한 `latest.yml`이 없다.
- 저장소에서 띄운 앱 (`yarn dev`, `yarn prod:run`)은 확인하지 않는다.
- 인터넷이 안 되거나 GitHub가 요청을 막으면 (시간당 60회 제한) 조용히 넘어가고 다음 확인 때 다시 시도한다.
- 알린 버전은 알림을 실제로 띄운 뒤에만 기억한다. 시스템이 알림을 띄우지 못하면 (`Notification.isSupported()`가 false) 다음 확인 때 다시 시도한다. use case는 타이머에서 돌므로 저장 오류를 포함해 어떤 실패도 밖으로 던지지 않는다.

구조:

- main `releaseProvider` (`infra/releaseProvider/`)가 `https://api.github.com/repos/w1010k/FreeterBySwh/releases/latest`의 `tag_name`을 읽는다. `net.fetch`라 시스템 프록시를 따르고, 15초 제한이 있다. `releases/latest`는 초안과 pre-release를 건너뛰므로 CD가 만드는 중인 초안은 알리지 않는다.
- `checkForUpdate` use case가 태그를 지금 버전 (`app.getVersion()`)과 비교한다 (`isNewerVersion`: `major.minor.patch` 다음 `-swh.N`). 알린 버전은 appDataStorage의 `update-notified` 키에 남긴다.
- 알림은 Electron `Notification`이다. 알림 객체를 모듈 변수에 붙잡아 둔다. 붙잡지 않으면 클릭 전에 GC로 사라져 클릭이 동작하지 않을 수 있다.

**까다로웠던 포인트**

- 태그는 네트워크에서 온다. 버전 모양 (`v2.8.0-swh.30`)이 아닌 태그는 알리지 않는다. 열 주소는 응답의 URL을 쓰지 않고 저장소 주소와 태그로 직접 만든다 (`encodeURIComponent`).

**수정 파일**

- **신규**: `src/main/application/interfaces/releaseProvider.ts`, `src/main/infra/releaseProvider/releaseProvider.ts`, `src/main/application/useCases/update/checkForUpdate.ts`
- **수정**: `src/main/index.ts`
- **테스트**: `tests/main/application/useCases/update/checkForUpdate.spec.ts`, `tests/main/infra/releaseProvider/releaseProvider.spec.ts` (신규)

## 107. Webpage 이미지 복사 *(2026-11-13)*

Webpage 위젯에서 이미지를 오른쪽 클릭하면 **Copy image**가 있다. 누르면 페이지에 보이는 이미지가 클립보드에 들어가서, 메신저나 문서에 바로 붙여 넣을 수 있다. 메뉴 순서는 Save image as…, Copy image, Copy image address다.

- 이미지를 다시 내려받지 않고 페이지가 그린 것을 복사한다. 그래서 `blob:`·`data:` 이미지와 로그인해야 보이는 이미지도 복사된다.

구조:

- `copyImageAt(x, y)`는 `WebContents`에만 있고 `<webview>` 태그에는 없다 (그래서 upstream과 #38에서 주석으로 남겨 두었다). renderer가 webview의 `getWebContentsId()`와 오른쪽 클릭 위치 (`context-menu` 이벤트의 `x`, `y`)를 보내고, main이 `webContents.fromId(id).copyImageAt(x, y)`를 부른다.
- 새 IPC `copy-image-at-into-clipboard` → 위젯 API `clipboard.copyImageAt(webContentsId, x, y)`.
- id는 renderer가 보내는 값이다. use case가 정수 id와 유한한 좌표인지 검사하고, provider는 대상이 webview guest (`getType() === 'webview'`)일 때만 복사한다. 앱 화면 자체는 대상이 아니다.

**수정 파일**

- **신규**: `src/main/application/useCases/clipboard/copyImageAtIntoClipboard.ts`
- **수정**: `src/common/ipc/channels.ts`, `src/main/application/interfaces/clipboardProvider.ts`, `src/main/infra/clipboardProvider/clipboardProvider.ts`, `src/main/controllers/clipboard.ts`, `src/main/index.ts`, `src/renderer/application/interfaces/clipboardProvider.ts`, `src/renderer/infra/clipboardProvider/clipboardProvider.ts`, `src/renderer/base/widgetApi.ts`, `src/renderer/application/useCases/widget/getWidgetApi.ts`, `src/renderer/widgets/webpage/contextMenu.ts`
- **테스트**: `tests/main/application/useCases/clipboard/copyImageAtIntoClipboard.spec.ts`, `tests/renderer/widgets/webpage/contextMenu.spec.ts` (신규), `tests/main/controllers/clipboard.spec.ts`, `tests/main/application/useCases/clipboard/*.spec.ts`, `tests/renderer/infra/clipboardProvider/clipboardProvider.spec.ts`, `tests/renderer/application/useCases/widget/getWidgetApi.spec.ts`, `tests/renderer/widgets/setupSut.tsx`

## 108. 데이터 백업과 복원 *(2026-11-13)*

File 메뉴에 **Back Up Data…**와 **Restore Data…**가 생겼다. PC를 바꾸거나 데이터가 망가졌을 때, 데이터 폴더를 직접 찾아 복사하지 않고 메뉴로 옮길 수 있다.

- **Back Up Data…**: 저장할 폴더를 고르면 그 안에 `Freeter-SWH backup 2026-11-13 153012` 폴더를 만들고 프로젝트, 워크플로, 위젯 배치와 설정 (`app`), 위젯 데이터 (`widgets`, `shared`: Note, To-Do 등), 창 위치 (`window`)를 복사한다. 끝나면 위치를 알려 주고 Open Folder로 열 수 있다.
- **Restore Data…**: 백업 폴더를 고르면 만든 날짜와 버전을 보여 주고 확인을 받는다. **Restore and Restart**를 누르면 Freeter가 다시 시작하면서 데이터를 백업으로 바꾼다. 바뀌기 전 데이터는 데이터 폴더 옆 `freeter-data-before-restore <시각>` 폴더에 남는다.
- 사용 기록 (`telemetry`, Analytics의 원본, 수십 MB가 될 수 있다)과 AI 제어 연결 정보 (`ai`)는 백업하지 않는다. 복원해도 이 PC의 사용 기록은 그대로다.
- 백업 폴더가 아닌 폴더를 고르면 거절한다. 백업 표시 파일 (`freeter-backup.json`)은 복사가 다 끝난 뒤 마지막에 쓴다. 그래서 중간에 실패한 백업은 복원 대상이 되지 않는다. 실패한 백업 폴더는 지운다.
- 데이터 폴더나 그 안의 폴더를 저장 위치로 고르면 거절한다 (자기 안으로 복사하거나 살아 있는 데이터 사이에 백업이 생긴다).

구조:

- main `infra/appDataBackup/`이 파일 작업을 한다 (`write`, `readInfo`, `apply`, `setPending`, `takePending`). use case는 `useCases/appDataBackup/`의 `backUpAppData`, `restoreAppData`, `applyPendingRestore`다. IPC는 `back-up-app-data`, `restore-app-data`이고, renderer는 `appDataBackupProvider`로 부른다.
- 복원은 실행 중에 하지 않는다. Restore Data는 `<appData>/freeter-swh/restore-pending.json`에 백업 위치를 적고 `app.relaunch()` + `app.quit()` 한다. 다음 시작에서 main이 데이터를 읽기 전에 (`createFileDataStorage` 앞) 그 파일을 한 번 꺼내 복원한다. 실행 중에 바꾸면 renderer의 지연 저장 (5초)과 위젯 저장이 복원한 파일을 덮어쓸 수 있다.
- 백업 전에 renderer가 지연 중인 앱 상태와 위젯 데이터 저장을 먼저 보낸다 (`flushAppData`). 쓰기는 기다리지 않으므로 best effort다.

**까다로웠던 포인트**

- 복원 도중 실패하면 반쯤 바뀐 데이터가 남으면 안 된다. `apply`는 항목마다 현재 것을 옆 폴더로 옮긴 뒤 백업을 복사하고, 실패하면 복사한 항목을 지우고 옮긴 항목을 되돌린 뒤 오류를 낸다. 시작 시 복원이 실패하면 현재 데이터로 시작하고 메시지를 보여 준다. 복원 요청 파일은 한 번만 꺼내므로, 실패한 복원을 매번 다시 시도하지 않는다.
- 백업 폴더 이름의 시각에 `:`를 쓰지 않는다 (Windows 폴더 이름에 쓸 수 없다). 이미 있는 폴더에는 쓰지 않아 예전 백업과 섞이지 않는다.
- 백업은 앱이 실행 중일 때 만든다. 위젯 데이터는 `<key>.tmp`에 쓴 뒤 이름을 바꿔 저장하고, 항목이 지워지기도 한다. 그래서 `fs.cp` 대신 직접 복사하며 (`copyLive`) `.tmp` 파일은 건너뛰고, 복사하는 사이 사라진 파일은 빼고 계속한다. `cp`는 목록을 읽은 뒤 사라진 파일에서 백업 전체가 실패했다 (코드 리뷰에서 발견).
- 되돌리기의 각 단계는 앞 단계가 실패해도 계속한다. 다 되돌리지 못하면 오류 메시지에 남은 데이터의 위치 (옆 폴더)를 적는다. 복원 요청 파일을 지우지 못하면 (잠긴 파일) 복원하지 않고 알린다. 그대로 복원하면 시작할 때마다 다시 복원된다. 이 실패들이 앱 시작을 막지 않는다.

**수정 파일**

- **신규**: `src/main/application/interfaces/appDataBackup.ts`, `src/main/infra/appDataBackup/appDataBackup.ts`, `src/main/application/useCases/appDataBackup/{backUpAppData,restoreAppData,applyPendingRestore,backupStamp}.ts`, `src/main/controllers/appDataBackup.ts`, `src/renderer/application/interfaces/appDataBackupProvider.ts`, `src/renderer/infra/appDataBackupProvider/appDataBackupProvider.ts`
- **수정**: `src/common/ipc/channels.ts`, `src/main/index.ts`, `src/renderer/application/useCases/appMenu/initAppMenu.ts`, `src/renderer/init.ts`
- **테스트**: `tests/main/infra/appDataBackup/appDataBackup.spec.ts`, `tests/main/application/useCases/appDataBackup/appDataBackupUseCases.spec.ts` (신규), `tests/renderer/application/useCases/appMenu/initAppMenu.spec.ts`

## 109. Webpage 위젯의 새 창 요청 처리 보완 *(2026-11-13)*

Webpage 위젯 안 페이지가 새 창을 열려고 했는데 열리지 않으면, 이제 위젯 위에 알림 바가 뜬다. 빈 창을 먼저 열고 나중에 주소를 넣는 사이트 (로그인, 결제, 인쇄 흐름)는 앱 안 팝업으로 동작한다.

- **빈 창**: `window.open('', '_blank')`나 `about:blank`로 여는 창은 앱 안 팝업으로 연다. 전에는 기본 브라우저로 보낼 주소가 없어 조용히 버렸고, 페이지는 `null`을 받았다. 일부 사이트는 이때 "팝업이 차단되었습니다"를 띄운다. 빈 팝업의 제목은 연 페이지의 origin이다 (페이지가 써 넣은 내용이 앱 창처럼 보이지 않게).
- **알림 바**: 아래 두 경우에 위젯 위쪽에 알림 바가 뜬다. 닫기 버튼으로 닫거나, 페이지가 이동하면 사라진다.
  - 페이지가 앱 링크를 열려고 할 때. 새 탭 요청이든, 자기 화면이나 iframe을 앱 링크로 이동하든 (`location.href = 'zoommtg:…'`, Zoom·Teams 참가 페이지가 흔히 쓰는 방식) 같다. Zoom (`zoommtg:`, `zoomus:`), Teams (`msteams:`), Slack (`slack:`), Webex (`webex:`), 전화 (`tel:`) 링크는 **Open <스킴> link** 버튼으로 사용자가 직접 열 수 있다. 그 밖의 스킴 (`file:`, `ms-*`, `search-ms:` 등)은 알리기만 한다.
  - 팝업 5개 한도: 웹 주소면 **Open in browser** 버튼으로 기본 브라우저에서 연다.
- 기본 브라우저로 보내는 새 탭 링크는 전처럼 알림 없이 브라우저로 간다.
- 알림 바의 열기 버튼은 바가 뜬 뒤 0.5초가 지나야 눌린다. 알림 바가 떠 있는 동안 페이지의 새 요청은 무시하고 (주소 바꿔치기 방지), 닫은 뒤 3초 동안도 무시한다 (계속 다시 띄우기 방지).
- 한계: 빈 창으로 여는 "새 탭" 링크 (`window.open().location = url`)도 기본 브라우저가 아니라 앱 안 팝업으로 열린다. 페이지가 열린 창을 계속 쓰려는지 링크만 열려는지 구분할 방법이 없어서, 열리는 쪽을 택했다 (D81).

재현 (로컬 테스트 페이지, 개발 앱의 Webpage 위젯, 사용자 클릭 없이 실행):

| 시험 | 수정 전 | 수정 후 |
|---|---|---|
| `window.open('', '_blank')` 후 주소 지정 | `null` | 앱 안 팝업 |
| `window.open('about:blank', '_blank', 'width=…')` | 앱 안 팝업 | 앱 안 팝업 |
| `window.open('zoommtg://…')` | `null` (알림 없음) | `null` + 알림 바 |
| `location.href = 'zoommtg://…'` (리뷰 후 추가) | 알림 없음 | 알림 바 (화면 캡처로 확인) |

구조:

- main `infra/browserWindow/windowOpenPolicy.ts` `decideWindowOpen`이 새 창 요청을 판정한다 (`external`, `popup`, `blocked`). `attachWindowOpenHandler`는 판정대로 실행하고, `blocked`면 `reportBlockedRequest`가 앱 화면에 `webpage-window-blocked` (`[webview webContentsId, url, reason]`)를 보낸다. 같은 함수를 세션 권한 처리기 (`registerPermissionHandler`의 콜백)도 쓴다: 페이지가 자기 frame을 앱 링크로 옮기면 `openExternal` 권한 요청이 오고, 거절할 때 알린다. 팝업 안에서 막힌 요청도 위젯의 webview id로 보낸다 (`guestIdOf`). 32KB가 넘는 URL은 빈 문자열로 보내 버튼 없이 알린다.
- 팝업 한도 (`maxPopupsPerGuest`)는 `common/ipc/channels.ts`에 두고 main과 알림 문구가 같이 쓴다.
- renderer `init.ts`가 이를 `WEBPAGE_WINDOW_BLOCKED_EVENT`로 다시 보내고, id가 같은 Webpage 위젯이 알림 바를 그린다 (줌·홈 이벤트와 같은 방식). 문구와 버튼은 `windowBlockedEvents.ts` `describeBlockedWindow`가 정한다.
- 버튼은 기존 위젯 API `shell.openExternalUrl`을 쓴다. 이 API는 스킴을 검사하지 않으므로 (Link Opener의 앱 링크용), 무엇을 열지는 `describeBlockedWindow`만 정한다. 원문 대신 파싱한 주소 (`URL.href`)를 연다. 열 수 있는 앱 링크 목록은 `isOpenableAppLink` (`common/helpers/isAllowedExternalUrl.ts`)다.

**까다로웠던 포인트**

- 앱 링크는 #88에서 페이지가 스스로 열지 못하게 막은 것이다. 페이지가 여는 경로는 그대로 막고, 사용자가 알림 바의 버튼을 누를 때만 연다 (크롬의 "외부 프로그램 열기" 확인과 같은 모델). 버튼 문구에 스킴을 그대로 보여 준다. 목록 밖의 앱 프로토콜은 프로그램을 실행하거나 로컬 파일을 열 수 있어 (`ms-msdt:` 등) 버튼을 주지 않는다.
- 코드 리뷰에서 고친 것: 같은 frame의 앱 링크 이동은 알림이 없었다, 페이지가 알림을 커서 아래 띄워 두 번째 클릭으로 앱을 열 수 있었다 (0.5초 잠금), 알림 반복과 주소 바꿔치기, 2048자에서 자른 주소를 버튼이 열었다, 한도 5의 하드코딩.
- 사용자 클릭이 있는 경우는 직접 눌러 보지 않았다. 판정 함수가 사용자 제스처를 보지 않으므로 결과는 같을 것으로 본다 (D60: Electron이 판정 정보를 주지 않는다).

**수정 파일**

- **신규**: `src/main/infra/browserWindow/windowOpenPolicy.ts`, `src/renderer/widgets/webpage/windowBlockedEvents.ts`
- **수정**: `src/main/infra/browserWindow/browserWindow.ts`, `src/main/infra/permissions/permissionHandler.ts`, `src/main/index.ts`, `src/common/ipc/channels.ts`, `src/common/helpers/isAllowedExternalUrl.ts`, `src/renderer/init.ts`, `src/renderer/widgets/webpage/{widget.tsx,widget.module.scss}`
- **테스트**: `tests/main/infra/browserWindow/windowOpenPolicy.spec.ts`, `tests/renderer/widgets/webpage/windowBlockedEvents.spec.ts` (신규), `tests/renderer/widgets/webpage/widget.spec.ts`, `tests/main/infra/permissions/permissionHandler.spec.ts`

## 110. 테마 추가, 시스템 설정 따르기, 밝게/어둡게 전환 단축키, 테마 색 제목 표시줄 *(2026-11-14)*

테마가 2개 (Light, Dark)에서 10개로 늘었다. 설정의 테마 목록에 **System**이 생겼고, `Ctrl`/`Cmd`+`Shift`+`L`로 밝은 테마와 어두운 테마를 오간다. Windows와 Linux에서는 창의 제목 표시줄과 메뉴 바도 테마 색으로 그린다.

- **테마**: 밝은 테마는 Light, Solarized Light, Catppuccin Latte. 어두운 테마는 Dark, One Dark, Nord, Tokyo Night, Dracula, Catppuccin Mocha, Solarized Dark. 설정 > User Interface Theme에서 고른다. 기본값은 전처럼 Light이고, 저장된 설정은 바꾸지 않는다.
- **System**: OS의 앱 모드 (Windows의 "앱 모드", macOS의 모양)에 맞춰 Light나 Dark를 쓴다. 실행 중에 OS 설정을 바꾸면 따라 바뀐다.
- **전환 단축키** (View > Appearance > Switch Light/Dark Theme, `CmdOrCtrl+Shift+L`): 짝이 있는 테마는 짝으로 간다 (Solarized Light ↔ Dark, Catppuccin Latte ↔ Mocha). 짝이 없으면 Light나 Dark로 간다. 한 번 더 누르면 원래 설정으로 돌아온다 (One Dark → Light → One Dark, System → Light → System). 이 기억은 앱을 끄면 사라지고, 그 사이에 설정 화면이나 AI로 테마를 바꾸면 지워진다. 돌아갈 설정이 지금 화면과 같은 테마를 보여 주면 (System인데 그 사이 OS 모드가 바뀜) 돌아가지 않고 반대 종류로 간다. 설정 화면이 열려 있으면 그 화면의 값도 같이 바꿔서, OK를 눌러도 전환이 남는다. Webpage 위젯에 포커스가 있으면 페이지가 먼저 키를 받는다. 페이지가 이 키를 쓰면 (`preventDefault`, Google Docs의 왼쪽 정렬 등) 테마는 그대로이고, 쓰지 않으면 테마가 바뀐다.
- **Terminal 위젯**: 설정 Theme의 Follow App은 앱 테마의 종류 (밝음, 어두움)에 맞는 Light나 Dark 팔레트를 쓴다. Terminal의 Theme 선택지는 전처럼 Dark, Light, Follow App이다.
- **AI 작업** `app.updateSettings`의 `uiTheme`도 `system`과 새 테마 id를 받는다.
- **제목 표시줄과 메뉴 바** (Windows, Linux): OS의 제목 표시줄을 숨기고 앱이 직접 그린다. 바탕은 상단 바 색, 글자는 본문 글자색이다. 최소화·최대화·닫기 버튼은 OS가 그리고, 그 바탕색과 기호색도 테마를 따른다. 웹 페이지 (Webpage 위젯)는 앱 테마의 영향을 받지 않는다.
  - 메뉴 이름 (File, Edit, View, Help)을 누르면 그 메뉴가 열린다. 열린 메뉴 목록은 OS 기본 모양이다.
  - 키보드: Alt를 눌렀다 떼면 메뉴 이름으로 포커스가 가고, ←/→로 옮기고 Enter나 ↓로 연다. Esc는 원래 자리로 포커스를 돌려준다. Alt+밑줄 글자 (Alt+F 등)는 그 메뉴를 바로 연다. 단, 포커스된 요소가 그 키를 쓰면 (Terminal은 Alt+F 등을 셸로 보냄) 메뉴를 열지 않는다. 글자는 키 위치 (`KeyboardEvent.code`)로 보므로 한글 입력 중에도 동작한다. 메뉴 단축키 (`Ctrl+E` 등)는 그대로다.
  - 바 가운데에 창 제목을 보인다. 저장소 실행은 "Freeter-SWH (dev)"다 (#80, `ProcessInfo.appName`).
  - 전체 화면에서도 바가 남는다.
  - 빈 곳을 끌면 창이 움직이고, 두 번 누르면 최대화된다 (OS 처리).
  - View > Appearance > Hide Menu Bar: 메뉴 이름을 숨긴다 (창 버튼이 있어 바 자체는 남는다). Alt를 누르면 다시 보인다.
  - macOS는 OS 제목 표시줄과 화면 위 메뉴를 그대로 쓴다.

구조:

- `base/uiTheme.ts`: 테마 id 목록과 테마마다 종류 (`kind`)와 짝 (`pair`). 설정 값 `UiThemeSetting`은 테마 id나 `'system'`이다. `resolveUiThemeId(설정, OS 모드)`가 보여 줄 테마를 정하고 (알 수 없는 값은 Light), `toggledUiThemeId`가 전환할 테마를 정한다. 설정 목록은 `uiThemeSettings` (System이 맨 앞).
- 새 테마의 색: `ui/components/app/uiTheme/themes/named.ts`의 `createTheme(팔레트)`. 팔레트 14색 (사이드바, 작업판, 위젯, 테두리, 글자, 강조 등)으로 테마 키 129개를 만든다. 반환 타입이 `typeof darkTheme`이라 테마 키가 늘면 컴파일이 실패한다. Light, Dark는 기존 손으로 고른 값 그대로다.
- OS 모드: `ui.systemThemeKind` (런타임 전용, 저장 안 함). `init.ts`가 시작할 때 `matchMedia('(prefers-color-scheme: dark)')`로 넣고, 저장 상태를 읽은 뒤 `change` 이벤트로 `setSystemThemeKindUseCase`를 부른다. Electron `nativeTheme.themeSource` 기본값 `system`이라 main 쪽 코드는 없다.
- 보여 줄 테마는 `appViewModel` (CSS 변수)과 공유 상태 슬라이스 `uiTheme` (Terminal)가 같은 `resolveUiThemeId`로 정한다.
- 제목 표시줄: main `createRendererWindow`가 macOS가 아니면 `titleBarStyle: 'hidden'`과 `titleBarOverlay` (높이 `appTitleBarHeight` 30px, `src/common/base/titleBar.ts`)로 창을 만든다. renderer `ui/components/titleBar`가 `ui.appMenuLabels` (런타임 전용, `initAppMenu`가 메뉴를 만들 때 넣음)로 메뉴 이름을 그리고, 열 때 `popup-app-menu` (메뉴 순번, x, y)로 main에 맡긴다. main은 `Menu.getApplicationMenu().items[i].submenu.popup`으로 열고 닫힐 때 응답한다. 창 버튼 색은 `set-title-bar-colors` → `setTitleBarOverlay`. 앱 화면, 설정 같은 전체 화면, 셸프 위젯 상자는 CSS 변수 `--app-title-bar-height`만큼 아래에 놓인다 (TitleBar가 보일 때만 넣음).
- 전환: `useCases/uiTheme/toggleUiTheme.ts`. 마지막 전환 (`from`, `to`)을 메모리에 들고, 현재 설정이 `to`와 같으면 `from`으로 돌아간다. store 구독으로 `uiTheme`이 `to`가 아닌 값이 되면 기억을 지운다.

**까다로웠던 포인트**

- 테마 원본 색 그대로는 대비 기준 (글자 4.5:1, 입력란 테두리 3:1)에 못 미치는 색이 있었다 (Solarized Light의 보조 글자·테두리·강조, Catppuccin Latte의 링크·빨강, One Dark·Nord·Dracula의 빨강 등). 기준을 넘을 만큼만 글자색 쪽으로 옮겼다. `contrast.spec.ts`가 이제 모든 테마를 검사하고, 본문 글자 (`componentColor`)와 기본 버튼 글자도 검사한다.
- 처음에는 위젯 배경을 작업판 배경과 같게 두어서 Nord, Dracula에서 위젯 경계가 흐렸다 (화면 캡처로 발견). 기본 Dark처럼 사이드바, 작업판, 위젯 배경을 3단계로 나눴다.
- 창이 화면에 보이지 않으면 (`document.visibilityState === 'hidden'`, 예: 화면 잠김) 렌더러가 프레임을 그리지 않아 `prefers-color-scheme`의 `change` 이벤트가 오지 않는다 (`matches`는 바로 바뀐다). 이때 System 테마는 창이 다시 보일 때 바뀐다 (추정: Chromium이 미디어 쿼리 변경을 렌더링 갱신 때 알린다). `--disable-features=CalculateNativeWinOcclusion`으로 띄우면 잠긴 화면에서도 `visible`이고, 그때는 이벤트가 바로 와서 테마가 바뀌었다.
- 메뉴 accelerator는 webview에 포커스가 있으면 닿지 않는다. 첫 코드 리뷰 뒤 main이 webview의 Ctrl+Shift+L을 받아 넘기게 했다가, 두 번째 리뷰 뒤 되돌렸다: 웹 페이지 (Google Docs 왼쪽 정렬 등)가 이 키를 못 받았다. 되돌린 뒤 개발 앱에서 보니, 페이지가 처리하지 않은 키는 앱 화면으로 넘어가 메뉴 단축키가 동작했다 (Nord → Light). 페이지가 `preventDefault`한 키는 넘어가지 않았다 (테마 그대로, 페이지가 키를 받음). `webContents.sendInputEvent`로 확인.
- 코드 리뷰에서 고친 것: 설정 화면을 연 채 전환하고 OK를 누르면 전환이 사라졌다, 돌아가기 기억이 다른 경로의 테마 변경 뒤에도 남았다, macOS 안내 문구, 팔레트와 `uiThemeDataById`의 종류 이중 기재 (이제 `createTheme(id, 팔레트)`가 종류를 `uiThemeDataById`에서 읽는다), Dracula 테두리가 사이드바 색과 같았다.
- 제목 표시줄을 Window Controls Overlay API (`navigator.windowControlsOverlay`, CSS `env(titlebar-area-*)`)로 판단했더니, 개발 앱에서 TitleBar가 그려지지 않았고 앱 화면의 `top: env(titlebar-area-height)`도 0이었다. 나중에 만든 요소에서는 `env()`가 30px였다. 페이지가 처음 그려질 때 이 값이 준비되지 않았고, 그 뒤의 변경이 기존 스타일과 React 구독에 닿지 않은 것으로 본다 (추정). 그래서 플랫폼 (`isMac`)으로 판단하고, 높이는 고정 CSS 변수로 넣는다.
- `titleBarStyle: 'hidden'`이어도 앱 메뉴는 설정된 채라서 메뉴 단축키가 동작한다 (개발 앱에서 `Ctrl+Shift+L`, `Ctrl+E` 확인). 숨긴 OS 메뉴 바가 Alt로 다시 나오지 않도록, main `setAutoHide`는 macOS가 아니면 자동 숨김을 끈 상태로 둔다.
- Alt만 눌렀다 뗐는지는 capture 단계의 keydown과 mousedown으로 판단한다. 처음에는 bubble 단계에서만 보아서, Terminal에서 Alt+F (xterm이 전달을 멈춤)나 Alt+클릭 뒤 Alt를 떼면 포커스가 메뉴로 갔다. Alt를 오래 눌러 자동 반복이 와도 Alt만 누른 것으로 본다 (OS 메뉴 바와 같음).
- "macOS가 아니면 앱이 제목 표시줄을 그린다"는 규칙은 main `infra/browserWindow/appTitleBar.ts`의 `hasAppTitleBar` 한 곳에 있다. 창 옵션, 앱 메뉴 provider, renderer (`ProcessInfo.hasAppTitleBar`)가 이 값을 쓴다.
- 앱 화면을 내리는 `--app-title-bar-height`는 `useLayoutEffect`로 첫 화면을 그리기 전에 넣는다. 셸프 위젯 상자의 높이 제한도 이 높이를 더한다 (`appTitleBarOffsetPx`).
- 메뉴가 열린 동안 옆 메뉴 이름에 마우스를 올려도 메뉴가 바뀌지 않는다. 열린 메뉴 안에서 ←/→로 옆 메뉴로 가지도 않는다 (OS 팝업 메뉴라서).
- 참고한 다른 편집기의 테마 기능 중 코드 블록 구문 색, 다이어그램 색, 내보내기 색은 Freeter에 해당 기능이 없어 넣지 않았다.

확인 (개발 앱, `yarn prod:run`, CDP와 PrintWindow 화면 캡처): Dracula와 Light의 제목 표시줄과 창 버튼 색, 메뉴 이름 클릭으로 File 메뉴 열림과 닫힘, Alt로 포커스 이동과 Esc, Alt+V로 View 열림, 메뉴 바 숨김에서 Alt로 다시 보임 (OS 메뉴 바는 안 나옴), `Ctrl+E` 단축키, 설정 화면이 제목 표시줄 아래에 열림. 창 끌기, 두 번 눌러 최대화, 스냅 레이아웃은 화면이 잠겨 확인하지 못했다. Linux는 확인하지 못했다. 테마: 8개 새 테마의 메인 화면, 설정 화면의 테마 목록 11개, 메뉴 항목 클릭으로 Nord → Light → Nord 전환과 저장, System (OS 밝음이라 Light) → Dark → System 전환. 실행 중 OS 모드 변경 (`nativeTheme.themeSource`를 dark, light로 바꿈)에 System 테마가 Light → Dark → Light로 따라갔다 (창 가림 계산을 끈 실행, 아래 참고). 앱 화면의 실제 키 입력 (메뉴 accelerator)은 화면이 잠겨 확인하지 못했다.

**수정 파일**

- **신규**: `src/renderer/ui/components/app/uiTheme/themes/named.ts`, `src/renderer/application/useCases/uiTheme/{toggleUiTheme,setSystemThemeKind}.ts`, `src/renderer/ui/components/titleBar/` (`titleBar.tsx`, `titleBarViewModel.ts`, `titleBar.module.scss`, `index.ts`), `src/renderer/application/useCases/appMenu/{popupAppMenu,setTitleBarColors}.ts`, `src/main/application/useCases/appMenu/{popupAppMenu,setTitleBarColors}.ts`, `src/main/infra/browserWindow/appTitleBar.ts`, `src/common/base/titleBar.ts`
- **수정**: `src/common/ipc/channels.ts`, `src/main/infra/browserWindow/browserWindow.ts`, `src/main/infra/appMenuProvider/appMenuProvider.ts`, `src/main/application/interfaces/appMenuProvider.ts`, `src/main/controllers/appMenu.ts`, `src/main/index.ts`, `src/main/infra/processProvider/processProvider.ts`, `src/common/base/process.ts`, `src/renderer/ui/components/topBar/shelf/shelfItemViewModel.ts`, `src/renderer/application/interfaces/appMenuProvider.ts`, `src/renderer/infra/appMenuProvider/appMenuProvider.ts`, `src/renderer/ui/components/app/{app.tsx,app.module.scss}`, `src/renderer/ui/components/basic/modalScreen/modalScreen.module.scss`, `src/renderer/ui/components/topBar/shelf/shelf.module.scss`, `src/renderer/base/uiTheme.ts`, `src/renderer/base/state/{ui,app,shared}.ts`, `src/renderer/ui/components/app/uiTheme/themes/index.ts`, `src/renderer/ui/components/app/appViewModel.ts`, `src/renderer/application/useCases/appMenu/initAppMenu.ts`, `src/renderer/init.ts`, `src/renderer/ui/components/applicationSettings/{applicationSettings.tsx,applicationSettingsViewModel.ts}`, `src/renderer/application/useCases/ai/actions/settingsActions.ts`, `src/renderer/widgets/terminal/{theme.ts,settings.tsx,widget.tsx}`
- **테스트**: `tests/renderer/base/uiTheme.spec.ts`, `tests/renderer/application/useCases/uiTheme/toggleUiTheme.spec.ts`, `tests/renderer/ui/components/titleBar.spec.tsx`, `tests/main/application/useCases/appMenu/popupAppMenu.spec.ts` (신규), `tests/main/controllers/appMenu.spec.ts`, `tests/main/application/useCases/appMenu/{setAppMenu,setAppMenuAutoHide}.spec.ts`, `tests/renderer/ui/components/app.spec.tsx`, `tests/renderer/ui/components/topBar/shelf/shelfItemViewModel.spec.ts`, `tests/common/base/fixtures/process.ts`, `tests/renderer/ui/components/app/uiTheme/contrast.spec.ts`, `tests/renderer/application/useCases/appMenu/initAppMenu.spec.ts`, `tests/renderer/widgets/terminal/widget.spec.ts`, `tests/renderer/base/state/fixtures/appState.ts`

## 111. 상단 바를 워크플로우 바에 병합 *(2026-11-14)*

상단 바 (Top Bar)의 셸프 위젯을 워크플로우 바 안에 넣어 두 줄을 한 줄로 쓴다. 셸프를 탭의 오른쪽에 둘지, 왼쪽에 두고 탭을 오른쪽 끝에 붙일지 고를 수 있다. 처음 만들 때의 기본은 셸프 오른쪽이었고, #114부터 새 설치는 셸프 왼쪽으로 시작한다.

- **켜는 곳**: 설정 > Workflow Bar Position이 Top일 때 나오는 **Merge Top Bar into it** (기본 Off, #114부터 새 설치는 On, widgets on the left). 선택지는 `Off`, `On, widgets on the right`, `On, widgets on the left`다.
- **좌우 선택** *(2026-11-16 추가)*: `On, widgets on the left`를 고르면 셸프가 바 왼쪽에 놓이고, 워크플로우 탭과 Add 버튼은 바 오른쪽 끝에 붙는다 (`[셸프] (빈 공간) [탭…][+]`). 셸프가 비어 숨겨져도 탭은 오른쪽 끝에 남는다. 편집 모드에서 탭을 탭들 앞의 빈 공간에 놓으면 맨 앞으로, 탭들 뒤에 놓으면 맨 뒤로 간다. Off로 바꿔도 고른 쪽은 남아서, 다시 켜면 그쪽으로 돌아간다.
- **동작 조건**: 이 설정이 On이고, 상단 바가 보이는 상태 (View > Appearance > Show Top Bar)이고, 워크플로우 바가 Top일 때. 하나라도 아니면 전처럼 따로 그린다. 셸프 팝업은 아래로 열리는 가로 목록이라서 Bottom, Left, Right 바에는 넣지 않는다.
- **병합된 바의 순서**: 왼쪽 요소, 워크플로우 탭 (남는 폭), 셸프, 오른쪽 요소. 셸프를 왼쪽에 두면 왼쪽 요소, 셸프, 빈 공간, 워크플로우 탭, 오른쪽 요소다. 셸프는 항목 폭만큼만 쓰고 바의 절반을 넘으면 가로로 스크롤한다. 빈 셸프는 편집 모드에서만 보인다 (위젯을 놓을 자리).
- 설정 칸 옆에 "상단 바가 보일 때 적용된다"는 안내를 둔다. 상단 바가 숨겨져 있으면 On이어도 화면은 그대로다.
- **위치 설정**: 프로젝트 전환기의 위치가 Top Bar이면 셸프가 있는 쪽에 나온다. 셸프가 오른쪽이면 바의 오른쪽 끝, 셸프가 왼쪽이면 바의 왼쪽 (셸프 앞)이다. 편집 토글의 위치가 Top Bar이면 셸프의 좌우와 상관없이 바의 오른쪽 끝에 나온다 (사용자가 써 보고 고른 배치). 편집 모드의 팔레트는 편집 토글과 같은 쪽에 나온다.
- 셸프 탭 높이는 워크플로우 바에 맞춰 36px (상단 바에서는 48px), 글자는 14px다. 팝업 크기와 hover/focus 동작은 그대로다.
- AI 작업 `app.getSettings`, `app.updateSettings`가 `mergeTopBar`와 `mergedTopBarSide` (`right`|`left`)를 받는다.

구조:

- `isTopBarMerged(ui)` (`base/state/ui.ts`) 하나가 병합 여부를 정한다. `appViewModel`은 이때 `hasTopBar`를 false로 돌려주고, `workflowSwitcherViewModel`은 `showShelf`를 돌려준다.
- `app.tsx`의 `.body-layout` 슬롯 순서는 그대로다. 그래서 병합을 켜고 꺼도 `Worktable`이 다시 만들어지지 않는다.
- 같은 `Shelf` 컴포넌트를 `compact` prop으로 다시 쓴다. 셸프 탭 높이는 CSS 변수 `--shelf-bar-height`에서 나오고, 이 변수는 셸프가 놓인 바 (`.top-bar` 48px, `.workflow-switcher-bar` 36px)가 정의한다.
- 셸프 팝업의 `top`을 고정값 (`46px` + 제목 표시줄 높이)에서 탭 캡션의 실측 rect (아래쪽 좌표 - 4px)로 바꿨다. 상단 바에서의 위치는 전과 같다. 쓰는 곳이 없어진 `appTitleBarOffsetPx`는 지웠다.
- 좌우는 별도 필드 `appConfig.mergedTopBarSide` (`'right'` 기본, `'left'`)다. `mergeTopBar`를 값 3개로 바꾸지 않은 것은 저장된 `true`를 변환하지 않기 위해서다. `WorkflowSwitcher`는 같은 셸프 구역 요소를 탭 목록의 앞이나 뒤에 그린다. 왼쪽 배치에서는 바에 `is-shelf-left` 클래스를 붙이고, 탭 목록의 `::before` 빈 항목에 `margin-left: auto`를 준다. `justify-content: flex-end`를 쓰지 않은 것은 탭이 넘칠 때 왼쪽으로 넘친 탭에 스크롤이 닿지 않기 때문이다 (auto 여백은 넘칠 때 0이 되어 평소처럼 스크롤된다). 여백을 첫 탭이 아닌 빈 항목에 두는 것은 첫 탭의 1px 겹침 규칙 (`margin-left: -1px`)과 부딪히지 않게 하기 위해서다. 탭이 넘쳐 첫 탭이 앞 구역에 붙어도 구분선은 1px이다.
- 탭 목록의 빈 곳에 놓은 탭은 원래 맨 뒤로 간다 (`dropOnWorkflowSwitcherUseCase(프로젝트, null)`). 왼쪽 배치에서는 빈 곳이 탭들 앞에 있으므로, view model의 `onDrop`이 놓은 x 좌표를 첫 탭의 왼쪽 끝과 비교해 앞이면 첫 워크플로우를 대상으로 넘긴다 (그 자리로 이동, 즉 맨 앞).
- `AppConfig` 최상위 필드라서 마이그레이션은 없다 (decisions.md의 선례). 설계 선택과 버린 대안은 decisions.md D85.

**까다로웠던 포인트**

- 병합 여부가 바뀌면 `Shelf`가 다른 부모 아래로 옮겨져 다시 만들어진다. 설정을 켜고 끌 때, 병합이 켜진 채로 상단 바를 보이거나 숨길 때, 워크플로우 바 위치를 Top에서 다른 곳으로 (또는 반대로) 바꿀 때다. 셸프 안의 webview 위젯은 그때 한 번 새로고침된다. 좌우를 바꿀 때도 같다 (셸프가 탭 목록의 반대편 형제 위치로 옮겨진다). worktable 위젯은 영향이 없다.
- 팝업 위치는 `<li>`가 아닌 캡션을 재서 정한다. `<li>`는 목록 높이에 맞춰 늘어나서, 셸프가 넘쳐 hover 때 3px 스크롤바가 나오면 낮아지고 팝업이 따라 올라간다 (코드 리뷰에서 발견).
- 편집 모드를 켜서 팔레트 구역이 생기면 병합된 셸프의 탭이 옆으로 밀린다. 오른쪽 셸프는 오른쪽 팔레트에, 왼쪽 셸프는 왼쪽 팔레트에 밀린다. 그래서 편집 모드가 바뀔 때 탭 위치를 다시 잰다 (코드 리뷰에서 발견).
- 탭 목록 앞에 구역이 있으면 (왼쪽 셸프, 왼쪽의 프로젝트 전환기, 편집 토글, 팔레트) 그 구역의 오른쪽 구분선과 첫 탭의 왼쪽 테두리가 나란히 그려져 2px 선이 됐다. 가로 바에서는 첫 탭을 1px 왼쪽으로 겹쳐서 선 하나로 만든다 (코드 리뷰에서 발견, 왼쪽 셸프 이전부터 있던 겹침도 함께 고침).
- 상단 바의 셸프는 `position: absolute`로 구역을 채운다. 이 상태로는 구역이 항목 폭을 알 수 없어서, 병합 상태 (`.is-compact`)에서는 `position: static`으로 둔다.
- 프로젝트 전환기와 편집 토글의 Top Bar 위치는 병합 상태에서 갈 곳이 없다. 저장 값은 바꾸지 않고 view model에서 프로젝트 전환기는 셸프가 있는 쪽 (오른쪽, 또는 셸프가 왼쪽이면 왼쪽), 편집 토글은 늘 오른쪽으로 취급한다. 병합을 끄면 원래 위치로 돌아간다.

**수정 파일**

- **수정**: `src/renderer/base/appConfig.ts`, `src/renderer/base/state/ui.ts`, `src/renderer/ui/components/app/appViewModel.ts`, `src/renderer/ui/components/workflowSwitcher/{workflowSwitcher.tsx,workflowSwitcherViewModel.ts,workflowSwitcher.module.scss}`, `src/renderer/ui/components/topBar/{topBar.tsx,topBar.module.scss}`, `src/renderer/ui/components/topBar/shelf/{shelf.tsx,shelfItem.tsx,shelfItemViewModel.ts,shelf.module.scss}`, `src/renderer/ui/components/titleBar/titleBar.tsx`, `src/renderer/ui/components/applicationSettings/applicationSettings.tsx`, `src/renderer/application/useCases/ai/actions/settingsActions.ts`, `src/renderer/init.ts`
- **테스트**: `tests/renderer/ui/components/{app,workflowSwitcher,applicationSettings}.spec.tsx` (좌우 배치와 설정 선택지 포함), `tests/renderer/ui/components/topBar/shelf.spec.tsx`, `tests/renderer/ui/components/topBar/shelf/shelfItemViewModel.spec.ts`, `tests/renderer/application/useCases/ai/actions/settingsActions.spec.ts`, `tests/renderer/base/fixtures/appConfig.ts`, `tests/renderer/base/state/fixtures/appState.ts`

## 112. 제품 이름을 AceDeck으로 변경 *(2026-11-15)*

제품 이름이 Freeter-SWH에서 **AceDeck**으로 바뀌었다. 창 제목, 작업 표시줄, 트레이, 대화 상자, 설정 화면의 설명 문구, About 화면, Analytics 페이지, 업데이트 알림, 백업 폴더 이름, CLI 안내문이 새 이름을 쓴다.

- **표기**: `AceDeck` (A와 D가 대문자)이다. 2.8.0-swh.33은 `Acedeck`으로 썼고, 같은 날 이름의 두 부분 (ace, deck)이 보이도록 바꿨다. 실행 파일은 `AceDeck.exe`가 된다. 명령처럼 소문자로 쓰는 곳 (CLI `acedeck`, 패키지 이름, Linux 실행 파일, MCP 서버 이름, 내보내기 파일 이름)은 그대로다.
- **제목 표시줄**: Windows와 Linux에서 앱이 그리는 제목 표시줄의 가운데 제목 왼쪽에 앱 마크 (About 화면의 단색 마크, 16px)가 보인다. 마크는 제목 글자와 같은 색이라 모든 테마에 맞는다. 창이 좁으면 제목만 말줄임표로 줄고 마크는 남는다.
- **이름의 뜻**: ace + deck. ace는 혼자서 여러 사람 몫을 하는 사람 (일당백)이다. deck은 모든 것이 손 닿는 곳에 준비된 조종석이고, 여러 일을 한 손에 쥔 카드 한 벌이다.
- **데이터**: 그대로 이어진다. 프로젝트, 위젯 데이터, Webpage 위젯의 세션 파일은 전과 같은 폴더 (`<appData>/freeter-swh`)에 있다. 옮기거나 복사하지 않는다. Windows는 로그인 세션도 이어진다. Linux는 Webpage 위젯에서 다시 로그인해야 할 수 있다 (아래 까다로웠던 포인트).
- **설치**: 새 설치 파일 (`AceDeck-<버전>-win-x64.msi`)은 기존 Freeter-SWH 설치본을 교체한다 (같은 `appId`에서 같은 업그레이드 코드가 나온다). 설치 폴더와 실행 파일 이름은 `AceDeck`이 된다. 작업 표시줄 고정과 바로가기는 다시 만들어야 할 수 있다.
- **CLI**: 명령이 `acedeck`이 됐다 (`acedeck actions`, `acedeck run`, `acedeck guide`, `acedeck mcp`). 옛 명령 `freeter`도 같은 CLI를 부르지만, PATH로 찾을 때 (앱 안 Terminal 위젯)만 이어진다. 설치 폴더가 바뀌므로, `freeter.cmd`의 절대 경로를 등록해 둔 MCP 설정은 새 설치 폴더의 경로로 고쳐야 한다. MCP 서버 이름 (`serverInfo.name`)은 `acedeck`이 됐고, 서버 이름으로 승인을 기억하는 호스트는 다시 승인을 물을 수 있다.
- **Analytics**: 페이지 제목과 내보내기 파일 이름 (`acedeck-activity-…json`), 내보내기의 `manifest.app`이 새 이름을 쓴다. 앱별 통계에서 이 앱은 변경일 전후로 `Freeter-SWH`와 `AceDeck` 두 항목으로 나온다 (OS 프로세스 이름을 기록하기 때문이다). 2.8.0-swh.33을 쓴 기간은 `Acedeck` 항목으로 따로 나온다 (프로세스 이름을 대소문자 그대로 저장한다, `foregroundWindow.ts`). 과거 기록은 합치지 않는다.
- **백업**: 새 백업 폴더 이름은 `AceDeck backup <날짜>`다. Restore Data는 옛 이름으로 만든 백업 (`Freeter-SWH backup …`, 2.8.0-swh.33의 `Acedeck backup …`)도 받는다.
- **설치본의 창 제목**: 전에는 소문자 `freeter-swh`로 보였다 (`package.json`에 `productName`이 없어 `name`이 쓰였다). 이제 `AceDeck`으로 보인다.
- **아이콘**: 새 아이콘으로 바꿨다 (실행 파일, 바로 가기, 작업 표시줄, 트레이, 창, About 화면). 내려받은 `msi` 파일 자체는 전처럼 Windows 기본 설치 파일 아이콘으로 보인다. 트레이는 2배 크기 그림 (`16@2x.png`)도 함께 두어 화면 배율이 높을 때 흐려지지 않는다. 원본 로고의 블록 구성 (왼쪽 기둥, 윗막대)을 잇고, 가운데 네모 대신 오른쪽 다리를 둔 형태다. 어두운 둥근 사각형 위에 블록 3개가 밝기 3단계 (흰색, 밝은 회색, 어두운 회색)로 놓여 쌓인 층 (deck)을 나타낸다. Windows는 아이콘을 캐시하므로 설치 뒤에도 작업 표시줄에 옛 아이콘이 한동안 보일 수 있다.
- **Help 메뉴** *(2026-11-16 추가)*: 맨 위에 **AceDeck Releases**가 있다. 이 앱의 GitHub 릴리스 페이지 (`https://github.com/w1010k/FreeterBySwh/releases`, 버전별 설치 파일과 변경 내용)를 기본 브라우저로 연다. 그 아래 구분선 뒤에 원본 Freeter 링크가 이어진다.
- 원본 Freeter를 가리키는 곳은 그대로다: Help 메뉴의 Original Freeter 링크, About 화면의 원본 후원자 안내, 파일 머리말의 저작권 표기 (GPL-3.0).

구조:

- `userData`를 모든 실행에서 고정한다 (`src/main/base/userDataDir.ts` `userDataDirName`: 설치본 `freeter-swh`, 저장소 실행 `freeter-swh-dev`). Electron은 `userData`를 앱 이름에서 만들기 때문에, 고정하지 않으면 이름을 바꾼 앱이 빈 폴더에서 시작한다. CLI의 기본 endpoint 경로도 같은 함수를 쓴다.
- `appId` (`io.freeter.app.swh`)는 그대로다. electron-builder가 MSI 업그레이드 코드를 `appId`에서 만든다.
- 아이콘의 원본은 `resources/icon/acedeck.svg`다. `resources/icon/build-icons.js` (Electron으로 실행)가 Linux PNG 8개, Windows `.ico` (16, 32, 48은 비트맵, 256은 PNG), 트레이 (`16.png`, `16@2x.png`)와 창의 PNG를 만든다. 전에는 원본 그림 파일이 저장소에 없었다. 파일과 폴더 이름 (`freeter.ico`, `freeter-icons`)은 그대로다.
- `resources/bin`: `acedeck`, `acedeck.cmd`가 실행 파일을 부르고, `freeter`, `freeter.cmd`는 그 래퍼를 부른다.
- 바꾸지 않은 내부 식별자: CSS 변수 `--freeter-*`, IPC 접두어 `freeter:`, 프로토콜 `freeter-file://freeter-app`, 환경 변수 `FREETER_AI_*`, pipe 이름, 데이터 폴더 안의 `freeter-data`, 백업 표식 파일 `freeter-backup.json`, 아이콘 파일과 폴더의 이름. 저장소 이름과 버전 형식 (`2.8.0-swh.N`)도 그대로다. 결정과 버린 대안은 decisions.md D86.

**까다로웠던 포인트**

- 화면 문구의 "Freeter"는 처음 조사한 20곳보다 많았다 (설정의 `moreInfo`, AI 오류 문구, Analytics 페이지, 위젯 설명 등 `src` 24개 파일 63줄). 주석과 식별자는 두고 문자열만 바꿨다. "Original Freeter", "원본 Freeter"가 든 줄은 건드리지 않았다.
- Linux에서 Chromium은 쿠키 암호화 키를 OS 키링 (gnome-keyring, kwallet)에 앱 이름으로 둔다 (`<앱 이름> Safe Storage`). 앱 이름이 바뀌면 새 키가 만들어져 기존 쿠키를 읽지 못할 수 있다 (추정: 코드 리뷰의 지적, 확인하지 못했다). `userData` 고정은 이 키를 이어 주지 못한다. Windows는 키가 `userData`의 `Local State`에 있어 영향이 없다.
- 새 POSIX 래퍼 `resources/bin/acedeck`은 실행 권한 (`git add --chmod=+x`)과 LF 줄바꿈 (`.gitattributes`)이 필요하다. 이 저장소는 `core.filemode=false`, `core.autocrlf=true`라서 Windows에서 그냥 추가하면 둘 다 빠진다. `freeter`가 `acedeck`을 부르므로 빠지면 Linux CLI와 Git Bash의 CLI가 모두 실패한다 (코드 리뷰에서 발견).
- Linux 실행 파일 이름은 `package.json` `name`에서, Windows 실행 파일 이름은 productName에서 나온다 (`app-builder-lib`). 그래서 POSIX 래퍼는 `acedeck`을, Windows 래퍼는 `AceDeck.exe`를 부른다.

확인: 설치 없이 패키징한 폴더 (`electron-builder --win dir`)에서 `AceDeck.exe`와 래퍼 4개를 확인했고, `acedeck.cmd actions`와 `freeter.cmd actions`가 실행 중인 설치본 (기존 데이터 폴더의 endpoint)에 붙어 작업 목록을 돌려줬다. 새 MSI가 기존 설치본을 실제로 교체하는지, 패키징한 앱이 기존 데이터로 시작하는지, Linux 패키지는 확인하지 못했다.

**수정 파일**

- **신규**: `src/main/base/userDataDir.ts`, `resources/bin/{acedeck,acedeck.cmd}`, `resources/icon/{acedeck.svg,build-icons.js}`
- **수정**: `resources/linux/freeter-icons/*.png`, `resources/win32/freeter.ico`, `src/assets/app-icons/{16,16@2x,256}.png` (`16@2x`는 신규), `src/renderer/ui/assets/images/appIcons/logo-150.svg`, `package.json`, `electron-builder.config.js`, `webpack.renderer.config.js`, `resources/bin/{freeter,freeter.cmd}`, `.gitattributes`, `src/renderer/analyticsPage/{index.ejs,analyticsPage.tsx}`, `src/main/index.ts`, `src/main/cli/{cli.ts,mcp.ts}`, `src/main/infra/appDataBackup/appDataBackup.ts`, `src/main/application/useCases/appDataBackup/{backUpAppData,restoreAppData}.ts`, `src/renderer/ui/components/about/about.tsx`, `src/renderer/ui/components/titleBar/{titleBar.tsx,titleBar.module.scss}`, `src/renderer/application/useCases/appMenu/initAppMenu.ts` (Help 메뉴), 그 밖에 화면 문구가 든 `src` 파일들
- **테스트**: `tests/main/base/userDataDir.spec.ts` (신규), `tests/main/infra/appDataBackup/` (옛 표식 복원), `tests/renderer/ui/components/titleBar.spec.tsx` (앱 마크), `tests/renderer/application/useCases/appMenu/initAppMenu.spec.ts` (AceDeck Releases), 문구를 기대하는 기존 스펙들

## 113. Application Settings 화면 정리 *(2026-11-16)*

Application Settings 화면의 배치를 새로 짰다. 설정 값과 저장 방식은 그대로다.

- **가운데 열**: 내용이 화면 가운데의 최대 760px 열에 놓인다. 전에는 선택 상자와 입력칸이 창 전체 폭으로 늘어나, `Off`/`On`뿐인 선택 상자도 창만큼 길었다.
- **구역**: 설정을 Appearance (테마, 워크플로우 바 위치, 배경), General (단축키, 다운로드 폴더, Memory Saver), Privacy & AI (Usage Analytics, AI Actions) 세 구역으로 묶었다.
- **설명이 보임**: 각 설정의 설명이 `?` 툴팁 대신 이름 아래에 보조 색으로 늘 보인다. 문구는 그대로다 (Workflow Bar Position만 #111의 좌우 선택에 맞게 고쳤다).
- **행 배치**: 이름과 설명은 왼쪽, 컨트롤은 오른쪽의 260px 열이다. 경로 입력칸 (배경 이미지, 다운로드 폴더)은 버튼과 함께 행 전체 폭을 쓴다. 창이 좁으면 (열이 560px 이하) 컨트롤이 설명 아래로 간다.
- **하위 옵션**: 바 너비, Merge Top Bar, 배경 이미지 맞춤, Memory Saver의 두 설정이 부모 설정 아래에 들여 쓴 같은 모양의 행으로 놓인다. 배경 이미지 맞춤에도 보이는 이름 (Background Image Fit)이 생겼다.
- **버튼**: Browse…, Use default, Clear가 입력칸과 같은 테두리와 높이 (28px)의 버튼으로 보인다. 전에는 테두리 없는 회색 글자처럼 보였다.
- **배경색**: 사용자 색이 없으면 색 칸 옆에 "Theme default"가 보인다 (색 칸은 흰색으로 그려져 흰색이 골라진 것처럼 보였다).

구조:

- `applicationSettings.tsx` 안의 `Section` (`<section>` + `h3`, 제목이 영역 이름), `Row` (`label`, 설명, 컨트롤 칸)로 그린다. 설명은 `aria-describedby`로 컨트롤에 이어진다. Memory Saver는 `role="group"`이다.
- 공통 `SettingBlock`과 `settingsScreen.module.scss`는 바꾸지 않았다. 위젯 설정, 워크플로우 설정, 프로젝트 관리 화면은 그대로다.

**까다로웠던 포인트**

- 공통 패널 규칙 `.settings-screen-panel input[type=text]` (전체 폭)와 이 화면의 규칙은 선택자 강도가 같아서, 두 CSS 모듈이 불러지는 순서에 따라 결과가 바뀐다. 이 화면의 입력칸 규칙은 `.settings-content` 아래에 두어 한 단계 강하게 했다.
- 숫자 입력칸 (바 너비)은 공통 패널 규칙에 들어 있지 않아 다른 칸보다 높았다. 이 화면에서 28px로 맞춘다.
- 화면 확인은 저장소 실행 (`electron ./build/main.js`, `freeter-swh-dev` 데이터)에 main inspector를 붙여 File > Settings 메뉴 항목을 누르는 방식으로 했다. 렌더러에 보낸 Ctrl+, 키 입력은 메뉴 단축키를 부르지 않았다. 다시 빌드한 렌더러는 `reloadIgnoringCache`로만 읽혔다.

**수정 파일**

- **수정**: `src/renderer/ui/components/applicationSettings/{applicationSettings.tsx,applicationSettings.module.scss}`
- **테스트**: `tests/renderer/ui/components/applicationSettings.spec.tsx` (구역, 설명 연결, Memory Saver 그룹)

## 114. 새 설치의 기본 배치: 위쪽 바 하나 *(2026-11-16)*

새로 설치한 앱은 위쪽에 바 하나로 시작한다. 상단 바가 워크플로우 바에 병합되어 있고, 셸프 위젯은 왼쪽에, 워크플로우 탭과 Edit Mode 버튼은 오른쪽 끝에 놓인다. 전의 기본은 왼쪽 세로 워크플로우 바였고 상단 바는 숨겨져 있었다.

| 설정 | 전 기본값 | 새 기본값 |
|------|-----------|-----------|
| 상단 바 표시 (`ui.topBar`, View > Appearance) | 숨김 (`false`) | 보임 (`true`) |
| Workflow Bar Position (`workflowBarPos`) | Left | Top |
| Merge Top Bar into it (`mergeTopBar`, `mergedTopBarSide`) | Off (`false`, `'right'`) | On, widgets on the left (`true`, `'left'`) |
| Edit Mode Toggle Position (`editTogglePos`) | On Tab Bar (Right) | 그대로 |

- 이미 쓰던 설치본은 업데이트해도 화면이 그대로다. 저장된 값은 기본값보다 우선하고, 저장 데이터에 없는 배치 값은 옛 기본값으로 채운다 (아래 구조).
- Edit Mode 버튼은 기본값 `TabBarRight` 그대로다. 이 값은 병합 여부와 상관없이 버튼을 바의 오른쪽 끝에 둔다 (`TopBar` 위치는 병합을 끄면 상단 바로 옮겨 간다).
- 처음에는 셸프가 비어 있어서, 편집 모드가 아니면 바의 왼쪽이 빈 공간으로 보인다 (빈 셸프는 편집 모드에서만 위젯을 놓을 자리로 그린다, #111).

구조:

- 저장 상태의 버전을 3으로 올렸다 (`currentAppStateVersion`). `migrateAppState`는 버전 2 이하 데이터에서 빠진 필드만 옛 기본값으로 채운다: `ui.topBar` `false`, `workflowBarPos` `'left'`, `mergeTopBar` `false`, `mergedTopBarSide` `'right'`. 저장된 값은 바꾸지 않는다.
- 이전 버전으로 되돌려도 된다. 옛 앱의 `migrateAppState`는 버전 3 데이터를 그대로 쓴다 (`fromVer < 2` 단계만 있다).

**까다로웠던 포인트**

- `createUiState()`의 기본값은 새 설치의 초기값이면서, 저장 데이터에 없는 필드를 채우는 값이다 (`mergeAppStateWithPersistentAppState`는 저장 값을 기본값 위에 덮어쓴다). 기본값만 바꾸면 기존 데이터에도 퍼진다. 2.8.0-swh.32~34는 `mergedTopBarSide`를 저장한 적이 없어서 (이 필드는 swh.34 뒤에 생겼다), 병합을 켠 사용자의 셸프가 업데이트 뒤 왼쪽으로 옮겨 갈 뻔했다. 2.8.0-swh.31 이하는 `mergeTopBar`가 없어서 병합이 저절로 켜질 뻔했다 (코드 리뷰에서 발견). pitfalls.md에 규칙으로 남겼다.
- 저장 파일을 읽지 못해 기본값으로 시작하는 경우 (`store.ts`의 읽기 실패)에는 기존 사용자에게도 새 배치가 보인다. 그때 저장은 막히므로 데이터는 그대로다.

**수정 파일**

- **수정**: `src/renderer/base/state/ui.ts` (`createUiState`), `src/renderer/base/state/app.ts` (`currentAppStateVersion`, `migrateAppState`)
- **테스트**: `tests/renderer/base/state/ui.spec.ts` (신규: 새 기본값, 저장 값 우선, 버전 3 마이그레이션)

## 115. Webpage 액션 버튼 관리와 커스텀 액션 프리셋 *(2026-11-17)*

Webpage 위젯 설정의 Custom Actions 섹션을 **Actions** 섹션으로 바꿨다. 액션 바의 기본 버튼 12개와 커스텀 액션이 한 목록에 나온다. 전에는 기본 버튼이 늘 모두 보였고, 커스텀 액션은 JavaScript를 직접 써야 만들 수 있었다.

- 행마다 체크박스가 있다. 체크를 끄면 그 버튼이 액션 바에서 사라진다. 기본 버튼은 끄고 켤 수만 있고, 커스텀 액션은 지울 수도 있다.
- 위/아래 버튼으로 순서를 바꾼다. 액션 바도 그 순서를 따른다. 최대화 버튼은 앱 공통 버튼이라 목록에 없고 늘 맨 끝이다.
- 프리셋 선택 상자에서 프리셋을 고르고 "Add Preset"을 누르면 이름과 코드가 채워진 커스텀 액션 행이 추가된다. 그 행은 다른 커스텀 액션처럼 고칠 수 있다. 프리셋 7개:

| 프리셋 | 동작 |
|--------|------|
| Scroll to Top / Scroll to Bottom | 페이지와 스크롤되는 안쪽 상자 (Slack, Notion 같은 웹 앱)를 맨 위나 맨 아래로 |
| Toggle Dark Filter | 페이지 색을 반전하고 이미지·영상은 원래 색으로. 한 번 더 누르면 원래대로 (페이지의 스타일은 건드리지 않음) |
| Hide Sticky Elements | `position: fixed`/`sticky` 요소 (고정 헤더, 쿠키 배너) 숨기기. 새로고침하면 돌아옴 |
| Allow Text Selection | `user-select: none`을 풀고, 선택·복사·잘라내기·우클릭을 막는 페이지 핸들러를 멈춤 |
| Video Speed 1x/2x | 페이지의 모든 영상을 2배속과 1배속으로 전환 |
| Expand All Sections | 접힌 `<details>`를 모두 펼침 |

- 숨긴 버튼 중 이동, 새로고침, 줌, 번역, 주소 복사, 브라우저로 열기는 우클릭 메뉴에서 계속 쓸 수 있고, 찾기는 `Ctrl`/`Cmd`+`F`로 쓸 수 있다. 음소거와 커스텀 액션은 버튼으로만 쓸 수 있다.
- 이미 쓰던 위젯은 업데이트 뒤에도 버튼 순서가 그대로다. 설정이 비어 있으면 기존 순서를 쓴다.

구조:

- 설정에 `actionBar: { hidden: string[]; order: string[] }`를 추가했다. 두 목록 모두 액션 바 항목 `id`를 담는다. `actionLayout.ts`의 `arrangeActions`가 순서를 적용한다. 순서 목록에 없는 항목 (업데이트로 생긴 버튼, 새 커스텀 액션)은 이름이 있는 항목 뒤에 기본 순서대로 붙는다. 그래서 업데이트로 버튼이 늘어도 사라지지 않는다. `applyActionBarLayout`은 여기에 숨김을 더한다. 설정 목록과 액션 바가 같은 함수를 쓴다.
- 커스텀 액션에 고정 `id`를 추가했다 (`crypto.randomUUID`). 액션 바 `id`는 `CUSTOM-ACTION-<id>`다. 전에는 행 번호 (`CUSTOM-ACTION-0`)라서, 위 행을 지우면 아래 행의 순서와 숨김 상태가 다른 액션으로 옮겨 갔을 것이다. `id`가 없는 기존 액션은 `createSettingsState`가 처음 읽을 때 받고, 다음 저장 때 함께 저장된다. 같은 `id`가 두 번 나오면 두 번째에 새 `id`를 준다.
- 설정 화면의 기본 버튼 목록은 `actionBar.ts`의 `builtinActionsBeforeCustom`, `builtinActionsAfterCustom`이다. 커스텀 액션의 기본 자리는 두 목록 사이 (번역과 음소거 사이)로, 전과 같다. 테스트가 이 목록과 `createActionBarItems`의 `id`가 같은지 검사한다.
- 순서를 한 번 바꾸면 목록 전체의 순서를 저장한다. 그 뒤에 추가한 커스텀 액션은 마지막 커스텀 액션 바로 뒤에 넣는다 (커스텀 액션이 없으면 음소거 앞). 순서를 저장하지 않았을 때의 기본 자리와 같다.
- 커스텀 액션을 지우면 그 `id`를 숨김·순서 목록에서도 지운다. `createSettingsState`도 없는 커스텀 액션의 `id`를 두 목록에서 지운다. AI 에이전트가 `id` 없이 `customActions`를 다시 쓰면 액션이 새 `id`를 받기 때문이다. 이때 그 액션의 숨김과 순서는 초기화된다.
- 숨김과 순서는 코드를 실행하지 않으므로 AI 에이전트 확인 목록 (`confirmSettings`)에 넣지 않았다. `customActions`는 전처럼 확인 대상이다.
- `actionLayout.ts`는 Webpage 위젯 코드에 의존하지 않는다. 다른 위젯에 같은 기능이 필요해지면 그대로 쓸 수 있다.

**까다로웠던 포인트**

- 프리셋 코드는 `executeJavaScript`로 페이지 안에서 실행된다. 스타일은 `<style>` 요소 대신 CSSOM (`element.style`, 생성한 스타일시트)으로 바꾼다. 페이지 CSP의 `style-src`는 `<style>` 삽입을 막지만 CSSOM 변경은 막지 않는다. `default-src 'self'; style-src 'self'; script-src 'self'` CSP를 건 테스트 페이지에서 6개 프리셋이 동작했다 (Video Speed는 jsdom 테스트로만 확인했다).
- Toggle Dark Filter는 처음에 `html`과 미디어의 inline `filter`, `background-color`를 덮어썼다. 그래서 끌 때 페이지가 직접 준 inline 값까지 지웠고, `<picture>`와 그 안의 `<img>`를 둘 다 다시 반전해서 그 이미지는 반전된 채로 보였다 (코드 리뷰에서 발견). 지금은 프리셋 전용 스타일시트를 `document.adoptedStyleSheets`에 붙였다 떼고, 다시 반전하는 대상은 `img, video, canvas, iframe`뿐이다. 나중에 로드되는 이미지에도 규칙이 적용된다.
- Toggle Dark Filter는 배경색이 없는 페이지에 흰 배경을 먼저 준다. 없으면 반전된 페이지가 흰 바탕 위에 그려진다 (추정, 실제 화면에서는 흰 배경을 준 상태로만 확인했다).
- 프리셋 선택 상자는 고르기만 하고 추가는 버튼이 한다. Windows에서는 닫힌 `<select>`에서 화살표 키를 누를 때마다 `change`가 발생한다. 처음처럼 `change`에서 바로 추가하면 목록을 둘러보기만 해도 프리셋이 추가된다 (코드 리뷰에서 발견, 실제 앱에서 재현).
- 섹션 제목의 `label`은 프리셋 선택 상자를 가리킨다. 처음에는 첫 행 체크박스를 가리켜서, 제목을 클릭하면 첫 버튼이 숨겨졌다 (코드 리뷰에서 발견).
- 기본 버튼 행에는 삭제 버튼이 없다. 버튼 한 칸 너비 (26px)의 여백을 행에 주어 위/아래 화살표 열을 커스텀 행과 맞췄다. 여백을 액션 바 요소에 주면 액션 바 자체 규칙 (`margin: 0`)이 덮어쓴다.
- 이전 버전으로 되돌리면 옛 앱이 `actionBar` 필드와 커스텀 `id`를 버린다. 커스텀 액션은 남고 순서와 숨김만 초기화된다.

**수정 파일**

- **신규**: `src/renderer/widgets/webpage/actionLayout.ts`, `src/renderer/widgets/webpage/actionPresets.ts`, `src/renderer/widgets/webpage/settings.module.scss` (#116에서 `actionLayout.ts`와 스타일은 `src/renderer/widgets/`로 옮겼고, 목록 화면은 `actionsSetting.tsx`로 뺐다)
- **수정**: `src/renderer/widgets/webpage/settings.tsx`, `src/renderer/widgets/webpage/actionBar.ts`, `src/renderer/widgets/webpage/widget.tsx`
- **테스트**: `tests/renderer/widgets/webpage/actionLayout.spec.ts`, `actionPresets.spec.ts` (신규), `actionBar.spec.ts`, `settings.spec.ts`, `fixtures.ts`

## 116. Terminal 액션 버튼: 입력 버튼, 출력 복사, 입력 잠금, 시작 폴더 열기 *(2026-11-17)*

Terminal 위젯의 액션 바에는 Restart Shell 하나만 있었다. Windows Terminal의 액션 목록에서 위젯에 맞고 의존성 추가 없이 만들 수 있는 것을 골라 버튼을 더했다. Webpage (#115)와 같은 **Actions** 목록이 설정에 생겨서, 버튼을 숨기거나 순서를 바꿀 수 있다.

기본 순서:

| 버튼 | 동작 |
|------|------|
| Run Start Command | 설정의 Start Command와 Enter를 입력한다. Start Command가 있을 때만 있고, 처음에는 숨겨져 있다 (아래) |
| 커스텀 입력 버튼 | 등록한 문자열을 보이는 탭의 셸에 입력한다 (Windows Terminal의 `sendInput`) |
| Copy Output | 화면과 스크롤백의 글자를 클립보드에 복사한다. 터미널이 줄바꿈한 줄은 한 줄로 합친다. 글자가 없으면 클립보드를 건드리지 않는다 |
| Read-Only (block typing) | 키 입력, 한글 등 IME 입력, 붙여넣기를 셸에 보내지 않는다. 버튼의 눌림 상태로 보이고, 켜진 동안 입력 버튼은 꺼진다. 위젯의 모든 탭에 적용되고 앱을 끌 때까지 유지된다 (확대·축소와 같다) |
| Open Start Folder | 시작 폴더를 연다. 비어 있으면 셸이 시작하는 홈 폴더를 연다. 열지 못하면 터미널 위에 5초 동안 이유를 보여 준다 |
| Restart Shell | 전과 같다 |

- 입력 문자열의 이스케이프는 Windows Terminal과 같다: `\r` (Enter), `\n`, `\t`, `\e` (Esc), `\xHH` (ASCII 키 코드 `00`~`7F`, `\x03`은 Ctrl+C), `\\` (역슬래시). 그 밖의 역슬래시는 그대로 입력된다 (`decodeInput`). `\x80` 이상은 셸에 UTF-8 두 바이트로 가서 뜻한 한 바이트가 되지 않으므로 해석하지 않는다.
- 입력 버튼을 누르면 키보드 포커스가 터미널로 돌아간다. 버튼에 포커스가 남으면 다음 Enter가 버튼을 다시 눌러 같은 입력이 한 번 더 간다.
- 프리셋 6개: Send Ctrl+C, Send Esc, Claude Code: /clear, Claude Code: /compact, Continue Claude Code (`claude --continue`), Git Status.
- 입력 버튼은 그때 보이는 탭에서 실행 중인 프로그램에 그대로 입력된다. Claude Code가 실행 중일 때 Git Status를 누르면 Claude Code 입력창에 들어간다. 설정 도움말에 적었다.

구조:

- Webpage와 공유하도록 `src/renderer/widgets/`에 공통 코드를 두었다: `actionLayout.ts` (숨김·순서, #115에서 옮김), `customActions.ts` (커스텀 액션의 `id`, 값 정리, 없는 `id` 지우기), `actionsSetting.tsx`와 `.module.scss` (Actions 목록 화면). 각 위젯은 기본 버튼 목록, 실행하는 필드 이름 (Webpage `js`, Terminal `input`), 프리셋만 넘긴다. Webpage의 동작은 바뀌지 않았다 (기존 테스트가 그대로 통과).
- Terminal 설정에 `customActions: {id, name, input}[]`와 `actionBar: {hidden, order}`를 추가했다. 두 값은 바로 적용된다 (셸 재시작 불필요).
- `requiresApi`에 `clipboard` (Copy Output)와 `fs` (홈 폴더 경로, `getHomeDir`)를 추가했다. Terminal은 이미 프로그램을 실행하는 위젯 (`runsPrograms`)이라 권한 범위는 사실상 그대로다. AI 에이전트의 Terminal 설정 변경은 전처럼 늘 확인을 받는다.
- Read-Only는 모듈 수준 `readOnlyWidgets`에 위젯 id로 둔다. 입력이 들어오는 길 세 곳을 막는다: 키 처리기 (`attachCustomKeyEventHandler`)가 키를 xterm에 넘기지 않고, xterm 입력창 (`term.textarea`)을 `readOnly`로 해서 글자와 IME 입력을 막고, 화면 상자의 capture `paste` 리스너가 붙여넣기를 xterm보다 먼저 막는다. 확대·축소와 선택 복사는 그대로 된다. 모든 버튼 입력이 지나는 `typeIntoShell`도 잠금을 검사한다. 위젯을 지우면 지운다.
- Run Start Command는 처음에 숨긴다 (`createSettingsState`가 저장된 `actionBar`가 없으면 `hidden: ['RUN-START']`). Start Command가 `claude`이면 셸이 시작될 때 Claude Code가 이미 실행 중이라, 잘못 누르면 `claude⏎`가 Claude Code에 메시지로 간다 (#100에서 지운 버튼과 같은 사고). 원하는 사용자가 Actions 목록에서 켠다.
- 커스텀 액션을 액션 바 버튼으로 바꾸는 코드는 공통 `customActionBarItems`다. Webpage는 공백뿐인 코드를 거르고, Terminal은 빈 입력만 거른다 (공백 하나도 입력이다).

**까다로웠던 포인트**

- #100에서 Start Claude Code·Start Codex 버튼을 지운 결정과 겹친다. 그때의 문제는 앱이 출력으로 셸 프롬프트를 추측해서 입력한 것이었다 (추측이 틀리면 실행 중인 Claude Code에 `claude`가 입력됐다). 이번 입력 버튼은 추측하지 않고, 사용자가 누른 버튼의 문자열만 입력한다. 결정은 "앱이 추측해서 입력하는 버튼은 만들지 않는다"로 좁혔고, "셸에 아무것도 저절로 입력하지 않는다"는 테스트로 남겼다.
- `C:\temp` 같은 경로는 `\t`가 Tab이 된다. 이스케이프 표기의 대가라서 도움말에 "역슬래시는 `\\`"를 적었다 (테스트 작성 중 발견).
- Claude Code에 `/clear\r`을 한 번에 보내면 붙여넣기로 보고 Enter를 무시할 수 있다고 생각했다 (추정). 실제 앱에서 확인하니 실행됐다 (입력 기록에 `/clear`, 입력창은 빔). Enter를 따로 보내지 않는다.
- 실제 앱 확인 중 Send Ctrl+C 두 번으로 Claude Code가 끝나지 않은 적이 한 번 있었다. 다시 띄워서 시험했을 때는 끝났고, 원인은 확인하지 못했다.
- Read-Only는 처음에 `term.onData`를 버리는 방식이었다. xterm은 프로그램에 보내는 자동 응답 (커서 위치, 포커스 보고)도 같은 `onData`로 보내서, 잠금 중에 TUI가 터미널에 물으면 응답을 받지 못해 멈출 수 있었다 (코드 리뷰에서 발견). xterm의 `disableStdin` 옵션도 자동 응답까지 막는다 (xterm 소스 `triggerDataEvent`). 그래서 입력 길만 막는다. 실제 앱에서 잠금 중의 키, `Input.insertText` (IME 확정과 같은 텍스트 삽입), 붙여넣기가 셸에 가지 않았고, 잠금을 풀자 모두 갔다.
- Copy Output은 다음 줄로 이어지는 줄의 끝 공백을 남긴다. 줄바꿈 자리의 공백도 글자이기 때문이다 (`bufferText`).
- 이 실행 환경에서는 OS 클립보드를 읽을 수 없어서 (PowerShell `Get-Clipboard`도 실패), main의 `clipboard.writeText`에 들어가는 값을 가로채 Copy Output을 확인했다. Open Start Folder는 실제 앱에서 누르지 않았다 (탐색기 창이 열린다). 단위 테스트로만 확인했다.

**수정 파일**

- **신규**: `src/renderer/widgets/customActions.ts`, `src/renderer/widgets/actionsSetting.tsx`, `src/renderer/widgets/terminal/actions.ts`, `src/renderer/widgets/terminal/icons/{copy-output,open-folder,read-only,run-start,send-input}.svg`
- **이동**: `src/renderer/widgets/webpage/actionLayout.ts` → `src/renderer/widgets/actionLayout.ts`, `src/renderer/widgets/webpage/settings.module.scss` → `src/renderer/widgets/actionsSetting.module.scss`
- **수정**: `src/renderer/widgets/terminal/{widget.tsx,settings.tsx,index.ts,icons/index.ts}`, `src/renderer/widgets/webpage/{settings.tsx,actionBar.ts}`
- **테스트**: `tests/renderer/widgets/terminal/actions.spec.ts` (신규), `tests/renderer/widgets/terminal/{widget,settings}.spec.ts`, `tests/renderer/widgets/actionLayout.spec.ts` (이동)

## 117. Electron 42 → 45 업그레이드 *(2026-11-20)*

| 구성 요소     | Before   | After      |
|---------------|----------|------------|
| Electron      | 42.11.18 | **45.4.1** |
| 내장 Chromium | 148      | **156**    |
| 내장 Node     | 24.15    | 24.22      |

**왜**: Electron은 최신 안정 메이저 3개만 보안 패치를 낸다. 42는 2026-10-20에 지원이 끝났다. Webpage 위젯이 내장 Chromium으로 외부 사이트를 열기 때문에, 지원이 끝난 Chromium을 계속 쓰면 보안 패치를 받지 못한다. 지원 중인 메이저 (43, 44, 45) 중 가장 늦게 끝나는 45를 골랐다.

**사용자가 보는 변화**

- Webpage 위젯의 UA가 `Chrome/156.0.0.0`이 된다. UA는 실행 중인 Chromium 메이저로 만들므로 코드는 그대로다.
- 시작 폴더 없이 여는 열기·저장 대화상자 (Application Settings의 폴더 선택 등)는 다운로드 폴더에서 시작한다. 전에는 OS가 마지막 폴더를 기억했다 (Electron 43 변경).
- Linux에서 프레임 없는 창의 모서리가 둥글게 바뀔 수 있다 (Electron 43 변경, Linux에서 확인하지 않음).

**코드 변경**

- `clipboard.writeBookmark`가 Electron 44에서 없어졌다. main의 `writeBookmark`는 모든 OS에서 URL을 텍스트로 쓴다 (Linux는 원래 이렇게 동작). 위젯 API에 `writeBookmark`가 남아 있지만 지금 부르는 위젯은 없다. Webpage의 주소 복사는 원래 `writeText`를 쓴다.
- `clipboard.writeText`가 Promise를 돌려주게 되어, main의 clipboard use case가 쓰기를 기다린다.
- Electron 45 타입 정의에서 `app`의 `login` 이벤트의 `webContents`가 `null`일 수 있게 되었다 (타입 검사에서 드러남). 문서는 "webContents or Utility process"의 인증 요청이라고만 적고, 실제로 어떤 요청이 `null`로 오는지는 확인하지 않았다. HTTP 인증 처리기는 `null`이면 바로 반환해서 Electron 기본 동작 (취소)을 따른다. 물어볼 페이지가 없기 때문이다. 이 앱은 utility process를 쓰지 않는다.
- HTTP 인증 창의 결과를 받는 `console-message`가 위치 인자 `(event, level, message)`를 썼다. 이 인자는 Electron 45에서 deprecated이고 47에서 제거 예정이라, details 객체의 `message`로 바꿨다 (코드 리뷰에서 발견).

**검증**

- 타입 검사 통과, 전체 Jest 362 suites / 2,715 tests 통과 (1 skipped), ESLint 오류 0개 (기존 경고 6개). 프로덕션 빌드 경고 수는 42와 같다.
- 실제 앱 (프로덕션 빌드, 임시 appData)에서 42와 45를 같은 절차로 비교했다. 루프백 페이지의 Webpage 위젯에서 `window.open(..., 'popup')`으로 연 팝업이 `window.opener.postMessage`로 응답하는 것을 두 버전 모두 확인했다. OAuth 팝업이 쓰는 경로다. Electron 45는 sandbox가 아닌 창의 `window.open()` 자식을 별도 sandbox 프로세스로 여는데, 이 앱의 팝업은 원래 `sandbox: true`를 지정해서 영향이 없었다.
- 같은 화면 (Webpage 위젯 1개)의 유휴 메모리: Working Set 449 → 461MB, Private 241 → 235MB (Electron 프로세스 5개 합계).
- HTTP 인증 창 (`console-message`를 details 객체로 바꾼 뒤): Basic 인증 루프백 서버를 Webpage 위젯으로 열자 인증 창이 떴다. 아이디와 비밀번호를 넣고 Sign in을 누르자 창이 닫히고 페이지가 열렸다.
- System Monitor 위젯의 AceDeck 사용량 (`workingSetSize`를 KB로 보고 계산)이 475MB로, OS의 Working Set 합계 476MB와 맞았다. 단위는 바뀌지 않았다.
- Terminal 위젯에서 PowerShell이 시작되고, Copy Output과 Webpage의 주소 복사가 OS 클립보드에 들어가는 것을 `Get-Clipboard`로 확인했다.
- 패키지: MSI와 zip 빌드 성공. Electron 45의 ASAR 파일 fd 제한 때문에 패키지 실행 파일을 `ELECTRON_RUN_AS_NODE`로 띄워 `app.asar`의 node-pty를 로드하고 셸 출력을 받았다. 패키지 CLI (`app.asar/cli.js`)도 동작했다. 패키지 앱 자체는 띄우지 않았다. 설치판 데이터 폴더를 쓰게 되어, 설치판 프로필이 Chromium 156으로 바뀌기 때문이다.

**까다로웠던 포인트**

- 42 → 45 사이의 깨지는 변경은 27개였고, 이 코드에 닿은 것은 위의 두 개뿐이었다. 나머지는 macOS, 32비트, `contentTracing`, `safeStorage`, sandbox preload의 Node 심 (`Buffer`, `require('events')`) 등이다. preload는 `contextBridge`와 `ipcRenderer`만 쓴다. 권한 처리기는 화면 캡처의 새 권한 이름 `display-capture`도 승인한다.
- Electron 공식 깨지는 변경 목록에서 `webContents`가 `null`일 수 있다고 적은 이벤트는 `select-client-certificate`뿐이다. `login`은 타입 정의 (`webContents: WebContents | null`)로 알았다. 처음에는 "main의 `net` 요청에도 온다"고 적었으나, 근거 없는 추론이라 코드 리뷰 뒤에 고쳤다.

**수정 파일**

- **수정**: `package.json`, `yarn.lock`, `src/main/infra/clipboardProvider/clipboardProvider.ts`, `src/main/application/interfaces/clipboardProvider.ts`, `src/main/application/useCases/clipboard/{writeBookmarkIntoClipboard,writeTextIntoClipboard}.ts`, `src/main/infra/httpAuth/httpAuth.ts`
- **수정 (주석)**: `src/renderer/base/widgetApi.ts` (`writeBookmark`는 URL만 쓴다)
- **테스트**: `tests/main/infra/httpAuth/httpAuth.spec.ts` (`webContents` 없는 요청), `tests/main/application/useCases/clipboard/{writeBookmarkIntoClipboard,writeTextIntoClipboard}.spec.ts` (쓰기 실패 전달)

## 118. Web Query: 내장 엔진의 placeholder 직접 지정 *(2026-11-29)*

Web Query 설정에서 내장 엔진 (Google, Naver 등) 줄에 **Placeholder** 칸이 생겼다. 값을 넣으면 위젯의 검색창 회색 안내 문구가 그 값이 된다. 비워 두면 전처럼 "Search Google" 같은 자동 문구가 나오고, 칸의 회색 안내 문구가 칸의 용도와 그 자동 문구를 함께 보여 준다 (`Placeholder (default: Search Google)`). 자동 문구만 보이면 왼쪽 미리보기의 검색창과 같은 글이라 이미 채워진 값처럼 보였다. Custom Engine과 Webpage Widgets 모드는 전처럼 Description 칸이 placeholder다. 기존 위젯은 그대로 자동 문구가 나온다.

- `QueryEntry`에 `placeholder` 필드를 더했다. 내장 엔진 항목에서만 쓰고, `normalizeEntry`는 Custom Engine과 Webpages 모드 항목의 값을 빈 문자열로 둔다. `computeEntry`는 `placeholder.trim()`이 있으면 그 값을, 없으면 `enginePlaceholder`를 쓴다 (AI 작업의 확인 문구도 같은 함수).
- 내장 엔진에서 Custom Engine으로, 또는 Browser에서 Webpages 모드로 바꾸면 직접 정한 placeholder가 `descr`로 옮겨 간다. 없으면 전처럼 엔진 설명을 쓴다.
- 내장 엔진끼리 엔진만 바꾸면 직접 정한 placeholder는 남는다.
- AI `query` 작업의 확인 문구와 검색창의 접근성 이름 (`aria-label`)은 직접 정한 placeholder 옆에 엔진 이름을 붙인다 (예: `Company wiki, Google`). placeholder는 아무 글이나 될 수 있어, 그것만으로는 검색어가 어느 사이트로 가는지 알 수 없고 화면 낭독기에서 줄을 구분하지 못한다. 두 곳 모두 `computeEntry`의 `label`을 쓴다.

**까다로웠던 포인트**

- 기존 `descr` 필드를 재사용하지 않았다. 저장된 내장 엔진 항목에도 오래된 `descr`가 남아 있을 수 있다 (Custom Engine에서 내장 엔진으로 바꿀 때 `engine`만 바꾸고, 원본 Freeter의 단일 설정 형식도 함께 저장했다). 지금까지는 불러올 때 지워져 보이지 않았는데, 재사용하면 기존 위젯의 placeholder가 예전 Custom 설명으로 바뀐다.

**수정 파일**

- **수정**: `src/renderer/widgets/web-query/{settings.tsx,widget.tsx,aiActions.ts}`
- **테스트**: `tests/renderer/widgets/web-query/{fixtures.ts,settings.spec.ts,widget.spec.ts,aiActions.spec.ts}`

## 119. 오류 로그 파일 *(2026-12-11)*

앱에서 오류가 나면 `<앱 데이터 폴더>/logs/error.log`에 기록이 남는다. 설치본의 위치는 Windows 기준 `%APPDATA%\freeter-swh\logs\error.log`다. 설치본은 DevTools가 꺼져 있고 main의 console도 보이지 않아서, 지금까지는 사용자 PC에서 난 오류를 나중에 확인할 방법이 없었다. 정상 동작은 바뀌지 않는다. 오류가 없으면 파일도 생기지 않는다.

- 위치: "Open Data Folder"가 여는 `freeter-data` 폴더의 한 단계 위 `logs` 폴더다.
- 기록 대상: main의 IPC handler 오류 (61개 전부), renderer의 잡히지 않은 오류와 처리되지 않은 Promise reject, 위젯 오류 경계가 잡은 오류, 시작 실패. 실패한 IPC 호출은 main 쪽 기록 하나만 남기고, Chromium의 ResizeObserver 알림은 건너뛴다.
- 시작 실패: renderer 초기화 (`init()`)가 reject하면 빈 창 대신 "AceDeck could not start." 문구, 오류 메시지, 로그 위치를 보여 준다. 모듈을 불러오는 단계의 실패는 여기에 들어오지 않는다.
- 한 줄 형식: `<ISO 시각> [main|renderer] <어디서>: <메시지>`, 다음 줄부터 들여쓴 stack. 어디서와 메시지 안의 줄바꿈은 공백으로 바꾼다 (renderer가 보낸 글로 `[main]` 항목을 꾸밀 수 없게).
- 크기: 1MB를 넘으면 `error.old.log`로 바꾸고 새 파일을 시작한다 (최대 약 2MB). `error.old.log`가 잠겨 바꾸지 못하면 기록을 멈추지 않고 1MB를 넘겨 계속 덧붙인다. main과 renderer 각각 1분에 20건을 넘는 항목은 버리고, 버린 개수를 다음 항목 앞에 한 줄로 적는다.

**구조 (AOP 방식)**

- main: 모든 IPC handler가 지나는 `registerControllers` 한 곳에서 try/catch로 감싼다. 오류를 기록한 뒤 같은 오류를 다시 던지므로 renderer의 `invoke`는 전처럼 reject한다. controller 파일은 하나도 고치지 않았다.
- renderer: `index.tsx`에서 `window`의 `error`, `unhandledrejection` 리스너와 `createRoot`의 `onCaughtError`로 모은 뒤 새 채널 `freeter:log-error`로 main에 보낸다. preload는 범용 `invoke`를 이미 노출하므로 바꾸지 않았다.
- main은 renderer가 보낸 보고서의 형식을 검사하고 (문자열 필드만) 길이를 자른다 (어디서 200자, 메시지 2000자, stack 8000자).
- 검증 실패 시 IPC reject 값을 문자열에서 `Error`로 바꿨다.

**까다로웠던 포인트**

- React 19는 기본 설정에서 모든 렌더 오류를 console에 쓴다. 그래서 오류 경계에 `componentDidCatch`를 더하는 것만으로는 얻는 것이 없다. 문제는 기록이 console에만 있다는 점이었다.
- 잡히지 않은 렌더 오류는 React가 `window.reportError`로 알리고, 이것이 `window`의 `error` 이벤트를 일으킨다. 그래서 `onUncaughtError`를 따로 두면 같은 오류가 두 번 기록된다. `onCaughtError`는 설정하면 React의 기본 console 출력을 대체하므로 직접 `console.error`를 부른다.
- 로그는 `freeter-data` 밖에 둔다. 안에 두면 데이터 백업 (#108)이 로그까지 복사한다.
- IPC 인자는 기록하지 않는다. 파일 경로, 클립보드 내용, 메모 내용이 들어 있을 수 있다. 다만 오류 메시지 안에 경로가 들어갈 수는 있다.
- 쓰기는 큐로 한 번에 하나씩 한다. 크기 확인과 파일 교체가 동시에 일어나면 줄이 섞이거나 사라질 수 있다. 쓰기 실패는 reject하지 않고 console에만 남긴다 (로그 쓰기 실패가 다시 오류 로그를 부르는 반복을 막는다).

**수정 파일**

- **신규**: `src/common/base/errorReport.ts`, `src/main/application/interfaces/errorLog.ts`, `src/main/infra/errorLog/errorLog.ts`, `src/main/application/useCases/errorLog/logRendererError.ts`, `src/main/controllers/errorLog.ts`, `src/renderer/infra/errorLog/errorLog.ts`
- **수정**: `src/common/ipc/channels.ts`, `src/main/controllers/controller.ts`, `src/main/index.ts`, `src/main/infra/ipcMain/ipcMain.ts`, `src/renderer/index.tsx`
- **테스트**: `tests/main/infra/errorLog/errorLog.spec.ts`, `tests/main/application/useCases/errorLog/logRendererError.spec.ts`, `tests/renderer/infra/errorLog/errorLog.spec.ts` (신규), `tests/main/controllers/controller.spec.ts`, `tests/main/infra/ipcMain/ipcMain.spec.ts` (수정)

## 120. File Explorer 제거 *(2026-12-18)*

File Explorer 위젯을 제거했다. Add Widget 목록에서 사라지고, 이미 배치한 File Explorer는 `Unknown widget type`으로 표시된다. 편집 모드에서 그 위젯을 직접 삭제할 수 있다. AI 동작 `file-explorer.search`도 없어졌다. 폴더나 파일을 여는 버튼은 File Opener가 계속 맡는다.

**구조**

- 위젯 구현 (`src/renderer/widgets/file-explorer/`), 아이콘, AI 동작, 등록, 기본 팔레트 항목, 전용 테스트를 제거했다.
- 이 위젯만 쓰던 fs API `readDir`와 `search`를 WidgetApi, renderer provider, IPC 채널 (`fs-read-dir`, `fs-search`), main controller, use case (`readDir`, `searchFiles`), main provider에서 제거했다. 공통 타입 파일 `src/common/base/fs.ts`도 쓰는 곳이 없어 지웠다.
- `getHomeDir` (Terminal의 기본 작업 폴더)와 `getImageDataUrl` (작업대 배경 이미지)은 유지한다.

**까다로웠던 포인트**

- 제거는 #96 (D63)과 같은 방식이다. 위젯 등록만 빼면 `initAppStateWidgets`가 미등록 타입의 설정을 보존하고 셸이 안내를 표시한다. 배치와 설정을 자동으로 지우지 않으므로 코드를 되돌리면 기존 File Explorer가 그대로 돌아온다.
- IPC 채널은 앱 내부 전용이라 바깥 소비자가 없다. 그래서 두 단계로 나누지 않고 한 번에 제거했다.
- 예전 활동 기록의 `file_open` 이벤트에는 File Explorer로 연 파일도 섞여 있다. 이벤트 형식은 바꾸지 않았고 설명만 고쳤다.
- `@pierre/trees`는 File Explorer만 쓰던 의존성이지만 이번 변경에서는 남겼다. 2026-12-30에 지웠다.

**수정 파일**

- **삭제**: `src/renderer/widgets/file-explorer/` 전체, `src/main/application/useCases/fs/{readDir,searchFiles}.ts`, `src/common/base/fs.ts`
- **수정**: `src/renderer/widgets/index.ts`, `src/renderer/base/state/ui.ts`, `src/renderer/base/widgetApi.ts`, `src/renderer/base/widgetType.ts`, `src/renderer/application/interfaces/fsProvider.ts`, `src/renderer/application/useCases/widget/getWidgetApi.ts`, `src/renderer/infra/fsProvider/fsProvider.ts`, `src/renderer/ui/components/applicationSettings/applicationSettings.tsx`, `src/common/ipc/channels.ts`, `src/common/base/telemetry.ts`, `src/main/application/interfaces/fsProvider.ts`, `src/main/controllers/fs.ts`, `src/main/infra/fsProvider/fsProvider.ts`, `src/main/index.ts`
- **테스트**: `tests/renderer/widgets/file-explorer/`, `tests/main/application/useCases/fs/{readDir,searchFiles}.spec.ts` (삭제), `tests/main/controllers/fs.spec.ts`, `tests/main/infra/fsProvider/fsProvider.spec.ts`, `tests/renderer/infra/fsProvider/fsProvider.spec.ts`, `tests/renderer/application/useCases/widget/getWidgetApi.spec.ts`, `tests/renderer/widgets/registry.spec.ts`, `tests/renderer/widgets/setupSut.tsx`, `tests/{main,renderer}/infra/mocks/fsProvider.ts` (수정)

## 121. 격자를 원본 16×8로 되돌림 *(2026-12-23)*

작업판 격자를 32×16 (#34)에서 원본의 **16×8**로 되돌렸다. 칸이 커져서 위젯을 나란히 맞추기 쉽다. 저장된 배치는 업데이트 뒤 첫 실행 때 자동으로 변환하므로 위젯의 위치와 크기가 그대로 보인다. 홀수 좌표에 있던 위젯만 반 칸 움직인다. 칸 사이 여백은 4px을 유지한다.

최소 크기 (새 위젯의 기본 크기이기도 하다)는 아래와 같다. 원본에 있던 위젯은 Note만 빼고 원본 값이고, 포크에서 만든 위젯은 이전 값의 절반 (홀수는 올림)이다.

**(후속, 2027-01-02)** Note는 좁은 자리에도 둘 수 있게 원본 값 2×2에서 1×1로 다시 줄였다. Note가 좁거나 낮으면 (글 자리가 너비 140px 또는 높이 80px보다 작으면) 아래 단어·글자 수 줄 (#50)을 숨기고 그 자리에 글을 보인다.

| 구분 | 위젯 | 최소 크기 |
| --- | --- | --- |
| 원본 위젯 | Commander, File Opener, Link Opener, Note | 1×1 |
| 원본 위젯 | Timer | 1×2 |
| 원본 위젯 | Web Query | 2×1 |
| 원본 위젯 | To-Do List, Webpage | 2×2 |
| 포크 위젯 | Clock, D-Day | 2×1 |
| 포크 위젯 | System Monitor, Terminal | 2×2 |
| 포크 위젯 | Calculator | 2×3 |

이미 배치한 위젯이 최소 크기보다 작아도 그대로 둔다. 가장자리를 끌어 크기를 바꾸면 그때 최소 크기를 적용하고, Resize 메뉴는 지금 크기보다 작아지는 항목 (Narrower, Shorter)을 끈다.

**구조**

- 앱 상태 버전을 4로 올렸다. `migrateAppState`가 버전 2와 3의 레이아웃 좌표를 `halveLayoutUnits`로 절반으로 바꾼다.
- 변환 전 원문은 데이터 폴더에 `app-old-v3`으로 남긴다. 이전 버전 앱으로 돌아가려면 앱을 끄고 이 파일을 `app`으로 바꾼다.

**까다로웠던 포인트**

- 위치와 크기를 따로 반올림하면 붙어 있던 위젯이 겹친다. 양쪽 가장자리를 반올림하고 그 차이를 크기로 삼으면 겹치지 않는다. 한 칸짜리 위젯만 크기가 0이 될 수 있어서 1칸으로 올리고, 겹치면 아래로 민다.
- 버전 1 데이터는 격자가 16×8이던 때의 형식이라 변환하지 않는다. #34 전에 저장한 버전 2 데이터는 32×16 데이터와 구분할 수 없어 함께 절반이 된다.

**수정 파일**

- **수정**: `src/renderer/base/widgetLayout.ts`, `src/renderer/base/state/app.ts`, `src/common/data/stateStorage.ts`, 위젯 9종과 템플릿의 `index.ts` (`minSize`)
- **테스트**: `tests/renderer/base/widgetLayout.spec.ts`, `tests/renderer/base/state/ui.spec.ts`, `tests/common/data/stateStorage.spec.ts`, 격자 칸 수가 들어 있던 테스트 3개

## 122. AI 제어 통로 제거 *(2026-12-23)*

외부 AI 에이전트가 앱을 조작하던 통로 (#99)를 제거했다. 실제로 쓰지 않는 기능이라서다.

- `acedeck` 명령과 옛 이름 `freeter`, MCP 서버 (`acedeck mcp`)가 없어졌다.
- 앱 설정에서 **AI Actions: Always Allow**가 빠지고, 구역 이름이 "Privacy & AI"에서 **Privacy**로 바뀌었다.
- Terminal 위젯은 그대로다. 그 안에서 Claude Code나 Codex를 실행할 수 있지만, 이제 그 에이전트가 AceDeck을 조작하지는 못한다.
- Web Query의 AI 검색 엔진 (ChatGPT, Claude, Perplexity)과 사용 기록 내보내기도 그대로다.

**구조**

- main의 제어 서버와 endpoint 파일, 요청 중계, 확인 상자, CLI 번들 (`build/cli.js`), 설치본의 `resources/bin` 래퍼를 제거했다. 앱을 켜도 로컬 pipe를 열지 않고, Terminal 셸에 `FREETER_AI_*` 환경 변수와 bin 폴더 PATH를 넣지 않는다.
- renderer의 AI 요청 실행기와 작업 정의, IPC 채널 5개를 제거했다. `WidgetType`에서 `aiActions`, `runsPrograms`, `confirmSettings`를 뺐다. 세 필드 모두 AI 쓰기 확인에만 쓰였다.
- 버튼 위젯, Note, To-Do List, Timer, Web Query가 AI용으로 노출하던 함수를 뺐다. `exposeApi`는 Webpage가 Web Query에 `openUrl`과 `getUrl`을 주는 데 계속 쓴다.

**까다로웠던 포인트**

- 바깥 소비자는 에이전트 설정뿐이다. MCP나 CLI를 등록해 두었다면 그 설정을 직접 지워야 한다.
- 시작할 때 레지스트리의 PATH를 합치는 코드는 AI 통로와 같은 곳에 있지만 Terminal과 Commander가 프로그램을 찾는 데 필요해서 남겼다.
- 예전 데이터의 `aiAlwaysAllow` 값과 데이터 폴더의 `ai` 폴더는 지우지 않는다. 읽는 코드가 없다.

**수정 파일**

- **삭제**: `src/common/ai/`, `src/main/application/ai/`, `src/main/application/useCases/ai/`, `src/main/cli/`, `src/main/controllers/ai.ts`, `src/main/infra/aiControlServer/`, `src/renderer/application/interfaces/aiControlProvider.ts`, `src/renderer/application/useCases/ai/`, `src/renderer/base/ai/`, `src/renderer/infra/aiControlProvider/`, `src/renderer/widgets/aiTrigger.ts`, 위젯 8종의 `aiActions.ts`, `resources/bin/`, 그 래퍼의 줄바꿈만 정하던 `.gitattributes`, 관련 테스트, AI 설계·계획 문서 3개
- **수정**: `src/main/index.ts`, `src/main/application/terminal/terminalHost.ts`, `src/common/ipc/channels.ts`, `src/renderer/init.ts`, `src/renderer/base/{appConfig,widgetType}.ts`, `src/renderer/base/state/ui.ts`, `src/renderer/ui/components/applicationSettings/applicationSettings.tsx`, 위젯의 `index.ts`와 `widget.tsx`, `webpack.main.config.js`, `electron-builder.config.js`

## 123. 단축키 정비: 워크플로우 바로 가기, 프로젝트 전환, 포커스와 충돌 수정 *(2026-12-24)*

단축키 전체를 점검해 빠진 이동 키를 더하고, 키가 엉뚱한 곳으로 가던 경우를 고쳤다.

새 단축키 (View 메뉴에도 있다):

| 동작 | Windows / Linux | macOS |
| --- | --- | --- |
| 1~9번째 워크플로우로 바로 가기 | `Ctrl+1`~`9` | `Cmd+1`~`9` |
| 다음 / 이전 프로젝트 | `Ctrl+Shift+]` / `[` | `Cmd+Shift+]` / `[` |

달라진 동작:

- Webpage 위젯에서 `Ctrl+Tab`으로 워크플로우를 바꾸면, 전에는 숨은 페이지가 포커스를 유지해 이어서 친 글자를 받을 수 있었다. 이제 포커스를 뺀다. 편집 모드를 켤 때와 Webpage 탭이 숨을 때도 같다.
- Terminal에서도 `Ctrl+Tab`으로 워크플로우를 바꾼다. 전에는 셸에 Tab이 들어갔다. `Ctrl+Shift+C`로도 선택을 복사한다.
- 전역 단축키를 등록하지 못하면 (다른 앱이 쓰는 키) 알려 준다. 바꾸다 실패하면 쓰던 단축키가 그대로 동작하고 설정도 바꾸기 전 값으로 돌아간다.
- 설정 같은 모달 화면이 열려 있으면 편집 모드 (`Ctrl+E`)와 워크플로우·프로젝트 전환이 뒤 화면에 적용되지 않는다.
- 찾기 바가 열린 채 페이지에서 `Ctrl+F`를 다시 누르면 입력란으로 돌아간다. 페이지 안 iframe에 포커스가 있어도 찾기 바가 열린다.
- 페이지가 쓰지 않으면 Webpage 위젯 안에서도 `Alt+F` 같은 메뉴 열기가 된다 (Windows, Linux).
- macOS의 워크플로우 전환은 `Ctrl+Tab`이다. 전에는 OS 앱 전환기와 같은 `Cmd+Tab`이라 닿지 않았다.
- 메뉴에서 설정, 편집 모드, 워크플로우 전환을 고른 뒤 포커스가 가려진 화면이나 메뉴 이름에 남지 않는다 (Windows, Linux).
- Calculator는 `Ctrl+1`처럼 수정자를 누른 키를 숫자로 받지 않는다.

**구조**

- `initAppMenu.ts`: Go to Workflow 하위 메뉴, 프로젝트 전환 항목, 모달 확인 (`onMainScreen`), 숨긴 `Alt+글자` 항목 (`withTitleBarKeys` → `OPEN_APP_MENU_EVENT` → TitleBar).
- `releaseInertFocus`: inert 영역 안의 포커스를 뺀다. 숨은 워크플로우, 편집 모드의 위젯 본문, 숨은 Webpage 탭이 쓴다.
- `Ctrl+F`는 페이지에 스크립트를 주입하는 대신 다른 webview 단축키처럼 `guestKeyPolicy.ts`가 잡아 IPC로 보낸다 (#36의 방식을 대체).
- main의 전역 단축키 provider는 새 키를 먼저 등록하고, 성공하면 이전 키를 해제한다.

**까다로웠던 포인트**

- Chromium은 inert가 된 보통 요소의 포커스를 스스로 빼지만 `<webview>`는 남긴다. 작은 Electron 창에서 확인했다.
- 페이지가 쓰지 않은 키는 메뉴 단축키까지 오지만 앱 화면의 `keydown`으로는 오지 않는다. 그래서 webview에서의 `Alt+글자`는 숨긴 메뉴 항목으로 받는다.
- xterm은 `Ctrl+3`~`8`을 제어 문자로 셸에 보낸다. 워크플로우 바로 가기와 겹쳐서 Windows와 Linux에서는 앱이 갖는다.
- 개발 실행은 설치본과 전역 단축키가 늘 겹치므로 시작할 때의 실패를 알리지 않는다.
- macOS 동작은 실제 기기에서 확인하지 않았다.

**수정 파일**

- **신규**: `src/renderer/helpers/releaseInertFocus.ts`, `src/renderer/base/appMenuEvents.ts`, `src/renderer/widgets/webpage/findEvents.ts`, `src/renderer/application/useCases/workflowSwitcher/switchWorkflowByIndex.ts`, `src/renderer/application/useCases/projectSwitcher/switchProjectByOffset.ts`
- **수정**: `src/common/base/menu.ts`, `src/common/ipc/channels.ts`, `src/main/infra/browserWindow/{browserWindow,guestKeyPolicy}.ts`, `src/main/infra/globalShortcut/globalShortcutProvider.ts`, `src/renderer/init.ts`, `src/renderer/application/useCases/appMenu/initAppMenu.ts`, `src/renderer/application/useCases/globalShortcut/initMainShortcut.ts`, `src/renderer/infra/widgetEventRelay/widgetEventRelay.ts`, `src/renderer/ui/components/app/app.tsx`, `src/renderer/ui/components/titleBar/titleBar.tsx`, `src/renderer/ui/components/widget/widget.tsx`, `src/renderer/ui/components/worktable/widgetLayout/widgetLayout.tsx`, `src/renderer/widgets/appModules.ts`, Calculator·Terminal·Webpage 위젯
- **테스트**: 신규 `globalShortcutProvider.spec.ts`, `switchWorkflowByIndex.spec.ts`, `switchProjectByOffset.spec.ts`, 기존 spec 11개에 추가

## 124. 위젯 저장 규칙 통합과 구조 정리 *(2026-12-25)*

위젯마다 따로 있던 저장 규칙을 하나로 모으면서, 쓴 내용이 사라지던 경우를 고쳤다. 겹치던 내부 구조도 함께 정리했다.

달라진 동작:

- **설정 창의 미리보기**: Note는 읽기 전용이다. 전에는 미리보기에 쓴 글이 저장된 뒤, 원래 위젯을 편집하면 사라졌다. Web Query 미리보기에서 한 검색은 기록하지 않는다. 전에는 원래 위젯에서 다시 검색하면 사라졌다.
- **공유 Note**: 다른 위젯이 바꾼 글을 다시 읽지 못하면 본문 대신 오류 문구를 보여 주고 저장을 막는다. 전에는 옛 글이 편집할 수 있는 채로 남아 다음 편집이 새 글을 덮어썼다. 다음에 읽기가 성공하면 돌아온다.
- **Web Query**: 저장된 기록을 읽기 전에 한 검색도 기록에 남는다. 전에는 빠졌다. 기록을 읽지 못하면 그동안의 검색은 기록에도 제안에도 나오지 않는다 (전과 같다).
- **App Manager**: 검색 중에도 편집 중인 앱은 목록에 남는다. Projects에만 있던 동작이다.
- **Project Manager**: OK를 누른 뒤 복제가 끝나기 전에 Cancel을 누르면 저장하지 않는다. 전에는 창을 닫은 뒤에도 복제와 삭제가 적용됐다. 이미 복사한 위젯 데이터는 비운다. 저장하는 동안에는 목록과 설정을 고칠 수 없고, 다시 누른 OK는 무시한다.
- **Webpage 사용자 CSS**: 설정에서 CSS를 연달아 바꿔도 앞의 CSS가 페이지에 남지 않는다.

후속 수정 (2026-12-30):

- **공유 Note에서 사라지던 글**: 같은 공유 키의 다른 노트로 옮겨 이어 써도 앞 노트에 쓴 글이 남는다. 옮긴 직후 앞 노트의 저장이 끝나기 전에 입력하는 경우는 여전히 예외다. 전에는 포커스만 받은 노트가 새 글 반영을 미뤄서, 옛 글에 이어 쓴 내용이 새 글을 덮어썼다. 마크다운 노트는 다시 읽은 글을 편집으로 잘못 보고 저장해, 그 사이 다른 노트에 쓴 글을 되돌릴 수 있었다.
- **마크다운 노트의 설정 미리보기**: 이제 정말로 읽기 전용이다. 전에는 글을 쓰거나 체크박스를 누를 수 있었고, 그 내용은 저장되지 않았다.
- **잠긴 파일 읽기**: 백신 같은 프로그램이 파일을 잠깐 잠그면 짧게 다시 시도한다. 전에는 한 번만 실패해도 방금 저장한 공유 노트가 오류 문구로 바뀌었다.
- **손상된 위젯 데이터**: To-Do, Web Query, Timer의 파일이 깨져 있으면 원문을 `<키>-corrupt` 파일로 남긴다. 전에는 빈 목록으로 보이다가 다음 저장이 원문을 지웠다.
- **실패하거나 취소한 복제**: 그때까지 복사한 위젯 데이터를 모두 비운다. Project Manager에서 취소하면 복사도 바로 멈춘다.
- **Webpage 사용자 CSS**: 페이지를 불러오는 중에 바꾼 CSS도 나중에 고치거나 지울 수 있다.
- **Web Query**: 첫 읽기 전에 기록을 지우고 다시 검색해도 지운 기록이 돌아오지 않는다.

**구조**

| 정리한 곳 | 전 | 후 |
| --- | --- | --- |
| 위젯이 저장하는 값 | 위젯 4종이 각자 구현 | `storedValue.ts` (`createStoredValue`, `useStoredValue`) |
| 위젯 데이터의 위치 | 위젯 API와 To-Do가 따로 계산 | `widgetDataLocation.ts` |
| 위젯 API의 셸 콜백 | 순서로 넘기는 인자 6개 | 이름이 있는 `WidgetApiHandlers` |
| Webpage의 게스트 연결과 번역 | `widget.tsx` 안에 기능마다 한 벌 | `guestPage.ts`, `pageTranslation.ts` |
| 터미널 시작 준비 | `main/index.ts` 안, 테스트 없음 | `terminalRuntime.ts`, `prepareProgramEnv` |
| 데이터 저장소 IPC | 채널 22개, use case 19개, controller 4개 | 채널 7개, controller 1개 |
| Projects와 Apps 관리 화면 | 목록과 초안이 두 벌 | `createListDraftUseCases`, `ListManager` |

**까다로웠던 포인트**

- 미리보기의 `dataStorage`를 통째로 읽기 전용으로 만들 수는 없다. To-Do는 미리보기와 원래 위젯이 같은 store를 쓰므로, 저장까지 막으면 화면에만 남은 항목이 재시작 뒤 사라진다.
- 읽지 못한 값을 덮어쓰면 안 되는 것 (노트, 검색 기록, 타이머)과 덮어써도 되는 것 (활성 탭)이 다르다. 활성 탭은 읽기를 기다리지 않고 바로 저장하고, 읽기에 실패해도 고른 탭을 유지한다.
- 첫 읽기를 기다리는 값은 그사이 위젯이 언마운트되어도 버리면 안 된다. 읽기가 끝난 뒤 저장된 값과 합쳐서 쓴다.
- 첫 읽기 전에 검색 기록을 지우면 저장된 기록과 합치지 않고 저장된 기록도 지운다. 합치면 지운 기록이 돌아온다.
- 저장소 통로를 합치면 앱 상태 저장소의 삭제와 비우기까지 열린다. main이 거부한다.
- Windows 환경 변수를 복사하면 `PATH`를 찾지 못할 수 있다 (키 이름이 `Path`). 셸 목록은 살아 있는 `process.env`로 찾는다.
- TinyMDE는 `setContent`에서도 `change`를 낸다. 글을 비교해서 거르면 `\r\n`이 든 글에서 어긋나므로, 읽은 글을 넣는 동안을 따로 표시한다.
- TinyMDE의 읽기 전용은 contenteditable만으로 되지 않는다. 요소에 직접 넣은 `-webkit-user-modify`가 이긴다. 편집기를 mock한 테스트는 이것을 잡지 못했다.
- `insertCSS`의 key는 페이지 프로세스마다 1부터 다시 시작한다. 옛 CSS를 새 CSS보다 나중에 지우면 새 CSS가 지워질 수 있다.
- 손상 사본의 쓰기는 기다리지 않는다. 쓰기가 계속 실패하면 끝나지 않아 위젯이 읽기에서 멈춘다.
- 관리 화면 목록의 색 변수는 `--freeter-listManager*` 한 벌이 됐다. 모든 테마에서 두 벌의 값이 같았다.

**수정 파일**

- **신규**: `src/renderer/widgets/storedValue.ts`, `src/renderer/base/widgetDataLocation.ts`, `src/renderer/widgets/webpage/{guestPage,pageTranslation,pageCss}.ts`, `src/main/infra/terminal/terminalRuntime.ts`, `src/main/infra/env/registry.ts`, `src/main/controllers/dataStorage.ts`, `src/renderer/infra/dataStorage/dataStorage.ts`, `src/renderer/application/useCases/listDraft/`, `src/renderer/application/useCases/{projectManager/projectDraft,appManager/appDraft}.ts`, `src/renderer/ui/components/listManager/`
- **수정**: `src/main/index.ts`, `src/main/infra/env/windowsPath.ts`, `src/common/ipc/channels.ts`, `src/renderer/init.ts`, `src/renderer/application/useCases/widget/getWidgetApi.ts`, `src/renderer/base/widgetApi.ts`, `src/renderer/base/state/ui.ts`, 위젯 5종 (Note, Timer, To-Do, Web Query, Webpage)의 `widget.tsx`, 두 관리 화면
- **삭제**: 저장소별 use case, controller, adapter, 두 관리 화면의 목록과 초안 use case
- **테스트**: 신규 spec 9개 (`storedValue`, `widgetDataLocation`, `guestPage`, `pageTranslation`, `pageCss`, `terminalRuntime`, main과 renderer의 `dataStorage`, `listDraft`). 지운 module의 spec은 함께 지웠다
- **후속 수정 (2026-12-30)**: `src/renderer/widgets/{note/widget,web-query/widget}.tsx`, `src/renderer/widgets/{storedValue,webpage/pageCss}.ts`, `src/common/infra/dataStorage/{withJson,withWriteRetry}.ts`, `src/main/infra/{utils/atomicFile,dataStorage/fileDataStorage}.ts`, `cloneWidget.ts`, `cloneWorkflow.ts`, `saveChangesInProjectManager.ts`. 신규 테스트는 `tests/renderer/widgets/note/markdownEditor.spec.ts` (실제 편집기)

## 125. Webpage 탭 강화: 임시 탭, 고정하기, 끌어서 이동, 제목 선택 *(2026-12-30)*

탭을 두 가지로 나눴다.

| | 고정 탭 | 임시 탭 |
| --- | --- | --- |
| 추가 | 위젯 설정, 핀 버튼 | 머리글의 +, 탭이나 링크 오른쪽 클릭, 새 탭 링크 (설정을 켰을 때) |
| 삭제 | 위젯 설정 | 탭의 x |
| 순서 | 편집 모드에서 끌기 | 고정 탭 뒤에 연 순서대로 |
| 앱을 다시 켜면 | 그대로 | 사라짐 |

**임시 탭**: 설정이나 편집 모드 없이 열고 닫는다. +는 빈 탭이나 정해 둔 시작 페이지를 연다 (#129). 링크를 오른쪽 클릭하면 Open link in temporary tab이 있다. 위젯 설정의 New-Tab Links를 켜면, 새 탭으로 열리는 링크가 기본 브라우저로 나가지 않고 임시 탭으로 열린다 (기본은 꺼짐). 가운데 클릭이나 Ctrl/Cmd+클릭은 보던 탭에 머문다. 임시 탭은 연 탭의 로그인을 그대로 쓰고, 닫으면 연 탭으로 돌아간다. 위젯 하나에 20개까지다.

**고정하기**: 액션 바의 핀 버튼 (Add this page as a fixed tab)을 누르면 보던 페이지가 마지막 고정 탭이 된다. 임시 탭에서 누르면 그 탭이 페이지를 다시 열지 않고 고정된다. 전에는 주소를 복사해 위젯 설정에 붙여 넣어야 했다. 보던 탭에 그대로 머물고, 이미 탭인 페이지에서는 버튼이 꺼진다. Actions 설정에서 숨기거나 옮길 수 있다.

**끌어서 이동**: 편집 모드에서 탭을 끌어 놓으면 순서가 바뀐다. 워크플로우 탭과 같은 방식이다. 페이지는 다시 열리지 않는다. 위젯 자체는 탭 밖의 헤더나 본문을 끌어 옮긴다.

**제목 선택**: Webpage 위젯의 탭마다 무엇을 보일지 고른다. 탭이 많으면 이름이 자리를 차지해 탭이 잘렸고, 이름을 비워도 페이지 제목이 나와서 아이콘만 남길 방법이 없었다.

| 설정 | 탭에 보이는 것 |
| --- | --- |
| Page Title | 지금 열린 페이지의 제목 (원본 동작) |
| Custom Name | 직접 쓴 이름 |
| Icon Only | favicon만. 마우스를 올리면 직접 쓴 이름 (없으면 페이지 제목)이 툴팁에 나온다 |

- 위젯 설정의 URL과 Tabs 줄마다 선택 상자가 있다. "Set all tabs to" 버튼 세 개는 모든 탭을 한 번에 바꾼다.
- 기존 탭은 그대로 보인다. 이름이 있으면 Custom Name, 없으면 Page Title로 읽는다.
- 방식을 바꿔도 쓴 이름은 지우지 않는다.

**까다로웠던 포인트**

- main은 위젯 설정을 모른다. 그래서 새 탭 요청을 렌더러에 알리고, 위젯이 받지 않으면 렌더러가 기본 브라우저로 연다. 받을 위젯이 없어도 링크가 사라지지 않는다.
- 탭이 여러 개면 헤더가 한 줄로 놓인다 (탭, +, 액션 바). 액션 바가 마지막 탭과 +를 덮지 않는 대신, 숨어 있을 때도 자리를 차지한다. 좁은 위젯에서 탭이 눌리지 않도록 헤더의 절반까지만 차지하고, 마우스를 올리면 왼쪽으로 펼쳐진다.
- 탭이 하나인 위젯은 `<webview>`를 다른 구조로 그려서, 탭을 더하면 보던 페이지가 처음 주소로 다시 열렸다. 하나일 때도 같은 구조로 그린다.
- 같은 URL의 탭은 세션이 갈라진다 (#67). 그래서 이미 있는 페이지는 더하지 않는다. 같은 URL의 탭을 끌어 순서를 바꿀 때는 세션 번호를 저장한다. 저장하지 않으면 두 탭의 로그인 계정이 뒤바뀐다.
- 첫 탭은 설정의 다른 필드에 있다. 옮길 때 한 목록으로 합쳤다가 나눈다.
- favicon이 없거나 불러오지 못한 페이지를 Icon Only로 두면 빈 탭이 된다. 이때는 이름을 보인다. 불러오는 동안에는 로딩 표시가 아이콘을 대신한다.
- 이름을 숨겨도 화면 낭독기가 탭을 구별하도록 접근성 이름은 남긴다.

**수정 파일**

- **신규**: `src/renderer/widgets/webpage/{tempTabs,newTabEvents}.ts`, `src/renderer/widgets/webpage/icons/add-tab.svg`
- **수정**: `src/main/infra/browserWindow/{browserWindow,windowOpenPolicy}.ts`, `src/common/ipc/channels.ts`, `src/renderer/infra/widgetEventRelay/widgetEventRelay.ts`, `src/renderer/widgets/webpage/{settings,widget}.tsx`, `src/renderer/widgets/webpage/{actions,actionBar,contextMenu,guestPage,index}.ts`, `src/renderer/base/widgetApi.ts` (`iconOnly`, `closable`, `movable`, `onMove`, `updateSettings`), `src/renderer/application/useCases/widget/getWidgetApi.ts`, `src/renderer/ui/components/widget/{widget.tsx,widget.module.scss}`, `settingsScreen.module.scss` (꺼진 입력을 흐리게)
- **테스트**: `tests/renderer/widgets/webpage/{settings,widget,actionBar,contextMenu}.spec.ts`, `getWidgetApi.spec.ts`, `widgetEventRelay.spec.ts`, `windowOpenPolicy.spec.ts`, `tests/renderer/ui/components/widget/widget.spec.tsx`

## 126. Webpage 탭 메뉴와 안 읽음 표시 *(2026-12-30)*

**탭 메뉴**: 탭을 오른쪽 클릭하면 그 탭에서 할 일이 나온다. 전에는 위젯 설정이나 액션 바에 있었고, 보고 있지 않은 탭은 먼저 열어야 했다.

| 항목 | 고정 탭 | 임시 탭 |
| --- | --- | --- |
| Reload, Mute tab | O | O |
| Rename… | O | |
| Show (Page Title, Custom Name, Icon Only) | O | |
| Keep as a fixed tab | | O (이미 고정 탭인 페이지, 웹 주소가 아닌 페이지에서는 꺼짐) |
| Close | | O |
| Reopen closed temporary tab | O | O |

- 고정 탭 삭제는 메뉴에 없다. 위젯 설정에서만 한다 (#125의 구분).
- 이름은 탭 자리에서 바로 쓴다. Enter를 누르거나 다른 곳을 누르면 저장, Esc는 취소다. 비우면 페이지 제목으로 돌아간다. Icon Only 탭은 이름을 바꿔도 아이콘만 보이고, 이름은 툴팁에 나온다.
- 닫은 임시 탭은 최근 10개까지 보던 페이지로 되살린다. 탭이 하나만 남아 탭 줄이 없으면 페이지 오른쪽 클릭 메뉴에서 되살린다.
- 편집 모드에서는 전처럼 위젯 메뉴가 나온다.

**안 읽음 표시**: Icon Only와 Custom Name 탭은 페이지 제목을 가려서 `(3)` 같은 안 읽음 표시도 보이지 않았다. 이제 배지로 보인다.

| 페이지 제목 | 배지 |
| --- | --- |
| `(3) …`, Gmail의 `받은편지함 (3) - 주소` | 3 (100부터는 99+) |
| `(9+) …` | 9+ |
| Slack `! …` (멘션, DM) | ! |
| Slack `* …`, Discord `• …` | 점 |

**까다로웠던 포인트**

- 이름을 쓰는 동안에도 다른 탭의 제목이 바뀌면 헤더가 다시 그려진다. 그때 글자를 다시 선택하면 다음 글자가 쓰던 이름을 지운다. 그래서 처음 한 번만 선택한다.
- Esc를 그대로 두면 최대화한 위젯까지 닫힌다.
- 이름을 쓰다가 다른 탭을 누르면, 누르는 순간 입력칸이 줄어 탭이 움직이고 클릭이 빗나갔다. 마우스 버튼을 뗀 뒤에 이름 쓰기를 끝낸다.
- 보고 있지 않은 탭은 흐리게 그리는데, 배지까지 흐려졌다. 배지가 있는 탭은 흐리게 하지 않는다.
- 좁은 위젯에서는 액션 바가 이름 칸을 가렸다. 이름을 쓰는 동안 액션 바를 숨긴다.
- 배지는 페이지 제목만 읽는다. 제목이 `(1) 개요`인 문서에도 1이 나온다.

**수정 파일**

- **신규**: `src/renderer/widgets/webpage/unread.ts`
- **수정**: `src/renderer/widgets/webpage/{settings,widget}.tsx`, `src/renderer/widgets/webpage/{actions,contextMenu,tempTabs}.ts`, `src/renderer/base/widgetApi.ts` (`badge`, `rename`, `menuOf`), `src/renderer/ui/components/widget/{widget.tsx,widgetViewModel.ts,widget.module.scss}`
- **테스트**: `tests/renderer/widgets/webpage/{unread,settings,widget,contextMenu}.spec.ts`, `tests/renderer/ui/components/widget/widget.spec.tsx`

## 127. 앱 밖에서도 보이는 안 읽음: 작업 표시줄, 트레이, 워크플로우 탭 *(2026-12-30)*

안 읽음 배지 (#126)는 그 위젯을 볼 때만 보였다. 이제 AceDeck을 열지 않아도 안다.

| 곳 | 보이는 것 |
| --- | --- |
| Windows 작업 표시줄의 AceDeck 아이콘 | 모든 Webpage 위젯의 합계 (다른 프로젝트 포함) |
| Windows 트레이의 AceDeck 아이콘 | 같은 합계. 아이콘에는 점 (멘션이나 DM이 있으면 빨간색, 아니면 파란색), 숫자는 툴팁 (`AceDeck - 3 unread`) |
| 워크플로우 탭 | 그 워크플로우의 Webpage 위젯 합계 |

- 숫자가 있으면 숫자 (99+까지), 숫자 없이 멘션이나 DM만 있으면 `!`, 그 밖에는 점이다. 멘션이나 DM이 있으면 배지가 빨간색이다. 위젯 탭의 `!`도 빨간색이 되었다.
- 제목을 그대로 보이는 탭, 탭이 하나인 위젯, 임시 탭도 센다.
- **끄기**: 탭 오른쪽 클릭 메뉴의 Unread badge를 끄면 탭 배지와 합계에서 모두 빠진다. 제목이 거의 늘 `(9+)`인 사이트를 그 자리에서 뺄 수 있다. 그 위젯에서 같은 사이트와 로그인인 탭은 함께 꺼지고, 나중에 임시 탭으로 열어도 꺼진 채로 열린다. 탭이 하나인 위젯은 페이지 오른쪽 클릭 메뉴에 있다.
- 창을 닫으면 작업 표시줄 아이콘이 없어진다. 트레이 아이콘은 남으므로 창을 닫아 둔 동안에도 안다.
- macOS는 Dock 아이콘, Linux는 지원하는 작업 표시줄에 숫자를 보인다 (`app.setBadgeCount`). 이 두 OS에서는 확인하지 못했다. 트레이는 Windows만 바꿨다.

**까다로웠던 포인트**

- 같은 로그인으로 연 Notion 탭 네 개는 모두 같은 수를 보인다. 그대로 더하면 네 배가 된다. 세션과 사이트가 같으면 한 번만 센다. Gmail은 제목의 계정 주소로 나눈다.
- 창을 닫으면 (트레이로 숨으면) 작업 표시줄 단추가 없어지고, 다시 열면 표시가 없는 새 단추가 생긴다. 창이 다시 나올 때 마지막 표시를 다시 둔다.
- 트레이 아이콘은 16~24px이라 두 자리 숫자를 읽기 어렵고 `99+`는 읽히지 않는다. 그래서 점과 툴팁으로 나눴다. 점을 그린 아이콘은 화면 배율에 맞는 픽셀 크기로 만들어 Windows가 다시 늘이지 않게 한다.
- 새 메시지가 오면 제목을 번갈아 바꾸는 페이지가 있다. 그대로 따라가면 탭 배지와 아이콘이 깜빡인다. 페이지마다 줄어든 값은 2초 (불러오는 중이면 10초) 기다렸다가 알린다. 직접 끄거나 탭을 닫으면 바로 바뀐다.
- Gmail은 메일을 열면 제목에서 수가 사라지고, 임시보관함 제목에는 안 읽음이 아닌 수가 있다. 받은편지함에서 본 수를 그대로 둔다.
- 제목이 바뀔 때마다가 아니라 안 읽음이 바뀔 때만 store에 쓰고, 합계가 바뀔 때만 main에 보낸다. 디스크에는 저장하지 않는다.
- 떠 있는 위젯만 센다. Memory Saver가 내리거나 지운 위젯의 몫은 바로 사라진다.

**수정 파일**

- **신규**: `src/renderer/base/unread.ts`, `src/renderer/application/useCases/widget/setWidgetUnread.ts`, `src/renderer/application/useCases/browserWindow/initUnreadBadge.ts`, `src/renderer/infra/browserWindowProvider/unreadIcon.ts`, `src/renderer/ui/components/basic/unreadBadge/`, `src/main/application/interfaces/unreadBadgeProvider.ts`, `src/main/application/useCases/browserWindow/setUnreadBadge.ts`, `src/main/infra/unreadBadgeProvider/unreadBadgeProvider.ts`, `src/main/infra/trayProvider/unreadDot.ts`
- **수정**: `src/renderer/widgets/webpage/{settings,widget}.tsx`, `src/renderer/widgets/webpage/{unread,tempTabs,actions,contextMenu}.ts`, `src/renderer/base/widgetApi.ts` (`setUnread`), `src/renderer/base/state/{ui,app}.ts` (`widgetUnread`), `src/renderer/ui/components/workflowSwitcher/`, `src/renderer/ui/components/widget/`, `src/common/ipc/channels.ts` (`set-unread-badge`), `src/main/controllers/browserWindow.ts`, `src/main/infra/trayProvider/trayProvider.ts`, `src/main/index.ts`, `src/renderer/init.ts`
- **테스트**: `tests/renderer/base/unread.spec.ts`, `setWidgetUnread.spec.ts`, `initUnreadBadge.spec.ts`, `setUnreadBadge.spec.ts`, `unreadBadgeProvider.spec.ts`, `trayProvider.spec.ts`, `unreadDot.spec.ts`, `tests/renderer/widgets/webpage/{widget,unread,settings,contextMenu}.spec.ts`, `workflowSwitcher.spec.tsx`

## 128. 카메라·마이크·위치는 사이트별로 묻기 *(2026-12-30)*

전에는 Webpage 위젯의 페이지가 카메라, 마이크, 위치를 요청하면 묻지 않고 허용했다. 이제 처음 요청할 때 그 위젯 위에 바가 나온다. "meet.google.com wants to use your camera and microphone."처럼 어떤 사이트가 무엇을 원하는지 보이고, Allow나 Block을 누르면 사이트별로 기억한다. x (Not now)는 이번만 거부한다.

| 처리 | 권한 |
| --- | --- |
| 묻기 | 카메라, 마이크, 위치, 클립보드 읽기 |
| 전처럼 허용 | 알림, 전체 화면, 클립보드 쓰기, 저장소, 화면 켜 두기 등 |
| 거부 | 화면 캡처, USB·HID·시리얼, NFC, 스마트카드, VR·AR, MIDI SysEx 등과 새로 생긴 모르는 권한 |

- **답하기 전**: 페이지는 기다린다. 답하지 않고 다른 페이지로 가거나 닫으면 이번만 거부하고 기억하지 않는다. 숨은 탭의 질문은 그 탭을 열 때 보인다. 그동안 그 탭에 `?` 배지가 붙고, 마우스를 올리면 질문이 나온다. 안 읽음 합계 (#127)에는 넣지 않는다.
- **다른 사이트가 끼워 넣은 페이지**: "zoom.us, embedded in example.com, wants to ..."처럼 두 사이트를 모두 보인다. 허용도 그 조합에만 적용된다.
- **앱 안 팝업**: 팝업 창이 위젯을 덮으므로 팝업에 붙은 대화상자가 묻는다.
- **바꾸기**: 페이지나 탭을 오른쪽 클릭하면 Site permissions에서 Allow, Block, Ask next time으로 바꾼다. 보고 있지 않은 탭도 그 탭의 메뉴 (#126)에서 바꾼다. 이미 켜진 카메라는 새로고침해야 꺼진다.
- **임시 세션**: 결정을 디스크에 쓰지 않고, 앱을 끄면 잊는다. 저장된 결정도 쓰지 않으므로 따로 묻는다.

**까다로웠던 포인트**

- Electron의 권한 확인은 허용과 거부만 답할 수 있다. 정하지 않은 권한을 거부로 답하면 페이지가 요청조차 하지 않을 수 있어서 허용으로 답하고, 실제 접근은 요청 단계에서 막는다. 장치 이름 목록만은 답하기 전까지 숨긴다.
- 페이지는 위젯이 준비되기 전 (dom-ready 전)에도 물을 수 있다. 이벤트로 보내면 사라지므로 상태로 보관한다.
- 바의 버튼은 화면에 보인 지 0.5초 뒤에 눌린다. 페이지가 클릭 위치에 바를 띄우는 것을 막는다. 숨은 탭에서 기다리던 바는 탭을 연 때부터 센다. 새 창 알림이 가려졌다가 다시 나올 때도 새로 기다린다.
- Electron은 어느 iframe이 요청했는지 주지 않는다. 주소로 찾으므로, 주소가 같고 origin이 다른 iframe이 섞이면 거부한다.

**수정 파일**

- **신규**: `src/common/base/sitePermission.ts`, `src/main/application/sitePermissions/{siteDecisions,sitePermissions}.ts`, `src/main/controllers/sitePermissions.ts`, `src/main/infra/permissions/{permissionPolicy,popupPermissionDialog}.ts`, `src/renderer/application/interfaces/sitePermissionProvider.ts`, `src/renderer/infra/sitePermissionProvider/sitePermissionProvider.ts`, `src/renderer/widgets/webpage/{sitePermissions,armedNotice}.ts`, `src/renderer/widgets/webpage/permissionBar.tsx`
- **수정**: `src/main/infra/permissions/permissionHandler.ts`, `src/main/infra/browserWindow/browserWindow.ts`, `src/main/index.ts`, `src/common/ipc/channels.ts`, `src/renderer/base/widgetApi.ts`, `src/renderer/application/useCases/widget/getWidgetApi.ts`, `src/renderer/infra/widgetEventRelay/widgetEventRelay.ts`, `src/renderer/init.ts`, `src/renderer/widgets/webpage/{widget.tsx,widget.module.scss,contextMenu.ts,index.ts}`
- **테스트**: 신규 `sitePermission`, `siteDecisions`, `sitePermissions` (main 2개, renderer 1개), `popupPermissionDialog` spec. 수정 `permissionHandler`, `widgetEventRelay`, `getWidgetApi`, Webpage `widget`, `contextMenu` spec

## 129. Webpage를 말로 조작하는 AI 패널 *(2026-12-30)*

Webpage 위젯의 액션 바에 AI 버튼이 생겼다. 누르면 페이지 옆에 패널이 열린다. 할 일을 말하면 AI가 그때 보고 있는 탭에서, 보이는 상태 그대로 읽고 이동하고 입력하며 결과를 알려 준다. 페이지를 다시 읽지 않으므로 쓰던 글과 스크롤이 남는다. 따로 시키고 싶으면 +로 빈 탭을 열고 거기서 말하면 된다. AI는 이 PC에 설치하고 로그인한 Claude Code다. 조작하는 방법은 ego lite를 따랐다.

| 하는 일 | 처리 |
| --- | --- |
| 읽기, 검색, 같은 사이트 안의 이동, 글자 입력, 빈 탭에서 처음 여는 사이트 | 묻지 않는다 |
| 보내기, 삭제, 결제, 게시, 저장, 뜻을 알 수 없는 일, 처음 가는 사이트 | 확인 카드로 묻는다 |
| 비밀번호와 카드 칸, 파일 첨부, 클립보드 | AI가 하지 못한다. 사용자에게 부탁한다 |

- **확인 카드**: 누르려는 버튼, 그 주변의 글 (표의 어느 줄인지, 어느 채널인지, 칸이 아닌 곳에서 고른 값), 칸의 값, 실제로 나가는 내용을 보인다. 끌어 놓을 때는 놓는 자리도 보인다. 주변 글의 카드 번호와 주민등록번호는 가린다. AI가 한 말이 아니라 페이지와 요청에서 읽은 값이다. 버튼은 카드가 보인 지 0.5초 뒤에 눌린다. 허용은 그 동작 한 번뿐이고, 확인을 끄는 설정은 없다. 허용하는 사이에 페이지의 값이나 그 줄의 내용이 바뀌면 다시 묻고, 세 번을 물어도 계속 바뀌면 누르지 않는다. 거절하면 AI는 거기서 멈추고 알린다.
- **거절한 뒤**: 페이지를 새로고침하지 않는다. 쓰던 글이 남아야 하기 때문이다. 페이지가 이미 보낸 것처럼 보일 수 있을 때는 패널이 "보내지 않았다"고 알리고, 되돌리는 방법과 새로고침 버튼을 준다. Notion처럼 바뀐 내용을 나중에 스스로 보내는 앱이 있다는 것도 함께 알린다. AI가 스스로 되돌리지는 않는다.
- **일하는 동안**: 그 탭에 테두리와 "The AI is working in this tab"이 보이고, 마우스와 키가 페이지에 닿지 않는다. **Stop and take over**를 누르면 AI가 멈추고 바로 쓸 수 있다. 다른 탭이나 위젯은 그대로 쓴다.
- **쓰던 글 지키기**: 사용자가 쓰던 글이 사라질 이동과 새로고침은 하지 않는다. AI는 새 임시 탭을 연다.
- **다음 메시지**: 그때 보고 있는 탭에서 한다. 대화는 위젯마다 하나로 이어진다.
- **진행과 멈춤**: AI가 무엇을 하는지 한 줄씩 나오고, 일하는 탭에 `AI` 배지가 붙는다. Stop을 누르면 멈춘다.
- **패널 크기**: 폭은 끌어서 바꾸고 위젯마다 기억한다. 위젯이 좁으면 (560px 미만) 페이지 아래로 가고, 높이도 낮으면 위젯을 덮는다.
- **준비가 안 됐을 때**: Claude Code가 없거나 로그인하지 않았으면 할 일을 알려 준다. 앱은 비밀번호나 토큰을 읽지 않는다.
- **비용**: 패널을 쓰지 않으면 프로세스가 생기지 않고, 페이지에 아무것도 붙지 않는다. 일이 끝나면 페이지에서 떼어 낸다. 10분 조용하면 AI 프로그램을 끝내고, 다시 말하면 지난 대화를 이어 간다. 대화는 앱을 끄면 사라진다.
- **개인 정보**: AI가 읽은 페이지의 글은 사용자의 Claude 계정으로 Anthropic에 간다.

**구조**

- Claude는 JavaScript 조각을 쓴다. 조각은 네트워크가 끊긴 숨은 페이지에서 돌고, ego lite의 SDK (`vendor/ego-browser`, MIT)가 worker thread에서 CDP 메시지로 바꾼다. main이 이것을 그 탭의 디버거로 보낸다. 그 길목에 문지기 (`gate.ts`)가 있어 SDK가 하는 모든 일이 거쳐 간다.
- 문지기는 두 번 본다. 누르기 전에는 페이지의 실제 요소를, 누른 뒤에는 나가는 HTTP 요청과 소켓 메시지를 본다. 규칙은 `src/main/application/webpageAi/`에 순수 함수로 있다.
- 문지기는 이미 열려 돌고 있는 페이지에 붙는다. 메시지를 보내면 AI가 생각하는 동안 먼저 붙어서, 페이지가 스스로 보내는 것을 배운다. 일이 끝나면 AI의 마지막 동작이 더 보낼 것이 없을 때 (길어야 10초) 떼고, 바꾼 함수를 모두 되돌린다. 그 전에 사용자가 그 탭을 만지면 바로 뗀다.

**까다로웠던 포인트**

- Slack이나 Notion은 소켓으로 끊임없이 말한다. 소켓이 있다고 모두 물으면 쓸 수 없고, 모두 보내면 놓친다. 페이지가 스스로 보내는 것을 배워 두고, 나머지는 메시지의 이름과 내용을 읽어 정한다.
- 마우스를 누르면 Chromium이 그 페이지로 포커스를 옮긴다. 사용자가 다른 위젯에 쓰던 글자가 사라지고 한글 조합이 깨진다. 입력이 잠깐 멈춘 때 누르고, 포커스를 바로 돌려주고, 그 사이에 새어 들어온 키를 넘겨준다. PC가 바쁘면 누른 소식이 늦게 와서 돌려준 포커스를 다시 가져가므로, 실제로 돌아왔는지 확인하고 다시 돌려준다. 사용자가 다른 곳을 누르면 그곳이 새 자리다. 사용자가 다른 사이트 iframe 안의 칸에 쓰고 있었으면 그 칸까지 돌려준다. 위젯마다 AI가 일해도 앱 창 하나에 돌보는 곳은 하나이고, AI들은 차례로 누른다.
- SDK는 목록과 날짜 칸을 클릭이 아니라 페이지 안의 코드로 바꾼다. 클릭과 키만 붙잡으면, 고르는 순간 저장하는 페이지가 묻지 않고 보낸다. 이 길과 주소를 직접 여는 길도 문지기를 거친다.
- SDK에는 키 입력 1초, 동작 3초 같은 제한이 있다. 사용자가 카드를 읽는 동안 제한이 지나면, 허용해도 클릭이 되지 않는다. 사용자를 기다리는 동안 SDK의 시계를 멈춘다.
- 카드를 읽는 사이에 페이지가 밀리면 허용한 버튼 자리에 다른 버튼이 온다. 누르기 직전에 같은 버튼인지 다시 본다.
- 결제창의 카드 칸은 흔히 다른 사이트의 iframe 안에 있고, 바깥 페이지에서는 보이지 않는다. 그 안까지 들어가서 본다. 접근성 트리는 카드 번호를 그대로 주므로 AI에게 주기 전에 가린다.
- AI가 일하는 숨은 탭을 `opacity: 0`으로 두면 Chromium이 그리지 않아서 스크롤이 1초에 한두 번만 된다. 0.001로 둔다.
- 이미 돌던 페이지는 엔진의 원래 `send`를 쥐고 있을 수 있고, 그러면 함수를 감싸도 소용이 없다. 엔진의 함수 자체에 디버거 중단점을 건다. 그 자리에서 페이지를 세워 두고 물으면 탭이 얼므로, 묻지 않고 그 연결을 끊은 뒤 패널에 알린다. 공개 라이브러리 24개에는 이런 코드가 없었다.
- 늦게 붙으면 그 페이지의 평소 통신을 몰라서 쓸데없는 질문이 두 배가 됐다. AI가 생각하는 몇 초 동안 먼저 붙어 배우게 하자 예전 수준으로 돌아왔다.
- 사용자의 탭에서는 남의 것까지 붙잡기 쉽다. 사용자가 누른 뒤에 나가는 것, 사용자가 쓰는 다른 탭이 보내는 것은 AI의 것으로 묻지 않는다.
- 오래된 사내 웹사이트는 `location.href='delete.do?no=3'`처럼 주소를 여는 것만으로 지운다. 처음에는 fetch만 보고 이동, 새 창, iframe, 그림, 스크립트는 그냥 보냈다. 주소가 일을 한다고 말하면 요청의 종류와 상관없이 묻는다. `delete.png` 같은 파일과 `cancel-policy` 같은 안내 페이지는 묻지 않는다.
- 붙잡은 이동을 취소만 하면 페이지가 오류 화면으로 바뀌고 쓰던 글이 사라진다. 이동을 먼저 멈추고 취소한다.
- 페이지가 `confirm()`을 부르면 Electron이 운영체제의 확인 창을 따로 띄운다. AI가 일하는 동안은 카드로만 묻는다.
- CSS로 그린 스위치와 체크박스, 아이콘 글꼴 버튼은 가운데가 `::before`나 `::after`다. CDP는 그 자리의 요소로 가상 요소를 주므로, 그것을 가진 진짜 요소를 읽어야 누를 수 있다.
- `draggable`로 끌면 Chromium이 끌기를 운영체제에 넘긴다. AI의 마우스로는 놓을 수 없어서, AI가 끄는 동안만 가로채 페이지에 직접 알린다. `<webview>`에서는 맨 위로 보낸 끌기가 다른 사이트의 iframe까지 내려가지 않는다.
- 문서 편집기의 Enter는 줄을 바꾸고, 채팅의 Enter는 보낸다. 모양만으로는 가를 수 없다. 문서처럼 보이면 먼저 누르되 나가는 것을 붙잡아 두고, 줄이 정말 늘었는지 확인한 뒤에 보낸다.
- 확인 카드에 "승인"만 보이면 AI가 틀린 줄을 골라도 알 수 없다. 줄의 글을 보이고, 묻는 동안 같은 버튼이 다른 줄의 것이 되면 다시 묻는다.
- React는 친 글자를 `defaultValue`에도 넣는다. 값만 비교하면 쓰던 글이 없는 것으로 보인다. `:user-valid`와 포커스도 함께 본다.
- `<webview>`는 DOM에서 옮기면 페이지를 다시 불러온다. 패널을 여닫아도 페이지의 자리는 그대로 둔다.
- 빈 `<webview>`에 포커스가 있으면 `paste`가 앱에 오지 않는다. 빈 탭에서는 webview를 `inert`로 두고 탭 자리가 키를 받는다. 붙여넣은 주소는 webview를 이동시키지 않고 새 임시 탭으로 바꿔 연다. +를 누른 직후에는 webview가 아직 이동할 수 없기 때문이다.

**+ 버튼과 새 탭의 시작 페이지**

- +는 빈 임시 탭을 연다. 앱 설정의 **Start Page of New Tabs**에 주소를 적으면 그 페이지를 연다. 비워 두면 빈 탭이다. 새 탭은 연 탭의 로그인을 그대로 쓴다.
- 탭이 하나뿐인 위젯에도 머리글 오른쪽 끝에 +가 있다. 제목은 전과 같고, 누르면 탭 줄이 나온다. 임시 탭을 모두 닫으면 제목으로 돌아간다. 원래 페이지는 다시 읽지 않는다.
- 빈 탭은 이름이 New Tab이고 배경이 테마를 따른다. 주소 복사처럼 할 수 없는 버튼은 꺼진다. 닫은 빈 탭은 되살리기 목록에 넣지 않는다.
- 빈 탭에서 `Ctrl+V` (macOS는 `Cmd+V`)를 누르면 복사해 둔 주소가 그 탭에서 열린다. +를 누른 뒤나 빈 탭을 고른 뒤 바로 된다. `http(s)://`로 시작하는 주소와, 앞이 빠졌어도 분명한 주소 (`example.com/a`, `localhost:3000`)를 연다. 문장, 여러 줄, 파일 이름, `javascript:`나 `file:` 같은 것이면 아무 일도 하지 않는다. 클립보드는 누른 순간에만 읽는다. 주소창과 빈 탭의 안내 글은 없고, + 버튼의 툴팁이 알려 준다.
- 보던 페이지를 하나 더 여는 것은 탭 오른쪽 클릭 메뉴로 옮겼다 (**Open this page in a temporary tab**). 탭이 하나뿐이면 페이지 오른쪽 클릭 메뉴에 있다.

**수정 파일**

- **신규**: `vendor/ego-browser/`, `src/common/base/webpageAi.ts`, `src/main/application/interfaces/aiAgent.ts`, `src/main/application/webpageAi/`, `src/main/infra/webpageAi/`, `src/main/infra/utils/readFrame.ts`, `src/main/controllers/webpageAi.ts`, `src/renderer/preload/aiSandbox.ts`, `src/renderer/application/interfaces/webpageAiProvider.ts`, `src/renderer/infra/webpageAiProvider/`, `src/renderer/widgets/webpage/{aiChat.ts,aiPanel.tsx,aiPanel.module.scss,aiSplit.tsx,aiText.tsx,pastedAddress.ts,icons/ai.svg}`
- **수정**: `src/main/index.ts`, `src/main/infra/browserWindow/browserWindow.ts`, `src/main/infra/permissions/permissionHandler.ts`, `src/main/infra/ipcMain/ipcMain.ts`, `src/common/ipc/channels.ts`, `src/renderer/init.ts`, `src/renderer/base/widgetApi.ts`, `src/renderer/application/useCases/widget/getWidgetApi.ts`, `src/renderer/infra/widgetEventRelay/widgetEventRelay.ts`, `src/renderer/widgets/webpage/{widget.tsx,widget.module.scss,actionBar.ts,actions.ts,contextMenu.ts,tempTabs.ts,index.ts}`, `src/renderer/base/{appConfig.ts,state/ui.ts}`, `src/renderer/ui/components/applicationSettings/applicationSettings.tsx`, `src/renderer/ui/components/widget/{widget.tsx,widget.module.scss}`, `webpack.main.config.js`, `webpack.preload.config.js`
- **테스트**: 신규 `tests/main/application/webpageAi/`, `tests/main/infra/webpageAi/`, `tests/main/controllers/webpageAi.spec.ts`, `tests/renderer/widgets/webpage/{aiChat,aiPanel,aiSplit,aiText,pastedAddress}`. 수정 Webpage `widget`, `actionBar`, `settings`, `widgetEventRelay`, `getWidgetApi` spec

## 부록: 참고 문서

- `CLAUDE.md` — 이 저장소 구조·명령 가이드 (Claude Code용이지만 일반 참고용으로도 OK)
- `README.md` — 영어 README (소개, 주요 기능, 설치, 빌드). `README.ko.md` — 한국어 README와 이 문서의 섹션별 한 줄 요약
