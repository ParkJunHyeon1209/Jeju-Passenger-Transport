package com.jeju.inventory.setting;

import java.util.EnumSet;
import java.util.Set;

/**
 * 코드 밖에서 바꿀 수 있는 업무 기준값(PRD 8장 설정 가능성, A-15).
 * 값은 settings 테이블에 두고, 비어 있으면 여기의 기본값을 쓴다("프롬프트는 settings에 두고 비면 코드 기본값").
 * 기본값은 DB v3 설정 탭 값을 옮긴 것(시뮬레이션 판독결과만 DB v4 거래처·품명으로 바꿈). 비밀값(API 키)은 여기 두지 않고 환경변수 APP_AI_API_KEY 로 받는다.
 */
public enum SettingKey {

    PRICE_TOLERANCE_PERCENT("price.tolerance_percent", "11", Type.INT, Group.REVIEW,
            "단가 오차 기준(%). 입고 단가가 직전단가와 이 비율보다 많이 다르면 단가 오차로 표시(승인은 막지 않음)"),
    DATE_CHECK_DAYS("date_check.days", "30", Type.INT, Group.REVIEW,
            "일자 확인 기준(일). 서류 일자가 등록일과 이 일수보다 멀면 일자 확인으로 표시(승인은 막지 않음)"),
    SHIFT_DAY_START("shift.day_start", "04:30", Type.TIME, Group.SHIFT,
            "주간 근무조 시작 시각(가정: 주간 04:30~14:00). 주간 정비원이 이 시각 전에 등록한 출고는 전날 근무조로 셈"),
    SHIFT_NIGHT_START("shift.night_start", "14:00", Type.TIME, Group.SHIFT,
            "야간 근무조 시작 시각(가정: 야간 14:00~24:00). 야간 정비원이 이 시각 전에 등록한 출고는 전날 근무조로 셈. "
                    + "주간 근무조는 이 시각 1시간 전부터 마감할 수 있음"),
    CLOSING_DEADLINE_TIME("closing.deadline_time", "07:00", Type.TIME, Group.SHIFT,
            "마감 미확인 표시 시각. 근무조 날짜 다음 날 이 시각까지 마감이 없으면 누락 경고에 마감 미확인으로 표시"),
    MECHANIC_CONFIRM_MINUTES("mechanic.confirm_minutes", "3", Type.INT, Group.SHIFT,
            "정비원 확인 기한(분). 판독이 끝나고 이 시간이 지나도록 확인하지 않으면 관리팀 검토 대기로 자동으로 넘어감(M-06)"),
    CLOSING_CHECK_START_DATE("closing.check_start_date", "2026-11-25", Type.DATE, Group.SHIFT,
            "마감 확인 시작일. 이 날짜부터의 근무조만 마감 미확인으로 표시. 운영 시작일로 바꿈"),
    STOCK_OPENING_BASE_DATE("stock.opening_base_date", "2026-11-25", Type.DATE, Group.REVIEW,
            "기초재고 기준일(부품 기초재고가 어느 시점 값인지). 가정 값이며 운영 시작 전에 확정"),
    IN_DOC_NAMES("reading.in_doc_names", "거래명세서,거래명세표,영수증", Type.LIST, Group.READING,
            "입고 서류 이름. 판독한 문서종류에 이 이름이 들어 있으면 입고 서류로 봄(쉼표로 구분)"),
    OUT_DOC_NAMES("reading.out_doc_names", "정비일지", Type.LIST, Group.READING,
            "출고 서류 이름. 판독한 문서종류에 이 이름이 들어 있으면 출고 서류로 봄(쉼표로 구분)"),
    VAT_INCLUDED_DOC_NAMES("reading.vat_included_doc_names", "영수증", Type.LIST, Group.READING,
            "부가세가 이미 들어 있는 서류 이름. 판독한 문서종류에 이 이름이 들어 있으면 적힌 금액에 부가세를 더하지 않음(쉼표로 구분). "
                    + "바꾸면 지난 결산 금액도 새 기준으로 계산됨"),
    // 여기 SIMULATION은 개발·시험용. 실제 서버의 기본값은 AI다(application-prod.yml의 app.reading.default-mode)
    READING_MODE("reading.mode", "SIMULATION", Type.MODE, Group.READING,
            "판독 모드: AI 또는 SIMULATION. 실제로 쓰는 서버는 AI로 둠. "
                    + "SIMULATION이면 사진을 읽지 않고 정해 둔 시험용 결과를 씀(개발·시험 환경 기본값)"),
    SIMULATION_RESULT_IN("reading.simulation_result_in",
            "{\"문서종류\":\"거래명세서\",\"거래처\":\"제주새한상사\",\"일자\":\"2026-11-20\",\"차량번호\":null,\"작업자\":null,"
                    + "\"판독상태\":\"성공\",\"품목\":[{\"원문품명\":\"챔버 FR 에어로시티\",\"품번\":null,\"수량\":4,\"단가\":48000},"
                    + "{\"원문품명\":\"구리스\",\"품번\":null,\"수량\":2,\"단가\":18000},"
                    + "{\"원문품명\":\"에어 필타\",\"품번\":null,\"수량\":3,\"단가\":23000},"
                    + "{\"원문품명\":\"운반비\",\"품번\":null,\"수량\":1,\"단가\":5000}]}",
            Type.JSON, Group.READING,
            "시뮬레이션 판독결과(입고). 거래처는 DB v4 실제 거래처 표기(제주새한상사 → 새한상사), 품목은 줄마다 바로 연결·후보·부품 아님이 섞이게 둔 시험용 값"),
    SIMULATION_RESULT_OUT("reading.simulation_result_out",
            "{\"문서종류\":\"정비일지\",\"거래처\":null,\"일자\":\"2026-12-09\",\"차량번호\":\"79아3172\",\"판독상태\":\"성공\","
                    + "\"품목\":[{\"원문품명\":\"E/OIL\",\"품번\":null,\"단위\":\"L\",\"수량\":18,\"단가\":null},"
                    + "{\"원문품명\":\"오일필타\",\"품번\":null,\"수량\":1,\"단가\":null},"
                    + "{\"원문품명\":\"브레끼 라이닝\",\"품번\":null,\"수량\":1,\"단가\":null},"
                    + "{\"원문품명\":\"와이퍼 고무\",\"품번\":null,\"수량\":2,\"단가\":null}]}",
            Type.JSON, Group.READING,
            "시뮬레이션 판독결과(출고). 개발용으로 새로 만든 정비일지 예시(79아3172 = NEW BS106 2017년식, 디젤)"),
    LOGIN_MAX_FAILURES("login.max_failures", "5", Type.INT, Group.LOGIN,
            "로그인 잠금 기준(번). 비밀번호를 이만큼 연달아 틀리면 잠기고, 서버 관리자가 풀어야 다시 들어올 수 있음"),
    LOGIN_TEMP_PASSWORD_HOURS("login.temp_password_hours", "72", Type.INT, Group.LOGIN,
            "첫 서버 관리자의 임시 비밀번호 사용 기간(시간). 서버를 처음 배포할 때만 씀"),
    LOGIN_IDLE_MINUTES_ADMIN("login.idle_minutes_admin", "30", Type.INT, Group.LOGIN,
            "관리팀 자동 로그아웃(분). 이 시간 동안 화면을 쓰지 않으면 로그아웃됨"),
    LOGIN_IDLE_MINUTES_MECHANIC("login.idle_minutes_mechanic", "720", Type.INT, Group.LOGIN,
            "정비원 자동 로그아웃(분). 720분 = 12시간. 근무조마다 한 번만 로그인하면 되게 길게 둠"),
    LOGIN_HISTORY_DAYS("login.history_days", "365", Type.INT, Group.LOGIN,
            "접속기록 보관 기간(일). 지난 기록은 매일 지움. 1년보다 짧게 둘 수 없음"),
    READING_LOG_DAYS("reading.log_days", "365", Type.INT, Group.LOGIN,
            "판독로그(AI 응답 원문) 보관 기간(일). 지난 원문은 매일 지움. 문서와 사진은 지우지 않음"),
    IMPORT_MAX_ROWS("import.max_rows", "5000", Type.INT, Group.LOGIN,
            "엑셀·CSV 한 번에 올릴 수 있는 줄 수(기존 기록 정리, 기준 정보 가져오기)"),
    AI_BASE_URL("ai.base_url", "", Type.URL, Group.AI,
            "AI 서버 주소(OpenAI 호환, 예: https://xxxx.ngrok-free.dev/v1). 엔드포인트 /chat/completions. 공개 저장소라 기본값은 비워 둠"),
    AI_MODEL("ai.model", "qwen3.8-27b", Type.STRING, Group.AI, "AI 모델(사진 입력 가능 모델)"),
    // 한 장에 품목이 24줄까지 나오고 줄마다 차량번호가 붙어 2000이면 답이 잘릴 수 있다(2026-12-21). 개발 DB 값은 V10이 바꾼다
    AI_READ_MAX_TOKENS("ai.read_max_tokens", "4000", Type.INT, Group.AI, "판독 max_tokens"),
    AI_RECOMMEND_MAX_TOKENS("ai.recommend_max_tokens", "500", Type.INT, Group.AI, "추천 max_tokens"),
    AI_TIMEOUT_SECONDS("ai.timeout_seconds", "90", Type.INT, Group.AI, "AI 호출 타임아웃(초). R-09 예시 값"),
    AI_RETRY_COUNT("ai.retry_count", "1", Type.INT, Group.AI, "AI 호출 실패 시 다시 시도하는 횟수. R-09 예시 값"),
    AI_READ_PROMPT("ai.read_prompt",
            "당신은 버스 정비 부품 서류 판독기입니다. 사진에서 보이는 글자만 옮기고 추측하거나 고치지 않습니다. "
                    + "오타처럼 보여도 적힌 그대로 씁니다. 읽을 수 없는 칸은 빈 문자열로 둡니다. 사람 이름은 옮기지 않습니다. "
                    + "결과는 JSON 하나만 출력합니다. 형식: {\"문서종류\":\"거래명세서|영수증|정비일지\",\"거래처\":\"\",\"차량번호\":\"\","
                    + "\"일자\":\"\",\"판독상태\":\"성공|일부|실패\",\"실패사유\":\"\",\"품목\":[{\"차량번호\":\"\",\"원문품명\":\"\",\"품번\":\"\","
                    + "\"단위\":\"\",\"수량\":0,\"단가\":0,\"금액\":0}]}. 거래처는 공급자(판매한 쪽) 상호입니다. 공급받는자(제주여객) 칸은 거래처가 아닙니다. "
                    + "일자는 서류에 적힌 글자 그대로 씁니다(예: 12/3, 2026.12.03). 적혀 있지 않은 연도는 붙이지 않습니다. "
                    // 영수증의 금액(수량×단가)이 단가 칸에 들어가던 것을 막는다. 나누기는 서버가 한다(UnitPriceFromAmount, 2026-12-18).
                    // 개발 DB에 저장된 지시문은 V8이 같은 문장을 넣는다
                    + "수량·단가·금액은 쉼표 없는 숫자로 쓰고, 읽을 수 없으면 null로 씁니다. "
                    + "줄마다 금액(수량×단가) 칸이 있으면 그 숫자를 금액에 씁니다. 단가 칸 없이 금액만 적힌 서류(영수증 등)는 "
                    + "금액에만 쓰고 단가는 null로 둡니다. 직접 나누어 계산하지 않습니다. "
                    // SET로 오는 부품은 단위를 보고 낱개로 환산한다(DocumentItem, DB v4.2). 단위를 지어내면 수량이 몇 배로 바뀌므로
                    // 적힌 그대로만. 개발 DB에 저장된 지시문은 V14가 같은 문장을 넣는다
                    + "수량 바로 뒤나 단위 칸에 적힌 단위(예: SET, 세트, BOX, 개, EA, 통, 드럼, L, KG)는 품목의 단위에 적힌 그대로 쓰고, "
                    + "적혀 있지 않으면 빈 문자열로 둡니다. 단위를 짐작해서 채우지 않습니다. "
                    + "운반비·공임 같은 줄도 빼지 않습니다. "
                    // 실제 정비일지·메모는 한 장에 차량이 3~13대라, 품목마다 그 줄의 차량번호를 받아 차량마다 서류를 나눈다
                    // (DocumentReadApplier, 2026-12-21). 번호를 고치거나 위 줄 번호를 채우면 다른 차량의 부품이 되므로 적힌 그대로만.
                    // 개발 DB에 저장된 지시문은 V10이 같은 문장을 넣는다
                    + "정비일지·메모 한 장에 차량이 여러 대 적혀 있을 수 있습니다. 그 줄에 적힌 차량번호를 품목의 차량번호에 "
                    + "적힌 글자 그대로 쓰고, 원문품명에는 넣지 않습니다(예: 3225: 후왕벨트 2개 → 차량번호 3225, 원문품명 후왕벨트). "
                    + "번호가 이상하게 읽혔어도(예: 30%:) 고치지 말고 차량번호에 그대로 씁니다. "
                    + "번호가 없는 줄은 빈 문자열로 두고 위 줄의 번호를 옮겨 적지 않습니다. 품목은 서류의 위에서 아래 순서로 씁니다. "
                    + "한 줄에 부품이 두 개면 품목도 두 개로 나눕니다(예: 밧데리 교환. 그리스 → 밧데리, 그리스). "
                    + "품목을 하나도 못 읽으면 판독상태는 실패, 일부 칸만 못 읽으면 일부입니다. /no_think",
            Type.TEXT, Group.AI, "AI가 서류를 읽는 규칙. 사람 이름은 읽지 않음(N-04)"),
    AI_RECOMMEND_PROMPT("ai.recommend_prompt",
            "당신은 버스 정비 부품 분류기입니다. 부품종류 목록에서 원문품명과 같은 부품으로 보이는 부품종류를 가능성이 높은 순서로 "
                    + "최대 3개 고릅니다. 원문품명은 손글씨를 잘못 읽은 글자일 수 있으므로 글자 모양이나 소리가 비슷한 부품명도 "
                    + "고려합니다(예: 브래드 → 브레이크, 필타 → 필터, 밧데리 → 배터리). 앞·뒤, 전·후 같은 위치 표기는 전륜·후륜으로 봅니다. "
                    + "반드시 목록에 있는 이름만 씁니다. 운반비·공임처럼 부품이 아니거나 맞는 부품이 없으면 빈 배열입니다. "
                    + "JSON 하나만 출력합니다: {\"추천\":[\"부품종류\"]} /no_think",
            Type.TEXT, Group.AI, "미등록 품명에 부품종류를 추천하는 규칙"),
    // ───── OCR(구글 Vision) + VLM 판독, 사진 상태 판정(2026-12-16, 입고·출고 모두 구글은 2026-12-21) ─────
    OCR_TIMEOUT_SECONDS("ocr.timeout_seconds", "60", Type.INT, Group.AI, "구글 Vision 호출 타임아웃(초)"),
    OCR_GOOGLE_URL("ocr.google_url", "https://vision.googleapis.com/v1", Type.URL, Group.AI,
            "구글 Vision 주소. 입고·출고 서류 모두 구글로 읽음. 열쇠는 환경변수 GOOGLE_VISION_API_KEY(설정·DB에 두지 않음). "
                    + "열쇠가 없으면 OCR 없이 AI에 사진만 보내고, 구글이 실패하면 판독 실패로 남음. 매달 1,000장까지 무료"),
    AI_OCR_READ_PROMPT("ai.ocr_read_prompt",
            "당신은 버스 정비 부품 서류 판독기입니다. 아래에 OCR이 사진에서 읽은 글자 줄 목록이 [x1,y1,x2,y2] 위치와 함께 있습니다. "
                    + "사진은 어느 글자가 어느 칸(품명·품번·수량·단가 등)인지 정하는 데만 쓰고, 글자는 반드시 OCR 목록에 있는 그대로 옮깁니다. "
                    + "OCR 글자가 틀려 보여도 고치지 않습니다. "
                    // 구글 Vision은 "사이드 미러 1"처럼 품명과 수량을 한 줄로 줘서, 줄을 통째로 품명에 넣고 수량을 비우던 것을 막는다(2026-12-18).
                    // 같은 줄 안의 글자를 나누는 것이라 OCR 글자가 원문이라는 원칙은 그대로다. 개발 DB에 저장된 지시문은 V6이 같은 문장을 넣는다
                    + "한 줄에 품명과 수량이 붙어 있으면(예: 사이드 미러 1, 브레이크 패드앞 2개, 기어오일 6L) 줄 끝의 숫자는 수량 칸에, "
                    + "그 앞의 글자만 원문품명에 씁니다. 수량 뒤의 단위(개·EA·L)는 원문품명에 넣지 않습니다. "
                    + "OCR 목록에 없는 칸은 빈 문자열(숫자 칸은 null)로 둡니다. 사람 이름은 옮기지 않습니다. "
                    + "결과는 JSON 하나만 출력합니다. 형식: {\"문서종류\":\"거래명세서|영수증|정비일지\",\"거래처\":\"\",\"차량번호\":\"\","
                    + "\"일자\":\"\",\"판독상태\":\"성공|일부|실패\",\"실패사유\":\"\",\"품목\":[{\"차량번호\":\"\",\"원문품명\":\"\",\"품번\":\"\","
                    + "\"단위\":\"\",\"수량\":0,\"단가\":0,\"금액\":0}]}. 거래처는 공급자(판매한 쪽) 상호입니다. 공급받는자(제주여객) 칸은 거래처가 아닙니다. "
                    + "일자는 서류에 적힌 글자 그대로 씁니다(예: 12/3, 2026.12.03). 적혀 있지 않은 연도는 붙이지 않습니다. "
                    // 영수증의 금액(수량×단가)이 단가 칸에 들어가던 것을 막는다. 나누기는 서버가 한다(UnitPriceFromAmount, 2026-12-18).
                    // 개발 DB에 저장된 지시문은 V8이 같은 문장을 넣는다
                    + "수량·단가·금액은 쉼표 없는 숫자로 씁니다. "
                    + "줄마다 금액(수량×단가) 칸이 있으면 그 숫자를 금액에 씁니다. 단가 칸 없이 금액만 적힌 서류(영수증 등)는 "
                    + "금액에만 쓰고 단가는 null로 둡니다. 직접 나누어 계산하지 않습니다. "
                    // SET로 오는 부품은 단위를 보고 낱개로 환산한다(DocumentItem, DB v4.2). 단위를 지어내면 수량이 몇 배로 바뀌므로
                    // 적힌 그대로만. 개발 DB에 저장된 지시문은 V14가 같은 문장을 넣는다
                    + "수량 바로 뒤나 단위 칸에 적힌 단위(예: SET, 세트, BOX, 개, EA, 통, 드럼, L, KG)는 품목의 단위에 적힌 그대로 쓰고, "
                    + "적혀 있지 않으면 빈 문자열로 둡니다. 단위를 짐작해서 채우지 않습니다. "
                    + "운반비·공임 같은 줄도 빼지 않습니다. "
                    // PRD 4장 다: 메모·칠판에도 날짜·차량번호·부품·수량 4가지를 적는다. 작업 내용·고장 증상은 부품이 아니라
                    // 품목에 넣지 않는다(가상 정비일지 정답지도 작업내용 칸에 따로 둠, 2026-12-18). 입고의 운반비·공임은 위 문장대로 남긴다.
                    // 개발 DB에 저장된 지시문은 V7이 같은 문장을 넣는다
                    + "정비일지·메모에서 작업 내용이나 고장 증상(예: 감속기 오일 교환, 사이드 미러 파손, 출입문 작동 불량)처럼 "
                    + "쓴 부품과 수량이 아닌 줄은 품목에 넣지 않습니다. "
                    // 실제 정비일지·메모는 한 장에 차량이 3~13대라, 품목마다 그 줄의 차량번호를 받아 차량마다 서류를 나눈다
                    // (DocumentReadApplier, 2026-12-21). 번호를 고치거나 위 줄 번호를 채우면 다른 차량의 부품이 되므로 적힌 그대로만.
                    // 개발 DB에 저장된 지시문은 V10이 같은 문장을 넣는다
                    + "정비일지·메모 한 장에 차량이 여러 대 적혀 있을 수 있습니다. 그 줄에 적힌 차량번호를 품목의 차량번호에 "
                    + "적힌 글자 그대로 쓰고, 원문품명에는 넣지 않습니다(예: 3225: 후왕벨트 2개 → 차량번호 3225, 원문품명 후왕벨트). "
                    + "번호가 이상하게 읽혔어도(예: 30%:) 고치지 말고 차량번호에 그대로 씁니다. "
                    + "번호가 없는 줄은 빈 문자열로 두고 위 줄의 번호를 옮겨 적지 않습니다. 품목은 서류의 위에서 아래 순서로 씁니다. "
                    + "한 줄에 부품이 두 개면 품목도 두 개로 나눕니다(예: 밧데리 교환. 그리스 → 밧데리, 그리스). "
                    + "품목을 하나도 못 읽으면 판독상태는 실패, 일부 칸만 못 읽으면 일부입니다. /no_think",
            Type.TEXT, Group.AI, "OCR 글자 줄과 사진을 함께 받은 AI가 칸만 나누는 규칙(OCR을 쓸 때). 글자는 OCR 것을 그대로 씀"),
    PHOTO_BLUR_MIN("photo.blur_min", "5", Type.INT, Group.PHOTO,
            "흐림 기준(선명도). 사진 선명도가 이보다 작으면 읽지 않고 다시 찍게 함. 흐림은 주로 OCR 자신감 기준이 막고, "
                    + "이 값은 OCR을 쓰지 않을 때도 완전히 뭉개진 사진을 막는 안전장치. 2026-12-16 결정: 시험 사진 중 가장 흐린 사진이 5.5였고, "
                    + "선명도 7.4·9.1인 흐림 사진도 OCR이 다 읽어 50으로 두면 읽히는 사진까지 막았음"),
    PHOTO_DARK_MIN("photo.dark_min", "35", Type.INT, Group.PHOTO,
            "어두움 기준(밝기 0~255). 사진 밝기 평균이 이보다 작으면 다시 찍게 함. 2026-12-16 결정: 일부러 어둡게 한 사진은 "
                    + "밝기 30~35 사이에서 OCR이 갑자기 못 읽게 됨(30에서 0~1개, 40 이상은 거의 다 읽음). 시험 사진 중 가장 어두운 것은 122"),
    PHOTO_MIN_LONG_SIDE("photo.min_long_side", "800", Type.INT, Group.PHOTO,
            "작은 사진 기준(긴 변 px). 이보다 작으면 다시 찍게 함. 2026-12-16 결정: 일부러 줄인 사진이 800 이상에서는 모두 읽히고, "
                    + "700부터 한두 개씩 놓치기 시작함(600에서는 자신감 86을 넘으면서 값을 놓친 사진도 있음)"),
    OCR_MIN_CONFIDENCE("ocr.min_confidence_percent", "75", Type.INT, Group.PHOTO,
            "글자 못 읽음 기준(%). 구글 Vision 평균 자신감이 이보다 작으면 다시 찍게 함(입고·출고 같은 기준). "
                    + "2026-12-18 임시값: 사람이 읽을 수 있는 출고 실제 사진 9장의 구글 평균 자신감이 81~98이라 가장 낮은 81 아래로 둠. "
                    + "입고 서류와 흐린 사진으로 구글을 시험한 적은 아직 없음(2026-12-21)"),
    RETAKE_BLURRY("retake.blurry", "사진이 흐려 글자를 읽을 수 없습니다. 초점을 맞춰 서류 전체가 나오게 다시 찍어 주세요.",
            Type.TEXT, Group.PHOTO, "흐림으로 다시 찍게 할 때 정비원 화면에 보이는 문장"),
    RETAKE_DARK("retake.dark", "사진이 너무 어두워 글자를 읽을 수 없습니다. 밝은 곳에서 다시 찍어 주세요.",
            Type.TEXT, Group.PHOTO, "어두움으로 다시 찍게 할 때 정비원 화면에 보이는 문장"),
    RETAKE_SMALL("retake.small", "사진이 너무 작아 글자를 읽을 수 없습니다. 서류에 가까이 대고 다시 찍어 주세요.",
            Type.TEXT, Group.PHOTO, "작은 사진으로 다시 찍게 할 때 정비원 화면에 보이는 문장"),
    RETAKE_UNREADABLE("retake.unreadable", "사진의 글자를 알아보기 어렵습니다. 흔들리거나 빛이 반사되지 않게 서류 전체를 다시 찍어 주세요.",
            Type.TEXT, Group.PHOTO, "OCR 자신감이 낮아 다시 찍게 할 때 정비원 화면에 보이는 문장"),
    RETAKE_SEVERAL_VEHICLES("retake.several_vehicles",
            "한 장에 차량이 두 대 이상 적혀 있습니다. 차량마다 나눠서 한 장씩 찍어 주세요.",
            Type.TEXT, Group.PHOTO, "출고 서류 한 장에 차량이 두 대 이상 적혀 다시 찍게 할 때 정비원 화면에 보이는 문장");

