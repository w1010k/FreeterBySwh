## 위젯 기능 지도

위젯 13종과 위젯 시스템 기반 코드의 위치, 데이터 흐름, 저장 방식, 주의점을 담은 문서다.

- 기준 시점: 2026-10-05. upstream 기준: `v2.8.0-beta`.
- 출처 표기: `[upstream]`(upstream v2.8.0-beta에 있던 것), `[fork #N]`(포크 추가, N은 `docs/CHANGES.md` 섹션 번호),
  `[upstream, fork #N 변경]`, `[fork]`(대응 CHANGES 섹션 없음).
- 관련 문서: 앱 전체 구조 [overview.md](overview.md), 워크플로우·레이아웃·팔레트·셸프 등 앱 기능 [features-core.md](features-core.md), 주제별
  함정 [pitfalls.md](pitfalls.md), 설계 결정 [decisions.md](decisions.md), 작업 절차 [procedures.md](procedures.md).

### 위젯 시스템 구조

#### 구성 요소

| 구성 요소             | 위치와 심볼                                                                                                                                | 역할                                                        | 출처                                                     |
|-----------------------|--------------------------------------------------------------------------------------------------------------------------------------------|-------------------------------------------------------------|----------------------------------------------------------|
| 위젯 타입 계약        | `src/renderer/base/widgetType.ts` `WidgetType`                                                                                             | 위젯 타입가 갖춰야 할 필드                                  | [upstream]                                               |
| 위젯 인스턴스         | `src/renderer/base/widget.ts` `Widget`, `WidgetEnv`, `createWidget`, `getWidgetDisplayName`, `resolveWidgetSharedKeyId`                    | 엔티티, 배치 환경, 헬퍼                                     | [upstream, fork #8 변경]                                 |
| 위젯 목록             | `src/renderer/widgets/index.ts` 기본 export 배열                                                                                           | 등록된 위젯 타입 13개                                       | [upstream, fork 신규 위젯 추가]                          |
| 레지스트리            | `src/renderer/registry/registry.ts` `registry.getWidgetTypes`                                                                              | 위 배열을 그대로 반환                                       | [upstream]                                               |
| 팔레트 목록           | `src/renderer/base/state/ui.ts` `palette.widgetTypeIds`                                                                                    | "Add Widget"에 보이는 위젯 타입 목록. 하드코딩 배열, 비영속 | [upstream, fork 위젯마다 추가]                           |
| 위젯 API 정의         | `src/renderer/base/widgetApi.ts` `WidgetApi`, `WidgetSettingsApi`, `WidgetHeaderTabs`, `createWidgetApiFactory`                            | 위젯이 받는 API의 타입과 조립 함수                          | [upstream, fork #8 #11 #21 #31 #32 #60 #63 #67 #69 변경] |
| 위젯 API 생성         | `src/renderer/application/useCases/widget/getWidgetApi.ts` `createGetWidgetApiUseCase`                                                     | 위젯별 API 객체 생성, 저장소 라우팅                         | [upstream, fork #8 #9 #11 #21 #31 #60 #63 #67 변경]      |
| 설정 API 생성         | `src/renderer/application/useCases/widgetSettings/getWidgetSettingsApi.ts` `createGetWidgetSettingsApiUseCase`                             | 설정 편집기용 API                                           | [upstream, fork #8 변경]                                 |
| 위젯 셸               | `src/renderer/ui/components/widget/widget.tsx` `createWidgetComponent`, `widgetViewModel.ts` `createWidgetViewModelHook`                   | 헤더(이름 또는 탭), 액션바, 컨텍스트 메뉴, 본문             | [upstream, fork #11 #12 #58 #63 #67 #69 #103 변경]       |
| 컴포넌트 props 타입   | `src/renderer/ui/types/widgetType.ts` `WidgetReactComponentProps`, `SettingsEditorReactComponentProps`                                     | `widgetComp`·`settingsEditorComp`가 받는 props              | [upstream]                                               |
| 위젯용 공용 export    | `src/renderer/widgets/appModules.ts`                                                                                                       | 위젯 코드가 import하는 타입·UI 부품·헬퍼의 창구             | [upstream, fork #75 변경]                                |
| 공유 상태             | `src/renderer/base/state/shared.ts` `SharedState`, `createSharedState`, `sharedStateEquals`                                                | `requiresState`로 받는 앱 상태 조각                         | [upstream, fork #8 #33 변경]                             |
| 공유 키 엔티티        | `src/renderer/base/sharedDataKey.ts` `SharedDataKey`                                                                                       | 위젯 타입별 공유 데이터 버킷                                | [fork #8]                                                |
| 공유 변경 이벤트      | `src/renderer/base/sharedDataEvents.ts` `SHARED_DATA_CHANGED_EVENT`, `src/renderer/widgets/sharedDataSync.ts` `useSharedDataChangedEffect` | 공유 키 쓰기 브로드캐스트 구독                              | [fork #10]                                               |
| 동적 아이콘 훅        | `src/renderer/widgets/useDynamicIcon.ts` `useDynamicIcon`                                                                                  | 파비콘·파일 아이콘 조회와 클릭 시 재시도                    | [fork #21]                                               |
| 위젯 간 공개 API 타입 | `src/renderer/widgets/interfaces.ts` `WebpageExposedApi`                                                                                   | Web Query가 Webpage를 조종할 때 쓰는 계약                   | [upstream]                                               |
| 디바운스 재export     | `src/renderer/widgets/helpers.ts`                                                                                                          | `@common/helpers/debounce` 재export                         | [upstream]                                               |

#### 시작과 렌더링 흐름

1. `src/renderer/init.ts`의 `createStore`가 `registry.getWidgetTypes()` 결과를 `entityStateActions.widgetTypes.setAll`로
   `entities.widgetTypes`에 넣는다.
2. 영구 상태 병합 뒤 `prepareState`로 `initAppStateWidgets`(`src/renderer/base/state/app.ts`)가 실행된다. 위젯마다
   `type.createSettingsState(widget.settings)`를 다시 돌리므로, 저장된 설정의 검증과 마이그레이션은 매 시작마다 이 지점에서 일어난다. 타입을 찾지 못한 위젯은 설정을 그대로
   둔다.
3. 워크플로우 레이아웃이나 셸프가 위젯 셸을 렌더한다.
4. 셸의 `useViewModel`이 `getWidgetApiUseCase(widgetId, isPreview, 핸들러 6종, requiresApi)`로 위젯 API를 만들고 `useMemo`로 고정한다.
5. 셸이 위젯 타입의 `widgetComp.Comp`에 `id`, `env`, `settings`, `widgetApi`, `sharedState`를 넘긴다.

#### WidgetType 계약

| 필드                               | 의미                                | 비고                                                                                                                                                    |
|------------------------------------|-------------------------------------|---------------------------------------------------------------------------------------------------------------------------------------------------------|
| `id`                               | 위젯 타입 id                        | 저장된 위젯의 `type`, 공유 저장소 경로(`shared/<widgetType>/...`), 팔레트 목록이 이 값을 쓴다. 맞는 타입이 없으면 셸이 `Unknown widget type`을 표시한다 |
| `name`, `description`, `icon`      | 팔레트와 헤더 표시                  | 인스턴스 이름이 비면 헤더에 `name`이 나온다                                                                                                             |
| `minSize`                          | 격자 단위 최소 크기                 | 새로 추가할 때 기본 크기도 된다. 아래 "minSize와 기본 크기" 참조                                                                                        |
| `maximizable`                      | 보기 모드 액션바에 최대화 버튼 추가 | Note, Webpage만 true                                                                                                                                    |
| `widgetComp`, `settingsEditorComp` | `{ type: 'react', Comp }`           | `ReactComponent` 타입                                                                                                                                   |
| `createSettingsState`              | 부분 설정을 받아 완전한 설정 반환   | 생성 시 `{}`, 로드 시 저장값으로 호출. 타입 검증, 기본값, 마이그레이션 담당                                                                             |
| `requiresApi`                      | 받을 `WidgetApi` 모듈 이름 목록     | 선언하지 않은 모듈은 `widgetApi`에 속성 자체가 없다 (`createWidgetApiFactory`가 `availableModules`만 조립)                                              |
| `requiresState`                    | 받을 공유 상태 슬라이스             | `apps`(File Opener), `sharedDataKeys`(Note), `uiTheme`(Terminal: 보여 주는 앱 테마 id, `system`은 풀어서) [fork #103 #110]                                                                                                             |
| `onDeleted`                        | 위젯이 지워진 뒤 호출               | `(widgetId) => void`. 화면 밖에서 도는 것 (셸)을 끝낸다. 위젯은 여러 경로로 지워지므로 `initWidgetDeleteHooks`가 store의 `entities.widgets`를 지켜보다 빠진 id마다 호출한다 [fork #100] |

#### 위젯 인스턴스와 설정

- **엔티티 형태**: `Widget = { id, type, coreSettings: { name }, settings, exposedApi? }` (`src/renderer/base/widget.ts`).
- **새 위젯 이름**: `coreSettings.name`은 `''`로 생성된다 [fork #16]. 생성 경로는 `addWidgetToWorkflow`, `addWidgetToShelf`,
  `dropOnWorktableLayout`, `dropOnTopBarList` 4곳이다. 붙여넣기 (clone)는 원래 이름을 이어받고 `generateWidgetName`으로 중복을 피한다.
- **헤더 이름 우선순위**: `coreSettings.name` → `ui.widgetDynamicTitles[widgetId]` → `WidgetType.name` (`widgetViewModel.ts`의
  `widgetName`) [fork #11].
- **비영속 필드**: `exposedApi`와 `ui.widgetDynamicTitles`는 `createPersistentAppState`(`src/renderer/base/state/app.ts`)에서
  빠진다. 동적 타이틀은 위젯 삭제 시 `deleteWidget`이 함께 지운다 [fork #11].
- **배치 환경**: `WidgetEnv`는 `{ area: 'workflow', projectId, workflowId }` 또는 `{ area: 'shelf' }`이고, 선택 필드 `isPreview`가 있다.
  `createWidgetEnv`가 객체를 freeze한다.
- **설정 마이그레이션 사례** (모두 `createSettingsState` 안에서 처리):

| 위젯        | 옛 형태                              | 현재 형태                                                                      | 출처       |
|-------------|--------------------------------------|--------------------------------------------------------------------------------|------------|
| Web Query   | 단일 `{engine, descr, query, url}`   | `entries: QueryEntry[]`                                                        | [fork #47] |
| Webpage     | `url` 안의 `URL \| 이름` 파이프 문법 | `urlName`, `tabs: {url, name}[]`. `urlName`이 저장된 뒤에는 재파싱하지 않는다  | [fork #67] |
| D-Day       | 형식만 맞는 날짜                     | `parseLocalDate`로 실제 유효성까지 검사해 불량 항목 제거                       | [fork #51] |

#### 위젯 셸

- **보기 모드 액션바**: 위젯이 `updateActionBar`로 넘긴 항목 뒤에, `maximizable`이면 최대화 버튼이 붙는다.
- **편집 모드 액션바**: `WIDGET-SETTINGS`, `DELETE-WIDGET`, `MORE-ACTIONS`. More 메뉴에도 Widget Settings, Copy Widget, Delete
  Widget이 있다. 위젯이 작아 액션바가 잘려도 설정과 삭제에 접근하기 위한 장치다 [upstream, fork #58 변경].
- **컨텍스트 메뉴**: 편집 모드는 셸의 고정 메뉴, 보기 모드는 위젯이 `setContextMenuFactory`로 등록한 팩토리를 쓴다. 팩토리의 `contextId` 인자는 이벤트 대상에서 가장 가까운
  조상의 `data-widget-context` 값이다 (`getContextId`). 위젯 본문 div가 `data-widget-context=""`를 갖는다.
- **편집 모드 본문**: `inert`로 상호작용을 막는다 [upstream]. 리사이즈나 드래그 중에는 액션바를 숨긴다 (`dontShowActionBar`). 숨은 액션바는
  `visibility: hidden` 대신 `opacity: 0` + `pointer-events: none`이다: 버튼이 Tab 순서에 남아 포커스가 가면 `:focus-within`으로 보이고 (본문이 inert인
  편집 모드, 포커스 받을 내용이 없는 Clock 등도 키보드로 간다), 숨은 동안 마우스를 받지 않아 리사이즈 핸들을 가리지 않는다 [fork #103].
- **헤더 탭**: 위젯이 `setHeaderTabs`로 탭을 넘기고 편집 모드가 아니면 (`onMove`를 주면 편집 모드에서도, 끌어 옮길 수 있게), 헤더가 이름 대신 탭 바를 그린다. 선택적으로 `onAdd` (탭 끝의 +, 이름은 `addTitle`), `addMenu` (+ 옆 ▾가 띄우는 OS 메뉴)와 `onClose` (탭마다 x; 버튼 안에 버튼을 둘 수 없어 탭과 x를 `widget-header-tab-wrap`으로 나란히 둔다)를 넘긴다. 숨은 스크롤바 대신 세로 휠을 가로 스크롤로 바꾸고, 활성 탭을
  `scrollIntoView`로 보이게 한다 (편집 모드가 끝나 탭 목록이 다시 마운트될 때도) [fork #67 #69]. 탭과 +가 있으면 (`onAdd`) 헤더가 flex 줄이 된다
  (`widget-header-with-tabs`, 탭 바는 `display: contents`): 탭 목록, +, ▾, 액션바 순서이고 액션바는 숨어도 자리를 차지해 hover 때 + 와 ▾를 가리지 않는다.
  탭 목록 (`min-width: 0`)이 먼저 준다. +가 없는 탭 (Webpage)은 전처럼 전체 폭을 쓰고 hover 때 액션바가 끝을 덮는다. 탭의 `title`이 없으면 라벨을 툴팁으로 쓰고, tablist와 액션바는 `<위젯 이름> tabs`/`actions`로 이름 붙는다 [fork #103].
- **오류 격리**: 셸은 `WidgetComp`를 `WidgetErrorBoundary` (`widgetErrorBoundary.tsx`)로 감싼다 (본문과 미리보기 모두). 렌더나 effect에서 난 오류는 그
  위젯만 `role="alert"` 안내와 Retry 버튼으로 바꾼다. `resetKey`는 `widget.settings`라서 설정을 저장하면 다시 시도한다 [fork #92].
- **`data-widget-type` 속성**: 루트 div에 위젯 타입를 노출한다. `widget.module.scss`가 이 속성으로 Webpage 헤더 이름만 텍스트 선택을 허용한다 [fork #12].
- **미리보기**: 위젯 설정 화면 (`openWidgetSettings`)이 `env.isPreview = true`로 위젯을 그린다. 미리보기는 셸 없이 `WidgetComp`만 렌더한다. 공통 함수
  (`updateActionBar` 등)는 no-op이고, 모듈 (`dataStorage` 등)은 실제로 동작한다. 원래 위젯과 같은 저장소를 쓰므로, 저장하는 위젯은 미리보기에서 쓰지 않아야 한다. `storedValue.ts`가 이를 맡고, Note는 읽기 전용이 된다 (저장하지 않으므로, 쓸 수 있으면 쓴 글이 사라진다). To-Do는 같은 store를 함께 쓰므로 미리보기에서도 저장한다 [fork #124]. 저장소 라우팅은 store에 저장된 위젯 엔티티의 설정을 읽으므로, 설정 화면에서 바꾼
  `sharedKeyId`는 저장 후에 반영된다.
- **숨은 워크플로우의 위젯**: `src/renderer/ui/components/worktable/worktable.tsx`는 memSaver가 활성으로 유지하는 워크플로우를 모두 렌더하고, 현재 워크플로우가
  아닌 레이아웃은 `inert`와 CSS로 숨긴다. 그래서 다른 워크플로우의 위젯도 마운트된 채 타이머·폴링·webview가 계속 돈다. 기본 설정 (`workflowInactiveAfter = -1`)에서는 같은
  프로젝트의 워크플로우가 프로젝트를 바꿀 때까지 마운트된 채 남는다. 비활성화되면 언마운트된다. 상세는 [features-core.md](features-core.md).

#### 위젯 API 공통 함수

모든 위젯이 `requiresApi`와 무관하게 받는다. 미리보기 (`isPreview`)에서는 전부 no-op이다.

| 함수                             | 용도                         | 받는 쪽                                                                                                              | 출처           |
|----------------------------------|------------------------------|----------------------------------------------------------------------------------------------------------------------|----------------|
| `updateActionBar(items)`         | 보기 모드 액션바 항목 교체   | 셸 로컬 state                                                                                                        | [upstream]     |
| `setContextMenuFactory(factory)` | 보기 모드 컨텍스트 메뉴 등록 | 셸 로컬 state                                                                                                        | [upstream]     |
| `exposeApi(api)`                 | 다른 위젯이 쓸 API 공개      | `setExposedApiUseCase` → `entities.widgets[id].exposedApi`                                                           | [upstream]     |
| `setDynamicTitle(title \| null)` | 이름이 빈 위젯의 헤더 제목   | `setWidgetDynamicTitleUseCase` → `ui.widgetDynamicTitles`. 공백·빈 문자열은 null로 정규화, 같은 값은 재기록하지 않음 | [fork #11]     |
| `setHeaderTabs(tabs \| null)`    | 헤더를 탭 바로 교체          | 셸 로컬 state                                                                                                        | [fork #67 #69] |
| `setUnread(sources)`             | 안 읽음을 앱에 알림          | `setWidgetUnreadUseCase` → `ui.widgetUnread`. 빈 목록은 항목을 지우고, 같은 값은 재기록하지 않음. 언마운트 때 빈 목록 | [fork #127]    |
| `logActivity(type, payload)`     | 활동 타임라인 기록           | `logTelemetryActivityUseCase`. 셸이 `widgetId`를 붙인다. 동의가 꺼져 있으면 collector에서 무시                       | [fork #63]     |
| `confirm(message, okLabel)`      | 되돌릴 수 없는 동작 전 확인  | `getWidgetApi.ts`가 `dialogProvider.showMessageBox` (OS 메시지 상자, 버튼 `okLabel`/Cancel)로 묻고 OK면 true. `window.confirm`은 renderer를 막으므로 쓰지 않는다. 미리보기는 false | [fork #103]    |
| `updateSettings(update)`         | 위젯이 자기 설정을 바꿈      | `getWidgetApi.ts` → `entities.widgets[id].settings`. 미리보기에서는 no-op                                            | [fork #125]    |
| `revealWidget()`                 | 위젯이 있는 곳으로 화면 전환 | `getWidgetApi.ts`가 호출 시점의 위치를 찾아 `switchWorkflowUseCase` → `switchProjectUseCase` (워크플로우 먼저) → `showBrowserWindowUseCase`로 창 표시. 셸프나 어느 워크플로우에도 없는 위젯은 창 표시만 | [fork #95]     |

#### 위젯 API 모듈

`requiresApi`에 이름을 넣은 위젯만 받는다.

| 모듈          | 함수                                                                     | 구현 경로                                                                   | 출처                        |
|---------------|--------------------------------------------------------------------------|-----------------------------------------------------------------------------|-----------------------------|
| `clipboard`   | `writeText`, `writeBookmark` (URL만 텍스트로 쓰고 title은 버린다 [fork #117]), `copyImageAt(webContentsId, x, y)` (webview guest만) | renderer `clipboardProvider` → IPC → main                                   | [upstream, fork #107, #117] |
| `dataStorage` | `getText`, `setText`, `getJson`, `setJson`, `remove`, `clear`, `getKeys` | 아래 "데이터 저장" 참조                                                     | [upstream, fork #8 #9 변경] |
| `process`     | `getProcessInfo()` (동기, `isMac` 등)                                    | 시작 시 1회 로드한 값                                                       | [upstream]                  |
| `shell`       | `openApp`, `openExternalUrl`, `openPath`                                 | main `shell`                                                                | [upstream]                  |
| `terminal`    | `execCmdLines(cmdLines, cwd?)`                                           | main `execCmdLinesInTerminal`이 OS별 기본 터미널을 분리 프로세스로 실행     | [upstream]                  |
| `widgets`     | `getWidgetsInCurrentWorkflow(typeId)`                                    | 현재 프로젝트의 현재 워크플로우에 있는 해당 타입 위젯의 `{id, name, api}`   | [upstream]                  |
| `icon`        | `getFileIcon(path, bypassCache?)`, `getFavicon(url, bypassCache?)`       | main `iconProvider` (`net.fetch`). 세션 동안 성공·실패 결과를 Map에 캐시, 동시 요청 공유 | [fork #21]                  |
| `fs`          | `getHomeDir()` | main `fsProvider`. Terminal의 기본 작업 폴더. 전용 텍스트 읽기·쓰기·mtime API는 #96에서, File Explorer 전용 `readDir`와 `search`는 #120에서 제거됨 | [fork #31 #91 #120]     |
| `systemStats` | `getStats()`                                                             | main `systemStatsProvider` (`node:os`, `fs.statfsSync`, `app.getAppMetrics`). CPU%는 직전 호출과의 누적 시간 차이 | [fork #60 #98]              |
| `translate` | `translateTexts(texts)` | main `translateProvider` (`net.fetch`로 Google `translate_a/t` POST). 입력 상한은 `src/common/base/translate.ts` | [fork #104] |
| `pty` | `create`, `write`, `resize`, `kill`, `buffer`, `onData`, `onExit`, `onTitle`, `shells` | main `terminalHost` (node-pty). 앱 단위 provider 하나를 모든 위젯이 나눠 쓴다 | [fork #99 #100] |

모듈별 배선 위치 (IPC 채널은 모두 `src/common/ipc/channels.ts`):

| 모듈                   | renderer infra                                        | main controller                             | main infra                                                             |
|------------------------|-------------------------------------------------------|---------------------------------------------|------------------------------------------------------------------------|
| `clipboard`            | `src/renderer/infra/clipboardProvider/`               | `src/main/controllers/clipboard.ts`         | `src/main/infra/clipboardProvider/`                                    |
| `dataStorage`          | `src/renderer/infra/dataStorage/dataStorage.ts`       | `src/main/controllers/dataStorage.ts`       | `src/main/infra/dataStorage/fileDataStorage.ts`                        |
| `process`              | `src/renderer/infra/processProvider/`                 | `src/main/controllers/process.ts`           | `src/main/infra/processProvider/`                                      |
| `shell`                | `src/renderer/infra/shellProvider/`                   | `src/main/controllers/shell.ts`             | `src/main/infra/shellProvider/`                                        |
| `terminal`             | `src/renderer/infra/terminalProvider/`                | `src/main/controllers/terminal.ts`          | `src/main/infra/appsProvider/`, `src/main/infra/childProcessProvider/` |
| `icon`                 | `src/renderer/infra/iconProvider/`                    | `src/main/controllers/icon.ts`              | `src/main/infra/iconProvider/`                                         |
| `fs`                   | `src/renderer/infra/fsProvider/`                      | `src/main/controllers/fs.ts`                | `src/main/infra/fsProvider/`                                           |
| `systemStats`          | `src/renderer/infra/systemStatsProvider/`             | `src/main/controllers/systemStats.ts`       | `src/main/infra/systemStatsProvider/`                                  |
| `translate`            | `src/renderer/infra/translateProvider/`               | `src/main/controllers/translate.ts`         | `src/main/infra/translateProvider/`                                    |
| `widgets`              | 없음 (renderer store만 읽음)                          | 없음                                        | 없음                                                                   |
| `pty`                  | `src/renderer/infra/ptyProvider/`                     | `src/main/controllers/pty.ts`               | `src/main/application/terminal/terminalHost.ts`                        |

#### 설정 편집기와 설정 API

- **props**: `{ settings, settingsApi, sharedState }` (`SettingsEditorReactComponentProps`).
- **`settingsApi.updateSettings(newSettings)`**: 모달 상태 `ui.modalScreens.data.widgetSettings.widgetInEnv`의 위젯 설정에 병합한다.
  엔티티에는 OK 시 `saveWidgetSettings`가 `coreSettings`와 `settings`를 함께 반영한다. 취소하면 버려진다.
- **`settingsApi.dialog`**: `showAppManager`, `showOpenFileDialog`, `showOpenDirDialog` [upstream].
- **`settingsApi.sharedDataKey`** [fork #8]:
  - `create(widgetType, name)`: id를 만들어 `entities.sharedDataKeys`에 즉시 추가하고 id를 반환한다. 설정 화면을 취소해도 키는 남는다.
  - `delete(keyId)`: `deleteSharedDataKeyUseCase`가 확인 다이얼로그 뒤 즉시 실행한다. 공유 폴더를 비우고, 그 키를 쓰던 모든 위젯의 개별 저장소도 비우고, 위젯 설정의
    `sharedKeyId`를 `null`로 바꾸고, 키 엔티티를 지운다. 설정 화면의 OK와 무관하다.
- **편집기 공통 부품과 패턴**:
  - 블록은 `SettingBlock`, 한 줄 배치는 `SettingRow`, 행 버튼은 `SettingActions`를 쓴다 (`@/widgets/appModules`). 블록 제목은 Title Case다
    ([decisions.md](decisions.md) D62) [fork #94]. 체크박스 라벨, placeholder, 삭제 버튼 이름, 위젯 빈 상태 문구의 규칙도 D62에 있다.
  - 텍스트 입력은 대부분 `onChange`마다 `updateSettings`를 부른다. 디바운스는 Webpage만 쓴다 (`DebouncedTextField`, `debounceUpdate3s`).
  - 목록형 설정은 두 방식이다. Commander, File Opener, Link Opener, Webpage는 `SettingRow` + `SettingActions`
    (`arrUp14Svg`/`arrDown14Svg`/`delete14Svg`)와 primary `Button`을 쓴다 [fork #75]. Clock, D-Day, Web Query는 `#N` 번호, 텍스트 버튼(↑ ↓ ✕),
    `+ Add ...` 버튼을 쓴다. 이 세 위젯의 행 스타일은 `src/renderer/widgets/_settingEntries.scss`이고, 각 `settings.module.scss`가 `@use`한다 [fork #94].
  - 순서 변경은 각 편집기가 배열 원소를 직접 맞바꾼다. `moveItemInList`는 설정 편집기에서 쓰지 않는다.

#### 데이터 저장

**저장 위치** (`src/main/index.ts`, 경로 조립은 `src/main/infra/dataStorage/dataStoragePaths.ts`, `<appData>/<dataDirName>/freeter-data/` 아래):

| 저장소              | 경로                                          | 만드는 곳                                              | 출처       |
|---------------------|-----------------------------------------------|--------------------------------------------------------|------------|
| 위젯별              | `widgets/<widgetId>/<key>`                    | `widgetDataStoragePath`, `widgetDataStorageManager`    | [upstream] |
| 공유 키             | `shared/<widgetType>/<sharedKeyId>/<key>`     | `sharedDataStoragePath`, `sharedDataStorageManager`    | [fork #8]  |
| To-Do 프로젝트 공유 | `shared/to-do-list/<projectId 또는 app>/todo` | 같은 공유 관리자                                       | [fork #9]  |

- 키 하나가 파일 하나다. 파일 이름은 키의 `[A-Za-z0-9_\-()\s]` 밖 문자를 `_`로 바꾼 값이다 (`src/main/infra/dataStorage/fileDataStorage.ts`
  `storageKeyToFilePath`). 읽기·쓰기·삭제가 같은 치환 경로를 쓴다 [fork #30 수정]. 같은 파일의 읽기·쓰기·삭제는 main에서 호출 순서대로 실행된다 [fork #30 후속].
- id가 폴더 이름 하나가 아니면 (빈 id, `.`, `..`, 구분자가 든 이름) 경로 함수가 throw하고, 요청은 reject된다 (D84).
- 공유 저장소 id는 `"<widgetType>:<sharedKeyId>"` 합성 문자열이다 (`src/common/base/sharedStorageId.ts` `sharedStorageId`,
  `parseSharedStorageId`).
- renderer 쪽 저장소는 `prepareDataStorageForRenderer`(`src/renderer/init.ts`)가 `withJson`(JSON 헬퍼)과 `setTextOnlyIfChanged`
  (직전에 읽거나 쓴 값과 같으면 쓰기 생략)로 감싼다 [upstream].

**`dataStorage` 라우팅 순서** (`src/renderer/base/widgetDataLocation.ts`의 `locateWidgetData`, 호출마다 다시 판정):

1. `settings.sharedKeyId`가 비어 있지 않은 문자열이면 `shared/<type>/<sharedKeyId>` [fork #8].
2. 타입이 `to-do-list`면 `shared/to-do-list/<scope>` [fork #9]. `scope`는 위젯 API를 만들 때의 `widgetDataScope(env)` (프로젝트 id, 셸프면 `'app'`)다. To-Do 위젯의 in-memory store도
   같은 함수로 스코프를 정한다. 옮겨지거나 삭제된 To-Do 위젯의 늦은 저장도 원래 스코프로 간다 (pitfalls "widgetApi 메모이제이션").
3. 그 밖에는 위젯별 저장소. 엔티티가 지워진 위젯도 같다.

매 호출 판정이 필요한 이유: `widgetApi`는 `widget.id` 기준으로 메모이즈되므로, 설정에서 `sharedKeyId`를 바꿔도 객체가 다시 만들어지지 않는다 (상세: CHANGES #8).

**복제와 삭제**:

- 위젯 복제 (`cloneWidgetSubCase`)는 `widgetDataStorageManager.copyObjectData`로 위젯별 저장소만 새 id로 복사한다. 공유 버킷은 복사하지 않는다
  (renderer `sharedDataStorageManager`의 복사 함수도 `false`를 반환하는 no-op). 복제본은 같은 `sharedKeyId`로 같은 공유 버킷을 본다.
- 위젯 삭제 (`deleteWidget`)는 엔티티와 레이아웃·셸프 목록, 동적 타이틀만 지운다. 위젯별 저장 폴더를 지우는 코드는 없다 (이유 기록 없음).
- To-Do의 저장 위치는 위젯이 속한 프로젝트로 정해진다. 그래서 다른 프로젝트로 옮기거나 복제한 To-Do 위젯은 그 프로젝트의 목록을 보여 준다.

#### 공유 동기화

| 대상                  | 경로                                                                                                                                                                                                                                                                      | 출처              |
|-----------------------|---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|-------------------|
| Note (공유 키)        | 쓰기 → main `src/main/controllers/dataStorage.ts`가 `sendToAppWindow`로 앱 창에만 `ipcSharedDataChangedChannel` 전송 → `src/renderer/init.ts`가 `window`에 `SHARED_DATA_CHANGED_EVENT` 재발행 → `useSharedDataChangedEffect`가 같은 `widgetType`·`scope`면 `reload` | [fork #8 #10 #39] |
| To-Do (프로젝트 공유) | renderer 모듈 스코프 store(`todoStore.ts`)의 구독자에게 동기 통지. 디스크 쓰기만 IPC                                                                                                                                                                                      | [fork #26]        |

- `useSharedDataChangedEffect(widgetType, scope, shouldSkip, reload)`: `scope`가 nullish면 구독하지 않는다. `shouldSkip`·`reload`
  는 `useEffectEvent`로 불러 호출부가 memoize하지 않아도 된다.
- 같은 창의 위젯끼리는 sender로 자기 쓰기를 구분할 수 없다. Note는 편집 중 (포커스가 있고 입력한 뒤) 도착한 변경만 보류했다가 blur 때 반영한다 (CHANGES #8, #39, #124).
- To-Do가 브로드캐스트 경로를 버린 이유: 7~8단계 체인 어딘가에서 알림이 조용히 유실되는 사례가 있었다 (상세: CHANGES #26).

#### 위젯 간 연동

- 공개: 위젯이 `exposeApi(api)`를 부르면 엔티티의 `exposedApi`에 저장된다 (`setExposedApi.ts`).
- 조회: 다른 위젯이 `widgets.getWidgetsInCurrentWorkflow<T>(typeId)`로 현재 워크플로우의 같은 타입 위젯 목록과 각 `api`를 받는다
  (`widgetApiWidgets/getWidgetsInCurrentWorkflow.ts`). 셸프 위젯과 다른 워크플로우의 위젯은 결과에서 빠진다.
- 위젯 사이의 사용처: Web Query의 Webpages 모드가 Webpage 위젯의 `WebpageExposedApi { openUrl, getUrl }`을 쓴다 [upstream].

#### minSize와 기본 크기

- 격자는 가로 16칸 × 세로 8칸이다 (`src/renderer/base/widgetLayout.ts`의 `widgetLayoutVisibleCols`,
  `widgetLayoutVisibleRows`) [upstream. fork #34에서 32×16으로 바꿨다가 #121에서 되돌림].
- `minSize`는 리사이즈 하한이면서, `addWidgetToWorkflow`, `pasteWidgetToWorkflow`, `dropOnWorktableLayout`에서 새 레이아웃 항목의 기본 크기로
  쓰인다.
- 값의 이력: 세로 최소를 1칸으로 낮춤 [fork #17] → 격자 2배에 맞춰 ×2 [fork #34] → 버튼형 4종 (link-opener, file-opener, commander, timer)은 1×1로
  되돌림 [fork #34 후속] → #34 이후 추가된 6종을 실제 화면 기준으로 상향 [fork #34 후속, 2026-10-05] → 격자를 16×8로
  되돌리며 upstream 위젯은 upstream 값, 포크 위젯은 절반 (홀수는 올림)으로 [fork #121] → Note만 1×1로 [fork #121 후속, 2027-01-02].
- minSize를 올려도 이미 배치된 위젯 크기는 바뀌지 않고, 다음 리사이즈부터 새 하한이 적용된다.

#### 동적 아이콘과 동적 타이틀

- **`useDynamicIcon(fetchFn, key)`**: `key`가 바뀔 때마다 다시 조회한다. 아이콘은 키와 함께 저장하고 현재 키와 같을 때만 보이므로, 키가 바뀌면 바로 null이 된다. `retryIfMissing()`은 아이콘이 없을 때만 `bypassCache=true`로
  재조회하고, 응답이 늦게 와서 키가 이미 바뀌었으면 버린다. `fetchFn`은 렌더마다 같은 참조여야 한다 [fork #21].
- **재시도 정책**: main 캐시는 실패도 세션 동안 기억한다. 그래서 Link/File Opener는 사용자가 버튼을 누를 때 `retryIfMissing()`을 함께 부른다 (상세: CHANGES #21).
- **아이콘 렌더**: `Button`(`src/renderer/ui/components/basic/button/button.tsx`)의 `iconImgSrc`가 있으면 `<img>`로 그린다. 렌더러 CSP
  (`src/renderer/index.ejs`)의 `img-src`에 `data:`가 필요하다 [fork #21].
- **`setDynamicTitle` 사용처**: Webpage (페이지 제목 + URL), Link Opener (첫 URL host, `(+N)`), File Opener (첫 경로 basename,
  `(+N)`), Timer (실행·일시정지 중 남은 시간). 사용자가 이름을 지정하면 표시되지 않는다.
- **정리 규칙**: 동적 타이틀을 쓰는 위젯은 언마운트·조건 변경 시 `setDynamicTitle(null)`을 부른다 (예: `file-opener/widget.tsx`, `timer/widget.tsx`의
  effect cleanup).

#### 활동 기록

- 타입: `web_search`, `page_visit`, `file_open`, `todo_done` (`src/common/base/telemetry.ts` `TelemetryActivityType`).
  payload는 `{ text, detail }`이다 [fork #63].
- 기록 위치: Web Query 검색 제출, Webpage 이동 (URL이 바뀔 때만, `lastLoggedUrlRef`로 중복 제거), File Opener 열기 (#120 전에는 File Explorer 파일 열기도), Link
  Opener 열기 (`page_visit`, [fork #72]), To-Do 완료.
- Note 본문은 의도적으로 기록하지 않는다 (CHANGES #63). 텍스트는 로컬 디스크에 그대로 저장되므로 비밀값을 넘기지 않는다 (`widgetApi.ts`의 `logActivity` 주석).

#### 새 위젯 추가

절차는 [procedures.md](procedures.md)의 "새 위젯 추가"에 있다.

#### 새 위젯 API 모듈 추가 체크리스트

`systemStats`(CHANGES #60) 배선을 기준으로 한 순서다.

1. `src/common/ipc/channels.ts`에 채널과 args/res 타입을 추가한다 (main 접근이 필요할 때).
2. main: `application/interfaces`, `infra`, `application/useCases`, `controllers`를 만들고 `src/main/index.ts`에 연결한다.
3. renderer: `application/interfaces`와 `infra`에 provider를 만든다.
4. `src/renderer/base/widgetApi.ts`의 `WidgetApiModules`에 모듈을 추가한다. `WidgetApiModuleName`은 자동으로 늘어난다.
5. `src/renderer/application/useCases/widget/getWidgetApi.ts`의 `Deps`와 모듈 팩토리에 추가하고, `src/renderer/init.ts`에서 provider를
   주입한다.
6. 위젯 `requiresApi`에 이름을 넣는다.
7. `tests/renderer/widgets/setupSut.tsx`와 `getWidgetApi.spec.ts`의 mock에 모듈을 추가한다. `WidgetApi`의 필수 필드가 되므로 빠지면 타입체크가
   실패한다. `setupWidgetSut`는 위젯 타입의 `requiresApi`에 있는 모듈만 위젯에 넘기므로, 6을 빠뜨리면 위젯 테스트도 실패한다.

### 위젯 요약표

| id               | 이름           | minSize | requiresApi                            | requiresState  | 저장 키 (dataStorage)                                                  | 출처                                         |
|------------------|----------------|---------|----------------------------------------|----------------|------------------------------------------------------------------------|----------------------------------------------|
| `calculator`     | Calculator     | 2×3     | clipboard                              |                | 없음                                                                   | [fork #57 #77]                               |
| `clock`          | Clock          | 2×1     | 없음                                   |                | 없음                                                                   | [fork #56]                                   |
| `commander`      | Commander      | 1×1     | terminal                               |                | 없음                                                                   | [upstream, fork #75 변경]                    |
| `d-day`          | D-Day          | 2×1     | 없음                                   |                | 없음                                                                   | [fork #51]                                   |
| `file-opener`    | File Opener    | 1×1     | shell, icon                            | apps           | 없음                                                                   | [upstream, fork #21 #22 #63 #75 변경]        |
| `link-opener`    | Link Opener    | 1×1     | shell, icon                            |                | 없음                                                                   | [upstream, fork #21 #22 #72 #75 변경]        |
| `note`           | Note           | 1×1     | clipboard, dataStorage                 | sharedDataKeys | `note`                                                                 | [upstream, fork #8 #10 #39 #40 #50 #72 변경] |
| `system-monitor` | System Monitor | 2×2     | systemStats                            |                | 없음                                                                   | [fork #60 #98]                               |
| `terminal`       | Terminal       | 2×2     | pty, shell                             |                | 없음                                                                   | [fork #100 #102]                             |
| `timer`          | Timer          | 1×2     | dataStorage                            |                | `state`                                                                | [upstream, fork #54 #72 #73 변경]            |
| `to-do-list`     | To-Do List     | 2×2     | dataStorage                            |                | `todo` (프로젝트 공유)                                                 | [upstream, fork #9 #18 #26 #40 #50 #63 변경] |
| `web-query`      | Web Query      | 2×1     | shell, widgets, dataStorage            |                | `history`                                                              | [upstream, fork #46 #47 #59 #66 변경]        |
| `webpage`        | Webpage        | 2×2     | clipboard, shell, process, dataStorage, translate, sitePermissions |                | `activeTab` (멀티탭일 때)                                              | [upstream, fork 다수 변경]                   |

- 모든 위젯 폴더에는 `index.ts`, `settings.tsx`, `widget.tsx`, `icons/`가 있다.
- upstream 위젯 8종 가운데 Note만 minSize가 upstream과 다르다 (D91) [fork #121]: Commander·File Opener·Link Opener·Note 1×1, Timer 1×2,
  Web Query 2×1, To-Do List·Webpage 2×2.

### 위젯별 상세

#### Webpage (`webpage`)

- **역할**: `<webview>`로 웹 페이지를 위젯 안에 띄운다. 포크 변경이 가장 많은 위젯이다.
- **파일**: `widget.tsx`(`Webview` 컴포넌트, 멀티탭 래퍼 `WidgetComp`), `settings.tsx`, `actionBar.ts`(`createActionBarItems`, 기본 버튼 목록),
  `actionLayout.ts`(숨김·순서 적용), `actionPresets.ts`(커스텀 액션 프리셋),
  `contextMenu.ts`(`createContextMenuFactory`), `actions.ts`(라벨 상수와 동작 함수), `partition.ts`(`createPartition`),
  `zoomEvents.ts`, `homeEvents.ts`, `guestPage.ts`(게스트 연결), `pageTranslation.ts`(번역 상태), `translate.ts`(번역 페이지 스크립트).
- **설정**: `url`, `urlName`, `tabs: {url, name}[]`, `customActions: {id, name, js}[]`, `actionBar: {hidden, order}`, `sessionScope`(`app`/`prj`/`wfl`/
  `wgt`, 기본 `prj`), `sessionPersist`(`persist`/`temp`, 기본 `persist`), `autoReload`(초, 0이면 끔), `injectedCSS`,
  `injectedJS`, `userAgent`.
- **세션 파티션**: `createPartition`이 `persist:` 접두사 + 범위 + id로 만든다. 셸프에서는 `prj`/`wfl`이 `shlf`로 합쳐진다 [upstream]. 멀티탭에서 같은
  URL이 두 번 이상 나오면 두 번째부터 `:dup1`, `:dup2` 접미사로 세션을 분리한다 [fork #67 후속]. 끌어서 순서를 바꾸면 번호를 저장해 (`dup`, `urlDup`) 세션이 탭을 따라간다 (`getTabDups`) [fork #125].
- **재시작 조건**: 파티션, `injectedJS`, `userAgent`가 바뀌면 `onRequireRestart`가 `requireRestart` 카운터를 올려 webview를 key로 다시 마운트한다.
  `injectedCSS`는 `insertCSS`/`removeInsertedCSS`로 즉시 바꾼다. 삽입이 비동기라서 변경을 차례로 처리한다 (`pageCss.ts`) [fork #124].
- **게스트 연결** [fork #124]: main이 보낸 window 이벤트와 console 마커는 `guestPage.ts` (`useGuestPage`)가 받아 뜻이 있는 콜백 (확대, 시작 페이지, 찾기, 막힌 창, 알림 클릭, 글자 변경)으로 바꾼다. 새 webview 단축키는 여기에 이벤트를 하나 더한다.
- **dom-ready 주입**: `injectedCSS`, `injectedJS`, Ctrl/Cmd+휠 가로채기 (`zoomWheelInjectionJs`),
  알림 클릭 보고 (`notificationClickInjectionJs`). guest는 `console.log(마커, 값)`으로 신호를 보내고 호스트가
  `console-message`에서 마커 (`__FREETER_WEBPAGE_ZOOM_WHEEL__`,
  `__FREETER_WEBPAGE_NOTIFICATION_CLICK_<난수>__`)를 확인한다 [fork #24 #95].
- **알림 클릭** [fork #95]: 주입 스크립트가 페이지의 `window.Notification`을 하위 클래스로 바꿔 모든 알림에 click 리스너를 붙인다. OS 알림을 클릭하면
  위젯이 `widgetApi.revealWidget()`으로 자기 프로젝트와 워크플로우로 전환하고 창을 앞으로 가져오며, 멀티탭이면 부모의 `selectTab(tabIdx)`로 그 탭을
  활성화한다. 비활성 탭도 `revealWidget`은 실제 함수를 받는다 (no-op 대상이 아님). 마커에는 앱 실행마다 바뀌는 난수가 붙는다. 페이지가 고정 문자열을
  로그로 찍어 클릭을 위조하지 못하게 하기 위해서다. Service Worker의 `showNotification` 알림은 클릭이 페이지에 오지 않아 다루지 않는다.
- **액션바 순서** (`createActionBarItems`의 반환 배열): `HOME`, `BACK`, `FORWARD`, `AUTO-RELOAD`(`autoReload > 0`일 때), `RELOAD`,
  `ZOOM-OUT`, `ZOOM-IN`, `FIND`, `TRANSLATE`, `CUSTOM-ACTION-<i>`(JS가 빈 항목 제외), `MUTE`, `COPY-URL`, `OPEN-IN-BROWSER`. webview가
  없거나 시작 URL이 비면 빈 배열이다. `FIND`, `TRANSLATE`, `MUTE`는 콜백 (`onFind`, `onToggleTranslate`, `onToggleMute`)이 주어질 때만 생긴다. 툴팁에 단축키를 붙이고 수정자 표기는
  `process.getProcessInfo().isMac`으로 고른다 (액션 바가 단축키 안내판이 된다) [fork #23 #24 #28 #29 #35 #36 #70].
- **페이지 번역** [fork #104]: 액션바 `TRANSLATE`와 컨텍스트 메뉴 항목이 `toggleTranslate`를 부른다. 액션바 항목은 `pressed: translated`로 상태를 보이고
  이름은 고정한다 (`aria-pressed`와 바뀌는 이름이 겹치면 뜻이 거꾸로 읽힌다). 메뉴 항목은 이름을 Show original로 바꾼다. 켜면 `pageTranslation.ts`의 `createPageTranslation`이
  `translateCollectJs` → `widgetApi.translate.translateTexts` → `translateApplyJs(out)`를 묶음이 빌 때까지 (최대 `translateMaxRounds` 20번)
  돈다. 페이지 스크립트 (`translate.ts`)는 글자 노드의 `nodeValue`만 바꾸고 상태를 `window.__freeterTranslate`에 둔다. 첫 collect가
  `MutationObserver`를 붙이고, 글자가 생기면 0.5초 조용한 뒤 (최대 2초) `TRANSLATE_MUTATION_MARKER`를 로그로 보내 다음 run을 부른다. 끄면
  `translateRestoreJs`. 상태는 `Webview` 컴포넌트마다 있다 (`usePageTranslation`) (탭마다 따로). 켠 origin과 다른 페이지가 dom-ready되면
  꺼지고, round마다 보내기 전에 `translateScope(getURL())`을 다시 비교한다. dom-ready에서 `translateLogCaptureJs`로 페이지의 `console.log`를 먼저 잡는다.
  main `translateProvider`는 문장별 결과를 최대 5000개 기억한다. 번역 서비스가 실패하면 페이지를 원문으로 돌리고 "Couldn’t translate this page"를 4초 보인다. 결정은 decisions.md D78.
- **줌**: 프리셋 사다리 `zoomLevels`(25%~500%)와 `zoomStepIn`/`zoomStepOut`/`zoomReset`. 액션바 RELOAD만 줌을 100%로 되돌린 뒤 새로고침하고,
  F5·Ctrl/Cmd+R·컨텍스트 메뉴 새로고침은 줌을 유지한다 [fork #24 #29].
- **키보드 단축키** (webview 포커스 시, `src/main/infra/browserWindow/browserWindow.ts`의 `did-attach-webview` →
  `before-input-event`. 키 판정은 `guestKeyPolicy.ts` `decideGuestKey`):

| 키                                             | 처리 위치                                                                                                                             | 출처       |
|------------------------------------------------|---------------------------------------------------------------------------------------------------------------------------------------|------------|
| Ctrl+Tab / Ctrl+Shift+Tab                      | main → IPC → 워크플로우 전환                                                                                                          | [fork #6]  |
| Alt+← / Alt+→                                  | main에서 `navigationHistory` 직접 처리                                                                                                | [fork #25] |
| Alt+Home                                       | main → `ipcGoHomeWebpageChannel` → `widgetEventRelay.ts`가 `WEBPAGE_GO_HOME_EVENT` 발행 → `webContentsId`가 같은 위젯이 `canGoHome`일 때 `goHome` | [fork #27] |
| F5, Ctrl/Cmd+R                                 | main `wc.reload()` (Shift 조합 제외)                                                                                                  | [fork #29] |
| Ctrl/Cmd+T                                     | main이 현재 URL을 `sanitizeUrl`과 `isAllowedExternalUrl` 검사 후 기본 브라우저로 연다. 막힌 URL은 알림 없이 무시한다                 | [fork #25 #88] |
| Ctrl/Cmd+Shift+= (`+`), Ctrl/Cmd+-, Ctrl/Cmd+0 | main → `ipcZoomWebpageChannel` → `WEBPAGE_ZOOM_EVENT` → 위젯                                                                          | [fork #24] |
| Ctrl/Cmd+F                                     | main → `ipcFindInWebpageChannel` → `WEBPAGE_FIND_EVENT` → 찾기 바. iframe 포커스에서도 동작                                         | [fork #36 #123] |

- **링크와 팝업**: `setWindowOpenHandler`가 새 탭 성격 요청 (`target="_blank"`, 기능 문자열 없는 `window.open`)은 기본 브라우저로 (위젯 설정 `openLinksInTab`을 켜면 임시 탭으로 [fork #125]), 팝업 성격 요청은 앱 내부
  창으로 보낸다. 판정은 `windowOpenPolicy.ts` `decideWindowOpen`이다. 팝업은 `disposition === 'new-window'`, features 문자열의 `popup` 단어, 빈 주소
  (`''`, `about:blank`)다 [fork #109]. 열지 않은 요청 (웹·메일이 아닌 새 탭, 팝업 5개 한도)은 `webpage-window-blocked`로 위젯에 알려 알림 바를 띄운다
  (`windowBlockedEvents.ts`; 회의·채팅 앱 링크와 웹 주소는 버튼으로 열 수 있다) [fork #109]. OAuth 팝업의
  `window.opener` 통신을 살리기 위해서다 [fork #3 #13]. 내부 팝업은 게스트마다 동시에 5개까지 열리고, 제목은 페이지 origin으로 고정된다. 팝업 안에서 여는 창도 같은
  판정을 거친다 [fork #90]. HTTP 인증 창은 페이지 이동과 proxy 인증에만 뜬다 [fork #71 #90]. 외부로 보내는 URL은 스킴이 `http`, `https`, `mailto`일 때만 넘긴다. 이 검사는 액션바와 우클릭 메뉴의
  "Open in web browser", "Open link in web browser" (`actions.ts`)에도 있다. 같은 프레임 이동으로 여는 앱 프로토콜은 main의 세션 권한 처리기가 같은 규칙으로 막는다 [fork #88] ([pitfalls.md](pitfalls.md)의 "게스트 URL의 스킴 검사"). 마우스 X1/X2 버튼은 커서 아래 webview를 대상으로 뒤로/앞으로 이동한다 [fork #4]. 모두 main 코드다.
- **사이트 권한** [fork #128] (D99): 카메라, 마이크, 위치, 클립보드 읽기 요청은 main (`createSitePermissions`)이 붙잡고 `webpage-permissions`로 위젯에 알린다. `PermissionBar`가 묻고 `widgetApi.sitePermissions.answer`로 답한다. 숨은 탭의 질문은 그 탭을 볼 때 보이고, 그동안 탭에 `?` 배지 (`askingBadge`)가 붙는다. 배지는 안 읽음보다 먼저 보이고 안 읽음 합계에는 들지 않는다. 앱 안 팝업은 팝업에 붙은 대화상자가 묻는다. 고른 것은 페이지 메뉴와 탭 메뉴의 Site permissions에서 바꾼다. 오른쪽 클릭을 가로채는 페이지나 숨은 탭은 탭 메뉴로 바꾼다. 탭이 하나인 위젯은 헤더를 오른쪽 클릭한다.
- **AI 패널** [fork #129] (D100, D101): 액션 바의 AI 버튼이 페이지 옆에 패널을 연다 (`aiSplit.tsx`, `aiPanel.tsx`). 대화는 `aiChat.ts`가 뷰 밖에 두고, main의 소식은 `webpage-ai-event`로 온다. AI는 메시지를 보낼 때 보이는 탭에서 일하고 (`workingGuests`), 그 탭은 덮개로 잠긴다. AI가 더 여는 탭은 `aiRequest`가 있는 임시 탭이다. main 쪽은 `infra/webpageAi/`다. 흐름은 [webpage-ai.md](webpage-ai.md)를 읽는다.
- **고정 탭과 임시 탭** [fork #125] (D97): 고정 탭은 설정에 있다. 임시 탭 (`tempTabs.ts`)은 설정에 없고 +, 링크 메뉴, 새 탭 링크 (`openLinksInTab`)로 열고 x로 닫는다. main이 새 탭 요청을 `webpage-new-tab`으로 알리면 위젯이 받거나, 받지 않으면 `widgetEventRelay.ts`가 기본 브라우저로 연다. 빈 임시 탭은 탭 자리가 포커스를 받고 (webview는 `inert`), Ctrl+V로 받은 주소를 그 자리의 새 임시 탭으로 연다 (`pastedAddress.ts`) [fork #129].
- **탭 추가와 이동** [fork #125]: 액션 바의 ADD-TAB이 보던 페이지를 마지막 고정 탭으로 더하고 (임시 탭이면 그 탭을 고정하고), 편집 모드에서는 탭을 끌어 순서를 바꾼다. 둘 다 `widgetApi.updateSettings`로 위젯이 자기 설정을 바꾼다.
- **탭 메뉴** [fork #126]: 탭을 오른쪽 클릭하면 `menuOf`가 만든 메뉴가 나온다. 고정 탭은 Reload, Mute, Unread badge, Rename…, Show, 임시 탭은 Reload, Mute, Unread badge, Keep as a fixed tab, Close이고, 둘 다 Reopen closed temporary tab이 있고, 정한 권한이 있는 탭에는 Site permissions가 있다 [fork #128]. 고정 탭 삭제는 없다 (D97). 보이지 않는 탭의 새로고침과 음소거는 `Webview`가 `paneActions`에 올린 함수로 한다. 이름과 제목 방식은 `withTabChanged`로 설정에 쓴다.
- **안 읽음 표시** [fork #126]: `unread.ts`가 페이지 제목의 표시를 읽어, 이름이 제목을 가리는 탭 (`icon`, 이름이 있는 `custom`)의 `badge`로 넘긴다.
- **안 읽음 합계** [fork #127] (D98): 페이지마다 `usePageUnread`가 제목을 따라가고 (줄어든 값은 잠시 기다린다), `usePublishedUnread`가 모든 탭의 것을 앱에 알린다. 같은 세션, 같은 origin은 한 번만 센다. 탭 메뉴의 Unread badge (탭이 하나면 페이지 메뉴)로 끄면 같은 사이트의 탭이 함께 탭 배지와 합계에서 빠진다 (`hideUnread`).
- **탭 제목** [fork #125]: 탭마다 `titleMode` (첫 탭은 `urlTitleMode`)로 페이지 제목 (`page`), 사용자 이름 (`custom`), favicon만 (`icon`) 가운데 하나를 고른다. 값이 없으면 `getTabTitleMode`가 이름 유무로 정한다. `icon`은 헤더 탭의 `iconOnly`로 넘기고, 아이콘이 없으면 셸이 이름을 보인다.
- **멀티탭** [fork #67 #69]: `url`과 `tabs`를 합친 항목마다 `Webview`를 마운트하고 (하나여도 같은 구조다. 따로 그리면 탭을 더할 때 webview가 새로 만들어져 보던 페이지를 잃는다 [fork #125]), 비활성 탭은 `visibility: hidden` + `inert`로 숨겨
  살려 둔다. 활성 탭만 실제 API를 받고 비활성 탭은 `updateActionBar`·`setContextMenuFactory`·`exposeApi`가 no-op인 API를 받는다. 동적 타이틀은 모든 탭에서
  no-op으로 막고 부모가 활성 탭 것을 단독 발행한다. 탭 라벨은 사용자 이름 (`page` 방식이면 건너뛴다) → 페이지 제목 → 호스트명 순이다. 탭 정보 (제목, 파비콘, 로딩, 오디오)는 `onTabInfo`로 부모의 `tabInfos`
  (pane id 기준)에 모인다. 탭 패널의 React key도 pane id다 (`updatePanes`). 그래서 가운데 탭을 지워도 뒤쪽 탭의 webview가 다시 로드되지 않는다. 마지막 활성 탭은 `activeTab` 키에
  저장하고, 비동기 복원 전에 사용자가 탭을 고르면 사용자 선택이 이긴다.
- **탭 순서** [fork #93]: 설정의 Tabs 행에 있는 Move Up/Move Down 버튼 (`moveTab`)이 `tabs` 안에서 이웃과 자리를 바꾼다. 맨 위 `url`은 항상 첫 탭이다. 탭
  패널은 탭 순서가 아니라 탭이 처음 나타난 순서 (`panes`)로 DOM에 그린다. webview를 DOM에서 옮기면 다시 로드되기 때문이다
  ([pitfalls.md](pitfalls.md)의 "webview 요소의 DOM 이동"). `activeTab`은 위치 번호라서 순서를 바꾸면 같은 번호의 다른 탭이 활성이 될 수 있다.
- **기타 동작**: 페이지 제목과 URL을 이은 동적 타이틀 [fork #11], 로드 실패 오버레이 (메인 프레임이고 code ≠ -3일 때만. Retry는 `reload()`가 아니라 실패한 URL을 연다. 첫 로드가 실패하면 새로고침할 페이지가 없다) [fork #38], 자동 새로고침은 webview에 포커스가
  있으면 멈추고 (쓰던 글이 지워지지 않게) blur부터 다시 센다 [fork #53], 음소거는 세션 한정 [fork #35], 커스텀 액션은 활성 탭에서 `executeJavaScript` [fork #70], 이동 시
  `page_visit` 기록 [fork #63], `exposeApi`로 `{ openUrl, getUrl }` 공개 [upstream]. webview의 `tabIndex`는 Tab 키로 액션 바까지 가게 한다.
- **Actions 설정** [fork #115]: 공통 `ActionsSetting` (`widgets/actionsSetting.tsx`, Terminal과 공유 [fork #116])이 기본 버튼과 커스텀 액션을 한 목록으로 그린다. 숨김과 순서는 `actionBar`에 항목 `id`로 저장하고, 설정 목록과
  액션 바가 같은 `arrangeActions`를 쓴다. 순서 목록에 없는 항목은 뒤에 기본 순서대로 붙는다. 커스텀 액션의 항목 `id`는 `CUSTOM-ACTION-<id>`다 (행 번호가 아님).
  `createActionBarItems`에 버튼을 추가하면 `builtinActionsBeforeCustom`/`builtinActionsAfterCustom`에도 추가한다 (테스트가 검사한다).
  `createSettingsState`는 없는 커스텀 액션의 `id`를 두 목록에서 지운다. 프리셋은 선택 상자로 고르고 "Add Preset" 버튼으로 추가한다 (Windows의 닫힌
  `<select>`는 화살표 키마다 `change`를 보낸다). 프리셋 스타일은 `<style>` 대신 CSSOM으로 바꾼다 (페이지 CSP의 `style-src`).
- **컨텍스트 메뉴** (`contextMenu.ts`): 새로고침, 강제 새로고침, 자동 새로고침 토글, 줌 배율 하위 메뉴, 시작 페이지·뒤로·앞으로, 브라우저로 열기, 다른 이름으로 저장, 주소 복사, 인쇄,
  개발자 도구. 링크·이미지·편집 가능 영역 위에서는 해당 항목 (링크 열기·저장·주소 복사, 이미지 저장·주소 복사, 실행 취소·잘라내기·붙여넣기 등)이 추가된다 [upstream]. "Copy image"는
  `<webview>`에 `copyImageAt`이 없어서 `clipboard.copyImageAt(getWebContentsId(), x, y)`로 main의 `WebContents`가 복사한다 (보이는 그대로라서 `blob:`과 `data:` 이미지도 되고 다시 받지 않는다) [fork #107].
- **main 쪽 연관 기능**: 다운로드 폴더 지정 [fork #41], HTTP Basic/Digest 인증 창 [fork #71], Chrome 형식 User-Agent [fork #7].
  상세는 [features-core.md](features-core.md)와 [overview.md](overview.md).
- **주의점**:
  - `display: none`은 webview를 언로드시킨다. 숨길 때는 `visibility: hidden`을 쓴다 (CHANGES #67).
  - `getWebContentsId()`는 attach 전에 호출하면 예외가 난다. ready 이후 한 번 읽어 보관한다 (CHANGES #24).
  - `actions.ts`의 라벨 상수는 액션바와 컨텍스트 메뉴가 공유한다. 단축키 표기는 액션바의 `title` 조립에서만 붙인다 (CHANGES #28).
  - main의 `before-input-event`는 webview에 포커스가 있을 때만 발화한다. 포커스 없는 webview에는 단축키가 닿지 않는다 (CHANGES #25).
  - `autoReload`는 10초~하루만 받고 나머지는 끈다 (`sanitizeAutoReload`). Web Query가 부르는 `openUrl`과 `goHome`은 주소를 `sanitizeUrl`로 고친 뒤 열고, `loadURL`의
    reject는 삼킨다. 스킴 없는 Webpage URL로 Web Query를 쓰면 전에는 로드가 실패했다.

#### Note (`note`)

- **역할**: 메모장. plain textarea 또는 마크다운 편집기 (`tiny-markdown-editor`) [upstream].
- **파일**: `widget.tsx`(`NoteInner`, 바깥 `WidgetComp`), `settings.tsx`, `actionBar.ts`(`COPY-FULL-TEXT`),
  `contextMenu.ts`, `actions.ts`.
- **설정**: `spellCheck`, `markdown`, `sharedKeyId: EntityId | null` [fork #8].
- **저장 데이터**: 키 `note`. 저장은 800ms 디바운스, blur 시 즉시 flush, `beforeunload`·언마운트 시 flush [fork #39 #40].
- **공유 키** [fork #8]: 설정 "Shared Data" 드롭다운에서 키를 고르거나 "+ Create new key…"로 만든다. "Delete key"는 위 `sharedDataKey.delete`
  동작을 따른다. 같은 키를 쓰는 Note들은 브로드캐스트 경로로 동기화된다.
- **remount 장치**: 바깥 `WidgetComp`가 `<NoteInner key={sharedKeyId ?? '__self__'}>`로 키가 바뀔 때 다시 마운트해 새 데이터를 읽는다 (`widgetApi`의 참조가 그대로라 다른 방법으로는 다시 읽지 않는다) [fork #8].
- **하단 카운트**: 단어 수·글자 수를 250ms 디바운스한 로컬 state로 표시한다. 한자·가나는 글자당 1단어로 센다 [fork #50 #72]. 좁거나 낮은 Note에서는 숨긴다 [fork #121].
- **주의점**:
  - textarea가 uncontrolled다. 첫 값은 ref 콜백 `attachTextArea`가 마운트 때 넣는다. 외부 변경은 `textAreaRef.current.value`나 마크다운 편집기의 `setContent()`로 직접 넣는다
    (CHANGES #8, #39).
  - 편집 중 도착한 공유 변경은 버리지 않고 보류했다가 blur 때 반영한다. 포커스만 있고 입력이 없으면 바로 반영한다 (`hasOwnEdits`). 마크다운 모드의 포커스 대상은 편집기 요소 (`editor.e`)다 (CHANGES #39).
  - 읽기와 쓰기 규칙은 `createStoredValue` (`src/renderer/widgets/storedValue.ts`)가 맡는다. 요청 뒤의 사용자 편집·새 요청·언마운트가 이전 결과를 무효화한다. 다시 읽기가 실패하면 본문을 숨기고 저장을 막는다 (옛 글을 고칠 수 있으면 다음 저장이 다른 위젯의 새 글을 덮는다) [fork #124]. 새 내용을 적용하거나 언마운트할 때 글자 수 디바운스도 취소한다.
  - 한계: 포커스를 옮긴 뒤 앞 노트의 저장과 다시 읽기가 끝나기 전에 입력하면, 옛 글에 이어 쓴 내용이 저장된다.
  - 글자 수를 `setDynamicTitle`로 내보내면 키 입력마다 앱 store에 쓰게 된다. 그래서 위젯 내부 state로 표시한다 (CHANGES #50).
  - 마크다운 편집기 (tiny-markdown-editor)의 실행 취소는 스냅샷마다 문서 전체를 담는다. 문서 길이에 맞춰 단계 수를 줄이고 (`undoStepsFor`) 스택도 자른다. 공개되지 않은
    필드를 쓰므로 라이브러리를 올릴 때 확인한다.

#### To-Do List (`to-do-list`)

- **역할**: 체크리스트. 항목 추가 (위/아래), 편집, 드래그 재정렬, 전체 미완료/완료 처리 [upstream].
- **파일**: `widget.tsx`(`ToDoInner`, 바깥 `WidgetComp`), `todoStore.ts`, `state.ts`(`ToDoListState`,
  `sanitizeLoadedToDoListState`, `maxTextLength = 1000`), `actionBar.ts`, `contextMenu.ts`, `actions.ts`, `dom.ts`,
  `settings.tsx`.
- **설정**: `doneToBottom`(기본 true).
- **액션바와 메뉴**: 액션바 `ADD-ITEM-AT-TOP`, `MARK-ALL-INCOMPLETE`. 컨텍스트 메뉴는 위/아래에 추가, 전체 미완료/완료, 완료 항목 삭제, 항목 위에서는 완료
  토글·편집·삭제 [upstream].
- **저장 데이터**: 키 `todo`. 위치는 프로젝트 단위 `shared/to-do-list/<projectId 또는 app>/` [fork #9].
- **스코프**: `widgetDataScope(env)` (`src/renderer/base/widgetDataLocation.ts`)가 정한다. 프로젝트 id이고, 셸프면 `'app'`이다. 위젯의 store와 위젯 API의 저장소가 같은 값을 쓰므로
  화면과 디스크가 늘 같은 버킷을 가리킨다 [fork #124].
- **in-memory store** [fork #26]: `todoStore.ts`의 모듈 스코프 `Map`(스코프별 상태, 구독자, 디바운스 saver)과 `useSyncExternalStore` 기반
  `useTodoListState`. 같은 스코프의 형제 위젯이 즉시 같은 상태를 본다. 디스크 저장은 스코프당 하나인 500ms 디바운스 saver (`getOrCreateTodoListSaver`)가 한다.
  saver는 호출마다 호출한 위젯의 writer를 받아, 마지막으로 저장을 예약한 위젯을 거쳐 쓴다. 첫
  마운트만 디스크에서 읽고, 읽기 완료 시 store가 이미 채워졌으면 디스크 값을 버린다.
- **remount 장치**: `<ToDoInner key={scope}>`로 스코프가 바뀌면 편집 상태까지 리셋하고, 첫 로딩이 새 저장소에서 읽는다.
- **기타**: 항목 텍스트 줄바꿈 표시 [fork #18], 하단 `완료 / 전체` 카운트 [fork #50], 완료 시 `todo_done` 기록 [fork #63], 종료·언마운트
  flush (saver가 스코프에 하나라 어느 형제가 해도 된다) [fork #40].
- **주의점**:
  - store가 모듈 스코프라 테스트 간 상태가 샌다. 스펙의 `beforeEach`에서 `resetTodoListStore()`를 부른다 (CHANGES #26).
  - 동기화 범위는 단일 renderer다. 창이 여럿이면 창끼리 동기화되지 않는다 (CHANGES #26).
  - 행은 `memo`된 `ToDoItem`이다. 끌기 상태는 함수형 setState와 ref로 다뤄 행 핸들러가 바뀌지 않게 한다. 체크 하나나 끌기 중 행 하나를 지날 때 바뀐 행만 다시 렌더된다.
  - 불러올 때 `nextItemId`를 가장 큰 id 위로 올리고 겹친 id를 새로 매긴다. 편집을 공백으로 확정하면 옛 텍스트를 둔다.

#### Web Query (`web-query`)

- **역할**: 템플릿 URL에 입력어를 넣어 검색한다. 한 위젯에 검색창 여러 줄 [fork #47].
- **파일**: `widget.tsx`(`QueryRow`, `computeEntry`), `settings.tsx`(`engines` 배열, `normalizeEntry`, `makeNewEntry`),
  `contextMenu.ts`.
- **설정**: `mode`(`SettingsMode.Browser = 1`, `SettingsMode.Webpages = 2`, 위젯 단위),
  `entries: { id, engine, descr, query, url, placeholder }[]`.
- **placeholder**: 내장 엔진은 `placeholder` (설정의 Placeholder 칸, 칸의 안내 문구는 `Placeholder (default: <자동 문구>)`, 비면 `enginePlaceholder`의 "Search Google" 같은 자동 문구), Custom Engine과
  Webpages 모드는 `descr` (Description 칸) [fork #118]. 내장 엔진 항목에 남은 옛 `descr`는 `normalizeEntry`가 지운다. 그래서 `descr`를 재사용하지
  않고 필드를 나눴다. 내장 엔진에서 Custom이나 Webpages 모드로 바꾸면 `placeholder`가 `descr`로 옮겨 간다. `computeEntry`의 `label`은 사용자 placeholder 옆에 엔진 이름을 붙인 값으로,
  검색창의 `aria-label`이 쓴다.
- **치환**: 자리표시자는 `QUERY`. 입력어는 `encodeURIComponent` 후 엔진 URL에 들어간다. 항목의 `query` 템플릿에도 `QUERY`를 쓸 수 있다.
- **모드별 동작**: Browser 모드는 `shell.openExternalUrl`. Webpages 모드는 현재 워크플로우의 Webpage 위젯마다 `getUrl()`(그 위젯의 시작 URL)에서
  `QUERY`를 치환하고, 결과가 달라진 위젯만 `openUrl`로 이동시킨다 [upstream].
- **저장 데이터**: 키 `history`. 최근 검색어 최대 15개 (중복 제거, 최신 우선)를 `<datalist>`로 제안한다. 컨텍스트 메뉴 "Clear recent searches"로
  비운다 [fork #59 #66].
- **주의점**: 저장된 기록을 읽기 전에 한 검색은 읽은 목록 앞에 합친다. 그 전에 위젯이 언마운트되어도 합쳐서 저장한다. 읽기에 실패하면 검색은 되지만 기록하지 않는다. 설정 미리보기에서 한 검색도 기록하지 않는다 [fork #124].
- **기타**: 기본 엔진 확충 (Naver, YouTube, Namuwiki, Perplexity 등) [fork #46], 검색 제출 시 `web_search` 기록 [fork #63].
- **주의점**: 입력에 `list`(datalist)를 달면 ARIA role이 `combobox`가 된다. 테스트 role 단언도 그에 맞춘다 (CHANGES #59).

#### File Explorer (`file-explorer`)

- **상태**: 제거됨 [fork #120]. 구현, 등록과 이 위젯만 쓰던 `fs.readDir`, `fs.search` (WidgetApi부터 IPC 채널, main use case까지)를 제거했다. AI 동작
  `file-explorer.search`도 없어졌다. `fs.getHomeDir`는 Terminal이 쓰므로 유지한다.
- **기존 데이터**: 기존 배치와 설정은 보존하며, 셸이 `Unknown widget type`을 표시하고 편집 모드의 액션바로 삭제할 수 있다 (Markdown Editor와 같은 처리, #96).

#### File Opener (`file-opener`)

- **역할**: 지정한 파일들 또는 폴더들을 한 번에 연다 [upstream].
- **파일**: `widget.tsx`, `settings.tsx`, `settingsType.ts`(`SettingsType`).
- **설정**: `type`(파일/폴더), `files`, `folders`, `openIn`(App Manager의 앱 id. 비면 OS 기본 연결).
- **동작**: `openIn` 앱이 있으면 `shell.openApp(execPath, [cmdArgs, ...paths])`, 없으면 경로마다 `shell.openPath`. 열 때 경로마다
  `file_open` 기록 [fork #63].
- **아이콘과 제목**: 첫 경로의 OS 아이콘 (`icon.getFileIcon`, `useDynamicIcon`) [fork #21], 동적 타이틀은 첫 경로 basename과 `(+N)` [fork #22].
  활성 `type`의 목록만 본다.
- **공유 상태**: `requiresState: ['apps']`로 App Manager 목록을 받는다. `sharedStateEquals` 덕분에 무관한 상태 변경에는 다시 렌더되지 않는다 [fork #33].

#### Link Opener (`link-opener`)

- **역할**: 지정한 URL들을 기본 브라우저로 한 번에 연다 [upstream].
- **설정**: `urls: List<string>`.
- **동작**: URL마다 `shell.openExternalUrl`, URL마다 `page_visit` 기록 (text = 호스트; 외부 브라우저로 여는 것도 타임라인에서는 페이지 방문이다) [fork #72].
- **아이콘과 제목**: 첫 URL의 파비콘 (`icon.getFavicon`: `/favicon.ico` 시도 후 HTML `<link rel>` 파싱) [fork #21], 동적 타이틀은 첫 URL 호스트와
  `(+N)` [fork #22].

#### Markdown Editor (`markdown-editor`)

- **상태**: 제거됨 [fork #96]. 구현, 등록, MDXEditor 의존성 및 전용 파일 읽기·쓰기·mtime IPC를 제거했다. Note의 마크다운 편집은 유지한다.
- **기존 데이터**: `initAppStateWidgets`는 미등록 타입의 설정을 보존한다. 셸은 `Unknown widget type`을 표시하며 편집 모드의 액션바로 삭제할 수 있다 (`widget.tsx`, #96). 원본 Markdown 파일과 위젯 저장 데이터는 자동 삭제하지 않는다.

#### Commander (`commander`)

- **역할**: 등록한 명령줄들을 버튼 한 번으로 OS 터미널에서 실행한다 [upstream].
- **설정**: `cmds: List<string>`, `cwd`(빈 값이면 미지정).
- **동작**: `terminal.execCmdLines(cmds, cwd)`. main의 `execCmdLinesInTerminal`이 OS (linux, win32, darwin)별 인자 생성기로 기본 터미널을
  분리 프로세스로 띄운다.
- **포크 변경**: 설정 행 순서 변경 [fork #75].

#### Terminal (`terminal`)

- **색**: xterm은 앱 CSS 변수를 쓰지 않고 자기 색으로 그린다. 설정 `theme` (`dark` 기본, `light`, `app`; 잘못된 값은 `dark`)이 팔레트를 고르고, `app`이면
  `requiresState: ['uiTheme']`로 받은 앱 테마의 `kind` (light·dark)를 따른다 [fork #110]. `dark`가 기본인 이유: 이 설정 전의 위젯은 늘 어두웠다. `theme.ts`의 light·dark 팔레트를
  `term.options.theme`에 넣고, 테마가 바뀌면 바로 바꾼다. `minimumContrastRatio: 4.5`로 프로그램이 정한 배경 위의 글자도 읽힌다. 팔레트의 글자색도 기본 배경 대비 4.5:1 이상이다 (`tests/renderer/widgets/terminal/theme.spec.ts`) [fork #103].
- **역할**: 위젯 안의 셸 [fork #100]. xterm.js로 그리고 (화면이 열린 다음 프레임에 `@xterm/addon-webgl`: 바쁜 TUI를 DOM 렌더러보다 훨씬 빨리 그린다; 실패하거나 WebGL 컨텍스트를 잃으면 DOM 렌더러. 뷰가 닫힐 때 `WEBGL_lose_context`로 컨텍스트를 돌려준다: 애드온은 돌려주지 않고, Chromium은 몇 개만 두고 가장 오래된 것을 잃게 한다) main의 node-pty 셸과 `pty` 모듈로 주고받는다. 키 입력은 `pty.write`가 응답 없는 `send`로 보낸다.
- **설정**: `shell` (빈 값은 플랫폼 기본: Windows는 PowerShell 7이 있으면 pwsh, 없으면 Windows PowerShell), `cwd` (빈 값은 사용자 홈, main `terminalHost`의 `defaultCwd`), `startCommand` (셸 시작 뒤 입력), `fontSize` (기본 13, 6~48, `clampFontSize`), `theme` (아래 **색**), `customActions: {id, name, input}[]`, `actionBar: {hidden, order}` [fork #116]. `fontSize`, `theme`, 액션은 바로 적용되고, 나머지는 Restart Shell 뒤 적용된다.
- **탭**: 헤더 탭으로 셸을 여러 개 연다 (+로 추가, x로 닫기; 마지막 탭에는 x가 없다). 모듈 수준 `tabsByWidget`이 위젯별 탭 (세션 키: 첫 탭은 위젯 id, 나머지는 `<위젯 id>#<n>`)과 선택한 탭을 가져, 다시 마운트해도 탭이 그대로다. 화면은 선택한 탭만 그리고 (`LiveTerminal`을 세션 키로 다시 마운트), 다른 탭의 셸은 main에서 계속 돈다. 탭 이름은 셸이 정한 제목 (main의 화면 사본이 받는 OSC 제목, `pty.onTitle`; 보이지 않는 탭도 바뀐다), 없으면 `Shell <n>`. 탭 x는 보조 기술에서 숨긴 마우스용이고, 탭 자체가 Delete로 닫힌다 (탭 목록에는 탭만 둔다). 위젯 삭제는 모든 탭의 셸을 끝낸다. 탭 목록은 앱을 다시 시작하면 하나로 돌아간다.
- **셸 선택**: + 옆 ▾ 메뉴는 `pty.shells()` (main이 처음 필요할 때 한 번 찾은 목록: PowerShell 7, Windows PowerShell, 명령 프롬프트, Git Bash, 배포판이 있을 때의 WSL; 그 밖의 OS는 `$SHELL`과 `/etc/shells`를 이름마다 하나, 셸 아닌 항목 제외)를 보여 주고 (renderer는 모듈 수준 `shellsAsked`로 한 번만 묻는다), 고른 셸로 탭을 연다. 모듈 수준 `shellByKey`가 그 탭의 셸을 기억해 Restart Shell도 같은 셸로 시작한다. +와 메뉴 밖의 탭은 설정의 `shell`을 쓴다. Git Bash는 인자 없이 띄운다 (로그인 셸 아님) [fork #102].
- **링크**: `@xterm/addon-web-links`. 출력의 URL은 Ctrl+클릭 (Mac은 Cmd+클릭)일 때만 `shell.openExternalUrl`로 연다. 그냥 클릭은 글 선택이다 (Windows Terminal과 같다) [fork #102]. 프로그램이 이스케이프 시퀀스로 붙인 OSC 8 링크 (Claude Code 등)는 xterm의 `linkHandler` 옵션이 맡는다. 일반 URL처럼 Ctrl+클릭 (Mac은 Cmd+클릭)에만 반응하고, 보이는 글과 주소가 다를 수 있어 `widgetApi.confirm` (Open Link, Cancel이 기본)으로 물은 뒤 `shell.openExternalUrl`로 연다. 확인 상자와 열기에는 `new URL(uri).href` (punycode 도메인, 방향·폭 없는 문자 퍼센트 인코딩)를 써서 주소를 다른 사이트처럼 위장하지 못하게 한다. 옵션이 없으면 xterm 기본 처리가 그냥 클릭에 `window.confirm` (창 전체를 멈추고 OK가 기본)을 띄운 뒤 `window.open`을 부르는데, 메인 창의 `setWindowOpenHandler`가 거부해 열리지 않는다. xterm은 http(s) 링크만 넘긴다 (`allowNonHttpProtocols` 기본 false).
- **확대·축소**: Ctrl+= / Ctrl++ / Ctrl+- / Ctrl+휠 (휠 거리 `WHEEL_STEP` 100px마다 한 단계, 가로 휠 무시), Ctrl+0은 `fontSize`로 복귀. 한 단계는 지금 보이는 크기에서 움직인다. `^_`는 Ctrl+Shift+-로 셸에 간다. 위젯을 지우면 `zoomByWidget` 항목도 지운다. 위젯은 자기 설정을 바꾸지 못하므로 확대 정도는 모듈 수준 `zoomByWidget` (설정 크기와의 차이)에 앱 세션 동안만 둔다. 모든 탭에 적용되고, 다시 마운트해도 유지된다. 휠은 화면 상자의 capture 리스너가 xterm 스크롤과 페이지 확대보다 먼저 막는다. 크기가 바뀌면 `term.options.fontSize`를 바꾸고 `fit` 뒤 셸에 크기를 보낸다 [fork #102].
- **수명**: 모듈 수준 `sessionByWidget` (세션 키 → 터미널 id) 때문에 셸은 언마운트 뒤에도 돈다. 다시 마운트하면 먼저 구독하고 `pty.buffer`로 main의 화면 사본 (headless xterm을 직렬화한 ANSI와 담은 마지막 출력 번호)을 그린 뒤, 기다리는 동안 온 출력 중 번호가 더 큰 것만 그린다. Ctrl+V는 붙여넣기, 선택이 있을 때의 Ctrl+C는 복사로 브라우저에 넘긴다 (`attachCustomKeyEventHandler`). 선택이 있을 때의 Ctrl+Shift+C도 복사한다 (브라우저에는 이 키의 복사가 없어 직접 클립보드에 쓴다). Ctrl+Tab과 (macOS 제외) Ctrl+1~9는 앱 메뉴에 넘긴다 [fork #123]. 확대·축소 키를 그보다 먼저 확인한다: AZERTY 자판의 `-`는 숫자 6 키라서, 순서가 바뀌면 Ctrl+-가 6번째 워크플로우로 간다. 셸이 시작되는 동안 뷰가 사라지거나 위젯이 삭제되면 새 셸을 바로 끝내고, 그 사이 뷰 크기가 바뀌었을 수 있어 시작 직후 크기를 다시 보낸다. 아직 배치되지 않아 크기 맞춤이 실패하면 무시한다. 위젯을 지우면 `onDeleted` (`forgetTerminalSession`)가 셸을 끝낸다.
- **액션 바** [fork #116]: 기본 순서는 `RUN-START` (Start Command가 있을 때만, 저장된 `actionBar`가 없으면 숨김), 커스텀 입력 버튼, `COPY-OUTPUT`, `READ-ONLY`, `OPEN-FOLDER`, `RESTART`다 (`actions.ts`의 `builtinActionsBeforeCustom`/`builtinActionsAfterCustom`, 테스트가 액션 바와 같은지 검사). 숨김과 순서는 Webpage와 같은 `actionBar` 설정과 공통 `ActionsSetting`이다.
  - 입력 버튼은 보이는 탭의 셸에 `decodeInput` (이스케이프 `\r \n \t \e \\`, `\xHH`는 `00`~`7F`만)한 문자열을 `typeIntoShell`로 `pty.write`한다. 그때 실행 중인 프로그램이 받는다. 보낸 뒤 `term.focus()`로 키를 터미널에 돌린다. 버튼은 공통 `customActionBarItems`가 만든다 (공백 하나도 입력이므로 빈 입력만 버튼이 없다).
  - 규칙: 앱이 상태를 추측해서 셸에 입력하는 버튼은 만들지 않는다. 처음 있던 Start Claude Code·Start Codex 버튼은 출력으로 셸 프롬프트를 추측했고, 추측이 틀리면 실행 중인 Claude Code에 입력됐다 (2026-11-09에 지움). 입력은 사용자가 누른 버튼으로만 한다 (테스트 "types nothing into the shell by itself").
  - `READ-ONLY`: 모듈 수준 `readOnlyWidgets`. 키 처리기가 키를 버리고, `term.textarea.readOnly`가 글자와 IME를, 화면 상자의 capture `paste` 리스너가 붙여넣기를 막는다. `typeIntoShell`도 검사한다. 모든 탭, 앱 세션 동안. 켜짐은 눌린 모양으로만 보이고 이름은 그대로다. 켜지면 입력 버튼은 `enabled: false`.
  - 함정: `term.onData`를 막으면 안 된다. xterm의 자동 응답 (커서 위치, 포커스 보고)도 `onData`로 나가서 TUI가 멈출 수 있다. `disableStdin` 옵션도 자동 응답까지 막는다.
  - `COPY-OUTPUT`: `bufferText`가 `term.buffer.active`를 글자로 바꾼다 (줄바꿈된 줄은 앞 줄에 합침). 빈 글자면 클립보드를 쓰지 않는다. `requiresApi`의 `clipboard`.
  - `OPEN-FOLDER`: `cwd`, 비어 있으면 `fs.getHomeDir()`을 `shell.openPath`로 연다. 실패 문자열은 `notice`로 화면 위에 5초 보여 준다 (터미널에 쓰지 않는다: TUI 화면이 깨진다). `requiresApi`의 `fs`.
- **끝난 셸**: `exitedWidgets`에 남아, 화면이 다시 붙어도 새 셸을 띄우지 않는다 (Restart Shell만).
- **미리보기**: `env.isPreview`면 안내 문구만 그린다 (설정 화면이 같은 위젯 id로 그리므로 셸에 붙으면 셸 크기가 바뀐다).
- **테스트**: xterm은 jsdom에서 그릴 수 없어 `FakeTerminal`로 바꾼다 (`tests/renderer/widgets/terminal/widget.spec.ts`).

#### Timer (`timer`)

- **역할**: 카운트다운 타이머 [upstream].
- **파일**: `widget.tsx`, `settings.tsx`, `endSoundSettings.tsx`(`EndSoundSettings`, `endSoundOptions`), `useAudioFile.ts`, `mmss.ts`(`msecsToMMSS`,
  0 미만은 `00:00`), `audio/timer-end/`(종료 사운드 파일과 `timerEndSoundFilesById`).
- **설정**: `mins`, `endDesktop`(데스크톱 알림, 기본 켬) [fork #72], `endSound`, `endSoundVol`. End Sound와 End Sound Volume 블록은 `EndSoundSettings`가
  그린다 [fork #94].
- **저장 데이터**: 키 `state` = `{ endMsecs, pausedLeft }`. 실행 중이면 절대 종료 시각을 저장해 재시작 후 남은 시간으로 이어간다. 꺼진 사이 만료되면 소리·알림 없이 대기
  상태로 복원한다 [fork #73].
- **동작**: 일시정지/재개 [fork #54], 실행·일시정지 중 헤더에 `mm:ss` 동적 타이틀 (위젯이 작거나 뒤쪽 워크플로우에 있어도 보이게) [fork #54], 종료 시 사운드와 `new Notification` [fork #72].
- **주의점**: `useAudioFile`이 돌려주는 객체는 `useMemo`로 고정된다. Timer의 1초 interval은 이 객체를 deps로 쓰므로, 고정되지 않으면 렌더마다 interval이 다시 시작된다.
- **주의점**: 앱이 켜진 채 위젯이 언마운트되면 (기본 Memory Saver에서 프로젝트 전환) 종료를 `backgroundEnd.ts`의 모듈 수준 timeout에 맡긴다. 종료 시각에 소리·알림을
  내고 대기 상태를 저장한다. 다시 마운트되면 저장된 상태를 읽은 뒤 되찾고 (먼저 취소하면, 읽기 전에 다시 언마운트될 때 맡은 곳이 없어 알람이 사라진다), 위젯을 지우면 (`onDeleted`) 취소한다. 맡길 때는 렌더된 값이 아니라 `getTimer`의 최신 값을 읽는다 (복원한 값이 렌더되기 전에 언마운트될 수 있다). 되찾은 종료가 이미 지났으면 대기 상태를 저장하는데, `onLoad`가 쓰기보다 먼저라 그사이 새로 시작한 타이머가 마지막에 저장된다. 종료는 1초 interval 외에 종료 시각의 단발 timeout으로도 잡는다. 숨은 창에서
  반복 타이머가 늦춰져도 제때 울리게 하기 위해서다. 지연은 setTimeout 상한 (2^31-1ms)으로 자르고, 일찍 깨면 다시 건다.
- **미리보기**: 설정 화면의 Timer는 남은 시간만 보여 준다. 소리·알림을 내지 않고, 상태를 저장하지 않고, 종료를 맡기지도 않는다 (같은 위젯 id의 실제 위젯이 맡는다. 그러지 않으면 알람이 두 번 울리고, 멈춘 타이머가 원래 시각에 울린다).
- **설정 검증**: `mins`는 0 초과 하루 이하, `endSoundVol`은 0~100으로 자른다. 범위 밖의 볼륨은 Audio에서 예외를 던져 위젯과 설정 화면을 내린다.

#### Pomodoro (`pomodoro`)

- **상태**: 제거됨 [fork #96]. 구현과 등록을 제거했다. 기존 배치와 저장 데이터의 처리는 위 Markdown Editor와 같다. Timer는 유지한다.

#### Stopwatch (`stopwatch`)

- **상태**: 제거됨 [fork #96]. 구현과 등록을 제거했다. 기존 배치와 저장 데이터는 보존하며 미등록 위젯의 편집 모드 액션바로 삭제할 수 있다.

#### Clock (`clock`)

- **역할**: 현재 시각. 한 위젯에 여러 시계 (세계시계) [fork #56].
- **설정**: `entries: { id, label, timeZone }[]`(`timeZone`이 `''`면 로컬), `hour12`, `showSeconds`, `showDate`.
- **동작**: 1초 간격 갱신. `formatClock`이 `Intl.DateTimeFormat`으로 포맷하고, `isValidTimeZone`에 실패한 타임존은 로컬로 대체한다 (`clock.ts`).

#### D-Day (`d-day`)

- **역할**: 목표일까지/이후 날짜 수. `D-30`, `D-DAY`, `D+15` 표기 [fork #51].
- **설정**: `entries: { id, label, date }[]`, `showDate`(날짜와 요일 표시, 기본 끔).
- **동작**: `formatDDay`가 로컬 달력 날짜 기준으로 차이를 계산한다. 다음 로컬 자정에 한 번 갱신하도록 `setTimeout`을 다시 예약한다. 요일은 OS 로케일을 따른다 (`dDay.ts`).

#### Calculator (`calculator`)

- **역할**: 사칙연산 계산기, 버튼과 키보드 입력 [fork #57].
- **설정**: 없음.
- **동작**: `eval` 없이 `calcReducer`(`calc.ts`) 상태 머신으로 계산한다. 키보드는 `tabIndex={0}` div의 `onKeyDown`이 받으므로 위젯에 포커스가 있어야 한다.
  디스플레이 클릭 또는 Ctrl/Cmd+C로 값 복사 (`clipboard`), `c` 단독은 Clear라서 수정자 조합을 먼저 검사한다 [fork #77]. 다른 수정자 조합은 무시해 앱 단축키로 넘긴다 [fork #123].
  지수 표기 결과 뒤의 숫자는 새 피연산자를 시작하고, 연산자 직후의 ±는 다음 피연산자를 음수로 시작한다.
- **스타일**: 키 테두리는 컨트롤 경계라서 `--freeter-inputBorder` (3:1 이상)를 쓴다 [fork #103].

#### System Monitor (`system-monitor`)

- **역할**: CPU (전체와 코어별), RAM, 시스템 드라이브, Freeter 자체 사용량, 배터리, 가동 시간 표시 [fork #60 #98].
- **설정**: 없음.
- **동작**: 마운트 동안 2초 (`pollMsec`)마다 `systemStats.getStats()`를 부른다. 보이지 않는 워크플로우에 마운트된 동안에도 폴링한다 (가시성 조건 없음). IPC 오류는 무시하고
  마지막 값을 유지한다. 포맷 함수 `formatBytes`, `formatUptime`, `toPercent`(`systemMonitor.ts`). 내용이 위젯보다 길면 세로로 스크롤한다
  (`justify-content: safe center`라서 위쪽 행이 잘리지 않는다).
- **배터리**: renderer의 `navigator.getBattery()`를 `useBattery`가 한 번 얻고 `levelchange`·`chargingchange`·`chargingtimechange` 이벤트로 갱신한다 (폴링 없음).
  API가 없거나 "충전 중, 100%, chargingTime 0"이면 행을 숨긴다. Chromium은 배터리가 없는 PC를 이렇게 보고하므로 완충 상태로 전원에 연결된 노트북도 숨겨진다 [fork #98].
- **main 쪽**: `src/main/infra/systemStatsProvider/systemStatsProvider.ts`가 계산한다. CPU%(전체·코어별)는 `cpus()` 누적 시간의 직전 호출 이후 차이다.
  RAM은 `totalmem`·`freemem`, 가동 시간은 `uptime`, 디스크는 시스템 드라이브 (Windows `SystemDrive`, 그 외 `/`) 하나의 `statfsSync`이고 실패하면 `null`이다.
  Freeter 사용량은 `index.ts`가 주입한 `app.getAppMetrics()`의 합이다. `percentCPUUsage`는 이미 전체 코어 기준 비율이라 코어 수로 나누지 않고,
  `workingSetSize`는 KB라서 1024를 곱한다 (Electron 42에서 실측, Electron 45에서 OS 측정값과 다시 비교 [fork #117]) [fork #98].

#### 템플릿 (`_template`)

- **역할**: 새 위젯 스캐폴드. `widgets/index.ts`에 등록되지 않는다.
- **파일**: `index.ts`(`id: 'widget-id'`, `minSize: 1×1`, `requiresApi: []`), `settings.tsx`(`text` 설정 하나와 `SettingBlock` 편집기 [fork #94]),
  `widget.tsx`(설정 텍스트 표시), `icons/`.

### 저장 실패와 위젯 생애주기 보완 [fork #97]

- Note, Timer, Web Query, Webpage 활성 탭의 읽기와 쓰기 규칙은 `storedValue.ts` 하나에 있다 [fork #124]. 새 위젯이 값을 저장하면 `useStoredValue`를 쓴다.
- Note·To-Do는 읽기 실패를 빈 내용으로 초기화하지 않는다. 로드 실패 안내를 표시하고, 읽기 성공 전 편집·자동 저장을 막는다. Timer도 복원 실패 뒤 초기 상태를 저장하지 않는다. Web Query는 검색 기능을 유지하되 읽지 못한 검색 기록을 새 기록으로 덮지 않는다.
- Note의 Markdown 모드는 언마운트 때 `Editor.destroy()`를 호출한다. 편집기 DOM만 제거하면 document의 selectionchange 리스너가 편집기와 내용을 계속 참조한다.
- 위젯·공유 저장소의 재시도·캐시 계약은 overview의 저장소 계층을 따른다. 영구적인 저장 오류에서 앱을 닫으면 메모리에만 남은 값을 잃을 수 있다.
- Webpage가 전역 상태에 등록하는 API는 `createExposedApi(ref, url)`에서 만든다. 컴포넌트 안의 클로저는 공유 lexical context를 통해 이전 widget API와 React 트리까지 붙잡을 수 있다. 언마운트에는 빈 API를 등록하고 DOM ref도 React가 비운다. Memory Saver 반복 전환의 detached DOM 증가를 실제 heap에서 확인해 수정했다.

- Note의 디바운스는 `widgetApi.dataStorage.captureTextWriter()`로 편집 시작 시 저장 목적지를 고정한다. 공유 키 변경 뒤 cleanup이 새 키의 내용을 덮지 않게 한다. 일반 get/set은 호출마다 공유 키를 다시 판정하고, To-Do의 스코프는 위젯 API를 만들 때의 `widgetDataScope(env)`로 고정된다. 키 삭제 중에는 캡처한 쓰기를 무시하며, 삭제 실패 후에는 다시 허용한다. 삭제 완료로 키가 사라지면 기존 캡처 쓰기는 계속 무시한다.
- Timer 복원 전에 사용자가 Start를 눌렀더라도 읽기가 실패하면 실행 상태를 지운다. 오류 화면에서 Pause/Reset이 사라진 뒤 숨은 타이머가 만료 알림을 울리지 않게 한다.
