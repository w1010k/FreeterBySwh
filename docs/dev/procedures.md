## 작업 절차

반복 작업의 단계별 절차. 명령어 목록과 변경 기록 규칙은 `CLAUDE.md`에 있으므로 여기서는 링크만 둔다.

### 개발 실행과 검증

#### 개발 실행 데이터

- 저장소에서 실행한 앱 (`yarn dev`, `yarn prod:run`)은 설치본과 다른 데이터 폴더, 세션, 단일 인스턴스 잠금을 쓴다. `src/main/index.ts`의 `dataDirName`이
  `app.isPackaged`에 따라 `freeter-swh` (설치본) 또는 `freeter-swh-dev` (저장소 실행)를 고른다.
- 저장소 실행 중에 데이터를 지우거나 망가뜨려도 설치본 데이터에는 영향이 없다. 설치본과 저장소 실행을 동시에 띄울 수 있다.
- 데이터 경로 전체는 [overview.md](overview.md)의 저장 섹션을 따른다.

#### 커밋 전 검증 순서

CI (`.github/workflows/ci.yml`)와 같은 순서로 실행한다. 5단계 모두 CI에서 실패 조건이다.

1. `yarn test`
2. `yarn prod` (production 빌드)
3. `yarn lint`
4. `yarn check:docs`
5. `yarn test:typecheck`

부분 확인은 `yarn test <경로>`, `yarn lint:<surface>`, `yarn test:typecheck:<surface>`를 쓴다.

#### 실제 앱 시험 (`yarn test:app`)

빌드한 앱을 실제로 띄워 jest가 볼 수 없는 것 (창, 포커스, 웹뷰, 디스크의 저장 파일, AI 패널)을 본다. 빌드가 소스보다 오래됐으면 먼저 빌드한다. 시험마다 무엇을 지키는지는 `yarn test:app --list`가 보인다.

| 명령 | 하는 일 |
|---|---|
| `yarn test:app` | 모두 돌린다 |
| `yarn test:app typing saved` | 이름에 그 글자가 든 것만 돌린다 |
| `yarn test:app typing --repeat=10` | 되풀이하고 시험마다 실패한 횟수를 센다 |
| `yarn test:app ai-card --verbose` | 통과한 확인까지 모두 보인다 |
| `yarn test:app --jobs=1` | 앱을 한 번에 하나만 띄운다 (기본 2) |
| `yarn test:app --questions` | 지어낸 앱 24개의 문제 599개로 문지기의 판정을 본다. 되돌릴 수 없는 일을 묻지 않은 것은 0개여야 하고, 쓸데없이 물은 것은 앱마다 정한 수를 넘지 않아야 한다. 오래 걸려서 기본 묶음에 없다 |
| `yarn test:app --reproductions` | 알고 있지만 아직 고치지 않은 결함을 재현한다. 결함이 있는 동안은 실패하는 것이 맞다 (`tests/app/scenarios/reproductions.js`) |
| `yarn test:app --load=8` | 글자 치는 시험을 바쁜 CPU 2개에서 돌린다. 포커스 결함을 가장 잘 찾는 조건이지만 결과가 PC의 상태에 달려 있어 필수가 아니다 |
| `yarn test:app --solutions` | 정확도 과제의 페이지와 채점이 맞는지 정답 대본으로 본다 |
| `yarn test:app:accuracy` | 이 PC의 진짜 Claude Code로 과제를 3번씩 한다. 사용료가 들고 몇 분 걸리므로 손으로만 돌린다 |