    /** 설정 화면 왼쪽 분류(A-15). 화면 이름과 순서는 프론트엔드 SETTING_GROUPS가 정한다. */
    public enum Group { REVIEW, SHIFT, READING, PHOTO, LOGIN, AI }

    public enum Type { INT, TIME, DATE, LIST, MODE, JSON, URL, STRING, TEXT }

    /**
     * 운영 설정 화면에서 빼 둔 값. 넘겨받은 관리자가 바꿀 일이 없거나, 잘못 바꾸면 판독·결산·로그인에 문제가 생긴다.
     * 값은 지금까지처럼 쓰이고 화면에서만 빠진다. 개발자는 APP_SETTINGS_SHOW_ALL=true 로 켜면 다시 볼 수 있다.
     * AI 주소·모델·프롬프트와 판독 모드도 뺀다(2026-12-30 결정). 비개발자가 고칠 수 없는 값이라 PRD A-15 문장을 여기에 맞춰 고친다.
     */
    private static final Set<SettingKey> DEVELOPER_ONLY = EnumSet.of(
            // 읽는 코드가 없어 바꿔도 아무것도 달라지지 않는다
            STOCK_OPENING_BASE_DATE,
            // 판독 모드가 SIMULATION일 때만 쓰는 시험용 결과
            SIMULATION_RESULT_IN, SIMULATION_RESULT_OUT,
            // 서버를 처음 배포할 때 한 번만 쓴다
            LOGIN_TEMP_PASSWORD_HOURS,
            // 사진 시험으로 정한 숫자. 올리면 읽히던 사진까지 다시 찍게 된다
            PHOTO_BLUR_MIN, PHOTO_DARK_MIN, PHOTO_MIN_LONG_SIDE, OCR_MIN_CONFIDENCE,
            // AI·구글을 부르는 방식. 줄이면 답이 잘리거나 판독이 실패한다
            AI_READ_MAX_TOKENS, AI_RECOMMEND_MAX_TOKENS, AI_TIMEOUT_SECONDS, AI_RETRY_COUNT,
            OCR_TIMEOUT_SECONDS, OCR_GOOGLE_URL,
            // AI 연결과 지시문. 바꾸면 판독이 멈추거나, 시험용 가짜 결과가 실제 서류로 들어간다
            READING_MODE, AI_BASE_URL, AI_MODEL, AI_READ_PROMPT, AI_OCR_READ_PROMPT, AI_RECOMMEND_PROMPT,
            // 바꾸면 지난 결산 금액까지 새 기준으로 다시 계산된다
            VAT_INCLUDED_DOC_NAMES,
            // 크게 올리면 비밀번호를 계속 넣어 보는 것을 막지 못한다
            LOGIN_MAX_FAILURES,
            // 접속기록은 1년보다 짧게 둘 수 없고, AI 응답 원문은 개발자만 본다. 줄 수는 5,000줄이면 넉넉하다
            LOGIN_HISTORY_DAYS, READING_LOG_DAYS, IMPORT_MAX_ROWS,
            // 정비원 화면의 다시 찍기 안내 문장. 화면이 문장의 핵심어로 이유를 짐작하므로(retake.ts) 고치면 이유 표시가 틀어질 수 있다
            RETAKE_BLURRY, RETAKE_DARK, RETAKE_SMALL, RETAKE_UNREADABLE, RETAKE_SEVERAL_VEHICLES);

    private final String key;
    private final String defaultValue;
    private final Type type;
    private final Group group;
    private final String description;

    SettingKey(String key, String defaultValue, Type type, Group group, String description) {
        this.key = key;
        this.defaultValue = defaultValue;
        this.type = type;
        this.group = group;
        this.description = description;
    }

    public String key() {
        return key;
    }

    public String defaultValue() {
        return defaultValue;
    }

    public Type type() {
        return type;
    }

    public Group group() {
        return group;
    }

    public String description() {
        return description;
    }

    /** 운영 설정 화면에서 빼 둔 값인지 */
    public boolean developerOnly() {
        return DEVELOPER_ONLY.contains(this);
    }

    public static SettingKey fromKey(String key) {
        for (SettingKey k : values()) {
            if (k.key.equals(key)) {
                return k;
            }
        }
        return null;
    }
}
