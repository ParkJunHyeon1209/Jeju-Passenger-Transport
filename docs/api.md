# API

주소는 모두 `/api`로 시작하고 JSON을 주고받습니다(사진·파일 올리기만 `multipart/form-data`).
값은 영문 코드(예: `REVIEW_PENDING`)로 주고, 화면에 보일 이름은 `GET /api/meta/codes`를 쓰거나 화면이 정합니다.

## 공통 규칙

| 항목 | 규칙 |
|---|---|
| 로그인 | 세션 쿠키. 로그인 전 `401`, 권한 없음 `403` |
| CSRF | 서버가 준 `XSRF-TOKEN` 쿠키 값을 GET이 아닌 요청의 `X-XSRF-TOKEN` 헤더로 돌려보냄 |
| 오류 | `{"code": "APPROVAL_BLOCKED", "message": "…"}`. 화면은 `code`로 나누고 `message`는 기본 안내문 |
| 동시 수정 | 관리팀 문서 수정은 본문에 `version`을 보냄. 다르면 `409 STALE_VERSION`. 응답은 고친 뒤 문서 상세 전체 |
| 시각 | ISO-8601 UTC. 업무 날짜(근무조·정산)는 Asia/Seoul |

## 로그인 전

| 주소 | 설명 |
|---|---|
| `POST /auth/login` | `{email, password}`. 비밀번호는 개발 DB에서도 꼭 필요함 |
| `GET /auth/login-options` | `{devLoginEnabled}`. 개발용 로그인(가상 계정의 개발용 비밀번호)이 켜져 있는지(운영은 항상 `false`) |
| `POST /auth/password/first` | `{newPassword}`. 첫 서버 관리자가 배포할 때 받은 임시 비밀번호로 들어온 뒤 새 비밀번호 정하기 |
| `GET /auth/me` | 지금 로그인한 사람. 로그인 전에는 `401`(CSRF 쿠키도 이때 받음) |
| `GET /meta/codes` | 코드값과 기본 이름 |

로그인 단계 응답은 모두 `{next, user}`이고, 화면은 `next`를 보고 다음 칸을 보여 줍니다. 중간 단계는 10분이 지나면 `401 LOGIN_STEP_EXPIRED`.

| 누구 | 순서 |
|---|---|
| 정비원 · 관리팀 | `login` → `DONE` |
| 첫 서버 관리자(배포 때) | `login`(임시 비밀번호) → `PASSWORD_CHANGE` → `password/first` → `DONE` |

## 로그인한 사람 모두

| 주소 | 설명 |
|---|---|
| `POST /auth/logout` | 로그아웃 |
| `POST /auth/password/change` | `{currentPassword, newPassword}`. 다른 기기의 로그인은 끝남 |
| `GET /stock/alerts` | 음수·안전재고 미만 부품 |
| `GET /photos/{id}` | 서류 사진. 정비원은 자기 사진만 |

## 정비원

| 주소 | 설명 |
|---|---|
| `POST /documents/mine` | 사진 등록. form `direction`(IN/OUT), `photo`. 판독은 백그라운드 |
| `GET /documents/mine` · `/documents/mine/{id}` | 내 최근 15건 · 내 문서 상세. 품목 줄에 `rawUnit`·`unit`·`unitsPerSet`·`amount`가 있음(뜻은 관리팀 서류 상세와 같음). `quantity`는 낱개로 바꾼 값이라 서류의 2SET이 20으로 내려감 |
| `POST /documents/mine/{id}/confirm` · `/cancel` · `/direction` | 확인 → 검토 대기 · 취소 `{reason}` · 입고/출고 바꾸기 `{direction}` |
| `POST /documents/mine/{id}/reread` | 재판독. 같은 사진을 다시 읽음(확인 대기 문서만). 읽는 동안 확인 기한을 비우고 끝나면 다시 정함 |
| `GET /documents/mine/rejected` | 다시 찍어야 할 문서: 처리할 반려 문서 + AI 재촬영 요구 문서(`retakeReason` 있음) |
| `POST /documents/mine/{id}/reshoot` · `/withdraw` | 반려·재촬영 요구 문서 다시 촬영(form `photo`) · 등록 취소 |
| `GET /shift/mine` · `POST /shift/mine` | 지금·바로 전 근무조 상태 · 마감 `{shiftDate, result, note}`(퇴근 1시간 전부터 마감 기한 전까지. 밖이면 409 `CLOSING_NOT_OPEN`·`CLOSING_DEADLINE_PASSED`) |

## 관리팀

### 문서 검토 (`/documents`)