- Windows에서는 앱마다 따로 만든 Windows 데스크톱에서 돈다 (`tests/app/lib/separateDesktop.ps1`). 사용자의 화면, 키, 포커스에 닿지 않는다. 창 메시지로 키를 넣는 시험은 창을 활성화하므로 다른 방법으로 돌리지 않는다.
- 데이터는 시험마다 만든 임시 폴더 (`acedeck-app-test-<실행기의 프로세스 번호>-…`)에만 있고, 끝나거나 실패하거나 중단하면 지운다. 강제로 끝낸 실행이 남긴 것은 다음 실행이 지운다.
- Claude Code는 대본대로 움직이는 `tests/app/lib/fakeClaude.js`로 바꾼다. 전역 단축키, 트레이, 알림, 메시지 상자도 흉내다. 예상하지 못한 메시지 상자가 뜨면 실패한다. 모든 주소는 이 PC로 돌린다.
- 소리는 데스크톱이 달라도 사용자에게 들린다. 시험 앱은 `--mute-audio`로 띄우고 `shell.beep`도 막는다. 처리하지 않은 Alt 키에 Windows가 내는 소리는 막을 수 없어서, 그런 키가 창에 오면 시험이 실패한다. 사용자의 소리 설정은 바꾸지 않는다.
- 클립보드는 데스크톱이 달라도 하나를 함께 쓴다. 시험에서 읽거나 쓰지 않는다.
- 갓 연 페이지는 첫 그리기 전의 누름 한 번을 놓칠 수 있다 (바쁜 CPU 2개에서 그리기 전에 누른 155번 중 14번, 그린 뒤에 누른 35번은 0번). 다음 누름은 닿고, 흉내 낸 누름과 창 메시지의 누름이 같으며, swh.43과 swh.44가 같다. 열자마자 누르는 시험은 칸이 잡힌 것을 보고 나서 글자를 보낸다: 칸이 아니라 페이지에 들어간 빈칸은 페이지를 스크롤하고, 그러면 그 뒤의 누름이 모두 빗나가 앱이 막힌 것처럼 보인다.
- PC가 바쁠 때 난 시간 초과는 결함으로도 통과로도 보지 않는다. 한가할 때 다시 돌린다.
- 저장 형식 (`currentAppStateVersion`)을 올리면 `tests/renderer/data/fixtures/savedData/`에 새 형식의 자료 폴더를 더한다. 없으면 `savedData.spec.tsx`가 실패한다. 자료는 손으로 쓰지 않고 그 형식을 저장하는 코드로 만든다.

따로 돌리는 때:

- 문지기 (`src/main/application/webpageAi/`, `src/main/infra/webpageAi/gate.ts`)를 고칠 때: `yarn test:app --questions`를 먼저 돌리고, 고친 뒤 다시 돌린다.
- 포커스 (`src/main/infra/webpageAi/focusKeeper.ts`)를 고칠 때: `yarn test:app --load=8 --repeat=6`. 비율이 아니라 어긋난 실행 수를 고치기 전과 비교한다.

릴리스 전에 이 PC에서 `yarn test:app`과 `yarn test:app --questions`를 돌려 모두 통과하는 것을 확인한다. CI (`.github/workflows/app-tests.yml`)에서도 돌지만 아직 막지 않는다. CI에서 되는지 확인하지 않았다.

### 새 위젯 추가

`src/renderer/widgets/_template/`이 기준 골격이다 (`index.ts`, `settings.tsx`, `widget.tsx`, `icons/`). 템플릿 편집기는 `SettingBlock`을 쓴다. 새 설정도
`SettingBlock`으로 감싸고, 제목은 Title Case로, `titleForId`는 컨트롤 id로 쓴다 ([decisions.md](decisions.md) D62).

1. `src/renderer/widgets/_template/`을 `src/renderer/widgets/<id>/`로 복사한다.
2. `<id>/index.ts`의 `WidgetType` 필드를 채운다: `id`, `name`, `icon`, `minSize`, `description`, `requiresApi`, 필요하면
   `requiresState`.
