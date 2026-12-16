-- 사진 상태 판정(흐림·어두움·작은 사진·글자 못 읽음)으로 판독이 "다시 찍어 주세요"를 돌려준 사유.
-- 판독 실패(read_error: 시스템 오류, 재판독으로 다시 읽음)와 구분한다: 이 칸이 있으면 정비원이 다시 찍거나
-- 등록을 취소해야 하고, 확인(관리팀으로 넘기기)과 자동 넘김을 막는다. 정비원 화면에 그대로 보이는 문장이다.
ALTER TABLE documents ADD COLUMN retake_reason text;

COMMENT ON COLUMN documents.retake_reason IS
    '다시 찍기 사유. 사진이 흐리거나 어두워 판독이 다시 찍으라고 한 문장(정비원 화면에 그대로 보임). 비어 있으면 해당 없음';