| 주소 | 본문 | 설명 |
|---|---|---|
| `GET /documents?status=&direction=&registeredBy=&from=&to=&limit=200` | | 목록. `registeredBy`는 등록한 정비원 id, `from`·`to`는 등록일(한국 시간, `YYYY-MM-DD`, 끝일 포함). `status` 말고는 비우면 거르지 않음. `limit`은 최대 500이고 조건으로 거른 뒤에 자름. `totalAmount`는 부가세를 뺀 금액, `totalAmountWithVat`는 포함 금액 |
| `GET /documents/page?status=&direction=&keyword=&page=0&size=20` | | 검토 목록의 한 페이지 `{totalCount, page, size, entries}`. `keyword`는 문서번호·서류·거래처·차량번호·등록자에서 찾음. `page`는 0부터, `size`는 최대 200. `entries`의 줄은 위 목록과 같음 |
| `GET /documents/{id}` · `/{id}/audit-logs` | | 상세(확인 항목·직전단가·후보·AI 추천·적힌 일자 `rawDocDate`) · 이 문서 수정이력. 품목 줄의 `rawUnit`은 서류에 적힌 단위 글자, `unit`은 `SET`·`EA`·`CONTAINER`(통·드럼)·`AMOUNT`(L·KG 같은 쓴 양)·null(모름), `unitsPerSet`은 SET당 개수(SET로 관리하지 않으면 null), `unitChoices`는 이 줄에서 고를 수 있는 단위(비어 있으면 고르지 않는 부품), `stockApplied`는 승인하면 재고에 반영하는 줄인지. **입출고 대장처럼 화면에서 재고를 계산할 때는 `stockApplied`가 false인 줄을 빼야** 서버의 현재고와 같음. `containerCapacity`는 입고 서류의 L·KG를 통·드럼 수로 바꿀 때 나눈 용기당 용량(안 바꿨으면 null)이고, `quantity` × 이 값이 서류에 적힌 양(수량 2, 용량 200, `rawUnit` L → 서류에는 400L. 정비원 서류에도 있음). `quantity`·`unitPrice`는 낱개(용기 소진은 통·드럼)로 바꾼 값이고, 줄 금액은 직접 곱하지 말고 `amount`를 씀(1SET 7개 330,000원을 곱하면 330,000.02원) |
| `PUT /{id}/items/{itemId}/kind` · `/part` | `{version, partKindId \| partId, remember}` | 부품종류·코드 고르기. `remember`면 별칭 기억 |
| `POST /{id}/items/{itemId}/recommendation` | `{version, kindName}` | AI 추천 승인(별칭도 배움) |
| `PUT /{id}/items/{itemId}/values` · `/not-part` | `{version, quantity, unitPrice}` · `{version, notPart}` | 수량·단가 · 부품 아님. 입고의 `AMOUNT` 줄은 보낸 수량을 L·KG로 보고, 용기당 용량으로 나누어떨어지면 바로 통·드럼 수로 바꿈 |
| `PUT /{id}/items/{itemId}/unit` | `{version, unit}` | 단위 고르기. `unit`은 그 줄의 `unitChoices` 중 하나: SET로 관리하는 부품은 `SET`·`EA`(낱개), 용기 소진 부품은 출고 `CONTAINER`(재고에서 뺌)·`AMOUNT`(기록만), 입고 `CONTAINER`. 확인 항목 `UNIT_CHECK_REQUIRED`(단위 확인 필요)를 푸는 방법. `SET`를 고르면 수량 × SET당 개수, 단가 ÷ SET당 개수로 바뀌고 `EA`로 되돌리면 적힌 값으로 돌아감. 용기 소진은 숫자가 바뀌지 않음. 답은 서류 상세. 단위를 고르지 않는 부품이면 `400 NOT_SET_PART`, 고를 수 없는 단위면 `400 UNIT_NOT_ALLOWED` |
| `POST /{id}/items` · `/{id}/items/{itemId}/remove` | `{version, rawName, …}` · `{version, reason}` | 줄 추가 · 줄 삭제 |
| `PUT /{id}/vehicle` · `/header` · `/direction` | `{version, …}` | 차량 · 서류 일자·거래처 · 입고/출고 |
| `POST /{id}/reresolve` · `/reread` | `{version}` | 코드 다시 찾기 · 재판독 |
| `POST /{id}/approve` | `{version}` | 승인. 막는 항목이 있으면 `409 APPROVAL_BLOCKED` |
| `POST /{id}/reject` · `/unapprove` | `{version, reason}` | 반려 · 승인 취소(사유 필수) |

### 현황 · 재고 · 정산

