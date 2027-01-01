### 개발 문서 색인

Claude (AI 작업자)가 코드를 고치기 전에 읽는 개발 문서다. 사용자용 설명은 `docs/GUIDE.md`, 기능별 변경 이력은 `docs/CHANGES.md`에 있다.

이 폴더에는 여러 파일에 걸친 흐름, 외부 사실, 함정, 결정의 까닭, 절차를 둔다. 선언 하나가 지킬 제약은 그 선언의 docstring에 있다.

#### 문서 목록

| 문서                                       | 내용                                                                                                                                                |
|--------------------------------------------|-----------------------------------------------------------------------------------------------------------------------------------------------------|
| [overview.md](overview.md)                 | 앱 전체 구조: 포크 이력, 기술 스택, 디렉터리, 레이어와 DI, 창과 프로세스, IPC, 상태와 저장, main 기능 지도, 빌드, 테스트, 보안 경계                 |
| [features-core.md](features-core.md)       | renderer 앱 기능별 코드 지도: 프로젝트, 워크플로우, worktable 레이아웃, 위젯 생애주기, 팔레트, 셸프, 메뉴, 단축키, 설정, Memory Saver, Analytics 등 |
| [features-widgets.md](features-widgets.md) | 위젯 시스템과 위젯 13종의 코드 지도                                                                                                                 |
| [webpage-ai.md](webpage-ai.md)             | Webpage의 AI: 말과 조각이 가는 길, 문지기, 포커스 지키기의 흐름                                                                                     |
| [pitfalls.md](pitfalls.md)                 | 코드를 바꿀 때 다시 밟을 수 있는 함정과 제약 (주제별)                                                                                               |
| [decisions.md](decisions.md)               | 설계 결정 기록: 결정, 이유, 버린 대안, 상태                                                                                                         |
| [procedures.md](procedures.md)             | 반복 작업 절차: 검증, 새 위젯 추가, 릴리스, upstream 병합                                                                                           |

#### 작업별 읽을 문서

| 작업                                                                       | 읽을 문서와 섹션                                                                                                                                                   |
|----------------------------------------------------------------------------|--------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| 새 위젯 추가                                                               | procedures.md "새 위젯 추가", features-widgets.md "위젯 시스템 구조", pitfalls.md                                                                                  |
| 기존 위젯 수정                                                             | features-widgets.md의 해당 위젯 섹션, pitfalls.md                                                                                                                  |
| Webpage의 AI 수정 (`webpageAi/`, `aiChat.ts`, `aiPanel.tsx`)               | webpage-ai.md, decisions.md D100과 D101, pitfalls.md "webview와 Webpage 위젯"                                                                                      |
| 앱 기능 수정 (레이아웃, 워크플로우, 프로젝트, 팔레트, 셸프, 메뉴, 설정 등) | features-core.md의 해당 섹션, pitfalls.md                                                                                                                          |
| main 기능이나 IPC 채널 추가                                                | overview.md "새 IPC 기능 추가 경로", overview.md "main 프로세스 기능 지도". 위젯이 쓸 API 모듈이면 features-widgets.md "새 위젯 API 모듈 추가 체크리스트"도 읽는다 |
| 영구 상태의 형태나 저장 방식 변경                                          | overview.md "상태 관리와 저장", features-core.md "영속 범위", pitfalls.md, decisions.md                                                                            |
| 렌더링 성능 문제                                                           | features-core.md "view model과 useAppState", pitfalls.md                                                                                                           |
| 릴리스                                                                     | procedures.md "릴리스"                                                                                                                                             |
| upstream 새 버전 병합                                                      | procedures.md "upstream 병합", overview.md "앱 개요와 포크 이력"                                                                                                   |
| 기존 동작이나 설계를 뒤집는 변경                                           | decisions.md를 먼저 읽는다                                                                                                                                         |
| 특정 기능의 도입 배경과 상세 이력                                          | `docs/CHANGES.md`의 해당 섹션 (문서 안의 `#N`)                                                                                                                     |

#### 출처 표시

| 표시                       | 뜻                                                                  |
|----------------------------|---------------------------------------------------------------------|
| `[upstream]`               | upstream `v2.8.0-beta`에 이미 있던 것                               |
| `[fork #N]`                | 포크가 추가한 것. N은 `docs/CHANGES.md` 섹션 번호                   |
| `[upstream, fork #N 변경]` | upstream 것을 포크가 바꾼 것                                        |
| `[fork]`                   | 대응하는 CHANGES 섹션이 없는 포크 변경                              |
| (추정)                     | 코드나 기록에서 도출한 추론. 실행으로 확인하지 않음                 |
| (기록 없음)                | 이유가 코드, 주석, 커밋, CHANGES 어디에도 기록되지 않음             |
| (로컬 기록)                | 저장소 밖의 작업 기록에만 있는 사실. 저장소 안에서는 확인할 수 없음 |
| docstring의 `ponytail:`    | 알고도 남겨 둔 한계. 더 완전한 방법이 비용이나 위험 때문에 빠졌다   |

판정 기준은 `git diff --name-status v2.8.0-beta`다. 이 목록에 없는 파일은 upstream 그대로다.

#### 갱신 규칙

- 사실 하나는 한곳에만 적는다. 코드만 보고 알 수 있는 것은 적지 않는다.
- 근거는 경로와 심볼 이름으로 단다. 줄 번호는 쓰지 않는다. 경로, 이름, 결정 번호가 실제로 있는지는 `yarn check:docs`가 본다.
- 지운 기능에 관한 줄에는 "제거됨"을 적는다. 그래야 검사가 옛 이름을 기록으로 본다.

| 변경                                                                   | 고칠 문서                                                                             |
|------------------------------------------------------------------------|---------------------------------------------------------------------------------------|
| 기능 추가, 동작 변경                                                   | features-core.md 또는 features-widgets.md (CHANGES.md와 README.md 규칙은 `CLAUDE.md`) |
| 구조 변경 (레이어, IPC, 저장 경로와 형식, 빌드 구성, 주요 의존성 버전) | overview.md                                                                           |
| 새로 발견한 함정, 버그의 근본 원인                                     | pitfalls.md                                                                           |
| 설계 선택, 대안 기각, 기존 결정 대체                                   | decisions.md (대체된 항목은 지우지 않고 상태를 바꾼다)                                |
| 절차 변경 (CI/CD, 릴리스, 병합)                                        | procedures.md                                                                         |
