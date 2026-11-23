# 익명 사용 데이터 전송 계획

상태: 계획만 작성. 착수하지 않음 (급하지 않음). 작성일 2026-11-22, 기준 버전 2.8.0-swh.36.

**Goal:** 사용자가 동의하면 설치본이 하루 1회 익명 집계 데이터를 구글폼으로 보낸다. 설정 화면에서 보내는 내용을 그대로 보여 준다.

**참고한 사례:** 다른 앱의 "Share anonymous usage data" 설정. 하루 1회, 사용 기능과 개수, 시스템, 버전만 보내고, 보내는 내용을
"What we send"에서 글자 그대로 보여 준다.

## Problem

- 개발자가 AceDeck 사용 현황 (활성 설치 수, 버전 분포, 위젯 사용)을 알 방법이 없다.
- 지금 있는 텔레메트리는 D53 결정에 따라 로컬 전용이다 (`freeter-data/telemetry/`). 이 데이터에는 창 제목, 검색어, 방문 URL, 연 파일이
  들어 있어서 그대로 외부로 보낼 수 없다.

## 수신 방식: 구글폼

- 선택 이유: 서버를 만들고 운영할 필요가 없고 비용이 없다. 응답이 구글 시트에 쌓여 필터와 피벗으로 바로 집계할 수 있다.
- 동작: main 프로세스가 폼의 `formResponse` URL로 `entry.<번호>=<JSON 문자열>`을 POST한다. main에서 보내므로 CORS 제한이 없다.
- 버린 대안: 직접 만든 수신 서버 (호스팅과 운영이 필요하다).
- 주의:
  - `formResponse` POST는 구글이 공개 API로 문서화한 방법이 아니다. 구글이 동작을 바꾸면 전송이 멈출 수 있다.
  - 폼 주소가 코드에 들어가므로 누구나 가짜 응답을 보낼 수 있다 (인증 없는 자체 서버도 같다).
  - 응답에 IP는 남지 않지만 구글 서버는 요청 IP를 본다. 설정 설명에 "Google Forms로 전송"을 밝힌다.
  - 시트 하나의 셀 수에 한도가 있다. 사용자 규모에서는 문제가 되지 않을 것으로 추정한다.

### 사전 준비 (사람 작업)

1. 구글폼을 만들고 "장문형" 질문 하나를 둔다.
2. 폼 설정에서 "로그인 필요"와 "응답 1회로 제한"을 끈다. 둘 중 하나라도 켜져 있으면 POST가 실패한다.
3. 폼의 `formResponse` URL과 질문의 `entry.<번호>`를 확인해 코드 상수로 넣는다 (`releaseRepo`처럼 main infra 상수).

## 전송 내용 (가정, 착수 때 확정)

설치 ID는 넣지 않는다. 설치 하나가 하루 최대 1회 보내므로 하루 행 수가 일일 활성 설치 수와 거의 같다.

```json
{
  "v": 1,
  "app": "2.8.0-swh.36",
  "os": "win32", "osVer": "10.0.22621",
  "projects": 3, "workflows": 12, "widgets": 40,
  "widgetTypes": { "webpage": 10, "note": 8, "terminal": 4 },
  "localAnalytics": false
}
```

- 이름, 경로, URL, 위젯 설정 값, 내용은 넣지 않는다.
- 앱 버전은 `productInfo.version`, OS는 renderer `processProvider.getProcessInfo().os`에서 얻는다. 미리보기와 전송이 같은 JSON이 되도록
  payload 전체를 renderer에서 만든다.

## Solution

| 단계 | 작업 | 검증 |
|---|---|---|
| 1 | payload 생성 순수 함수 `src/renderer/base/usageReport.ts` (app state, 버전, OS → JSON) | 단위 테스트: 개수, 위젯 타입별 집계, 문자열 필드가 들어가지 않음 |
| 2 | 동의 설정: `AppConfig`에 최상위 boolean `usageReport` 추가, 기본값 `false` (`createUiState`). 중첩 객체를 쓰지 않아 한 단계 병합으로 기존 설치에도 기본값이 적용된다 | 저장된 기존 state 로드 테스트에서 `false` |
| 3 | AI 변경 금지: `src/renderer/application/useCases/ai/actions/settingsActions.ts`에서 `telemetry`처럼 `usageReport`를 뺀다 | settingsActions 테스트 케이스 추가 |
| 4 | 설정 화면: `applicationSettings.tsx`의 "Privacy & AI"에 "Share Anonymous Usage Data" 행 추가. 아래에 `<details>`로 "What we send"를 두고 1단계 JSON을 그대로 보여 준다. 기존 "Usage Analytics (Local Only)" 설명은 "이 데이터는 업로드하지 않는다"는 뜻으로 고쳐 두 기능을 구분한다 | 컴포넌트 테스트: 미리보기 JSON과 전송 JSON이 같다 |
| 5 | main 전송: IPC 채널 `freeter:usage-report:send`, controller, use case, provider (`net.fetch`로 POST, 시스템 프록시를 따른다). use case 판단 순서는 아래 목록 | use case 단위 테스트: 각 조건, 실패 후 재시도 |
| 6 | renderer 예약: 시작 10초 뒤 1회, 이후 1시간마다 동의를 확인하고 IPC 호출. 하루 1회 제한은 main이 맡는다 | 타이머 테스트: 동의가 꺼져 있으면 호출하지 않음 |
| 7 | 실제 확인: 설치본을 빌드해 실행하고 구글 시트에 행이 하나 생기는지 본다 | 시트 확인 |
| 8 | 문서: `decisions.md`에 새 결정 (로컬 텔레메트리와 외부 전송 분리) 추가, D53에 참조. `features-core.md`, `overview.md` (보안 경계), `CHANGES.md`, `README.ko.md`, `README.md` 갱신 | `yarn test`, `yarn test:typecheck`, `yarn lint` |

5단계 main use case의 판단 순서:

1. 설치본 (`app.isPackaged`)이 아니면 보내지 않는다. 업데이트 확인 (`src/main/index.ts`의 `checkForUpdateUseCase` 배선)과 같은 기준이다.
2. payload의 크기와 형식을 검사한다. renderer에서 온 데이터가 외부로 나가는 경계이기 때문이다.
3. `appDataStorage`의 마지막 전송 날짜가 오늘이면 보내지 않는다.
4. 전송에 성공했을 때만 오늘 날짜를 저장한다. 타이머에서 실행되므로 reject하지 않는다 (`checkForUpdate.ts`와 같은 방식).

## Impact

- 동작 변경: 기본값이 꺼짐이라 사용자가 켜기 전에는 아무것도 바뀌지 않는다. 켜면 설치본이 하루 1회 Google로 요청을 보낸다.
  `yarn dev`, `yarn prod:run`은 보내지 않는다.
- 성능: 1시간마다 IPC 1회, 하루 HTTP 요청 1회, payload 수백 바이트. 영향은 무시할 수준으로 추정한다.
- 리스크:
  - 비공식 경로라 구글이 바꾸면 전송이 조용히 멈춘다. 앱 동작에는 영향이 없다.
  - 폼 설정이 잘못되면 구글이 로그인 페이지를 200으로 돌려줄 수 있고, 앱은 이를 성공으로 판단한다. 7단계 실제 확인으로 잡는다.
  - 폼 주소 공개로 가짜 응답이 들어올 수 있다. 집계할 때 감안한다.

## 착수 때 확정할 것

- 설치 ID 사용 여부 (현재 가정: 쓰지 않음).
- 전송 필드 목록.
- 설정 행의 영어 문구와 Google Forms 고지 문구.