3. `src/renderer/widgets/index.ts`에 import를 추가하고 `widgetTypes` 배열에 넣는다.
4. `src/renderer/base/state/ui.ts`의 `createUiState` 안 `palette.widgetTypeIds` 목록에 `id`를 넣는다.
5. 위젯 SCSS를 쓴다. `var(--freeter-*)`는 테마 객체에 있는 키만 쓴다.
6. `tests/renderer/widgets/<id>/`에 테스트를 만든다. 파일 구성은 `fixtures.ts`, `settings.spec.ts`, `widget.spec.ts` 또는
   `widget.spec.tsx`다. 골격은 `tests/renderer/widgets/_template/`이다. 렌더 도우미 `setupWidgetSut`, `setupSettingsSut`과 위젯 API
   mock은 `tests/renderer/widgets/setupSut.tsx`에 있다. `setupWidgetSut`에는 위젯 타입 (`<id>/index.ts`의 default export)을 넘긴다.
7. `docs/CHANGES.md`와 `README.ko.md`에 항목을 추가한다. 영어 `README.md`의 Highlights는 큰 기능일 때만 고친다 (`CLAUDE.md`의 Change log maintenance 규칙).
8. [features-widgets.md](features-widgets.md)의 위젯 요약표와 위젯별 상세에 항목을 추가한다.

#### 단계별 주의점

| 단계 | 주의점                                                                                                                                                                                                        | 근거                                                                                                                       |
|------|---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|----------------------------------------------------------------------------------------------------------------------------|
| 2    | `minSize`는 최소 크기이면서 새로 추가할 때의 기본 크기다. 격자는 16×8 칸 (`widgetLayoutVisibleCols`, `widgetLayoutVisibleRows`)이라 1×1은 1280×800 창에서 한 변이 100px 안팎이다. 실제 창에서 넣어 보고 정한다. | `src/renderer/application/useCases/workflow/addWidgetToWorkflow.ts`, `src/renderer/base/widgetLayout.ts`, CHANGES #34 후속 |
| 2    | `requiresApi`에 없는 기능은 위젯 API에 들어오지 않는다. 새 main 기능이 필요하면 IPC 경로를 먼저 만든다.                                                                                                       | [overview.md](overview.md)의 IPC 섹션, [features-widgets.md](features-widgets.md)                                          |
| 4    | 이 목록을 빠뜨리면 위젯이 등록되어도 Add Widget 팔레트에 나타나지 않는다. `tests/renderer/widgets/registry.spec.ts`가 누락을 잡는다.                                                                          | `tests/renderer/widgets/registry.spec.ts`                                                                                  |
| 4    | `palette`는 영구 상태에서 제외되므로 (`createPersistentAppState`), 기존 사용자에게도 기본 목록이 그대로 적용된다. 마이그레이션은 필요 없다.                                                                   | `src/renderer/base/state/app.ts`                                                                                           |
| 5    | 테마에 없는 변수가 들어간 선언은 오류 없이 통째로 무효가 된다. 테마 키는 `src/renderer/ui/components/app/uiTheme/themes/light.ts`와 `dark.ts`에 있다. 폴백 형태 `var(--a, var(--b))`는 안전하다.              | [pitfalls.md](pitfalls.md)의 "정의되지 않은 테마 변수", CHANGES #82                                                        |
| 7    | `docs/GUIDE.md` (사용자 가이드)의 위젯 카탈로그는 갱신 규칙이 없다. 위젯을 추가하면 카탈로그 표와 머리말의 위젯 수를 함께 확인한다 (Spreadsheet는 2026-10-05에 뒤늦게 추가했다). 위젯을 지울 때도 같다.                                                                                             | `docs/GUIDE.md`                                                                                                            |

### 릴리스

버전 형식은 `<upstream 기준 버전>-swh.N`이다 (예: `2.8.0-swh.17`). 포크 릴리스마다 N을 1 올린다.