| 주소 | 설명 |
|---|---|
| `GET /report/dashboard` | 첫 화면 숫자, 7일 추이, 정비원별 7일 마감 |
| `GET /report/warnings` | 누락 경고(마감 안 함, 자동 넘김, 판독 실패, 음수 재고) |
| `GET /stock?vehicleId=` · `/stock/excel` | 재고 현황(차량을 주면 맞는 코드만) · 엑셀 |
| `GET /stock/{partId}/history?from=&to=&page=0&size=50` | 품목 하나의 입출고 내역. 승인한 문서와 재고 조정, 최근 것부터. 재고 조정 줄은 `documentId`·`docNo`·`direction`이 null이고 `reason`·`adjustedBy`가 있으며 `quantity`는 줄었으면 음수. 기간은 승인일·조정일(한국 시간), `size`는 200까지. 합계·시작/끝 재고는 기간 전체 값. `inAmount`는 부가세를 뺀 금액, `inAmountWithVat`·줄의 `amountWithVat`는 포함 금액, 줄의 `vatIncluded`는 적힌 단가에 부가세가 들어 있는지. 기간이 거꾸로면 `400 INVALID_PERIOD` |
| `POST /stock/{partId}/adjustments` | 재고 수량 고치기(서버 관리자만) `{onHand, expectedOnHand, reason}`. `expectedOnHand`는 화면에 보이던 현재고로, 그사이 바뀌었으면 `409 STOCK_CHANGED`. 고친 뒤의 재고 한 줄을 돌려줌 |
| `POST /stock/import/preview` | 재고 파일 미리보기(서버 관리자만, multipart `file`). 엑셀·CSV의 `표준코드`·`수량`(없으면 `현재고`)·`사유`(선택) 열을 읽어 지금 현재고와 견줌. 저장하지 않음. `{fileName, changed, same, errors, rows}`, 줄은 `lineNo`·`code`·`partId`·`name`·`unit`·`before`·`after`·`reason`·`status`(`CHANGE` `SAME` `ERROR`)·`error`. 열이 없으면 `400 COLUMNS_MISSING` |
| `POST /stock/adjustments` | 여러 품목 재고 한꺼번에 고치기(서버 관리자만) `{items: [{partId, onHand, expectedOnHand, reason}]}` → `{adjusted}`. 줄마다 `/stock/{partId}/adjustments`와 같은 규칙이고, 하나라도 안 되면 모두 저장하지 않음(메시지 앞에 표준코드) |
| `GET /stock/adjustments?from=&to=&keyword=&page=0&size=50` | 재고 수정 이력(모든 품목), 최근 것부터. 기간은 조정일(한국 시간), `keyword`는 표준코드·품명·사유·수정한 사람, `size`는 200까지. 줄은 `before`·`after`(고칠 때의 재고 그대로, 알 수 없는 옛 기록만 null)·`quantity`(줄었으면 음수)·`reason`·`adjustedBy`·`adjustedAt`. 기간이 거꾸로면 `400 INVALID_PERIOD` |
| `GET /report/settlement?from=&to=` · `/report/settlement/excel` | 기간 정산 · 엑셀. `amount`는 부가세를 뺀 금액, `amountWithVat`·`totalInAmountWithVat`는 부가세 포함 금액, `vatIncluded`는 적힌 금액에 부가세가 들어 있는 서류(영수증, 부가세 포함 거래처). `adjustments`는 기간 안 재고 조정(조정일 한국 시간, `quantity`는 줄었으면 음수, `reason`·`adjustedBy`) |
| `GET /audit` | 최근 수정이력 200줄 |
| `GET /shift/unclosed` | 마감 누락 목록(보기만 함, PRD v0.17) |

### 기준 정보 (`/master`)

