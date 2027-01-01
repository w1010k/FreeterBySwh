## 함정과 제약

코드를 바꿀 때 다시 밟을 수 있는 함정만 모았다. 이미 고쳐져 재발할 수 없는 일회성 버그는 뺐다.

- 출처 표시: `[upstream]` upstream v2.8.0-beta에 있던 것, `[fork #N]` `docs/CHANGES.md` 섹션 N, `[fork]` 대응 섹션이 없는 포크 변경.
- 증상 표기: `(잠재)`는 발생 기록이 없는 위험, `(회피)`는 설계 단계에서 피한 위험이다.
- 근거의 경로는 저장소 루트 기준이다.

### 위젯 레이아웃과 격자

#### 격자 상수와 저장 좌표

- 출처: `[fork #34 #121]`
- 증상: 격자를 16×8에서 32×16으로 바꾼 뒤 기존 위젯이 1/4 크기로 좌상단에 몰려 보였다.
- 원인: 저장된 레이아웃은 격자 단위 정수를 그대로 들고 있고, 칸 픽셀 크기는 `뷰포트 ÷ 칸 수`로 매번 다시 계산한다. 상수를 바꾸면 저장 좌표의 의미가 바뀐다. #34는 마이그레이션 없이 들어갔다 (사용자
  요청). #121은 16×8로 되돌리면서 좌표를 절반으로 변환했다.
- 규칙: `widgetLayoutVisibleCols`/`widgetLayoutVisibleRows`를 바꾸기 전에 저장 좌표 마이그레이션 여부를 먼저 정한다. 마이그레이션은 `migrateAppState`와
  `currentAppStateVersion`(현재 4)으로 한다. 변환은 크기가 아니라 가장자리를 반올림해야 붙은 위젯이 겹치거나 벌어지지 않는다 (`halveLayoutUnits`).
- 근거: CHANGES #34, `src/renderer/base/widgetLayout.ts` `widgetLayoutVisibleCols`,
  `src/renderer/ui/components/worktable/widgetLayout/calcs.ts`

#### minSize의 이중 역할

- 출처: `[upstream, fork #17 #34 변경]`
- 증상: #34 이후 추가된 위젯 6종이 1×1로 생성되어 본문이 잘렸다 (1280×800 창에서 수십 px).
- 원인: `minSize`는 최소 크기이면서 새 위젯의 기본 크기다. `addWidgetToWorkflow`, `dropOnWorktableLayout`, `pasteWidgetToWorkflow`가 모두
  `widgetType.minSize`로 크기를 잡는다. 이미 배치된 위젯은 다음 리사이즈 때만 새 최솟값을 적용받는다.
- 규칙: 새 위젯의 `minSize`는 실제 창에서 추가해 보고 정한다. `minSize`를 바꿔도 기존 위젯 크기는 바뀌지 않는다는 전제로 설명한다.
- 근거: CHANGES #34 후속, `src/renderer/application/useCases/workflow/addWidgetToWorkflow.ts`,
  `src/renderer/application/useCases/dragDrop/dropOnWorktableLayout.ts`

#### 가로 상한과 세로 무제한

- 출처: `[fork #34]`
- 증상: 좁은 해상도에서 위젯 오른쪽이 화면 밖으로 넘쳐 액션바 (X, 설정)가 안 보였다. 넘친 위젯을 바깥으로 리사이즈하면 오히려 줄어들었다. minSize보다 작게 저장된
  위젯이 오른쪽 끝에 있으면 리사이즈가 minSize를 맞추느라 격자 밖으로 커졌다.