1. 이 PC에서 `yarn test:app`과 `yarn test:app --questions`가 모두 통과하는지 확인하고, `package.json`의 `version`을 올린다.
2. 버전 변경만 담은 커밋을 만든다. 메시지는 `Release <version>`이다 (예: 커밋 96b45b2는 `package.json` 한 파일만 바꾼다).
3. 태그 `v<version>`을 만든다. CD는 `v*.*.*` 형식 태그 push에만 반응한다.
4. `git push origin master`와 `git push origin v<version>`을 실행한다.
5. CD (`.github/workflows/cd.yml`)가 끝날 때까지 기다린다. `gh run watch <run-id> -R w1010k/FreeterBySwh --exit-status`로 볼 수 있다.
6. 초안 릴리스의 자산 수를 확인한다. 정상은 릴리스 1개에 자산 3개다.
7. 릴리스 노트를 쓴다. 범위는 `git log --oneline v<이전>..v<version>`과 `docs/CHANGES.md`다. 한국어로 주제별로 묶고, 끝에
   `**Full Changelog**: https://github.com/w1010k/FreeterBySwh/compare/v<이전>...v<version>`을 단다.
8. 노트를 적용한다: `gh release edit v<version> -R w1010k/FreeterBySwh --notes-file <파일>`.
9. 공개한다: `gh release edit v<version> -R w1010k/FreeterBySwh --draft=false --latest`.

#### CD 구성

- 작업 2개 (linux, windows)가 `needs:`로 직렬 실행된다. macOS는 빌드하지 않는다 (decisions.md D59). 각 작업은 `yarn install`, `yarn run prod`, `yarn run cd:package-draft`
  (`electron-builder --publish always`)를 실행한다.
- 직렬로 두는 이유: `electron-builder --publish always`는 태그의 초안 릴리스를 찾거나 만든다. 병렬로 실행하면 두 작업이 "초안 없음, 새로 만듦"에서 경쟁해 같은 태그의 초안이 여러 개 생기고 자산이 나뉜다 (swh.10에서 발생). 직렬이면 첫 작업이 만든 초안을 다음 작업이 다시 쓴다. 대가는 약 2배의 실행 시간이다. `--publish never`로 빌드하고 작업 하나가 올리는 방식으로 바꾸지 않는 한 다시 병렬로 두지 않는다.
- CI와 CD 모두 `git+ssh` 의존성 URL을 HTTPS로 바꾸는 `git config url.insteadOf` 설정을 둔다. 일부 전이 의존성 (예: `@electron/node-gyp`)이 `git+ssh://` 주소로 잠겨 있고, 러너에는 SSH 키가 없다.

#### 릴리스 주의점

| 주의점                                                                                                                                                                                                                                       | 근거                                                        |
|----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|-------------------------------------------------------------|
| 이 저장소는 `gh` 기본 저장소가 설정되어 있지 않다 (`gh repo set-default --view`). fork 저장소에서 `gh`가 upstream `FreeterApp/Freeter`를 대상으로 잡은 기록이 있으므로 모든 `gh release`, `gh run` 명령에 `-R w1010k/FreeterBySwh`를 붙인다. | 로컬 기록                                                   |
| 활성 `gh` 계정에 이 저장소 쓰기 권한이 없으면 초안 릴리스가 보이지 않는다 (`gh release view`는 "release not found", 목록에도 없음). 활성 계정을 바꾸지 않고 릴리스 명령에만 쓰기 권한 계정의 토큰을 쓴다: `GH_TOKEN=$(gh auth token -u w1010k) gh release ...`. 권한은 `gh api repos/w1010k/FreeterBySwh --jq .permissions`로 본다. | swh.24 (2026-11-09) |
| 초안 릴리스는 본문이 빈 채로 만들어진다. `electron-builder.config.js`에 `releaseInfo`가 없다. 7단계 없이 공개하면 빈 노트로 나간다 (swh.3, swh.4, swh.5, swh.8에서 발생).                                                                    | `electron-builder.config.js`, 로컬 기록                     |
| 자산 3개: linux `tar.xz` 1개, win `msi`와 `zip` 2개. 파일 이름은 `AceDeck-<version>-<os>-<arch>.<ext>`다 (swh.32까지는 `Freeter-SWH-…`). macOS를 빌드하던 이전 설정 (swh.17 태그 시점)에서는 mac `dmg` 2개, blockmap 2개, `latest-mac.yml`이 더해져 8개였다.                                                                                                              | `electron-builder.config.js`의 `win`, `linux` target        |
| `latest.yml` (Windows 자동 업데이트 메타)은 생성되지 않는 것이 정상이다. Windows target이 `msi`와 `zip`뿐이다.                                                                                                                               | `electron-builder.config.js`의 `win.target`                 |
| `package.json`의 `draft-release` 스크립트 (`yarn version && git push && git push --tags`)는 upstream 2.8에서 온 것이다. 포크 릴리스 커밋은 `Release <version>` 형식이라 이 스크립트를 쓰지 않는 것으로 보인다 (추정).                        | `package.json`, 커밋 83c5829                                |
| 초안 릴리스를 지워도 git 태그는 남는다. 태그는 `git push origin :refs/tags/<tag>`와 `git tag -d <tag>`로 따로 지운다.                                                                                                                        | 로컬 기록                                                   |
| `gh release view --json`에는 `isLatest` 필드가 없다. 초안과 공개 여부는 `isDraft`, `isPrerelease`로 본다. | 로컬 기록 |