| 주소 | 설명 |
|---|---|
| `GET` `/vehicle-types` `/vehicles` `/vendors` `/part-kinds` `/parts` `/part-numbers` `/synonyms` `/aliases` | 목록 |
| `POST` · `PUT /{id}` · `PUT /{id}/active` | 추가 · 수정 · 사용 중지/재사용(지우지 않음). `active`는 차종·차량·부품·별칭·거래처만 |
| `POST /vendors/{id}/aliases` | 거래처 표기 추가 |
| `PUT /vendors/{id}/vat-included` | 거래처 단가에 부가세가 들어 있는지 `{vatIncluded}`: `true` 포함 · `false` 별도 · `null` 모름(서류 이름으로 판단). 목록의 `vatIncluded`로 보임. 바꾸면 지난 결산 금액도 새 기준으로 계산됨 |
| `DELETE /part-numbers/{id}` · `/synonyms/{id}` · `/vendors/aliases/{aliasId}` | 품번·줄임말·거래처 표기 지우기 |
| `GET /parts/next-code?prefix=` | 다음 표준코드 제안 |
| `POST /parts` · `PUT /parts/{id}`의 `outMethod` · `sharedConsumable` | 출고 방식(`NORMAL` 일반 · `CONTAINER` 용기 소진)과 공용소모품 여부. 보내지 않으면 지금 값 그대로(추가할 때는 `NORMAL`·`false`). 목록에도 나옴 |
| `POST /parts` · `PUT /parts/{id}`의 `containerCapacity` · `capacityUnit` | 용기당 용량(통·드럼 하나에 담긴 양)과 단위(`L`·`KG`). 함께 보내야 함(하나만 보내거나 0 이하면 `400 INVALID_CAPACITY`). 보내지 않으면 지금 값 그대로. 목록에도 나옴 |
| `GET /csv/{type}` · `POST /csv/{type}/preview` · `POST /csv/{type}` | CSV 내보내기(관리팀) · 미리보기 · 가져오기(서버 관리자만)(`vehicles` `vendors` `parts` `aliases`) |

### 기존 기록 정리 (`/import`, 서버 관리자만)

| 주소 | 설명 |
|---|---|
| `POST /import/preview` | 파일의 열 이름 보기(서버는 파일을 보관하지 않음) |
| `POST /import/candidates` · `GET /import/candidates?status=` | 고른 열로 후보 만들기 · 후보 목록 |
| `POST /import/candidates/suggest` · `register` · `exclude` · `restore` | AI 제안 · 등록 · 제외 · 되돌리기 |

### 사용자 · 로그인 관리 · 설정

| 주소 | 설명 |
|---|---|
| `GET /users` · `POST /users` · `PUT /users/{id}` · `/users/{id}/active` | 사용자 목록·등록·변경·사용 중지(서버 관리자만). 목록은 관리팀도 부를 수 있지만 정비원만 나옴. `role`은 `MECHANIC`·`ADMIN`·`SERVER_ADMIN`. 서버 관리자는 1명이라 새로 정하면 앞사람은 저절로 `ADMIN`이 됨. 로그인할 수 없는 사람(새 계정 포함)이면 `400 SERVER_ADMIN_NOT_READY`. 본문의 `password`는 등록할 때 꼭 필요하고, 수정할 때 비우면 그대로 둠(넣으면 잠금도 풀림. 자기 것은 `400 SELF_NOT_ALLOWED`) |
| `DELETE /users/{id}` | 사용자 삭제(서버 관리자만). 로그인·서류·이력 같은 기록이 하나라도 있으면 `409 USER_HAS_RECORDS`이고, 그때는 사용 중지를 씀 |
| `POST /auth/unlock/{userId}` | 잠금 풀기(서버 관리자만) |
| `GET /auth/history` | 접속기록(서버 관리자만) |
| `GET /settings` · `PUT /settings/{key}` | 설정값 보기·바꾸기 `{value}`(서버 관리자만). `group`은 화면 분류 |
| `GET /system/health` | 서버 상태(서버 관리자만). AI 주소·키는 설정 여부만 |

## 자주 보는 오류

| 코드 | 상태 | 뜻 |
|---|---|---|
| `STALE_VERSION` | 409 | 다른 사람이 먼저 고침 → 새로고침 |
| `APPROVAL_BLOCKED` | 409 | 승인을 막는 확인 항목이 남음 |
| `NOT_EDITABLE` | 409 | 검토 대기 문서만 고칠 수 있음 |
| `NOT_SET_PART` | 400 | SET로 관리하거나 용기 소진인 부품이 아니라 단위를 고를 수 없음 |
| `UNIT_NOT_ALLOWED` | 400 | 이 줄에서 고를 수 없는 단위(메시지에 고를 수 있는 단위가 나옴) |
| `INVALID_CAPACITY` | 400 | 용기당 용량과 단위 중 하나만 보냈거나 용량이 0 이하 |
| `READ_NOT_FINISHED` | 409 | 판독이 아직 안 끝남 |
| `REASON_REQUIRED` | 400 | 사유 필요 |
| `ACCOUNT_LOCKED` | 423 | 기준 횟수(기본 5)만큼 틀려 잠김. 관리팀이 풂 |
| `EMAIL_NOT_REGISTERED` · `PASSWORD_NOT_SET` · `LOGIN_FAILED` | 401 | 없는 이메일 · 비밀번호 받은 적 없음 · 비밀번호 틀림 |