- 원인: 이동과 리사이즈가 하한만 클램프했다. 이후 상한을 넣으면서 `maxRight`가 음수가 되는 경우가 생겼다. 또 `deltaRight`는 `minSize.w - w`를 하한으로 두어
  minSize 성장이 상한보다 우선한다. minSize를 올리면 (CHANGES #34 후속) 이 경우가 실제로 생긴다.
- 규칙: 레이아웃 함수를 고칠 때 `_fixRect`는 `w ≤ cols`, `x ∈ [0, cols-w]`로 클램프한다. `resizeLayoutItemByEdges`의 `maxRight`는 0 이상으로 바닥
  처리하고, 원래 격자 안에 있던 항목이 minSize 성장으로 넘치면 `x`를 왼쪽으로 옮긴다. 미리보기 (`widgetLayoutItemViewModel.ts`)도 같은 규칙으로 맞추고 상한은
  `resizing.initialItemRectUnits`로 계산한다 (리사이즈 중 `x` prop은 바뀐다). `moveLayoutItem`은 x, y와 함께 `w`도 비교한다. 세로축 클램프는 넣지 않는다
  (worktable 세로 스크롤과 collision-stacking이 아래로 밀어내는 동작에 의존).
- 근거: CHANGES #34 후속, `src/renderer/base/widgetLayout.ts` `_fixRect`, `moveLayoutItem`, `resizeLayoutItemByEdges`

#### 바깥 여백 값의 이중 정의

- 출처: `[upstream, fork #34 변경]`
- 증상: 오른쪽·아래 끝에 붙은 위젯이 있으면 worktable이 휠에 1~2px씩 흔들렸다.
- 원인: 바깥 여백은 `calcs.ts`의 `layoutPadding`과 `widgetLayout.module.scss`의 `.layout-item:after` 스페이서에 따로 정의되어 있다. 한쪽만 6px에서
  4px로 바뀌었다.
- 규칙: 여백을 바꾸면 두 값을 함께 바꾼다. 두 파일에 서로를 가리키는 주석이 있다.
- 근거: CHANGES #34 후속, `src/renderer/ui/components/worktable/widgetLayout/calcs.ts` `layoutPadding`,
  `src/renderer/ui/components/worktable/widgetLayout/widgetLayout.module.scss`

#### 위젯 타일의 transform과 fixed 위치

- 출처: `[upstream 구조, fork #31]`
- 증상: 위젯 안에서 `position: fixed`로 띄운 컨텍스트 메뉴가 엉뚱한 위치에 떴다.
- 원인: 위젯 타일은 `transform: translate(...)`로 배치된다. transform 조상 아래의 `position: fixed`는 그 transform 조상을 기준으로 잡힌다.
- 규칙: 위젯 안의 팝업은 `createPortal(..., document.body)`로 띄우고 `clientX`/`clientY`로 위치를 잡는다.
- 근거: CHANGES #31, `src/renderer/ui/components/worktable/widgetLayout/widgetLayoutItem.tsx` (처음 겪은 File Explorer는 #120에서 제거됨)

#### 팔레트 기본 목록

- 출처: `[upstream, fork #31 #79]`
- 증상: 새 위젯을 `src/renderer/widgets/index.ts`에 등록했는데 Add Widget 목록에 나오지 않았다.
- 원인: 팔레트 목록은 `createUiState()`의 `palette.widgetTypeIds` 하드코딩 배열이다. `palette`는 `createPersistentAppState`에서 영속 대상에서 빠지므로
  매 실행 이 배열이 그대로 쓰인다.
- 규칙: 새 위젯은 `widgets/index.ts`와 `palette.widgetTypeIds`에 모두 넣는다. `tests/renderer/widgets/registry.spec.ts`가 누락을 잡는다.
- 근거: CHANGES #31, #79, `src/renderer/base/state/ui.ts` `createUiState`

### 렌더링과 성능

#### useAppState의 1단계 shallow 비교

- 출처: `[upstream, fork #33]`
- 증상: `requiresState`를 선언한 위젯 (Note, File Opener)이 무관한 store 변경 (편집 모드 토글, 드래그오버, 리사이즈)마다 리렌더됐다.
- 원인: `useAppState`의 기본 동등성은 `shallow`(1단계)다. selector가 매번 새 중첩 객체를 만들면 (`createSharedState`) 항상 다르다고 판정한다.
- 규칙: 중첩 객체를 돌려주는 selector는 `useAppState.useWithCustomEq`와 전용 비교 함수를 쓴다. 비교 함수가 참조만 본다면 원천 데이터가 불변 업데이트 (내용이 바뀔 때만 새 참조)
  인지 먼저 확인한다.
- 근거: CHANGES #33, `src/renderer/ui/hooks/appState.ts` `createAppStateHook`, `src/renderer/base/state/shared.ts`
  `sharedStateEquals`

#### useElementRect의 재측정 시점

- 출처: `[upstream, fork #45 변경, fork]`
- 증상: 위젯 바를 옆으로 옮겨도 격자가 옛 치수로 남았다 (#45). 셸프 위젯을 지운 뒤 남은 탭의 팝업이 엉뚱한 x에 떴다 (커밋 548a753).
- 원인: 이 hook은 마운트, `window` resize, `ResizeObserver`(크기 변화), 요소 교체 때만 재측정한다. 형제 요소 삭제로 생기는 위치만의 이동은 감지하지 않는다.
  `WidgetLayout`은 첫 렌더의 placeholder `<div>`를 마운트 후 다른 `<div>`로 바꾼다.
- 규칙: 측정값으로 팝업을 띄우는 곳은 여는 순간 세 번째 반환값 `measure`를 호출한다 (`shelfItemViewModel.ts` 선례). `measure`에 "값이 같으면 setRect 생략" 가드를
  넣지 않는다. `useComponentMounted`는 ref만 바꾸고 리렌더를 일으키지 않으므로, `widgetLayout`은 마운트 시 `setRect(새 객체)`가 일으키는 리렌더에 기대어 내용을 그린다.
  jsdom에는 `ResizeObserver`가 없어 `typeof` 가드가 있다.
- 근거: CHANGES #45 후속, 커밋 548a753, (로컬 기록: 동등성 가드를 넣자 widgetLayout 테스트 20개가 깨졌다),
  `src/renderer/ui/hooks/useElementRect.ts`, `src/renderer/ui/hooks/useComponentMounted.ts`,
  `src/renderer/ui/components/topBar/shelf/shelfItemViewModel.ts`

#### effect deps의 배열 identity

- 출처: `[fork #22 #31]`
- 증상: 설정이 바뀌지 않았는데 File Explorer 트리가 통째로 재빌드되거나 effect가 매 렌더 다시 돌았다.
- 원인: store와 설정은 같은 내용이어도 새 배열을 줄 수 있다. 배열을 deps에 두면 identity가 바뀔 때마다 effect가 실행된다.
- 규칙: 내용 기반 원시값 (예: `pathsKey = paths.join('\n')`)이나 필요한 원소 (`urls[0]`)를 deps에 둔다.
- 근거: CHANGES #22, #31 (File Explorer의 `pathsKey`, 위젯은 #120에서 제거됨)

#### 렌더마다 새로 만드는 콜백

- 출처: `[fork #26]`
- 증상: To-Do 위젯의 `updateActionBar`/`setContextMenuFactory` 등록 effect가 매 렌더 다시 실행됐다.
- 원인: hook이 매 렌더 새 `setState` 함수를 돌려줬고, 그 함수에 의존하는 콜백과 effect가 연쇄로 새로 만들어졌다. `updateActionBar`는 위젯 셸의 view-model 상태
  (`setWidgetActionBarItems`)를 갱신하므로 재등록마다 셸 리렌더가 따라온다.
- 규칙: 위젯 API 등록 effect의 deps에 들어가는 함수는 `useCallback`으로 안정화한다. 외부 store 구독은 `useSyncExternalStore`를 쓴다.
- 근거: CHANGES #26, `src/renderer/widgets/to-do-list/todoStore.ts` `useTodoListState`,
  `src/renderer/ui/components/widget/widgetViewModel.ts`

#### 키 입력 단위의 store 쓰기

- 출처: `[fork #50]`
- 증상: (회피) Note 글자 수를 헤더 동적 타이틀로 보내면 키 입력마다 앱 store에 쓰게 된다.
- 원인: `setDynamicTitle`은 `ui.widgetDynamicTitles`를 갱신하는 store 쓰기다. store 쓰기는 구독자 selector 재실행을 부른다. 이 필드는 저장 대상이 아니라서
  저장 타이머는 재설정하지 않는다 (#30 후속). 2026-12-18부터 직렬화도 하지 않는다 (`createMemoizedPersistentAppStateFactory`). 그 전에는 저장 타이머도 재설정했다. 위젯의 `exposedApi`만
  바뀐 쓰기 (마운트, 언마운트)도 2026-12-21부터 같은 경로로 건너뛴다.
- 규칙: 키 입력 빈도로 바뀌는 값은 위젯 로컬 state에 두고 디바운스한다. Note는 textarea를 uncontrolled로 두고 (첫 값은 ref 콜백 `attachTextArea`가 넣는다) 카운트를 250ms 디바운스한다.
- 근거: CHANGES #50, `src/renderer/widgets/note/widget.tsx` `updateCounts`

#### 이벤트 핸들러가 읽는 렌더 상태

- 출처: `[fork #82 #83]`
- 증상: 빠른 키 입력에서 같은 값이 두 번 커밋됐다. 채우기 핸들 드래그가 실제 마우스에서만 아무 일도 안 했다. 셀 클릭 직후 수식 입력줄 타이핑이 직전 셀에 써졌다.
- 원인: 이벤트가 마지막 `setState` 커밋보다 먼저 도착하면 핸들러는 낡은 렌더 상태를 본다 (예: 지금은 제거됨, Spreadsheet의 mouseup이 마지막 `setFillBox` 커밋보다 먼저 실행).
- 규칙: 연속 이벤트 핸들러가 읽는 상태 (draft, 선택, 채우기 범위)는 ref로 미러링하고 핸들러에서만 ref를 쓴다. 렌더 중 ref 쓰기는 lint가 막는다. jsdom의 `fireEvent`는
  `act()`로 감싸 매 이벤트마다 상태를 flush하므로 이 종류의 버그를 잡지 못한다.
- 근거: CHANGES #82, #83 (Spreadsheet는 2026-11-10에 제거)

#### mousedown preventDefault와 dblclick

- 출처: `[fork #84]`
- 증상: 열 경계 더블클릭 자동 맞춤이 실제 마우스에서 실행되지 않았다. 합성 `dblclick` 테스트는 통과했다.
- 원인: Chrome은 `mousedown` 기본 동작이 취소되면 뒤따르는 `dblclick`을 만들지 않는다.
- 규칙: 더블클릭을 받을 요소의 `mousedown`에서 `preventDefault()`를 부르지 않는다. 텍스트 선택 방지는 `user-select: none`으로 한다.
- 근거: CHANGES #84 (Spreadsheet는 2026-11-10에 제거)

### 스타일과 테마

#### 정의되지 않은 테마 변수

- 출처: `[fork #82]`
- 증상: 선택 셀 외곽선이 보이지 않았다. 빌드 오류와 경고는 없었다.
- 원인: 테마에 없는 `var(--freeter-x)`가 들어간 선언은 통째로 무효가 된다. 테마 키는 `themes/{light,dark}.ts` 객체이고 런타임에 `--freeter-<key>`로 주입된다.
- 규칙: 새 `var(--freeter-*)`는 두 테마 객체에 키가 있는지 확인한다. 새 키는 `named.ts`의 `createTheme`에도 넣어야 컴파일된다 (반환 타입이 `typeof darkTheme`). 폴백 형태 `var(--a, var(--b))`는 안전하다.
  `tests/renderer/widgets/theme.spec.ts`가 모든 위젯 SCSS에서 폴백 없는 `var(--freeter-*)`를 검사한다.
- 근거: CHANGES #82, `src/renderer/ui/components/app/uiTheme/themes/light.ts`, `tests/renderer/widgets/theme.spec.ts`

#### Window Controls Overlay 값에 기대지 않기

- 출처: `[fork #110]`
- 증상: 제목 표시줄을 `navigator.windowControlsOverlay.visible`과 `useSyncExternalStore`로 판단하고 앱 화면을 `top: env(titlebar-area-height)`로
  내렸더니, 개발 앱에서 TitleBar가 그려지지 않았고 앱 화면의 top도 0이었다. 나중에 만든 요소의 `env()`는 30px였고 `visible`도 true였다.
- 원인: 페이지가 처음 그려질 때 값이 준비되지 않았고, 그 뒤의 변경이 기존 스타일과 구독에 닿지 않았다 (추정, `geometrychange`를 직접 보내도
  다시 그려지지 않았다).
- 규칙: 앱 제목 표시줄의 유무는 main `infra/browserWindow/appTitleBar.ts`의 `hasAppTitleBar` 하나로 정하고 (renderer는 `ProcessInfo`로 받음), 높이는 `--app-title-bar-height` (TitleBar가 넣음)를
  쓴다. 새 `position: fixed` 요소를 화면 위쪽에 둘 때도 이 변수만큼 내린다. 기준 요소의 실측 rect로 위치를 정하면 이 높이가 이미 들어 있다
  (셸프 위젯 상자, #111).
- 근거: `src/renderer/ui/components/titleBar/`, `src/main/infra/browserWindow/browserWindow.ts`, CHANGES #110

#### 숨은 창에서 오지 않는 OS 테마 변경

- 출처: `[fork #110]`
- 증상: 개발 앱에서 `nativeTheme.themeSource`를 바꿔 OS 모드 변경을 흉내 냈더니 `matchMedia('(prefers-color-scheme: dark)').matches`는 바뀌었지만
  `change` 이벤트가 오지 않아 System 테마가 그대로였다.
- 원인: 창이 보이지 않았다 (`document.visibilityState === 'hidden'`, 화면 잠김). 렌더러가 프레임을 그리지 않으면 미디어 쿼리 변경 알림도 미뤄진다
  (추정: Chromium이 렌더링 갱신 단계에서 알린다).
- 규칙: 화면이 잠긴 상태에서 자동 확인을 할 때는 `--disable-features=CalculateNativeWinOcclusion`으로 띄운다 (`visibilityState`가 `visible`로 남고
  이벤트가 온다). 확인 전에 `document.visibilityState`를 먼저 본다.
- 근거: `src/renderer/init.ts`, CHANGES #110

#### CSS 모듈의 특이성

- 출처: `[fork #85]`
- 증상: 필터 드롭다운이 셀에 잘렸고, 텍스트 넘침 (`.spill`)도 동작하지 않았다.
- 원인: `.sheet td { overflow: hidden }`(0,1,1)이 `.menu-open { overflow: visible }`(0,1,0)보다 특이성이 높아 상태 클래스가 무시됐다.
- 규칙: 상태 클래스를 추가할 때 기존 기본 규칙의 특이성과 비교한다 (`td.menu-open`처럼 올린다). 화면에서 실제로 확인한다.
- 근거: CHANGES #85 (Spreadsheet는 2026-11-10에 제거)

#### 상단 바 높이의 다중 정의

- 출처: `[upstream, fork #14 변경, fork #111에서 해소]`
- 증상: (#111 이전) 상단 바 높이만 바꾸면 셸프 탭과 팝업이 바와 어긋나고, 팝업의 세로 클램프 계산도 틀어졌다.
- 원인: 높이 값이 `topBar.module.scss` (48px), `shelf.module.scss` (탭 50px, `line-height` 48px, 팝업 `top: 46px`), `shelfItemViewModel.ts`
  (상수 46)에 따로 있었다.
- 규칙: 바 높이는 그 바의 `--shelf-bar-height` 한 곳에서 바꾼다 (`.top-bar` 48px, `.workflow-switcher-bar` 36px). 셸프 탭 높이와 `line-height`는 이
  변수를 상속하고, 팝업의 `top`과 세로 클램프는 탭 캡션의 실측 rect에서 나온다. 셸프를 새 바에 넣으면 그 바가 이 변수를 정의해야 한다 (없으면 탭 높이가 내용 높이가 된다).
- 근거: CHANGES #14 #111, `src/renderer/ui/components/topBar/topBar.module.scss`,
  `src/renderer/ui/components/workflowSwitcher/workflowSwitcher.module.scss`,
  `src/renderer/ui/components/topBar/shelf/shelf.module.scss`,
  `src/renderer/ui/components/topBar/shelf/shelfItemViewModel.ts` `shelfPopupOverlapPx`

### 상태와 저장

#### 로드 완료 전의 store.set

- 출처: `[upstream]`
- 증상: (잠재) 시작 직후 실행되는 코드가 쓴 상태가 사라진다.
- 원인: `createStore`의 `set`은 `isLoaded`가 거짓이면 아무것도 하지 않는다. 큐에 쌓지도 않는다.
- 규칙: 초기화 코드에서 상태를 쓰려면 `appStoreReady`(renderer `init.ts`)나 `onStoreReady` 이후에 쓴다.
- 근거: `src/common/data/store.ts` `createStore`, `src/renderer/init.ts` `appStoreReady`

#### 영속 subset과 런타임 전용 필드

- 출처: `[upstream, fork #11]`
- 증상: (회피) 런타임 전용 값이 디스크에 저장되면 삭제된 위젯의 키가 계속 쌓인다.
- 원인: 영속 상태의 `ui`는 `pickPersistentUi`가 런타임 상태에서 필드를 destructure로 빼서 만든다. 빼지 않은 `ui` 필드는 모두 저장된다.
- 규칙: 런타임 전용 `ui` 필드를 추가하면 `pickPersistentUi`의 제외 목록에 넣고, `createUiState`와 테스트 fixture
  (`tests/renderer/base/state/fixtures/appState.ts`)에 기본값을 넣는다. 현재 제외 목록: `copy`, `dragDrop`, `editMode`, `palette`,
  `memSaver`, `modalScreens`, `worktable`, `widgetDynamicTitles`, `widgetUnread`, `systemThemeKind`, `appMenuLabels`, 위젯의 `exposedApi`.
- 근거: CHANGES #11, `src/renderer/base/state/app.ts` `pickPersistentUi`, `createPersistentAppState`

#### 영속 상태 병합의 깊이

- 출처: `[upstream]`
- 증상: (잠재) 기존 설치에서 새 필드가 `undefined`로 읽힌다.
- 원인: `mergeAppStateWithPersistentAppState`는 `ui.appConfig`, `ui.apps`, `ui.projectSwitcher`, `ui.shelf`만 한 단계 병합한다. 그래서
  `appConfig` 최상위의 새 필드는 기본값이 채워지지만 (#41, #42), 중첩 객체 안의 새 필드 (예: `appConfig.memSaver.x`)와 엔티티의 새 필드는 저장본이 통째로 덮는다.
- 규칙: 중첩 필드나 엔티티 필드를 추가하면 읽는 쪽에서 `undefined`를 허용하거나 `migrateAppState`에 단계를 추가하고 `currentAppStateVersion`을 올린다. 선례는 v2의
  `memSaver` 마이그레이션이다.
- 기본값을 바꿀 때도 같다: `createUiState()`의 기본값은 저장 데이터에 없는 필드도 채운다. 새 설치에만 적용하려면 버전을 올리고, 옛 데이터에서 빠진 필드를
  옛 기본값으로 채운다. 선례는 v3 (#114, 배치 기본값)이다. 그 필드가 언제 처음 저장됐는지 (어느 릴리스부터인지) 커밋과 태그로 확인한다.
- 근거: `src/renderer/base/state/app.ts` `mergeAppStateWithPersistentAppState`, `migrateAppState`, CHANGES #41, #42, #114

#### 영속 상태 검증 실패의 결과

- 출처: `[fork #49]`
- 증상: (잠재) 검증기가 정상 데이터를 거부하면 사용자 데이터가 기본값으로 바뀐다.
- 원인: `validatePersistentState`가 거짓이면 `loadState`가 `null`을 돌려주고 store는 기본값으로 시작한다. 이후 첫 변경에서 `saveState`가 기본값 기반 상태를
  디스크에 쓴다. JSON이 아닌 내용, 마이그레이션 예외도 같은 결과다.
- 완화: `loadState`는 기본값으로 돌아가기 전에 비어 있지 않은 원본 텍스트를 `<키>-corrupt-<밀리초 시각>` 파일 (예: 데이터 폴더의 `app-corrupt-...`)로 남긴다
  [fork #30 후속]. 복구는 이 파일을 원래 이름으로 바꿔 수동으로 한다. 백업 파일은 자동으로 지우지 않는다.
- 규칙: 검증기는 형태만 느슨하게 본다 (`isPersistentAppState`는 `entities`, `ui`가 plain object인지만 본다). 창 상태 형태를 바꾸면
  `isPersistentWindowState`(숫자 4개 + 불리언 3개)를 함께 고친다. 읽기 오류 (파일 잠금 등)는 `fileDataStorage.getText`가 던지므로 "파일 없음"과 구분된다.
  이때 store는 저장을 막는다 (`loadFailed`).
- 위젯과 공유 저장소의 JSON도 해석하지 못하면 `withJson`이 원문을 `<키>-corrupt`로 남긴다 [fork #124 후속]. 시각을 붙이지 않으므로 사본은 하나다.
- 규칙: 버전 사본 (`-newer-`, `-old-`)의 쓰기는 손상 데이터를 처리하는 try 안에 넣지 않는다. 넣으면 쓰기가 한 번 실패했을 때 멀쩡한 데이터가 손상된 것으로 처리되어 빈 상태가 원본을 덮는다.
- 근거: CHANGES #49, `src/common/data/stateStorage.ts` `createStateStorage`, `src/main/base/state/window.ts`
  `isPersistentWindowState`

#### 위젯 설정 정규화와 저장 회귀

- 출처: `[upstream, fork #47 #67 #79 #86]`
- 증상: 열 수를 줄이고 한 글자를 치자 숨은 열 데이터가 영구 삭제될 구조였다 (#79). 기본값을 올렸는데 기존 위젯은 그대로였다 (#86). "키가 없으면 옛 위젯"이라는 추론이 자동 저장 한 번으로 무효가
  됐다 (#86).
- 원인: `initAppStateWidgets`가 매 로드마다 저장된 설정을 `createSettingsState`에 통과시키고, 결과는 다음 저장 때 디스크로 돌아간다. 설정은 인스턴스마다 저장되므로 기본값
  변경은 새 위젯에만 닿는다.
- 규칙: `createSettingsState`와 데이터 정규화 함수는 멱등이어야 하고 데이터를 잘라내지 않는다 (늘리기만 한다). 옛 형태 판별은 명시적 버전 스탬프로 한다 (선례였던 Spreadsheet
  `SETTINGS_VERSION`은 위젯과 함께 제거됨). 옛 형태 정규화 선례: web-query `entries`(#47), webpage 탭 파이프 문법 (#67).
- 근거: `src/renderer/base/state/app.ts` `initAppStateWidgets`, `src/renderer/widgets/web-query/settings.tsx` `createSettingsState`

#### Web Query 내장 엔진의 오래된 descr

- 출처: `[upstream, fork #118]`
- 증상: 없음 (#118 설계 중 발견). 내장 엔진 항목의 `descr`를 placeholder로 쓰면 기존 위젯에 예전 Custom 설명이 나온다.
- 원인: 설정 화면에서 Custom Engine을 내장 엔진으로 바꾸면 `updEntryEngine`이 `engine`만 바꿔 `descr`가 남는다. 원본 Freeter의 단일 설정 형식도 내장 엔진에 `descr`를
  함께 저장했다. `normalizeEntry`가 로드 때 내장 엔진의 `descr`를 지워 보이지 않았을 뿐이다.
- 규칙: 내장 엔진 항목의 `descr`는 의미 없는 값으로 다룬다. 내장 엔진 전용 값은 새 필드에 둔다 (D88).
- 근거: `src/renderer/widgets/web-query/settings.tsx` `normalizeEntry`, `updEntryEngine`, `tests/renderer/widgets/web-query/settings.spec.ts` (legacy 테스트)

#### 디바운스 저장과 종료·언마운트

- 출처: `[fork #30 #40]`
- 증상: 변경 직후 앱을 닫거나 워크플로우를 바꾸면 마지막 변경이 사라졌다.
- 원인: 앱 상태는 첫 변경 5초 뒤에, Note는 800ms, To-Do는 500ms 디바운스로 저장한다. 위젯별 디바운스는 앱 상태 flush와 별개다. 확인된 손실 경로는 앱 종료다:
  `beforeunload` 때 대기 중인 저장이 실행되지 않으면, renderer가 닫히면서 타이머도 사라진다 (추정). 언마운트만으로는 대기 중인 저장이 사라지지 않았다 (지금은 없는 Spreadsheet로
  확인, 타이머가 언마운트 뒤에도 실행됨). 언마운트 flush 직후 위젯이 바로 다시 마운트되어도 새 내용을 읽는다. 파일 저장소가 같은 파일의 작업을 순서대로 실행하기
  때문이다 ("같은 파일의 읽기와 쓰기 순서").
- 원인 (2027-01-02): `flush()`는 쓰기를 시작만 한다. Electron은 `will-quit`이 끝나면 돌고 있던 파일 작업을 버린다. 그래서 새 내용이 다 쓰인 `.tmp`만 남고 이름을 바꾸는 단계가 빠졌다.
- 규칙: 디바운스 저장을 쓰는 위젯은 `beforeunload` 리스너와 언마운트 cleanup에서 `flush()`를 부른다. 그 안에서 바로 (`await` 없이) 보낸 저장만 main에 닿는다. main의 저장은 `createFileDataStorage`를 거치면 종료가 기다린다 (`stopBeforeQuit`, D35).
- 규칙: Windows가 종료·재시작·로그오프로 앱을 끝내면 `before-quit`·`will-quit`가 오지 않고, 창의 `session-end` 직후 프로세스가 끝난다.
  그래서 앱 창의 `session-end`에서 `app.quit()`를 불러 일반 종료 순서(창 닫기 → `beforeunload` flush → `will-quit` flush와 기다림)를 시작한다. Windows가 그 사이 프로세스를
  끝낼 수 있으므로 저장을 보장하지 못한다.
- 근거: CHANGES #30, #40 (Spreadsheet 후속 포함), `src/common/helpers/debounce.ts`, `src/renderer/widgets/note/widget.tsx`,
  `src/main/index.ts`, `src/main/infra/browserWindow/browserWindow.ts`

#### memSaver와 위젯 마운트 수명

- 출처: `[upstream, fork #8 #9 #40]`
- 증상: 워크플로우 전환으로 remount를 기대한 코드가 동작하지 않거나, 반대로 언마운트 때 미저장 변경이 사라진다.
- 원인: 현재 화면이 아닌 워크플로우의 언마운트 시점은 memSaver 설정 `workflowInactiveAfter`가 정한다. `-1` (기본값)은 같은 프로젝트 안에서 워크플로우를 바꿀 때 마운트를 유지하고,
  프로젝트를 바꿀 때 언마운트한다. `0`은 워크플로우나 프로젝트를 바꾸는 즉시, 양수 N은 전환 N분 뒤 언마운트한다. 마운트가 유지된 워크플로우는 `visibility: hidden`으로 숨긴다.
- 규칙: 위젯은 두 경우를 모두 처리한다. 마운트된 채로 바뀌는 데이터는 구독으로 받고, 스코프 변경은 `key`로 remount를 강제한다 (`<NoteInner key=...>`,
  `<ToDoInner key={scope}>`). 언마운트 경로에는 flush를 둔다.
- 근거: CHANGES #8, #9, `src/renderer/application/useCases/memSaver/subs/scheduleWorkflowDeactivation.ts`
  `scheduleWorkflowDeactivationSubCase`,
  `src/renderer/application/useCases/memSaver/subs/scheduleProjectWorkflowsDeactivation.ts`
  `scheduleProjectWorkflowsDeactivationSubCase`, `src/renderer/base/memSaver.ts`

#### 파일 저장 키의 변환

- 출처: `[upstream, fork #30 변경]`
- 증상: (#30 이전) 특수문자 키로 쓴 데이터가 다시 읽히지 않았다.
- 원인: `storageKeyToFilePath`는 `[A-Za-z0-9_\-()\s]` 밖의 문자를 `_`로 바꿔 파일명을 만든다. 단방향 변환이라 `a:b`와 `a/b`가 같은 파일 `a_b`가 된다.
  `getKeys`는 변환된 파일명을 돌려준다.
- 규칙: 저장 키는 허용 문자 안에서 만든다. 읽기, 쓰기, 삭제가 같은 변환을 거치는지 확인한다.
- 근거: CHANGES #30, `src/main/infra/dataStorage/fileDataStorage.ts` `storageKeyToFilePath`

#### 같은 파일의 읽기와 쓰기 순서

- 출처: `[fork #30 후속]`
- 증상: (2026-10-05 이전) 위젯을 worktable과 셸프 사이로 옮기면, 재마운트가 빈 내용을 읽을 수 있었다. 빈 내용을 본 상태에서 편집하면 전체 내용이 덮어써진다.
- 원인: 그때 `setText`의 `writeFile`은 파일을 먼저 비운 뒤 썼다. 언마운트 flush의 쓰기 직후 재마운트가 같은 파일을 읽으면, 쓰기 중간의 빈 파일을 읽을 수 있었다. 이 PC에서
  같은 방식으로 실험하니 2,000회 중 2회 발생했다. 셸프 위젯은 항상 마운트되어 있어서 (`visibility: hidden`) 위젯을 옮기면 언마운트 직후 바로 다시 마운트된다. 지금은
  `setText`가 임시 파일에 쓴 뒤 `rename`하므로 빈 파일은 보이지 않는다. 하지만 대기열이 없으면 읽기가 쓰기보다 먼저 끝나 이전 내용을 읽을 수 있으므로 대기열은 여전히 필요하다.
  대기열은 두 쓰기가 같은 `.tmp` 파일을 동시에 쓰는 것도 막는다.
- 규칙: `createFileDataStorage`의 `getText`, `setText`, `deleteItem`은 파일 경로별 대기열 (`inOrder`, `src/main/infra/utils/atomicFile.ts` `createInOrder`)을 거친다. 같은 파일을 읽고 쓰는 새 경로도 이 대기열을 거치게 한다. 렌더러의 flush 쓰기와 재마운트 읽기는 같은 깊이의 호출 경로로 IPC를 보내고, main의
  `createDataStorageControllers`도 읽기와 쓰기의 깊이가 같아서 쓰기가 대기열에 먼저 들어간다 (코드 경로 기준, 앱 실행으로는 확인하지 않음).
  `clear`, `getKeys`, `copyFileDataStorage`는 폴더 장벽을 사용한다. 복사는 원본·대상을 동시에 예약하고, 같은 폴더를 연 여러 인스턴스도 정규화한 절대 경로로 큐를 공유한다 [fork #97]. 삭제 일부가 실패하더라도 다른 삭제가 모두 끝난 뒤 장벽을 풀어야 이후 쓰기를 지우지 않는다.
  `.tmp`는 미완료 데이터이므로 목록과 복사에서 제외한다. `rename` 실패 때 원본 직접 쓰기로 대체하면 원자적 저장이 무너진다. 일시적인 Windows 잠금만 제한적으로 재시도하고, 실패는 호출자에게 전달한다. Analytics도 같은 저장소 대기열을 거친다.
- 근거: CHANGES #30 후속, `src/main/infra/dataStorage/fileDataStorage.ts` `createFileDataStorage`, `tests/main/infra/dataStorage/fileDataStorageOrder.spec.ts`

#### 변경 검사 래퍼의 적용 범위

- 출처: `[upstream, fork #30 후속 변경]`
- 증상: (2026-10-05 이전) 내용이 같은 앱 상태도 저장 때마다 다시 기록됐다. 타이머가 1초마다 헤더 제목을 바꾸는 동안에는 저장 타이머가 계속 재설정되어 앱 상태가 저장되지
  않았다.
- 원인: `setTextOnlyIfChanged(withJson(storage))` 순서에서 `withJson`의 `setJson`은 안쪽 `setText`를 직접 부른다. 그래서 변경 검사는 바깥 `setText`
  호출에만 걸린다. `stateStorage`는 그때 `setJson`으로 저장했다. `store.set`은 저장 대상이 아닌 필드 (예: `widgetDynamicTitles`)만 바뀌어도 `saveState`를 부른다.
- 현재: `stateStorage`는 JSON을 직접 만들어 바깥 `setText`로 저장하므로 변경 검사가 걸린다. 쓰기는 첫 변경의 5초 뒤에 한 번 하고, 그때 최신 상태를 직렬화해 마지막으로
  쓴 JSON과 같으면 쓰지 않는다. 그 사이의 변경은 예약을 미루지 않는다.
  위젯 저장은 `withJson(withWriteRetry(setTextOnlyIfChanged(raw)))` 순서여서 `setJson`도 변경 검사와 재시도를 거친다 [fork #97].
- 규칙: store 쓰기 횟수 자체를 줄이려면 동일값 가드를 둔다 (`setWidgetDynamicTitle`, `setWorkflowBarWidth`, `setShelfItemSize` 선례). store 쓰기는 저장과 별개로
  구독자 selector를 다시 실행한다.
- 근거: `src/common/infra/dataStorage/setTextOnlyIfChanged.ts`, `src/common/infra/dataStorage/withJson.ts`,
  `src/common/data/stateStorage.ts` `createStateStorage`, `src/common/data/store.ts`, `src/renderer/init.ts` `prepareDataStorageForRenderer`
- 수정 [fork #97]: main 쓰기 오류는 IPC까지 reject하고 캐시는 성공 뒤에만 갱신한다. 실패한 동일 값은 재시도 가능하다. 오래된 읽기·쓰기 결과가 삭제나 새 쓰기 뒤 캐시를 되살리지 않도록 세대를 확인한다.
- 읽기 실패를 빈 데이터로 바꾸면 다음 자동 저장이 원본을 덮는다. stateStorage는 읽기·백업 실패 후 저장을 차단하고, 위젯은 읽기 성공 전 기본값을 저장하지 않는다.

#### 저장된 설정과 기본값 변경

- 출처: `[fork #20 #45]`
- 증상: 기본 단축키나 기본 위치를 바꿔도 기존 사용자에게는 반영되지 않는다.
- 원인: 저장된 `appConfig` 값이 기본값을 덮는다.
- 규칙: 기존 사용자까지 바꾸려면 마이그레이션이 필요하다. #45는 `top`을 저장한 배포판이 없다는 사실을 확인한 뒤에만 기본값을 바꿨다.
- 근거: CHANGES #20, #45, `src/renderer/base/state/ui.ts` `createUiState`

#### await 뒤의 낡은 state

- 출처: `[upstream]`
- 증상: (2026-12-23 이전) 확인 대화상자가 떠 있는 동안이나 위젯 데이터를 복사하는 동안 다른 경로가 바꾼 상태가, 작업이 끝나면 되돌아갔다. 예: 삭제 확인 창이 떠 있는
  동안 끝난 Timer의 헤더가 `00:02`로 굳었고, 프로젝트를 복제하는 동안 바꾼 현재 워크플로우가 원래대로 돌아갔다.
- 원인: 비동기 use case가 `await` 전에 `appStore.get()`으로 읽은 `state`로 `await` 뒤에 새 상태를 계산해 `set`했다.
- 규칙: `await` 뒤에 상태를 쓰는 use case는 `appStore.get()`을 다시 호출해 최신 상태 위에서 계산한다. 지금은 모든 use case가 이 규칙을 따른다. 여러 번 `await`하며 결과를
  모으는 경우의 선례는 `saveChangesInProjectManager.ts`의 `applySavedDraft`다.
- 근거: `src/renderer/application/useCases/widget/deleteWidget.ts`, `src/renderer/application/useCases/workflowSwitcher/deleteWorkflow.ts`,
  `src/renderer/application/useCases/projectManager/saveChangesInProjectManager.ts`,
  `src/renderer/application/useCases/workflow/pasteWidgetToWorkflow.ts`,
  `src/renderer/application/useCases/sharedDataKey/deleteSharedDataKey.ts`

#### 설정 모달 초안과 entity

- 출처: `[fork #8]`
- 증상: (2026-10-05 이전) Note 설정에서 공유 키를 삭제하고 OK를 누르면 삭제한 키 id가 다시 저장됐다. 위젯은 비워진 고아 폴더를 읽고 썼다.
- 원인: 설정 모달은 위젯의 초안 (`ui.modalScreens.data.widgetSettings.widgetInEnv.widget.settings`)을 따로 들고, OK 때 초안을 entity에 덮어쓴다.
  모달 안에서 부르는 use case가 entity만 고치면 OK가 그 변경을 되돌린다.
- 규칙: 설정 모달 안에서 entity를 고치는 use case는 열린 초안도 같이 고친다.
- 규칙: entity의 사본은 초안 말고도 붙여넣기용 복사본 (`ui.copy`)에 있다. 공유 키 삭제는 그 사본에서도 키를 지운다. 2026-12-21 이전에는 지운 키를 든 Note를 붙여넣으면
  그 Note의 입력이 저장되지 않고 버려졌다.
- 근거: `src/renderer/application/useCases/sharedDataKey/deleteSharedDataKey.ts`,
  `src/renderer/application/useCases/widgetSettings/saveWidgetSettings.ts`

#### 모듈 스코프 debounce

- 출처: `[fork]`
- 증상: (2026-10-05 이전) Webpage 설정에서 custom action JS를 입력하고 3초 안에 다른 설정을 바꾸면, 늦게 실행된 저장이 그 변경을 되돌렸다.
- 원인: `debounceUpdate3s`는 모듈 하나에 하나다. 대기 중인 호출은 설정 전체의 낡은 스냅샷을 들고 있다. 또 다른 위젯의 설정 모달에도 그대로 실행된다.
- 규칙: 즉시 저장 경로는 대기 중인 호출을 `cancel()`한다. 설정 편집기가 언마운트될 때도 `cancel()`한다.
- 근거: `src/renderer/widgets/webpage/settings.tsx` `debounceUpdate3s`

#### 숫자 select의 `|| fallback`

- 출처: `[fork #94]`
- 증상: (2026-10-07 이전) Timer와 Pomodoro 설정에서 End Sound Volume을 0%로 고르면 80% (Timer) 또는 70% (Pomodoro)가 저장됐다.
- 원인: `onChange`가 `Number(e.target.value) || 80`을 썼다. `0`은 falsy라서 유효한 선택인 0이 fallback으로 바뀐다.
- 규칙: 0이 들어 있는 숫자 목록은 `Number.isNaN`으로 검사한다. `|| fallback`은 목록에 0이 없거나 fallback이 0일 때만 쓴다.
- 근거: `src/renderer/widgets/timer/endSoundSettings.tsx` `EndSoundSettings`

#### 텔레메트리 하루 파일

- 출처: `[fork #63]`
- 증상: (잠재, 2026-10-05 이전) 하루 파일을 읽다가 실패하거나 내용이 깨져 있으면, 그날 기록 전체를 새 묶음만으로 덮어썼다.
- 원인: 그때 `getText`는 모든 읽기 오류를 "파일 없음"과 같은 `undefined`로 돌려줬다 (지금은 던진다 [fork #97]). `getJson`은 파싱 실패도 `undefined`로 돌려준다. 버퍼는 그 위에서
  read-modify-write를 한다.
- 규칙: `telemetryBuffer`는 원문을 읽는다. 공용 `getText` 계약은 바꾸지 않는다.
  - 키가 있는데 읽기가 `undefined`면 그날은 쓰지 않는다. 그날 이벤트만 `TelemetryAppendError.failed`로 돌려주고, collector가 그것만 다시 대기열에 넣는다.
    날짜 단위로 처리해서, 한 날의 실패가 다른 날을 막거나 다른 날을 두 번 쓰게 하지 않는다.
  - 원문이 JSON 배열이 아니면 `corrupt-events-<날짜>-<시각>` 키로 원문을 옮기고 그날을 새로 시작한다. Analytics는 `events-` 접두사만 읽는다. 계속 거부하면
    그날이 영원히 막히고 대기열만 커진다.
  - 오늘 배열은 메모리에 캐시하되, 키가 아직 있을 때만 쓴다 (`getKeys`). Analytics 페이지의 Clear는 main에서 파일을 지우므로, 확인하지 않으면 캐시가 지운
    기록을 되살린다.
  - 각 flush가 하루 파일 전체를 다시 쓰는 비용은 남았다 (main 쪽 append가 다음 단계).
- 근거: `src/renderer/infra/telemetry/telemetryBuffer.ts` `readDay`, `src/main/infra/dataStorage/fileDataStorage.ts` `getText`

#### 삭제 후 남는 위젯 데이터

- 출처: `[upstream]`
- 증상: 위젯, 워크플로우, 프로젝트를 지워도 `freeter-data/widgets/<widgetId>/` 폴더가 디스크에 남는다.
- 원인: `createDeleteWidgetUseCase`, `deleteWorkflowsSubCase`, `createSaveChangesInProjectManagerUseCase`는 엔티티와 배치만 지운다.
  위젯을 지울 때 데이터 저장소를 비우는 호출이 없다. 이유는 기록되지 않았다. 비우는 것은 복제가 실패하거나 취소됐을 때 방금 만든 복사본뿐이다 (`clearWidgetCopies`) [fork #124].
- 규칙: 삭제와 함께 데이터를 지우는 기능을 넣으려면 복사 목록 (`ui.copy.widgets`)을 함께 처리한다. 붙여넣기는 `cloneWidgetSubCase`가 원본 위젯 id의 폴더를
  `copyObjectData`로 복사하므로, 원본 폴더가 없으면 붙여넣은 위젯이 빈 데이터로 시작한다 (추정: 코드 경로에서 도출).
- 근거: `src/renderer/application/useCases/widget/deleteWidget.ts`,
  `src/renderer/application/useCases/workflow/subs/deleteWorkflows.ts`,
  `src/renderer/application/useCases/projectManager/saveChangesInProjectManager.ts`,
  `src/renderer/application/useCases/widget/subs/cloneWidget.ts`

### IPC와 보안

#### 게스트 URL의 스킴 검사

- 출처: `[fork #88]`
- 증상: (#88 이전) Webpage 위젯의 게스트 페이지가 넘긴 `file:`, `javascript:`, OS 커스텀 프로토콜 URL이 `shell.openExternal`까지 가는 코드 경로가 있었다. 위젯이 `allowpopups`를 켜므로
  `target="_blank"` 링크를 한 번 클릭하면 발생할 수 있었다 (코드 경로 기준, 실행으로 확인하지 않음).
- 원인: `sanitizeUrl`은 `new URL()`로 파싱되는지만 보고, 실패하면 `https://`를 붙여 다시 본다. 스킴은 거르지 않는다. CHANGES #13, #25는 이 함수가 비정상 프로토콜을
  막는다고 적었지만 코드와 다르다.
- 규칙: 게스트 페이지에서 온 URL (현재 주소, 링크 주소, 새 창 요청)을 OS로 넘기는 코드는 `isAllowedExternalUrl`을 통과한 URL만 넘긴다. 현재 적용 위치는
  `setWindowOpenHandler`의 새 탭 분기, `Ctrl+T` 분기, `openCurrentInBrowser`, `openLinkInBrowser`, 그리고 세션 권한 처리기 ("세션 권한 요청 처리기")다. 이 검사를
  `sanitizeUrl`이나 `openExternalUrlUseCase`로 옮기지 않는다. 그 둘은 사용자가 등록한 앱 딥링크 (Link Opener 등)도 처리한다.
- 근거: CHANGES #88, `src/common/helpers/isAllowedExternalUrl.ts`, `src/common/helpers/sanitizeUrl.ts`,
  `src/main/infra/browserWindow/browserWindow.ts`, `src/renderer/widgets/webpage/actions.ts`

#### 세션 권한 요청 처리기

- 출처: `[fork #88]`
- 증상: (#88 이전) 게스트 페이지가 같은 프레임 이동 (target 없는 `<a href="slack://...">`, `location.href` 변경)으로 앱 프로토콜을 열면, 위의 4곳을 거치지 않고 OS
  앱이 실행될 수 있었다.
- 원인: 이 이동은 세션 권한 요청 `openExternal`로 처리되고, 요청의 `externalURL`에 대상 주소가 들어 있다. 앱에는 처리기가 없었고, Electron은 처리기가 없으면 모든
  권한 요청을 자동 승인한다 (Electron 보안 문서 5번). Electron 42.3.3 숨김 창 실험 (2026-10-05)으로 일반 창과 `<webview>` 모두에서 요청이 생기는 것을 확인했다.
- 규칙: 처리기는 `registerPermissionHandler`가 기본 세션과 `session-created`로 이후의 모든 세션 (webview 파티션 포함)에 건다. 처리기는 세션마다 하나라서 다른 곳에서
  `setPermissionRequestHandler`를 다시 호출하면 이 처리기를 덮어쓴다. 권한 정책은 `permissionPolicy.ts`의 표에 모은다 [fork #128].
- 근거: CHANGES #88 #128, `src/main/infra/permissions/permissionHandler.ts` `registerPermissionHandler`, `src/main/infra/permissions/permissionPolicy.ts`,
  `src/main/index.ts`, `src/main/infra/downloads/downloadManager.ts` (같은 세션 등록 방식)

#### 권한 확인 처리기에는 "아직 묻지 않음"이 없다

- 출처: `[fork #128]`
- 증상: (개발 중 확인) 확인 처리기 (`setPermissionCheckHandler`)가 `false`를 주면 `navigator.permissions.query`가 `denied`를 돌려준다. 페이지는 차단된 줄 알고 요청하지 않을 수 있다.
- 원인: 처리기는 참과 거짓만 답한다. `prompt`가 없다. 앱에 처리기가 없으면 Electron은 거의 모두 참으로 답한다. 예외는 `deprecated-sync-clipboard-read`로, 처리기를 달 때 거짓을 직접 줘야 한다.
- 규칙: 정하지 않은 권한은 참으로 답한다. Electron 45.8.2에서 카메라, 마이크, 위치, 클립보드 읽기는 확인이 참이어도 요청 처리기를 거치는 것을 확인했다 (2026-12-30). 새 권한을 "묻기"로 옮길 때는 이것부터 다시 확인한다.
  `local-fonts`, `hid`, `usb`, `serial`은 요청 없이 확인만 온다. `enumerateDevices`의 확인에는 `securityOrigin`이 있고 `permissions.query`의 확인에는 없다. 이 차이로 장치 이름만 숨긴다 (참이면 묻기도 전에 이름이 보인다).
- 근거: `src/main/infra/permissions/permissionHandler.ts` `registerPermissionHandler`

#### preload의 removeListener

- 출처: `[upstream]`, 2026-11-09 수정 (`[fork #100]`)
- 증상: (해결) IPC 리스너를 해제해도 해제되지 않았다.
- 원인: `on`은 `wrappedListener`를 WeakMap에 기록했지만 실제 등록은 별도의 새 화살표 함수로 했다. `removeListener`는 등록되지 않은 `wrappedListener`를 지웠다.
- 규칙: `on`은 WeakMap에 기록한 래퍼를 그대로 등록한다 (`tests/renderer/preload/index.spec.ts`). preload를 바꾸면 `yarn dev`를 다시 시작한다 (preload는 시작할 때 한 번 빌드된다).
- 근거: `src/renderer/preload/index.ts` `wrapperByListener`

#### IPC 발신자 검증

- 출처: `[upstream]`
- 증상: (잠재) 새 채널 호출이 main에서 거부된다.
- 원인: `createIpcMainEventValidator`는 채널 접두사 `freeter:`, 발신 프레임 scheme `freeter-file:`과 host `freeter-app`, 메인 프레임 여부를 검사한다.
  webview 게스트와 서브프레임은 IPC를 부를 수 없다. scheme 검사는 2026-10-05에 추가했다. `freeter-app`은 점 없는 이름이라, LAN에서 이 이름에 응답하는 누군가가
  `http://freeter-app/`을 제공할 수 있기 때문이다.
- 규칙: scheme과 host를 따로 비교한다. `URL.origin`은 쓰지 않는다. Node는 비표준 scheme의 origin을 `"null"`로 돌려준다.
- 규칙: 새 채널 이름은 `src/common/ipc/channels.ts`에서 `makeIpcChannelName`으로 만든다. 게스트 페이지의 신호가 필요하면 main의 webContents 이벤트나
  `console-message` 경로를 쓴다.
- 근거: `src/main/infra/ipcMain/ipcMainEventValidator.ts`, `src/common/ipc/ipc.ts` `channelPrefix`, `makeIpcChannelName`

#### main에서 renderer로 보내는 알림

- 출처: `[fork]`
- 증상: (잠재, 2026-10-05 이전) OS 활동 이벤트 (다른 앱의 창 제목)와 공유 데이터 변경 알림을 `BrowserWindow.getAllWindows()`로 보냈다. 이 목록에는 게스트
  팝업과 HTTP 인증 창도 있다.
- 원인: 지금은 그 창들에 preload가 없어서 안전했다. 나중에 preload가 붙으면 웹 페이지가 다른 앱의 창 제목을 받는다.
- 규칙: main → renderer 알림은 앱 창에만 보낸다 (`index.ts` `sendToAppWindow`).
- 근거: `src/main/index.ts` `sendToAppWindow`, `src/main/controllers/dataStorage.ts`

#### 앱 링크가 막히는 두 경로

- 출처: `[fork #88 #109]`
- 증상: 새 창 처리 (`setWindowOpenHandler`)에만 알림을 붙였더니, Zoom 참가 페이지처럼 `location.href = 'zoommtg:…'`로 여는 링크는 여전히 조용히 막혔다 (리뷰에서 발견).
- 원인: 페이지가 자기 frame이나 iframe을 앱 링크로 옮기면 새 창 처리를 거치지 않고 세션의 `openExternal` 권한 요청이 된다.
- 규칙: 게스트 페이지의 앱 링크 처리는 두 곳 (`decideWindowOpen`, `registerPermissionHandler`)을 함께 본다. 알림은 둘 다 `reportBlockedRequest`로 보낸다.
- 근거: `src/main/infra/browserWindow/browserWindow.ts`, `src/main/infra/permissions/permissionHandler.ts`, CHANGES #109

#### 위젯 안 오른쪽 클릭과 위젯 틀 메뉴

- 출처: `[fork #105]`
- 증상: File Explorer 검색 결과의 자체 메뉴와 함께, 편집 모드의 위젯 메뉴 (위젯 삭제·복사)가 같이 떴다.
- 원인: 위젯 틀 (`widgetViewModel.ts`의 `onContextMenuHandler`)이 위젯 안에서 올라오는 `contextmenu`로 자기 메뉴를 띄운다. `preventDefault`만으로는 막히지 않는다.
- 규칙: 위젯이 자체 메뉴를 띄우는 오른쪽 클릭은 `stopPropagation`도 한다.
- 근거: CHANGES #105 (File Explorer 결과 줄 `onContextMenu`, 위젯은 #120에서 제거됨)

#### 실행 중 데이터 폴더 복사

- 출처: `[fork #108]`
- 증상: (리뷰에서 발견) 백업 중 위젯이 저장하면 `fs.cp`가 사라진 `.tmp` 파일에서 ENOENT로 실패하거나, `.tmp` 파일이 백업에 들어간다.
- 원인: 파일 저장은 `<key>.tmp`에 쓰고 이름을 바꾼다 (`writeFileAtomic`). `cp`는 목록을 먼저 읽고 나중에 복사한다.
- 규칙: 실행 중인 데이터 폴더를 복사할 때는 `.tmp`를 건너뛰고 사라진 항목을 허용한다 (`appDataBackup.ts` `copyLive`, `fileDataStorage.ts` `copyFileDataStorage`의 filter). 데이터 폴더를 바꾸는 일 (복원)은 앱이 데이터를 읽기 전에 한다.
- 근거: `src/main/infra/appDataBackup/appDataBackup.ts`, CHANGES #108

#### renderer CSP와 로컬 이미지

- 출처: `[upstream, fork #21 #42 변경]`
- 증상: data URI 아이콘이 CSP 위반으로 막혔다 (#21). 로컬 배경 이미지를 `file://`로 띄울 수 없었다 (#42).
- 원인: CSP의 `*`는 `data:` 스킴을 포함하지 않는다. renderer는 커스텀 프로토콜 (`freeter-file://freeter-app`) 오리진이고, 이 프로토콜은 앱 번들 파일만 서빙한다.
- 규칙: 로컬 이미지는 main이 읽어 data URL로 넘긴다 (`fsProvider.getImageDataUrl`, 20MB 상한). CSP는 `src/renderer/index.ejs`에 있고 현재
  `img-src * data:`다.
- 근거: CHANGES #21, #42, `src/renderer/index.ejs`, `src/main/infra/protocolHandler/registerAppFileProtocol.ts`

#### 외부 fetch의 상한

- 출처: `[fork #21]`
- 증상: (회피) 악성·거대 응답, HTML 에러 페이지가 아이콘으로 캐시될 수 있다.
- 원인: favicon은 임의 origin에서 받는다. HTML 에러 페이지가 `<script>`로 시작하면 초기 매직 바이트 검사가 SVG로 오판했다.
- 규칙: `iconProvider`를 고칠 때 `http:`/`https:` 화이트리스트, 256KB 상한, 4초 타임아웃, 매직 바이트 MIME 판정, "첫 512바이트 안의 `<svg>`"
  SVG 판정을 유지한다. 서드파티 favicon 서비스는 쓰지 않는다 (프라이버시).
- 규칙: 상한은 본문을 읽는 동안 검사한다 (`readBodyCapped`). chunked 응답에는 `content-length`가 없다. 2026-10-05 이전에는 `arrayBuffer()`로 본문을 모두
  받은 뒤에 검사해서, 타임아웃 4초 동안 받은 만큼 main 메모리에 쌓였다. 로컬 파일도 같다. `getImageDataUrl`은 읽기 전에 `stat`으로 크기를 검사한다.
- 규칙: HTTP 오류 또는 `content-length` 초과로 본문을 읽기 전에 반환할 때도 `res.body.cancel()`로 응답을 닫고, `finally`에서 늘 `controller.abort()`를 부른다. `net.fetch`에서는
  본문 취소만으로 요청이 끊기지 않아 (Electron 45.8.1에서 확인) 불필요한 다운로드와 연결이 앱을 끌 때까지 남는다. `getFavicon`의 오류·대용량 응답에서 취소 후 HTML fallback으로 넘어가는지 테스트한다.
- 규칙: HTML 단계는 상한에 닿으면 버리지 않고 앞부분만 쓴다 (`readBodyCapped(..., true)`, 파비콘 `<link>`는 `<head>` 앞쪽에 있다). 2026-12-21 이전에는 64KB를 넘는 첫 페이지(github.com, naver.com 등)에서
  HTML 단계가 늘 실패했다. 요청은 `net.fetch`로 한다. Node `fetch`는 시스템 프록시와 OS 인증서 저장소를 쓰지 않는다.
- 규칙: `net.fetch` 요청에는 `cache: 'no-store'`를 넣는다. `net.fetch`는 디스크에 남는 HTTP 캐시를 거치므로, 캐시된 404가 다시 시도를 헛되게 한다.
- 근거: CHANGES #21, `src/main/infra/iconProvider/iconProvider.ts` `readBodyCapped`, `src/main/infra/fsProvider/fsProvider.ts` `getImageDataUrl`

#### 동시 다운로드의 파일 이름 충돌

- 출처: `[fork #41]`
- 증상: 같은 이름의 다운로드가 파일 생성 전에 겹치면 `existsSync`가 둘 다 false를 반환하여 같은 저장 경로를 받았다.
- 규칙: `createDownloadManager`는 모든 세션에서 진행 중인 저장 경로를 함께 예약한다. `resolveUniqueSavePath`는 디스크 파일과 예약 경로를 모두 확인한다.
  Windows 예약 키는 절대 경로로 정규화하고 대소문자를 통일한다. `done`의 완료·취소·실패와 `setSavePath` 예외에서 예약을 해제한다.
- 근거: `src/main/infra/downloads/downloadManager.ts`, `tests/main/infra/downloads/downloadManager.spec.ts`

#### Analytics 루프백 서버

- 출처: `[fork #87]`
- 증상: (회피) 방문 URL과 창 제목이 담긴 데이터가 다른 사이트나 로컬 프로세스에 노출될 수 있다.
- 원인: 브라우저 리포트가 `127.0.0.1` HTTP 서버에서 텔레메트리 원본을 읽는다.
- 규칙: 라우트를 추가해도 불변식을 유지한다. Host 헤더 정확히 일치 (아니면 403), 실행마다 바뀌는 토큰 경로 접두사 (아니면 404), CORS 미허용, 페이지 CSP,
  `Referrer-Policy: no-referrer` (토큰이 URL 경로에 있어, 눌러서 넘어간 페이지로 샌다), 자산 이름 정규식 (`reAssetName`), `api/clear`는 POST만.
- 근거: CHANGES #87, `src/main/infra/analyticsServer/analyticsServer.ts` `handleAnalyticsRequest`

#### 데이터 URL 창에 넣는 외부 문자열

- 출처: `[fork #71]`
- 증상: (회피) 서버가 보낸 host나 realm에 HTML이 들어 있으면 로그인 창에 삽입된다.
- 원인: HTTP 인증 프롬프트는 preload 없이 data URL HTML로 만든다.
- 규칙: 외부 문자열은 `escapeHtml`을 거친다. 결과 회수는 `console-message` 마커 방식이다.
- 근거: CHANGES #71, `src/main/infra/httpAuth/httpAuth.ts` `escapeHtml`, `createLoginHandler`

#### 오류 로그의 중복과 소음

- 출처: `[fork #119]`
- 증상: (회피) 같은 오류가 오류 로그에 두 번 들어가거나, 의미 없는 항목이 1분 20건 제한을 채운다.
- 원인: React 19는 root에서 잡히지 않은 렌더 오류를 `window.reportError`로 알리고, 이것이 `window`의 `error` 이벤트를 일으킨다. 여기에 `onUncaughtError`까지 두면 같은 오류를 두 번 받는다.
  실패한 `invoke`는 main의 `registerControllers`가 이미 기록하는데, 호출한 쪽이 `.catch`를 안 하면 renderer의 `unhandledrejection`으로 다시 온다. Chromium은 창이나 터미널 크기를 바꿀 때
  Error 없이 "ResizeObserver loop ..." `error` 이벤트를 낸다.
- 규칙: renderer root에는 `onCaughtError`만 둔다 (설정하면 React 기본 console 출력을 대체하므로 직접 `console.error`를 부른다). `logGlobalErrors`는 Error 없는 ResizeObserver 알림 (해가 없다)과
  "Error invoking remote method"로 시작하는 reject를 건너뛴다. 단, main의 발신자 검증 실패나 등록되지 않은 채널로 생긴 reject도 같은 문구라 renderer 쪽에서는 기록되지 않는다 (검증 실패는 main
  console에만 남는다). 건수 제한은 main과 renderer에 따로 둔다.
- 근거: `src/renderer/index.tsx`, `src/renderer/infra/errorLog/errorLog.ts`, `src/main/infra/errorLog/errorLog.ts`

### webview와 Webpage 위젯

#### webview 포커스 중의 키 입력

- 출처: `[fork #6 #24 #25 #27 #29]`
- 증상: webview에 포커스가 있으면 메뉴 accelerator가 닿지 않을 때가 있다.
- 원인: 게스트 페이지가 키를 먼저 받는다. 페이지가 `preventDefault`한 키는 메뉴에 오지 않고, 쓰지 않은 키는 메뉴 accelerator까지 온다 (2026-12-24, Electron 45.8.1, Windows에서
  확인). 호스트 창의 DOM `keydown`은 어느 쪽이든 오지 않는다.
- 규칙: 위젯 단축키는 `did-attach-webview`로 받은 게스트 webContents의 `before-input-event`에서 처리한다. 판정은 `guestKeyPolicy.ts`
  `decideGuestKey`에 있고, 키를 바꾸면 `guestKeyPolicy.spec.ts`의 표도 고친다. 분기 순서를 지킨다: `Ctrl+Tab` → Alt 단독
  (`←`, `→`, `Home`) → `F5` → `primaryMod` 가드 → `Ctrl+T`, `Ctrl+R`, `Ctrl+F`, 줌. modifier 없는 키는 `primaryMod` 가드 앞에 둔다. 글자 키는
  `input.code`(`KeyT`, `KeyR`, `KeyF`)로 비교한다. 확대는 `input.key === '+'`만 받는다 (Windows 일부 레이아웃에서 `=`가 오지 않음). `Tab` 분기는
  `!input.meta`로 macOS `Cmd+Tab`을 건드리지 않는다.
- 근거: CHANGES #6, #24, #25, #27, #29, `src/main/infra/browserWindow/guestKeyPolicy.ts`, `src/main/infra/browserWindow/browserWindow.ts`

#### Webpage의 AI: 문지기가 보지 못하는 길

- 출처: `[fork #129]`
- 증상: AI가 목록에서 값을 고르자 페이지가 저장 요청을 보냈는데 묻지 않았다.
- 원인: 문지기가 `Input.*`만 보고 있었다. ego SDK는 `<select>`와 날짜·색·범위 칸을 `Runtime.callFunctionOn`으로 바꾸고 `change`를 직접 일으킨다. 진행 중인 동작이 없으면 나가는 것은 페이지가 스스로 보내는 것으로 보고 보낸다.
- 규칙: SDK가 페이지에 무언가를 하는 새 길이 생기면 `gate.ts` `around`에 먼저 넣는다. `egoSource.spec.ts`가 `dispatchEvent`를 부르는 SDK 파일과 함수 이름을 확인한다.
- 근거: CHANGES #129, `src/main/infra/webpageAi/gate.ts`

#### Webpage의 AI: 새로고침 뒤에 답하지 않는 SharedWorker

- 출처: `[fork #129]`
- 증상: AI가 누른 직후 페이지를 새로 읽으면 그 페이지의 SharedWorker가 답하지 않았다. AI가 떨어진 뒤에도 돌아오지 않았다 (2027-01-02, 실제 앱 시험).
- 원인: SharedWorker는 새로고침으로 끝났다가 다시 시작한다. 디버거가 붙어 있으면 Chromium은 같은 세션을 이어 쓰면서 worker를 시작하기 전에 세워 둔다. 이때 `Target.attachedToTarget`은 오지 않고, 죽지 않았는데도 `Inspector.targetReloadedAfterCrash`만 온다. 디버거를 떼어도 풀리지 않는다 (Electron 45에서 작은 프로그램으로 확인).
- 규칙: worker를 놓아주는 일은 이 소식에서도 한다. 다시 시작한 worker에는 훅이 없으므로 먼저 넣고 (`onRestarted`) 풀어 준다. 떼기 전에도 모두 풀어 준다.
- 근거: `src/main/infra/webpageAi/gate.ts` `onRestarted`, `tests/main/infra/webpageAi/gate.spec.ts`

#### Webpage의 AI: 일이 끝나자마자 떨어지는 문지기

- 출처: `[fork #129]`
- 증상: AI가 연 페이지가 0.3초 뒤 스스로 삭제 주소로 넘어갔다. 일하는 중이면 물었지만, AI의 일이 먼저 끝나면 묻지 않고 서버에 닿았다 (2027-01-02, 실제 앱 시험).
- 원인: 문서가 열리면 (`openDocument`) 그 전의 이동과 동작을 지우고 `opened`에만 남긴다. 요청을 판정할 때는 `opened`를 보았지만, 문지기가 남을지 정하는 `mayStillSend`는 보지 않았다.
- 규칙: 요청이 AI의 것인지 판정하는 데 쓰는 기록을 더하면 `mayStillSend`에도 더한다. 일하는 중에만 시험하면 드러나지 않으므로 일이 끝난 뒤도 함께 시험한다.
- 근거: `src/main/infra/webpageAi/gate.ts` `mayStillSend`, D101

#### 읽기 말로 시작하지만 일을 하는 이름

- 출처: `[fork #129]`
- 증상: AI가 이름 없는 버튼을 누르자 `POST /board/selectDelete.do`가 묻지 않고 나갈 수 있었다 (2027-01-01에 규칙을 직접 불러 확인).
- 원인: 이름의 첫 말이 읽기 말 (`select`, `list`, `view`, `sync`)이면 뒤를 보지 않고 읽기로 보았다. 국내 사이트에서는 첫 말이 "선택한 것을", "목록에서"라는 뜻일 때가 있다. GET 주소를 보는 쪽은 `selectDelete`와 `do=delete`를 알고 있었지만 규칙이 따로 있어서 POST에는 닿지 않았다.
- 규칙: 읽기 말의 판단은 `startReads`에만 더한다. 낱말을 더하거나 뺄 때는 `outgoingRules.spec.ts`의 세 목록 (쓰기, 모름, 계속 읽기)에 이름을 함께 넣는다. 읽기여야 하는 목록이 없으면 쓸데없이 묻는 것을 놓친다.
- 근거: `src/main/application/webpageAi/outgoingRules.ts` `startReads`, D101

#### `opacity: 0`인 webview는 그려지지 않는다

- 출처: `[fork #129]`
- 증상: 숨은 탭에서 AI가 일할 때 스크롤이 필요한 클릭이 느리거나 3초 제한에 걸려 실패했다.
- 원인: `opacity`가 0이면 Chromium이 그 화면을 그리지 않는 것으로 보고, 휠처럼 화면을 기다리는 입력을 드물게 처리한다 (잰 값: 1초에 한두 번, 10번 중 2번). `requestAnimationFrame`의 빈도로는 드러나지 않는다.
- 규칙: 보이지 않지만 움직여야 하는 webview는 `opacity: 0.001`로 둔다 (`widget.tsx` `drawnButUnseen`). 쓰지 않을 때는 `visibility: hidden`으로 되돌린다.
- 근거: CHANGES #129, `src/renderer/widgets/webpage/widget.tsx`

#### `DOM.getNodeForLocation`의 좌표

- 출처: `[fork #129]`
- 증상: 스크롤한 페이지에서 AI의 클릭이 실패하거나, 문지기가 눌릴 버튼이 아닌 다른 요소를 보고 판정했다.
- 원인: 이 CDP 명령의 좌표는 창이 아니라 문서의 처음부터 센다. 마우스 명령의 좌표는 창을 기준으로 한다.
- 규칙: `Page.getLayoutMetrics`의 `cssLayoutViewport` 위치를 더한다 (`gate.ts` `elementAt`). 좌표를 다루는 시험은 스크롤한 페이지, 스크롤 상자, iframe, 확대한 페이지에서도 한다.
- 근거: CHANGES #129, `src/main/infra/webpageAi/gate.ts`

#### 돌고 있는 페이지에 나중에 붙기

- 출처: `[fork #129]`
- 증상: 페이지가 미리 쥐고 있던 `WebSocket.prototype.send`로 보내면 훅이 모른다. 다른 사이트 iframe이 이미 있으면 snapshot이 실패한다.
- 원인: 훅은 페이지의 함수만 바꾼다. `Target.attachedToTarget`은 SDK가 오기 전에 지나갔다. `Target.getTargets`는 필터를 주지 않으면 `Target.setDiscoverTargets`의 필터를 쓴다.
- 규칙: 엔진의 함수에는 `Debugger.setBreakpointOnFunctionCall`을 건다 (`nativeGuard.ts`). 조건식은 부르는 쪽의 `this`와 `arguments`를 본다. 사라진 iframe의 함수는 멈추지 않지만 조건식은 돌므로 그 안에서 끊는다. 멈춘 자리에서 사용자를 기다리지 않는다. 같은 프로세스의 탭까지 언다. 새로 온 SDK에는 있던 iframe을 다시 알린다 (`tellOfChildren`). `Target.getTargets`에는 늘 필터를 준다.
- 규칙: 페이지에서 떼어 낼 때는 훅을 먼저 되돌리고 디버거를 뗀다. 순서가 바뀌면 붙잡힌 메시지가 영원히 나가지 않는다.
- 근거: CHANGES #129, `src/main/infra/webpageAi/{nativeGuard,pageHook,egoBridge}.ts`

#### 붙잡은 이동을 취소하면 페이지가 사라진다

- 출처: `[fork #129]`
- 증상: 폼 제출이나 `location.href`로 나가는 요청을 `webRequest`에서 취소하자 페이지가 오류 화면으로 바뀌고 쓰던 글이 없어졌다.
- 원인: Chromium은 막힌 이동에 오류 페이지를 연다.
- 규칙: `mainFrame` 요청은 `webContents.stop()`을 먼저 부르고 취소한다 (`gate.ts` `stopLeaving`). `stop()`은 탭 전체가 불러오던 것을 끊으므로 iframe에는 쓰지 않는다.
- 근거: CHANGES #129, `src/main/infra/webpageAi/gate.ts`

#### 페이지의 확인 창이 두 곳에 뜬다

- 출처: `[fork #129]`
- 증상: AI가 누른 버튼이 `confirm()`을 부르면 확인 카드와 함께 운영체제의 확인 창도 뜬다. 카드에 답해도 그 창은 남는다.
- 원인: Electron은 CDP의 `Page` 도메인이 켜져 있어도 `-run-dialog` 이벤트로 자기 창을 띄운다.
- 규칙: AI가 일하는 동안 그 이벤트의 리스너를 떼어 두고, AI의 동작에서 온 것이 아니면 원래 리스너에 넘기고, 끝나면 되돌린다 (`egoBridge.ts` `holdDialogs`). 문서에 없는 이벤트이므로 Electron을 올릴 때 다시 확인한다. 시험은 `dialog.showMessageBox`가 불렸는지도 본다.
- 근거: CHANGES #129, `src/main/infra/webpageAi/egoBridge.ts`

#### 사라진 iframe에 보낸 입력은 답이 없을 수 있다

- 출처: `[fork #129]`
- 증상: 다른 사이트 iframe에서 Escape로 그 iframe을 닫자 드물게 명령이 15초 동안 끝나지 않았다.
- 원인: 추정이다. 세션이 끝나는 순간 보낸 명령에 Chromium이 답하지 않는 때가 있다. 고친 뒤 42번 되풀이해 나오지 않았다.
- 규칙: 자식 세션에 보내는 `Input.*`은 그 세션이 끝나는 것과 함께 기다린다 (`egoBridge.ts` `deliver`).
- 근거: CHANGES #129, `src/main/infra/webpageAi/egoBridge.ts`

#### 시험 앱이 사용자의 단축키와 화면을 건드린다

- 출처: `[fork #129]`
- 증상: 시험하려고 앱을 띄우자 사용자 화면에 단축키를 켤 수 없다는 창이 떴다.
- 원인: 설치된 앱과 시험 앱이 같은 전역 단축키를 쓴다. 시험 앱이 먼저 잡으면 설치된 앱이 못 쓴다.
- 규칙: 앱을 띄우는 시험은 `globalShortcut`을 흉내로 바꾸고, `dialog`를 가로채 예상하지 못한 알림을 실패로 친다. 창은 화면 밖에 둔다. 창 메시지로 키를 넣는 시험은 창을 활성화해서 사용자가 치던 글자를 가져온다. 별도의 Windows 데스크톱 (`CreateDesktop`)에서 돌린다.
- 근거: CHANGES #129, `src/renderer/application/useCases/globalShortcut/initMainShortcut.ts`

#### 클릭은 포커스를 가져간다

- 출처: `[fork #129]`
- 증상: 숨은 페이지에 `sendInputEvent`나 CDP로 마우스를 누르면 사용자가 다른 곳에 치던 글자가 그 페이지로 간다. 한글은 조합이 깨진다.
- 원인: Chromium은 마우스를 누르는 순간 그 페이지로 포커스를 옮긴다. 끌 수 없다.
- 규칙: 게스트에 마우스를 누르는 코드는 `createFocusKeeper`의 `press`를 거친다. 시험은 CDP로 넣은 키로 하지 않는다. 그런 키는 `before-input-event`를 지나지 않아 실제와 다르다. 창 메시지로 넣는다.
- 근거: CHANGES #129, `src/main/infra/webpageAi/focusKeeper.ts`

#### 돌려준 포커스를 다시 빼앗긴다

- 출처: `[fork #129]`
- 증상: PC가 바쁠 때 AI가 누른 뒤 사용자가 치던 글자가 AI의 페이지나 다른 칸으로 가거나 사라진다. 한 번 잃으면 그 뒤의 글자를 모두 잃는다.
- 원인: 포커스는 프로세스 사이를 오간다. 돌려준 뒤에도 누른 소식이 늦게 와서 다시 가져가고, 돌려주는 명령이 사용자의 클릭보다 늦게 끝나기도 한다. `webContents.isFocused()`는 활성 창의 모든 웹뷰에서 true라서 알려 주지 못하고, 앱 화면의 `document.activeElement`도 실제와 다를 때가 있다.
  웹뷰에 포커스를 돌려주면 바깥 페이지까지만 간다. 다른 사이트 iframe 안의 칸은 포커스를 잃는다.
- 규칙: 돌려주고 끝내지 않는다. 그 페이지의 `document.hasFocus()`로 확인하고 다시 돌려준다. iframe은 그 안에서 확인하고 돌려준다. 사용자의 클릭은 `before-mouse-event`로 듣는다. `input-event`는 iframe 안의 클릭을 알리지 않는다. 시험은 AI가 누르기 시작한 뒤에 부하를 걸고, 쓰는 동안 누른 횟수를 함께 센다. 부하를 먼저 걸면 AI가 한 번도 누르지 않아 통과한 것처럼 보인다. 글자 비율이 아니라 어긋난 실행 수로 비교한다.
- 근거: CHANGES #129, `src/main/infra/webpageAi/focusKeeper.ts`

#### 붙잡은 이동과 페이지의 침묵

- 출처: `[fork #129]`
- 증상: 폼이 스스로 제출된 뒤 확인 카드가 나오지 않고 요청도 나가지 않았다.
- 원인: 다른 문서로 넘어가는 요청을 `webRequest`에서 붙잡고 있으면 그 페이지는 `Runtime.evaluate`에 답하지 않는다. 화면의 변화를 읽고 정하려던 코드가 끝없이 기다렸다.
- 규칙: 요청을 붙잡은 채로 페이지에 물을 때는 시간 제한을 둔다 (`onlyMoved`).
- 근거: CHANGES #129, `src/main/application/webpageAi/screenOutcome.ts`

#### 게스트 안의 휠·키 가로채기

- 출처: `[fork #24 #36]`
- 증상: `before-input-event`로는 `Ctrl+휠`을 받을 수 없다.
- 원인: `before-input-event`는 키보드만 지원한다.
- 규칙: `dom-ready`에서 `executeJavaScript`로 리스너를 주입하고 (`{ capture: true, passive: false }`, passive면 `preventDefault`가 듣지 않는다), magic prefix `console.log`로
  신호를 보내 호스트의 `console-message`에서 받는다 (`ZOOM_WHEEL_MARKER`, `NOTIFICATION_CLICK_MARKER`). prefix 매치 뒤 `Number.isFinite`로 값을 검증한다.
  주입 호출에는 `.catch(() => undefined)`를 붙인다. 한계: DevTools에 마커 로그가 섞이고, 사이트 자체의 `Ctrl+휠` 기능은 먹히지 않는다.
- 알림 클릭 (#95): `window.Notification` 교체는 `dom-ready`에 해도 늦지 않다. 페이지가 알림을 만들 때 전역을 읽기 때문이다 (2026-10-09 Telegram Web에서
  확인). 페이지가 그 전에 `Notification` 참조를 따로 저장하면 교체가 닿지 않는다. Service Worker가 띄운 알림 (`registration.showNotification`)의 클릭은
  Service Worker로 가므로 페이지 주입으로 잡을 수 없다.
- 마커 위조: 게스트 페이지는 아무 문자열이나 `console.log`로 찍을 수 있다. 그래서 마커를 받은 호스트의 동작이 위젯 밖 (앱 화면, 창 포커스)에 미치면
  마커에 실행마다 바뀌는 난수를 붙이고, 주입 스크립트는 주입 시점의 `console.log`를 잡아 둔다 (`NOTIFICATION_CLICK_MARKER`). 한계: dom-ready 전에
  `console.log`를 바꾼 페이지는 마커를 읽을 수 있다. 줌과 번역 마커는 영향이 위젯 안에 머물러 고정 문자열이다 (번역 마커를 꾸민 페이지는 자기 글자를 다시 번역받을 뿐이다).
- 근거: CHANGES #24, #36, #95, `src/renderer/widgets/webpage/guestPage.ts`

#### getWebContentsId 호출 시점

- 출처: `[fork #24]`
- 증상: attach 이전에 호출하면 예외가 난다.
- 원인: webview가 아직 게스트 webContents에 붙지 않았다.
- 규칙: `webviewIsReady`(dom-ready 이후)로 가드하고 try/catch로 한 번 더 감싼다. id는 한 번 읽어 클로저에 보관한다. `useGuestPage`가 이미 이렇게 하므로, 새 이벤트는 그 안에 더한다.
- 근거: CHANGES #24, `src/renderer/widgets/webpage/guestPage.ts`

#### 여러 Webpage 위젯과 이벤트 라우팅

- 출처: `[fork #24 #27]`
- 증상: (회피) 한 위젯의 단축키가 다른 위젯에 적용된다.
- 원인: main→renderer 신호는 `window` CustomEvent로 재발행되어 모든 Webpage 위젯이 받는다.
- 규칙: main은 `wc.id`를 함께 보내고 (`ipcZoomWebpageChannel`, `ipcGoHomeWebpageChannel`, `ipcFindInWebpageChannel`, `ipcWebpageWindowBlockedChannel`), 위젯은 (`useGuestPage`) 자기
  `getWebContentsId()`와 같을 때만 처리한다. 이벤트 이름과 detail 타입은 `zoomEvents.ts`, `homeEvents.ts`, `findEvents.ts`, `windowBlockedEvents.ts`에 모은다.
- 근거: CHANGES #24, #27, `src/renderer/infra/widgetEventRelay/widgetEventRelay.ts`, `src/renderer/widgets/webpage/zoomEvents.ts`

#### webview 숨기기

- 출처: `[upstream, fork #67]`
- 증상: (회피) 숨긴 webview가 언로드되어 스크롤, 입력, 로그인 상태를 잃는다.
- 원인: `display: none`은 Electron `<webview>`를 언로드시키는 것으로 알려져 있다 (CHANGES #67 기록).
- 규칙: `visibility: hidden` + absolute 겹치기로 숨기고 `inert`로 상호작용을 막는다. upstream이 비활성 워크플로우를 숨기는 방식 (`visibility`)과 같은 계약이다.
- 근거: CHANGES #67, `src/renderer/widgets/webpage/widget.tsx`,
  `src/renderer/ui/components/worktable/widgetLayout/widgetLayout.module.scss`

#### 앱 레이아웃 트리 변경과 webview 리로드

- 출처: `[fork #45]`
- 증상: (회피) 워크플로우 바 위치를 바꿀 때 Worktable이 다시 만들어지면 모든 webview 위젯이 새로고침된다.
- 원인: React는 부모 트리의 구조나 자식 위치가 바뀌면 하위 컴포넌트를 언마운트하고 새로 만든다. 다시 마운트된 webview는 페이지를 처음부터 로드한다.
- 규칙: `app.tsx`의 `.body-layout`은 `[WorkflowSwitcher, 리사이저 자리, 본문]`을 고정 순서로 둔다. 위치는 CSS `flex-direction`으로만 바꾸고, 쓰지 않는
  리사이저 자리는 `false`로 둔다. Worktable 위쪽 트리를 조건부로 바꾸는 변경은 같은 문제를 다시 만든다.
- 근거: CHANGES #45, `src/renderer/ui/components/app/app.tsx` (주석)

#### webview 요소의 DOM 이동

- 출처: `[fork #93]`
- 증상: (회피) 탭 순서를 바꾸면 위치가 바뀐 탭의 webview가 새로고침되고 페이지 상태를 잃는다.
- 원인: React는 key가 같은 자식의 순서가 바뀌면 DOM 노드를 `insertBefore`로 옮긴다. 옮긴 `<webview>`는 언마운트되지 않았어도 페이지를 다시 로드한다. 2026-10-07에
  프로젝트의 Electron으로 따로 실험해 확인했다 (`did-start-loading`이 다시 오고 게스트의 전역 변수가 사라짐).
- 규칙: webview를 담은 형제 목록은 표시 순서와 DOM 순서를 분리한다. Webpage 멀티탭은 탭이 처음 나타난 순서 (`panes`)로 패널을 그리고, 패널은 absolute로
  겹쳐 DOM 순서가 화면에 드러나지 않게 한다.
- 근거: CHANGES #93, `src/renderer/widgets/webpage/widget.tsx` `updatePanes`

#### 드래그 중 webview의 마우스 이벤트

- 출처: `[fork #45 #48]`
- 증상: 리사이저를 끄는 커서가 webview 위를 지나면 드래그가 멈췄다. 드래그 중 `Alt+Tab`으로 포커스가 빠지면 버튼을 뗀 뒤에도 너비가 커서를 따라갔다.
- 원인: webview가 `mousemove`/`mouseup`을 삼킨다. 포커스를 잃으면 `mouseup`이 오지 않는다.
- 규칙: 드래그 중에는 전체 화면 투명 오버레이 (`.resize-overlay`)를 띄운다. `mousemove`에서 `buttons`에 왼쪽 버튼이 없으면 끝내고, `window` `blur`에도 끝낸다 (오버레이가 남으면 다음 클릭을 삼킨다).
  언마운트 cleanup에서 `window` 리스너를 해제한다.
- 위젯 타일 리사이즈에도 같은 종료 조건을 둔다. 편집 모드에서는 위젯 본문이 `inert`라 오버레이는 없다. 2026-10-05 이전에는 셸프 팝업과 타일 리사이즈에 종료 조건이
  없었다. 그때는 포커스를 잃으면 `resizingItem`이 남아 액션바와 셸프 위젯이 계속 숨었다.
- 타일 리사이즈 도중 위젯이 언마운트되면 (단축키로 워크플로우나 프로젝트 전환) cleanup은 리스너만 떼지 않고 `blur`처럼 끌기를 확정한다. 리스너만 떼면 `resizingItem`이 남는다.
- 근거: CHANGES #45 후속, #48, `src/renderer/ui/components/app/app.tsx`,
  `src/renderer/ui/components/topBar/shelf/shelfItem.tsx`, `src/renderer/ui/components/worktable/widgetLayout/widgetLayoutItemViewModel.ts`

#### 탭과 세션 파티션

- 출처: `[fork #67]`
- 증상: 같은 URL을 두 탭에 등록하면 한 탭의 이동을 다른 탭이 따라갔다.
- 원인: 한 위젯의 탭들은 위젯 설정 `sessionScope`(`app`/`prj`/`wfl`/`wgt`, 기본 `prj`)가 정한 같은 파티션을 쓴다. 같은 파티션의 같은 origin 게스트끼리
  SharedWorker/BroadcastChannel을 공유한다.
- 규칙: 중복 URL 탭에만 파티션 접미사 (`:dup1`, `:dup2`…)를 붙인다. 첫 등장 탭의 파티션 문자열은 바꾸지 않는다 (기존 로그인 유지). 탭 정보 (`tabInfos`)의 키는 pane id다 (URL
  키를 쓰면 중복 탭끼리 타이틀·파비콘·음소거 아이콘을 덮어쓴다).
- 근거: CHANGES #67, `src/renderer/widgets/webpage/widget.tsx` `partitionSuffix`,
  `src/renderer/widgets/webpage/settings.tsx` `sessionScope`

#### 위젯 단위 API와 다중 탭

- 출처: `[fork #67]`
- 증상: 탭 여러 개가 동시에 마운트되면 액션바, 컨텍스트 메뉴, `exposeApi`, 동적 타이틀을 서로 덮어쓴다.
- 원인: 이 API들은 위젯 단위로 하나뿐이다. 탭 전환 때 비활성 탭의 cleanup (`setDynamicTitle(null)`)이 새 활성 탭의 발행 뒤에 실행될 수 있다.
- 규칙: 활성 탭에만 실제 `widgetApi`를 주고 비활성 탭에는 no-op API를 준다. 다중 탭 모드의 동적 타이틀은 부모 (`WidgetComp`)가 `onTabInfo` 보고를 받아 단독으로 발행한다.
- 근거: CHANGES #67, #69, `src/renderer/widgets/webpage/widget.tsx`

#### 새 창 요청의 분기

- 출처: `[fork #13]`
- 증상: (#3) 새 탭 링크를 현재 webview에 덮어 위젯 히스토리가 꼬였다. (#13 초기안) 모든 요청을 외부로 보내 OAuth 팝업이 깨졌다.
- 원인: OAuth 팝업은 `window.opener.postMessage`로 결과를 돌려주며, opener 참조는 같은 Electron 프로세스 안에서만 유효하다.
- 규칙: `setWindowOpenHandler`의 판정을 유지한다. 코드의 판정식은 `disposition === 'new-window' || /\bpopup\b/i.test(features)`이고, 참이면 내부
  팝업, 거짓이면 외부 브라우저다. 같은 프레임 이동은 이 핸들러를 거치지 않는다.
- 규칙: 내부 팝업이 다시 여는 창도 같은 핸들러 (`attachWindowOpenHandler`)를 거친다. 게스트 하나 아래의 내부 팝업은 동시에 `maxPopupsPerGuest` (5)개까지다.
  팝업 제목은 페이지 origin으로 고정한다 (`popupTitle`, `page-title-updated` 차단). 팝업 webPreferences는 opener에서 상속받지 않고 명시한다 (node, preload, webview가 실수로 붙지 않게). 앱 창
  자체는 `setWindowOpenHandler`로 모든 새 창을 거부한다. 거부하지 않으면 앱 링크를 가운데 클릭할 때 preload를 상속한 두 번째 앱 페이지가 열릴 수 있다 (추정).
- 근거: CHANGES #3, #13, #90, `src/main/infra/browserWindow/browserWindow.ts` `rePopupFeatures`, `attachWindowOpenHandler`

#### did-fail-load 필터

- 출처: `[fork #38]`
- 증상: (회피) 깨진 iframe 하나나 사용자 중단에도 오버레이가 위젯 전체를 가린다.
- 원인: `did-fail-load`는 서브프레임과 `ERR_ABORTED`(-3)에서도 발생한다.
- 규칙: `e.isMainFrame && e.errorCode !== -3`일 때만 실패로 본다.
- 근거: CHANGES #38, `src/renderer/widgets/webpage/widget.tsx` `handleDidFailLoad`

#### User Agent와 Google 예외

- 출처: `[upstream, fork #7 변경]`
- 증상: 앱 이름 토큰이 남은 UA에서 일부 사이트가 영구 세션을 주지 않았다.
- 원인: Electron 기본 UA에는 앱 이름 토큰 (`AceDeck/...`, #112 이전에는 `Freeter-SWH/...`)이 들어 있다.
- 규칙: `app.userAgentFallback`은 `process.versions.chrome` 메이저로 만든 순수 Chrome UA다. 원본 UA가 필요한 사이트는
  `reUrlsRequiringOriginalUA`(현재 Google 도메인)에 추가한다.
- 근거: CHANGES #7, `src/main/index.ts`, `src/main/infra/browserWindow/browserWindow.ts` `reUrlsRequiringOriginalUA`

#### 사용자 JS 실행

- 출처: `[fork #69 #70]`
- 증상: 사용자 Inject JS의 문법 오류가 unhandled rejection으로 샜다.
- 원인: `executeJavaScript`는 실패 시 reject한다.
- 규칙: 사용자 JS나 주입 스크립트를 실행하는 모든 `executeJavaScript` 호출에 `.catch`를 붙인다.
- 근거: CHANGES #69 후속, #70, `src/renderer/widgets/webpage/widget.tsx`

#### 번역 스크립트의 자기 변경과 공백

- 출처: `[fork #104]`
- 증상: (회피) 번역 결과를 넣으면 `MutationObserver`가 그 변경을 다시 신호로 보내 번역이 끝없이 반복될 수 있다. Google은 앞뒤 공백을 잘라 돌려주고, 입력을 HTML로 읽어 `<b>` 같은 글자를 지운다.
- 원인: 자기 변경도 mutation record가 된다. 엔드포인트는 입력을 HTML로 해석한다.
- 규칙: apply 끝에 `takeRecords()`로 자기 변경 기록을 버린다. 노드의 앞뒤 공백은 페이지 쪽에서 따로 붙인다. 요청은 `format=html`에 `&`, `<`, `>`를 escape해 보내고 응답 엔티티를 푼다. 번역 서비스 실패를 알리기 전에 사용자가 이미 껐는지 (`createPageTranslation`의 `state.on`) 확인한다.
- 근거: CHANGES #104, `src/renderer/widgets/webpage/translate.ts`, `src/main/infra/translateProvider/translateProvider.ts`

### 단축키와 포커스

#### 워크플로우 전환 단축키의 두 경로

- 출처: `[fork #6]`
- 증상: (회피) webview에 포커스가 있으면 `Ctrl+Tab`이 동작하지 않는다.
- 원인: 페이지가 `Ctrl+Tab`을 쓰면 메뉴 accelerator에 닿지 않는다.
- 규칙: 메뉴 accelerator (`initAppMenu.ts`)와 webview `before-input-event` → `ipcSwitchWorkflowByOffsetChannel` 두 경로를 함께
  유지한다. 둘 다 `switchWorkflowByOffsetUseCase`로 모인다.
- 근거: CHANGES #6, `src/renderer/application/useCases/workflowSwitcher/switchWorkflowByOffset.ts`

#### 숨긴 webview에 남는 포커스

- 출처: `[fork #123]`
- 증상: Webpage 위젯에서 `Ctrl+Tab`으로 워크플로우를 바꾼 뒤에도 친 글자가 보이지 않는 페이지로 간다.
- 원인: Chromium은 `inert`나 `visibility: hidden`이 된 보통 요소의 포커스를 스스로 빼지만 `<webview>`는 `document.activeElement`로 남긴다 (Electron 45.8.1에서 확인).
- 규칙: webview가 들어갈 수 있는 영역을 `inert`로 만들면 effect에서 `releaseInertFocus()`를 부른다. 적용된 곳: `widgetLayout.tsx` (숨은 워크플로우), `widget.tsx` (편집 모드),
  Webpage `widget.tsx` (숨은 탭, 빈 탭). 포커스를 되돌려 주는 코드는 `focus()` 전에 `closest('[inert]')`를 확인한다 (`titleBar.tsx` `leaveBar`, `app.tsx` `ModalLayer`). webview의 `focus()`는
  inert여도 동작한다. 모달 화면은 대화상자가 포커스를 가져가므로 필요 없다.
- 근거: CHANGES #123, `src/renderer/helpers/releaseInertFocus.ts`

#### Terminal이 먼저 쓰는 키

- 출처: `[fork #123]`
- 증상: Terminal에 포커스가 있으면 새 메뉴 단축키가 셸로 들어간다.
- 원인: xterm은 셸로 보낸 키를 `preventDefault`한다. `Ctrl+글자`, `Ctrl+Tab`, `Ctrl+3`~`8`, `Alt+글자`가 여기에 든다.
- 규칙: 메뉴 단축키를 추가하면 Terminal에서도 확인한다. 앱이 가져야 하는 키만 `attachCustomKeyEventHandler`에서 `false`로 돌려준다. `Ctrl+E`는 셸의 줄 끝 이동이라 셸에 둔다.
- 근거: CHANGES #123, `src/renderer/widgets/terminal/widget.tsx`

#### 마우스 사이드 버튼

- 출처: `[fork #4]`
- 증상: 키보드 포커스 기준으로 처리하면 이전 위젯의 webview가 뒤로 갔다.
- 원인: 위젯 전환 뒤에도 키보드 포커스가 이전 webview에 남는 경우가 많다. 일부 Windows 드라이버는 `WM_APPCOMMAND`를 만들지 않는다.
- 규칙: 대상은 커서 아래 webview다 (`elementFromPoint`). 이벤트는 `app-command`와 `hookWindowMessage(WM_XBUTTONUP)` 두 경로로 받는다.
- 근거: CHANGES #4, `src/main/infra/browserWindow/browserWindow.ts`

#### 사라진 frame 읽기

- 출처: `[fork #128]`
- 증상: PC가 바쁠 때 `Render frame was disposed before WebFrameMain could be accessed`가 main에서 잡히지 않고 난다. 사용자에게는 오류 창이 뜬다.
- 원인: `webContents.mainFrame`을 얻은 뒤에도 frame이 사라질 수 있고, 그 뒤에는 어느 속성을 읽어도 예외가 난다. 얻는 곳만 감싸면 막지 못한다.
- 규칙: `WebFrameMain`의 속성은 `readFrame`으로 읽는다. null은 "사라짐"이고, 허용으로 다루지 않는다.
- 근거: CHANGES #128, `src/main/infra/utils/readFrame.ts`, `src/main/infra/permissions/permissionHandler.ts`

#### AI가 끄는 `draggable`

- 출처: `[fork #129]`
- 증상: `dragstart` 다음에 바로 `dragend`가 오고 놓이지 않는다. 다른 사이트의 iframe 안에서는 `dragover`가 오지 않는다.
- 원인: Chromium이 끌기를 운영체제에 넘긴다. `Input.setInterceptDrags`로 가로챌 수 있다. `<webview>`의 맨 위 세션으로 보낸 `Input.dispatchDragEvent`는 다른 사이트의 iframe까지 내려가지 않는다. 일반 창에서는 내려가므로 작은 실험만으로는 놓친다.
- 규칙: 가로채기는 맨 위 세션에서 켜고, 걸음은 그 자리의 frame 세션으로 보낸다. 잡으면 바로 끄고, 끝나지 않은 끌기는 `dragCancel`로 끝낸다.
- 근거: CHANGES #129, `src/main/infra/webpageAi/egoBridge.ts`

#### 빈 탭의 붙여넣기

- 출처: `[fork #129]`
- 증상: 빈 탭 안쪽을 마우스로 누른 뒤 Ctrl+V를 눌러도 아무 일이 없다. jsdom 시험은 통과한다.
- 원인: 포커스가 빈 `<webview>`에 있으면 `paste`가 그 페이지로 가고 앱에는 오지 않는다. webview의 focus 이벤트에서 `focus()`로 되돌려도 실제 앱에서는 webview에 남았다 (Electron 45.8.2에서 확인).
- 규칙: 앱이 키를 받아야 하는 동안에는 webview를 `inert`로 두고 바깥 요소에 포커스를 준다. webview가 받던 키와 마우스 버튼 (Alt+←와 Alt+→, 사이드 버튼)은 따로 이어 준다. 포커스와 키는 실제 앱에서 시험한다.
- 근거: CHANGES #129, `src/renderer/widgets/webpage/widget.tsx`, `src/renderer/widgets/webpage/pastedAddress.ts`

#### IME 조합 입력

- 출처: `[fork #31]`
- 출처 추가: `[fork #105]`
- 증상: File Explorer 검색창에서 한글 입력이 매 글자 재필터로 깨질 수 있었다.
- 원인: `@pierre/trees`(beta)의 검색·이름변경 입력이 `isComposing`을 가드하지 않는다.
- 규칙: 이 라이브러리 입력에 한글 지원을 기대하는 기능을 얹지 않는다. 라이브러리 검색은 끄고 (`search: false`) 자체 검색창을 쓴다 (#105). 직접 만든 입력의
  keydown은 `isComposing`이면 무시한다 (조합을 끝내는 Enter가 결과를 열지 않게).
- 적용된 곳: To-Do 추가·편집 입력, 워크플로우 이름 편집, Note 새 공유 키 이름, Webpage 찾기 입력. 새 텍스트 입력에 Enter 처리를 달 때도 같은 가드를 둔다.
- 근거: CHANGES #31, #105 (File Explorer는 #120에서 제거됨)

#### beta 라이브러리의 시그니처 변화

- 출처: `[fork #31]`
- 증상: 의존성 범위 안 업데이트 (`^1.0.0-beta.4` → beta.6) 뒤 File Explorer가 `Cannot read properties of undefined (reading 'preparedInput')`
  오류 화면으로 멈췄다. Jest는 통과했다.
- 원인: beta.6의 `resetPaths`는 첫 인자가 배열이 아니면 그 인자를 options로 읽는다. `resetPaths(undefined, { preparedInput })`가 깨졌다. Jest는
  수동 mock을 쓰므로 실제 라이브러리 동작을 확인하지 않는다.
- 규칙: 라이브러리가 타입으로 선언한 오버로드만 쓴다 (`resetPaths({ preparedInput })`). `undefined as unknown as ...` 같은 캐스트로 시그니처를 우회하지 않는다.
  mock으로 테스트하는 라이브러리를 올린 뒤에는 그 라이브러리를 쓰는 화면을 앱에서 직접 열어 확인한다.
- 근거: CHANGES #31 (이 라이브러리를 쓰던 File Explorer는 #120에서 제거됐고, 의존성은 2026-12-30에 지웠다)

### 위젯 간 공유 데이터 동기화

#### widgetApi 메모이제이션

- 출처: `[upstream, fork #8 변경]`
- 증상: 위젯 설정의 `sharedKeyId`를 바꿔도 이전 저장소를 계속 썼다.
- 원인: `widgetApi`는 `widgetViewModel`의 `useMemo`(deps: `isPreview`, `widget.id`, `widgetDataScope(env)`, `widgetType?.requiresApi`)로 고정된다.
  설정 변경이나 최대화로는 다시 만들어지지 않는다. 최대화 버튼은 위젯 API 밖에서 액션 바에 붙인다 (2026-12-18).
- 규칙: 설정에 따라 달라지는 동작은 호출 시점에 상태를 읽는다. `dataStorage` 모듈은 `getStorage()`가 매 호출마다 공유 키를 다시 판정한다.
- 규칙: To-Do 스코프는 위젯 API를 만들 때의 `widgetDataScope(env)`로 고정한다. 위젯을 옮기면 컴포넌트가 새로 마운트되어 새 API를 받는다. 옛 API는 언마운트 flush를 원래 스코프에 써야 한다.
  고정을 첫 저장소 호출 때 하면 안 된다. 두 번째로 마운트된 위젯은 디스크를 읽지 않으므로 첫 호출이 이동 뒤의 flush일 수 있다.
- 근거: CHANGES #8, `src/renderer/ui/components/widget/widgetViewModel.ts`,
  `src/renderer/application/useCases/widget/getWidgetApi.ts` `getStorage`

#### 두 가지 라이브 동기화 방식

- 출처: `[fork #10 #26]`
- 증상: (#26 이전) To-Do의 IPC 체인 동기화가 조용히 끊겼다.
- 원인: 라이브 동기화가 IPC broadcast → `window` CustomEvent → 리스너 → 재읽기의 여러 단계를 거쳤다.
- 규칙: Note는 IPC broadcast + `useSharedDataChangedEffect`를 쓰고, To-Do는 renderer 안 in-memory store (`todoStore.ts`,
  `useSyncExternalStore`)를 쓴다. Note가 쓰므로 `ipcSharedDataChangedChannel`, `init.ts` 재발행, main broadcast는 지우지 않는다. 첫 디스크
  로드는 `await` 뒤에 store가 이미 채워졌는지 다시 확인한다 (경합 가드). To-Do 디스크 저장은 스코프별 하나의 saver (`getOrCreateTodoListSaver`)로 모은다.
- 규칙: saver는 호출마다 호출한 위젯의 writer를 받는다. 2026-10-05 이전에는 스코프에서 처음 렌더링된 위젯의 저장 함수를 계속 썼다. 그 위젯이 삭제되거나 셸프로
  옮겨지면 스코프의 저장이 엉뚱한 버킷 (`widgets/<id>/todo` 또는 `shared/to-do-list/app`)으로 갔다. 저장소 쪽은 위젯 API를 만들 때의 `widgetDataScope(env)`로 스코프를
  고정한다 ("widgetApi 메모이제이션").
- 규칙: 워크플로우를 다른 프로젝트로 옮기는 코드는 Memory Saver의 `activeWorkflows[].prjId`도 함께 바꾼다. 위젯의 `env.projectId`는 이
  `prjId`에서 온다. 2026-12-25 이전에는 To-Do 저장소가 `projects[*].workflowIds`에서 프로젝트를 따로 찾아서, 둘이 어긋나면 옛 프로젝트의 목록이 새 프로젝트 버킷을 덮어썼다. 지금은
  화면과 저장소가 모두 `env.projectId`를 쓰므로 (`widgetDataScope`) 어긋나도 옛 프로젝트의 목록에 저장된다. upstream의 `dropOnWorkflowSwitcherUseCase` 프로젝트 간 분기가 `workflowIds`만 바꿔서 이 상태를 만들 수 있었다. UI 진입 경로가
  없어서 (탭 바는 현재 프로젝트만 보여 준다) 2026-11-14에 분기를 지웠다. 지금은 워크플로우를 다른 프로젝트로 옮기는 경로가 없다.
- 근거: CHANGES #10, #26, `src/renderer/widgets/sharedDataSync.ts`, `src/renderer/widgets/to-do-list/todoStore.ts`,
  `src/renderer/widgets/to-do-list/widget.tsx`

#### 자기 에코와 포커스 중 변경

- 출처: `[fork #8 #39]`
- 증상: 커서만 있어도 다른 노트의 변경을 버려 옛 내용이 남았다. 마크다운 모드에서는 외부 변경이 화면에 보이지 않았다.
- 원인: 같은 창의 위젯들은 발신자를 구분할 수 없다. 마크다운 모드에서 화면에 보이는 요소는 TinyMDE contenteditable이다. 숨은 textarea 값을 바꿔도 화면은 바뀌지 않는다.
- 규칙: 편집 중 (`hasOwnEdits`) 도착한 변경은 보류 플래그 (`pendingReload`)만 세우고, blur에서 대기 저장을 flush한 뒤 반영한다. 포커스만 있고 입력이 없으면 바로 반영하고 커서를 지킨다.
  2026-12-30 이전에는 포커스만 있어도 미뤄서, 다른 노트에서 옮겨 와 이어 쓰면 방금 쓴 글이 사라졌다.
- 규칙: 읽은 글을 편집기에 넣을 때 나는 TinyMDE의 `change`는 편집이 아니다 (`isShowingLoadedNote`). 저장하면 옛 글이 다른 노트의 새 글을 덮어쓴다.
- 규칙: TinyMDE를 읽기 전용으로 만들 때 contenteditable만 끄면 안 된다 (`makeReadOnly`). 편집기를 mock한 테스트는 이런 문제를 잡지 못하므로 `tests/renderer/widgets/note/markdownEditor.spec.ts`처럼 실제 편집기로 확인한다.
- 규칙: 마크다운 모드는 `editor.setContent()`로 갱신하고 포커스
  판정은 `editor.e` 기준으로 한다.
- 근거: CHANGES #39, `src/renderer/widgets/note/widget.tsx`

#### uncontrolled 입력의 외부 갱신

- 출처: `[fork #8]`
- 증상: 다시 읽은 내용이 화면에 반영되지 않았다.
- 원인: uncontrolled 입력의 첫 값은 마운트 때만 들어간다 (Note는 ref 콜백 `attachTextArea`, 예전에는 `defaultValue`).
- 규칙: uncontrolled 입력은 `ref.current.value`에 직접 쓴다. 스코프가 바뀌면 `key`로 remount한다.
- 근거: CHANGES #8, `src/renderer/widgets/note/widget.tsx`

### Widget API와 위젯 계약

#### requiresApi 누락

- 출처: `[upstream, fork #28 #60]`
- 증상: (#28) 테스트의 `widgetApi` mock에 `process`가 없어 `getProcessInfo()` 호출이 깨졌다. (잠재) 런타임에서도 선언하지 않은 모듈은 `undefined`이고 타입
  검사는 이를 잡지 못한다.
- 원인: `createWidgetApiFactory`는 `requiresApi`에 적힌 모듈만 만들고 결과를 `as WidgetApi`로 캐스팅한다.
- 규칙: 새 모듈을 쓰면 위젯 `index.ts`의 `requiresApi`에 넣는다. 새 capability를 추가하면 `tests/renderer/widgets/setupSut.tsx`와
  `getWidgetApi.spec.ts`의 mock에도 넣는다.
- 테스트: `setupWidgetSut`는 위젯 타입을 받아 `requiresApi`에 있는 모듈만 넘기고, 선언하지 않은 모듈을 `mockWidgetApi`로 mock하면 throw한다
  [fork]. 그래서 선언 누락은 위젯 테스트에서 드러난다. 위젯 타입을 찾으려고 `@/widgets` 전체를 import하지 않는다: 모든 위젯 spec이 xterm을 불러
  jsdom의 canvas 오류를 출력한다.
- 근거: CHANGES #28, #60, `src/renderer/base/widgetApi.ts` `createWidgetApiFactory`

#### 미리보기 분기

- 출처: `[upstream, fork #11 #63 #67 변경]`
- 증상: (회피) 팔레트 미리보기 위젯이 실제 store와 텔레메트리에 쓴다.
- 원인: 미리보기도 같은 위젯 컴포넌트를 렌더한다.
- 규칙: `WidgetApiCommon`에 셸로 가는 메서드를 추가하면 `WidgetApiHandlers`와 `previewHandlers`에 함께 넣는다. 빠뜨리면 타입 검사가 실패한다.
- 규칙: 미리보기는 원래 위젯과 같은 위젯 id와 저장소를 쓴다. 미리보기가 저장하면 원래 위젯이 모르는 채 덮어쓴다. 2026-12-25 이전에는 Note 미리보기에 쓴 글과 Web Query 미리보기의
  검색 기록이 이렇게 사라졌다. 값을 저장하는 위젯은 `src/renderer/widgets/storedValue.ts`를 쓰고 `isPreview`를 넘긴다. 저장하지 않는 입력란은 읽기 전용으로 둔다.
- 근거: CHANGES #11, #63, #124, `src/renderer/application/useCases/widget/getWidgetApi.ts` `previewHandlers`

#### 액션바와 컨텍스트 메뉴의 라벨 공유

- 출처: `[fork #28]`
- 증상: (회피) 액션바 툴팁용 단축키 표기가 우클릭 메뉴에도 섞인다.
- 원인: `labelGoBack` 등 라벨 상수를 `actionBar.ts`와 `contextMenu.ts`가 함께 import한다.
- 규칙: 단축키 힌트는 액션바 `title` 조립 시점에만 `withKeys()`로 붙인다.
- 근거: CHANGES #28, `src/renderer/widgets/webpage/actionBar.ts` `withKeys`

#### 위젯 이름 표시 우선순위

- 출처: `[upstream, fork #11 #16 #22 변경]`
- 증상: (회피) 자동 타이틀이 사용자가 지은 이름을 덮는다.
- 원인: 새 위젯의 이름은 빈 문자열이고 (#16), 헤더 이름은 여러 출처에서 온다.
- 규칙: 표시 순서는 `coreSettings.name`(비어 있지 않을 때) → 동적 타이틀 → 위젯 타입 이름이다. 붙여넣기는 여전히 `generateWidgetName`으로 `... Copy N` 이름을
  만든다.
- 근거: CHANGES #11, #16, `src/renderer/ui/components/widget/widgetViewModel.ts`

#### 텔레메트리 collector 인스턴스

- 출처: `[fork #62 #63 #64]`
- 증상: (회피) 위젯 활동과 앱 리스너가 다른 버퍼에 쌓여 flush가 어긋난다.
- 원인: 활동은 `startTelemetry`와 `widgetApi.logActivity` 양쪽에서 기록된다.
- 규칙: collector는 `init.ts`에서 한 번 만들고 `createGetWidgetApiUseCase`보다 먼저 만든다. 새 이벤트도 collector를 거쳐 동의 게이트
  (`getConfig().enabled`)를 통과시킨다. main의 OS 모니터는 신호만 보내고 기록은 renderer가 동의를 확인한 뒤 한다.
- 근거: CHANGES #63, #64, `src/renderer/init.ts`, `src/renderer/application/telemetry/telemetryCollector.ts`

#### os_window의 wflId

- 출처: `[fork #87]`
- 증상: (회피) 다른 앱 사용 시간이 엉뚱한 워크플로우로 배분된다.
- 원인: `os_window` 이벤트의 `wflId`는 기록 시점에 Freeter에서 선택돼 있던 워크플로우일 뿐이다.
- 규칙: 워크플로우 배분은 rollup의 `perWorkflowMs`(Freeter 체류)만 쓴다.
- 근거: CHANGES #87, `src/renderer/base/telemetryInsights.ts`

#### 위젯 렌더 오류가 앱 전체를 내림

- 출처: `[upstream, fork #91에서 발견]`
- 증상: Markdown Editor에서 표 셀에 `<br>`이 있는 문서를 열면 작업판의 위젯이 모두 사라졌다.
- 원인: 앱에는 React error boundary가 없다. 위젯 하나의 렌더나 effect에서 난 예외가 루트까지 올라가 React가 트리 전체를 내린다. 이번 예외는 MDXEditor가 표 셀을
  셀 에디터 (`CellEditor`)에서 따로 파싱하다 던진 `UnrecognizedMarkdownConstructError`다. 문서 본문 파싱과 달리 `onError`로 보고되지 않는다
  (`suppressHtmlProcessing` 사용 시 HTML 노드).
- 규칙: 위젯 셸이 위젯마다 `WidgetErrorBoundary`로 본문을 감싼다 (CHANGES #92). 오류가 난 위젯만 오류 안내와 Retry 버튼으로 바뀌고, 설정이 바뀌면 다시
  시도한다. 위젯 안에서 더 좁게 격리하고 싶으면 위젯이 자기 boundary를 둔다 (Markdown Editor의 탭별 `DocErrorBoundary`가 그 사례였다. 제거됨). 이벤트 핸들러와 비동기 코드의 예외는
  boundary가 잡지 않는다.
- 근거: CHANGES #91, #92, `src/renderer/ui/components/widget/widgetErrorBoundary.tsx` (Markdown Editor는 #96에서 제거됨)

### 빌드, 의존성, 테스트

#### node-pty 재빌드와 Linux 빌드

- 출처: `[fork #99]`
- 증상: electron-builder가 `@electron/rebuild`로 node-pty를 다시 빌드하다 Windows에서 실패한다 (`GetCommitHash.bat` 없음, winpty).
- 규칙: `npmRebuild: false`를 유지한다. node-pty는 N-API라 재빌드가 필요 없다. Linux는 prebuild가 없어 `yarn install` 때 node-gyp로 빌드된다 (python3, make, g++ 필요). main 번들에서 node-pty를 externals에서 빼면 webpack이 `.node`를 묶지 못해 실패한다.

#### `yarn test:typecheck`가 검사하지 않는 파일

- 출처: `[fork #99]`
- 증상: `src/renderer/init.ts`의 `init()`이 `createUseCases()` 안의 지역 변수를 참조했는데 `yarn test:typecheck`, `yarn lint`, `yarn prod`가 모두 통과했다. 앱 실행 때 renderer 콘솔에 `ReferenceError`가 났다.
- 원인: `test:typecheck`는 `tests/<surface>/tsconfig.json`만 검사한다. 테스트가 import하지 않는 조립 루트 (`src/renderer/init.ts`, `src/main/index.ts`)는 빠진다. production webpack은 타입 검사를 하지 않는다 (`ForkTsCheckerWebpackPlugin`은 개발 빌드만).
- 규칙: 조립 루트를 바꾸면 `npx tsc --noEmit -p src/renderer/tsconfig.json` (main은 `src/main/tsconfig.json`)을 따로 실행하거나 `yarn dev`의 타입 검사 출력을 본다.
- 근거: CHANGES #99, `package.json` `test:typecheck:*`, `webpack.*.config.js`

#### Yarn 유지와 upstream 병합

- 출처: `[fork]`
- 증상: upstream v2.8.0-beta가 npm으로 전환해 병합 때 패키지 관리자 충돌이 난다.
- 원인: upstream이 `yarn.lock`을 지우고 `package-lock.json`과 npm 스크립트·CI로 바꿨다 (커밋 9a3f215).
- 규칙: upstream의 의존성 버전만 받고 `yarn install`로 `yarn.lock`을 다시 만든다. `package-lock.json`은 지운다. `.github/workflows/*`와
  `package.json` scripts는 포크 쪽 (Yarn)을 유지한다. 2.8 병합 커밋 0ebf9ac가 선례다.
- 근거: 커밋 9a3f215, 커밋 0ebf9ac 메시지, `CLAUDE.md`

#### upstream 2.8 이후의 코드 규약

- 출처: `[upstream 2.8]`
- 증상: 옛 패턴으로 쓴 코드가 테스트나 lint에서 실패하거나 경고를 낸다.
- 원인: 2.8의 의존성 업그레이드 (Jest 30, eslint-plugin-react-hooks 7 등)와 코드 정리가 들어왔다.
- 규칙: SCSS 모듈은 default import (`import styles from ...`)로 쓴다. Jest 30에는 `toBeCalled*` 별칭이 없으므로 `toHaveBeenCalled*`를 쓴다.
  `react-hooks/set-state-in-effect`, `react-hooks/refs`는 error다. 렌더 중에 `ref.current`를 읽거나 쓰지 말고 (최신 콜백은 `useEffectEvent`),
  effect 안에서 setState를 바로 부르지 않는다 (decisions.md D15 후속).
- 근거: 커밋 0ebf9ac 메시지, `src/renderer/eslint.config.mjs`

#### ESM 전용 패키지와 Jest

- 출처: `[fork #31]`
- 증상: `@pierre/trees`를 Jest (CJS)가 읽지 못했다. 전역 `customExportConditions`로 풀자 다른 ESM 의존성이 연쇄로 깨졌다. `jest.requireMock`으로
  mock에 접근하자 automock이 되어 값이 `undefined`였다.
- 원인: 패키지가 ESM 전용이다.
- 규칙: Renderer Jest 프로젝트의 `moduleNameMapper`에서만 수동 mock (`tests/__mocks__/` 아래)으로 매핑한다. 스펙에서는 일반 `import`로
  같은 mock 인스턴스를 받는다.
- 근거: CHANGES #31, `jest.config.js` (`@pierre/trees`와 그 mock은 2026-12-30에 지웠다)

#### Electron 전용 모듈과 Jest

- 출처: `[fork #30]`
- 증상: `fileDataStorage` 테스트에서 `node:original-fs`를 로드할 수 없다.
- 원인: Electron 전용 모듈이다.
- 규칙: `jest.mock('node:original-fs', () => jest.requireActual('node:fs'), { virtual: true })`로 우회한다. lint의
  `no-require-imports` 때문에 `require` 대신 `jest.requireActual`을 쓴다.
- 근거: CHANGES #30, `src/main/infra/dataStorage/fileDataStorage.ts`

#### 테스트 tsconfig의 와일드카드 paths

- 출처: `[fork #79]`
- 증상: 실제로 있는 패키지 CSS를 `.tsx`에서 import하자 TS2307/TS2882가 났다.
- 원인: `tests/renderer/tsconfig.json`의 `paths`에 `"*": ["../../*"]`가 있어 모든 bare specifier가 저장소 루트로 매핑된다.
- 규칙: 서드파티 CSS는 위젯 SCSS 안에서 `:global { @import ... }`로 가져온다.
- 근거: CHANGES #79, `tests/renderer/tsconfig.json`

#### jsdom의 한계

- 출처: `[fork #45 #79 #81 #82 #83 #86]`
- 증상: 레이아웃, 좌표, 이벤트 순서 버그가 테스트를 통과한 채 실제 앱에서 드러났다.
- 원인: jsdom에는 레이아웃과 `ResizeObserver`가 없다. `fireEvent`는 `act()`로 감싸 매 이벤트마다 상태를 flush한다.
- 규칙: 레이아웃·좌표·마우스 순서에 걸린 변경은 실제 앱이나 브라우저 하네스에서 확인한다. 회귀 테스트는 수정을 일부러 되돌려 실패하는지 확인한다 (#79, #81). 자동화 브라우저의 백그라운드 탭은 타이머가
  1초로 클램프되므로 거기서 잰 지연 값은 믿지 않는다 (#86 관찰 기록).
- 근거: CHANGES #45, #79, #81, #82, #83, #86

#### 모듈 스코프 상태와 테스트 격리

- 출처: `[fork #26]`
- 증상: 같은 spec 파일 안에서 테스트 간 상태가 샜다.
- 원인: `todoStore.ts`의 상태가 모듈 스코프 `Map`이다.
- 규칙: 모듈 스코프 store에는 reset 함수를 export하고 `beforeEach`에서 부른다 (`resetTodoListStore`).
- 근거: CHANGES #26, `src/renderer/widgets/to-do-list/todoStore.ts` `resetTodoListStore`

### 플랫폼

#### 작업 표시줄 표시와 창 숨기기

- 출처: `[fork #127]`
- 증상: (회피) 창을 닫아 트레이로 보냈다가 다시 열면 작업 표시줄 아이콘의 안 읽음 표시가 없다.
- 원인: Windows는 창을 숨기면 작업 표시줄 단추를 없애고, 다시 보일 때 새로 만든다. `setOverlayIcon`으로 둔 그림은 옛 단추와 함께 사라진다. 숨어 있는 동안 불러도 남지 않는다.
- 규칙: 마지막 값을 기억하고 창의 `show` 이벤트에서 다시 둔다.
- 근거: `src/main/infra/unreadBadgeProvider/unreadBadgeProvider.ts`

#### Windows 경로의 대소문자

- 출처: `[fork #80]`
- 증상: 설치판이 떠 있으면 개발판이 창도 못 띄우고 종료됐다.
- 원인: Electron은 `userData`를 앱 이름에서 만든다 (#112 이전: 비패키지는 `package.json` `name` `freeter-swh`, 설치판은 productName
  `Freeter-SWH`). Windows 경로는 대소문자를 구분하지 않아 같은 폴더와 같은 단일 인스턴스 잠금을 썼다.
- 규칙: `userData`는 모든 실행에서 `userDataDirName` (`src/main/base/userDataDir.ts`)으로 고정한다: 설치판 `freeter-swh`, 개발 실행
  `freeter-swh-dev`. 이 이름은 제품 이름 (AceDeck)을 따르지 않는다. 바꾸면 기존 설치본이 빈 상태로 시작하고 Webpage 로그인 세션도 끊긴다 [fork #112].
  판별은 `app.isPackaged`로 한다 (`yarn prod:run`도 개발 실행). 순서는 `setPath('userData')` → `requestSingleInstanceLock()`이고, `setName`은
  `setPath` 뒤다. 개발판 창 제목은 `page-title-updated`를 막아 고정한다.
- 근거: CHANGES #80, `src/main/index.ts` `dataDirName`, `src/main/infra/browserWindow/browserWindow.ts`

#### 앱 데이터 폴더의 위치

- 출처: `[fork #1 #80]`
- 증상: upstream 경로 (`<appData>/freeter2/freeter-data`)나 잘못된 원본 경로가 문서에 남아 있던 적이 있다 (`CLAUDE.md`, CHANGES #1, 2026-10-05에 정정).
- 원인: 앱 데이터는 `join(app.getPath('appData'), dataDirName, 'freeter-data')`로 만든다. 설치판은
  `<appData>/freeter-swh/freeter-data`, 개발 실행은 `<appData>/freeter-swh-dev/freeter-data`다. Electron `userData`(세션, 잠금)와는
  별개 경로다.
- 규칙: 경로는 `src/main/index.ts`의 `dataDirName`과 `appDataDir`을 기준으로 적는다.
- 근거: CHANGES #1, #80, `src/main/index.ts` `appDataDir`

#### 자식 프로세스 정리

- 출처: `[fork #64]`
- 증상: (회피) 크래시나 강제 종료 뒤 PowerShell 프로세스가 남는다.
- 원인: Windows에는 부모 종료 시그널이 없다.
- 규칙: 장수 자식 프로세스는 `will-quit`에서 stop하고, `process.once('exit')`에서 kill하고 (`will-quit`이 놓치는 종료), 스크립트 안에서 부모 PID를 감시해 스스로 끝내게 한다. 동의가 꺼져 있으면
  PowerShell을 띄우지 않는다.
- 규칙: `spawn`한 프로세스에는 항상 `'error'` 리스너를 단다. 실행 파일이나 작업 폴더가 없으면 `spawn`은 ENOENT를 비동기로 낸다. 리스너가 없으면 main의 처리되지 않은
  예외가 되어 Electron 오류 창이 뜬다 (2026-10-05 이전 `spawnDetached`). 작업 폴더가 없을 때도 메시지는 `spawn cmd.exe ENOENT`라 원인이 드러나지 않는다.
- 규칙: 아무도 읽지 않는 stdout/stderr는 `'ignore'`로 둔다. 파이프 버퍼가 차면 자식이 멈춘다.
- 규칙: `osActivityMonitor`는 `start()`를 다시 부르지 않는다. 그래서 `foregroundWindow`의 reader가 PowerShell이 스스로 끝나면 30초 뒤 다시 띄운다. 연속 5번
  죽으면 멈추고 (고장 난 PowerShell이 끝없이 뜨지 않게), 샘플이 오면 횟수를 초기화한다.
- 근거: CHANGES #64, `src/main/infra/osActivity/foregroundWindow.ts`, `src/main/infra/childProcessProvider/childProcessProvider.ts`, `src/main/index.ts`

#### Terminal의 붙여넣기 (Ctrl+V)

- 출처: `[fork #100]`, 사용자 보고 (2026-11-09)
- 증상: 다른 곳에서는 붙여넣기가 되는데 Freeter의 Terminal에서만 Ctrl+V가 아무것도 넣지 않는다.
- 원인: xterm.js는 Ctrl+V를 터미널 키로 처리해 셸에 `^V`를 보내고, 브라우저의 붙여넣기 (앱 메뉴의 `role: 'paste'` 포함)는 일어나지 않는다. PowerShell (PSReadLine)이 `^V`로 클립보드를 직접 읽으려 하지만 pseudo-terminal 안에서는 넣지 못했다 (추정).
- 규칙: `attachCustomKeyEventHandler`로 Ctrl+V는 xterm이 처리하지 않게 넘긴다 (Windows Terminal처럼). 그러면 브라우저의 paste 이벤트가 xterm의 붙여넣기 처리 (bracketed paste)를 거쳐 셸에 들어간다. 선택한 글이 있을 때의 Ctrl+C도 같은 방식으로 복사로 넘긴다 (선택이 없으면 `^C`).
- 근거: `src/renderer/widgets/terminal/widget.tsx`

#### 다시 붙는 Terminal의 출력 유실과 중복

- 출처: `[fork #100]`, 코드 리뷰 (2026-11-09)
- 증상: (회피) 화면 사본을 기다리는 동안 나온 출력이 사라지거나, 사본과 그 뒤 출력에 같은 내용이 두 번 그려진다. 탭 전환마다 일어난다.
- 규칙: main은 출력 조각에 번호를 붙여 보내고 (`pty-data`의 `seq`), 사본에는 그 사본이 담은 마지막 번호를 함께 준다 (보내지 않은 출력을 먼저 보낸 뒤 번호를 정한다). 화면은 사본을 묻기 전에 구독해 들어온 조각을 모아 두고, 사본을 그린 뒤 번호가 더 큰 조각만 그린다. headless xterm은 쓰기 콜백을 그 쓰기까지 해석한 직후에 부르므로, 그 안에서 직렬화하면 정확히 그 번호까지의 화면이다.
- 근거: `src/main/application/terminal/terminalHost.ts` (`buffer`), `src/renderer/widgets/terminal/widget.tsx`

#### 설치 프로그램이 띄운 앱의 환경

- 출처: `[fork #100]`, swh.24 설치 직후 (2026-11-09)
- 증상: Terminal 안에서 `claude`를 찾지 못한다. Terminal의 셸이 `C:\WINDOWS\system32`에서 시작한다.
- 원인: MSI 설치 마지막의 실행으로 `msiexec.exe`가 띄운 앱은 사용자 PATH가 없는 환경과 `system32` 현재 폴더를 받는다 (실측: 부모 프로세스가 `msiexec.exe`, 셸에서 `claude` 없음). 시작 메뉴로 띄우면 정상이다. Freeter가 켜진 뒤 설치한 CLI도 PATH에 없다.
- 규칙: Windows main은 시작할 때 레지스트리의 PATH (시스템 `HKLM\...\Session Manager\Environment`, 사용자 `HKCU\Environment`, `%VAR%` 펼침)를 `process.env.PATH`에 합친다 (없는 폴더만 뒤에). Terminal은 시작 폴더 설정이 비면 사용자 홈에서 셸을 띄운다 (`terminalHost`의 `defaultCwd`). `reg` 출력은 OEM 코드 페이지라 ASCII가 아닌 폴더 이름은 맞지 않을 수 있다.
- 규칙: 환경을 복사해서 `PATH`를 찾지 않는다. Windows의 키 이름은 `Path`일 수 있고, 대소문자를 가리지 않는 것은 `process.env` 자신뿐이다. 그래서 셸 목록은 살아 있는 `process.env`로 찾는다.
- 근거: `src/main/infra/env/windowsPath.ts` (`prepareProgramEnv`), `src/main/infra/terminal/terminalRuntime.ts`

#### PowerShell 출력 인코딩

- 출처: `[fork #64]`
- 증상: (2026-10-05 이전) `os_window` 기록의 한글 앱 이름과 창 제목이 `�`로 깨져 저장됐다. 이미 저장된 기록은 복구할 수 없다.
- 원인: Windows PowerShell 5.1은 리다이렉트된 stdout을 OEM 코드 페이지 (한국어 Windows는 CP949)로 쓴다. reader는 UTF-8로 읽었다. 청크 단위
  `toString('utf-8')`은 청크 경계에서 잘린 멀티바이트 문자도 깨뜨린다.
- 규칙: 스크립트 첫 줄에서 `[Console]::OutputEncoding`을 UTF-8로 바꾸고, Node 쪽은 `stdout.setEncoding('utf8')`로 읽는다.
- 근거: `src/main/infra/osActivity/foregroundWindow.ts` `psScript`

#### Win32 API 문자셋 (`GetWindowText`)

- 출처: `[fork #64]`
- 증상: (2026-10-05 이전) 창 제목의 em dash (U+2014), 이모지처럼 시스템 코드 페이지 (한국어 Windows는 CP949)에 없는 문자가 `?`로 저장됐다. 한글은
  CP949에 있어서 이 문제로는 깨지지 않았다. 이미 저장된 기록은 복구할 수 없다.
- 원인: `DllImport`에 `CharSet`을 지정하지 않으면 .NET은 ANSI 버전 (`GetWindowTextA`)을 호출하고, 제목을 시스템 코드 페이지로 변환한다.
- 규칙: 문자열을 주고받는 Win32 API는 `CharSet = CharSet.Unicode`로 가져온다.
- 근거: `src/main/infra/osActivity/foregroundWindow.ts` `psScript`의 `FgWin`

#### 경로 구분자

- 출처: `[fork #22 #31 #37]`
- 증상: (회피) Windows 경로에서 basename, 부모 경로, 트리 중첩이 깨진다.
- 원인: Windows는 `\`와 드라이브 문자를 쓴다. `@pierre/trees`는 POSIX 경로 문자열과 후행 `/`로 디렉터리를 식별한다.
- 규칙: 경로 분해는 `/[/\\]/`로 두 구분자를 모두 처리한다. 트리 키는 이름 기반 상대 POSIX 경로로 만들고 `key → 절대경로` Map으로 되돌린다.
- 근거: CHANGES #22, #31, #37 (File Explorer의 `treeModel.ts`, 위젯은 #120에서 제거됨)

#### 숨김 파일 판정

- 출처: `[fork #32]`
- 증상: (File Explorer 위젯, #120에서 제거됨) Windows에서 숨김 속성만 걸린 파일이 계속 보였다.
- 원인: 판정 기준이 "이름이 `.`로 시작"뿐이었다. 숨김 속성을 읽으려면 네이티브 바인딩이 필요해 의도적으로 뺐다.
- 규칙: 폴더 목록 기능을 다시 만들며 이 한계를 바꾸려면 의존성 추가 결정이 먼저다.
- 근거: CHANGES #32, #120

#### 크로스플랫폼 스크립트

- 출처: `[fork #2]`
- 증상: upstream `dev:run`이 Windows에서 `sleep` 명령 오류로 Electron을 띄우지 못했다.
- 원인: Unix 명령에 의존했다.
- 규칙: `package.json` scripts에는 플랫폼 중립 도구 (`cross-env`, `rimraf`, `copyfiles`, nodemon `--delay`)를 쓴다.
- 근거: CHANGES #2, `package.json` `dev:run`

#### 사용 통계의 구간 경계와 동의 변경

- 출처: `[fork #97]`
- 증상: 워크플로 전환 전의 활동 시간과 키 입력 수가 전환 후 워크플로에 몰렸다. 수집을 켜면 끄고 있던 동안의 입력 수와 시간이 함께 기록될 수 있었다.
- 원인: `syncCurrent`가 열린 활성 구간을 마감하기 전에 현재 id를 바꿨다. 동의 게이트는 이벤트 추가만 막았고 시간·입력 누적 상태는 초기화하지 않았다.
- 규칙: 전환 전 id로 활동 구간을 마감하고 유휴 구간은 재시작하지 않는다. 동의 변경 구독은 `syncConsent()`를 호출해 누적 값을 초기화한다. 기존에 동의한 상태에서 쌓인 pending 이벤트는 유지한다.
- 검증: `telemetryCollector.spec.ts`는 전환 전후 시간·키 수의 귀속과 유휴 간격을 검증한다. `startTelemetry.spec.ts`는 실제 store 구독 경로에서 끈 상태로 시작하거나 껐다 켜는 경우를 검증한다.

#### 전역 상태에 보관한 위젯 API의 DOM 누수

- 출처: `[fork #97]`
- 증상: Memory Saver 0에서 Webpage를 포함한 두 워크플로우를 180회 전환한 뒤 강제 GC에도 DOM 노드 약 50만 개가 남았다.
- 원인: 전역 `entities.widgets.*.exposedApi.openUrl`이 Webview 컴포넌트의 공유 lexical context를 잡고, 그 안의 widget API가 이전 exposedApi를 가진 widget 객체를 다시 잡았다. 이 연결이 누적되며 React의 형제 위젯 DOM도 유지됐다. heap snapshot에서 weak/ephemeron 경로를 제외한 강한 참조를 확인했다.
- 규칙: 컴포넌트 수명보다 오래 보관하는 함수는 외부 factory에서 최소 입력(ref, URL)만 닫아 두고 언마운트 때 공개 API를 비운다. DOM 제거와 GC 한 번으로 수명 정리가 증명되지는 않는다. 같은 전환을 반복해 노드·리스너·heap의 증가를 비교한다.
- 근거: `src/renderer/widgets/webpage/widget.tsx` `createExposedApi`, `tests/renderer/widgets/webpage/widget.spec.ts`, CHANGES #97.

#### 실패 재시도와 런타임 갱신

- 앱 상태 쓰기 실패 때 마지막 요청 JSON을 지우면, 타이머 제목처럼 영속 데이터가 같은 store 갱신도 새 저장으로 들어간다. 3회 재시도 제한이 매번 초기화되어 오류 상황에서 쓰기와 로그가 반복된다.
- `stateStorage`는 실패 후에도 마지막 요청 JSON을 유지한다. 미저장 데이터는 별도의 retry 저장소가 보관한다. 실제 영속 값 변경이나 flush만 재시도를 재개한다. 원시 저장소의 성공 캐시와 요청 중복 검사는 역할이 다르다.
- 복제 준비의 flush가 시작할 때 잡은 키 목록만 확인해서는 부족하다. 기다리는 사이 다른 키의 저장이 실패할 수 있으므로 완료 직전 전체 pending이 비었는지도 확인한다.
- 근거: `src/common/data/stateStorage.ts`, `src/common/infra/dataStorage/withWriteRetry.ts`, 두 failure 회귀 테스트 [fork #97].

#### 깨진 저장 데이터와 시작

- 출처: 2026-12-21 안정화 작업
- 증상: (2026-12-21 이전) 위젯 하나가 null이거나 설정이 null인 저장 데이터를 열면, 화면은 기본값으로 뜨고 첫 변경 때 기본값이 전체 데이터를 백업 없이 덮어썼다.
  필드 하나의 타입이 틀리면 (projects가 null, 셸프 목록이 문자열) selector가 예외를 던져 앱 전체가 흰 화면이 되었다.
- 원인: 읽기 단계 (`loadState`)의 실패만 저장을 막았다. 그 뒤의 병합과 준비 단계 예외는 store가 잡아 기본값으로 시작했지만 저장은 열려 있었다. 병합은 저장값을 검사
  없이 기본값 위에 덮었다.
- 규칙: 병합이나 준비 단계가 실패하면 store가 `blockSaves`를 부른다. 병합은 기본값과 종류가 다른 필드를 버린다 (`fieldsOfDefaultKind`). 위젯 준비는 깨진 위젯만 버린다
  (`initAppStateWidgets`). 버리는 것이 있으면 (`leavesOutStoredData`) 저장소가 원문을 `<키>-corrupt-<밀리초 시각>`으로 먼저 남긴다. 저장 데이터에 새 필드를 더할 때는 기본값을 `createUiState`나 `createEntitiesState`에 꼭 둔다. 기본값이 없으면 종류 검사가 걸리지 않는다.
- 근거: `src/common/data/store.ts`, `src/common/data/stateStorage.ts`, `src/renderer/base/state/app.ts`

#### 엔티티 모음의 키와 await 뒤 덮어쓰기

- 출처: 2026-12-21 안정화 작업
- 증상: (2026-12-21 이전) "constructor" 같은 id로 갱신하면 쓰레기 entity가 생겨 저장되었다. 위젯을 붙여 넣는 동안 바꾼 다른 위젯 이름이 붙여넣기가 끝나면
  되돌아갔다.
- 규칙: 엔티티 모음은 평범한 객체다. 모음 helper는 직접 가진 키만 본다 (`Object.hasOwn`).
- 규칙: `await` (위젯 데이터 복사 등) 뒤에는 `appStore.get()`으로 상태를 다시 읽고, 목록과 레이아웃도 다시 읽어 그 위에 더한다. 앞에서 읽은 상태로 `set`하지 않는다
  ("await 뒤의 낡은 state"와 같은 계열).
- 근거: `src/renderer/base/entityCollection.ts`,
  `src/renderer/application/useCases/shelf/subs/cloneWidgetToWidgetList.ts`