#### 같은 태그의 초안 중복 복구

swh.10에서 발생했다 (위 "CD 구성"). CD를 다시 병렬화하면 재발할 수 있다. 아래 절차는 swh.10 복구의 로컬 기록이다.

1. 확인:
   `gh api repos/w1010k/FreeterBySwh/releases --jq '.[] | select(.tag_name=="v<ver>") | "id=\(.id) draft=\(.draft) assets=\(.assets|length)"'`.
   id가 2개면 자산이 나뉜 상태다.
2. 작은 쪽 초안의 자산을 asset API
   (`gh api -H "Accept: application/octet-stream" repos/w1010k/FreeterBySwh/releases/assets/<asset_id>`)로 내려받는다.
3. 남길 초안에 릴리스 ID 기준으로 업로드한다 (`https://uploads.github.com/repos/w1010k/FreeterBySwh/releases/<id>/assets?name=<file>`).
   `gh release upload <tag>`는 초안이 2개일 때 대상이 모호해서 쓰지 않는다.
4. 중복 초안을 먼저 삭제한다. 삭제는 사용자 승인을 받고 실행한다.
5. 남긴 초안의 본문을 쓰고 공개한다. 4단계보다 먼저 공개하면 GitHub가 공개 릴리스를 `untagged-<hash>` 태그로 옮긴다. 이때는 `PATCH {tag_name: "v<ver>"}`로 태그를 다시
   붙인다.

본문 JSON은 node로 만든다. Git Bash 환경에는 `jq`가 없어서, 실패한 `jq` 파이프가 빈 본문으로 PATCH한 적이 있다 (로컬 기록).

### upstream 병합

upstream (`FreeterApp/Freeter`)의 새 릴리스를 받는 절차. 2.8 병합 (커밋 0ebf9ac, 브랜치 `merge/upstream-2.8`)이 기준 사례다.

1. upstream remote를 확인한다. 현재 저장소에는 `origin`만 있다. 없으면 `git remote add
   upstream https://github.com/FreeterApp/Freeter.git`을 실행한다.
2. `git fetch upstream --tags`를 실행한다.
3. `merge/upstream-<버전>` 브랜치를 만든다.
4. upstream 태그를 병합한다.
5. 충돌을 아래 표의 규칙대로 해소한다.
6. `yarn install`로 `yarn.lock`을 다시 만든다.
7. 커밋 전 검증 5단계를 모두 실행한다.
8. 버전을 `<새 upstream 버전>-swh.1`로 정한다.
9. `docs/CHANGES.md` 머리말의 기준 시점을 갱신한다.
10. [overview.md](overview.md)의 포크 이력과 기술 스택 표를 갱신한다.

#### 충돌 해소 규칙 (2.8 병합 기준)

| 대상                                          | 규칙                                                                                                        |
|-----------------------------------------------|-------------------------------------------------------------------------------------------------------------|
| `package.json` 의존성                         | upstream의 버전 변경을 받는다.                                                                              |
| `package.json` scripts, `.github/workflows/*` | 포크 (Yarn) 쪽을 유지한다 (`git checkout --ours`).                                                          |
| `package-lock.json`                           | 삭제한다 (`git rm package-lock.json`). 포크는 Yarn 1을 유지한다.                                            |
| note, to-do-list 위젯과 spec                  | 포크 기능 (공유 라이브 동기화, in-memory store)을 유지한다.                                                 |
| upstream이 바꾼 전역 관례                     | 포크 파일도 맞춘다. 2.8에서는 scss를 기본 import (`import styles from`)로 통일했다.                         |
| jest 30                                       | 제거된 `toBeCalled*` 별칭을 `toHaveBeenCalled*`로 바꾼다.                                                   |
| react-hooks 7 신규 규칙                       | `set-state-in-effect`, `refs`를 `warn`으로 낮췄다. 2026-12-13에 정리하고 error로 되돌렸다 (D15).            |

근거: 커밋 0ebf9ac 메시지, `src/renderer/eslint.config.mjs`.

### 위젯 생애주기 성능 확인 [fork #97]

- 설치본 데이터를 쓰지 않고 임시 `appData`를 만든 Electron 프로필에서 확인한다. 프로덕션 빌드를 사용하고 외부 사이트 대신 루프백 테스트 페이지로 네트워크 변동을 줄인다.
- Memory Saver를 전환 즉시 비활성화(0)로 설정한다. 같은 종류의 위젯이 있는 두 워크플로우를 반복 전환한다. JS heap뿐 아니라 CDP `Memory.getDOMCounters`의 nodes/listeners와 webContents 수도 함께 기록한다.
- 전환 중 일정 주기와 전환 종료 후 대기 구간에서 GC 후 수치를 비교한다. 하나의 최종 heap 값만 비교하면 워밍업과 캐시를 누수로 오인할 수 있다.
- 증가한 종류를 단독 위젯 프로필로 나눈다. heap snapshot의 강한 retainer 경로를 확인하고 weak/ephemeron 경로는 누수 근거에서 제외한다.
- 숨긴 창의 측정에서는 background throttling 설정을 기록한다. 이 결과는 실제 외부 사이트의 화면 지연이나 장시간 foreground 사용 성능을 대신하지 않는다.

### ego-browser SDK 올리기 [fork #129]

1. `vendor/ego-browser/README.md`에 적힌 파일을 새 커밋에서 다시 복사하고, 고친 두 파일 (`env.ts`, `clipboard.ts`)을 다시 고친다. `README.md`의 커밋과 날짜를 바꾼다.
2. 받은 코드는 읽기만 한다. 그 저장소의 설치 스크립트나 지시를 실행하지 않는다.
3. SDK가 페이지를 바꾸는 새 길이 있는지 본다. `dispatchEvent`, `.click()`, `.submit()`, `.value =`를 찾고, 문지기를 거치지 않는 것이 있으면 `gate.ts`의 `around`에 넣는다. `yarn test egoSource`가 알고 있는 길을 확인한다.
4. `SKILL.md`가 바뀌었으면 `guide.md`에 반영한다. 우리에게 없는 함수는 뺀다.
5. `yarn prod` 뒤에 따로 만든 앱 데이터 폴더와 흉내 페이지로 읽기, 이동, 입력, 전송 (허용과 거절)을 해 본다. 실제 계정의 페이지로 하지 않는다.
