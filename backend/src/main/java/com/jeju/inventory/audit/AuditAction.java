package com.jeju.inventory.audit;

import com.jeju.inventory.common.LabeledCode;

/**
 * 수정이력의 종류. 목록에서 펼치기 전에 "무슨 일이 일어났는지" 골라 볼 수 있는 단위로 나눈다.
 * 기록 대상은 PRD 7장 마 5와 부록 A R-16.
 */
public enum AuditAction implements LabeledCode {
    DOC_MECHANIC_CONFIRM("정비원 확인"),
    DOC_MECHANIC_CANCEL("정비원 취소"),
    DOC_AUTO_FORWARD("정비원 미확인 자동 넘김"),
    DOC_REJECT("반려"),
    DOC_RESHOOT("반려 문서 다시 촬영"),
    DOC_WITHDRAW("반려 문서 등록 취소"),
    DOC_UPDATE("문서 수정"),
    /** 사진 한 장에 차량이 여러 대라 차량마다 새로 만든 서류(2026-12-21). 목록에서 "나뉜 서류"만 골라 보게 따로 둔다 */
    DOC_SPLIT("한 사진에서 나뉨"),
    DOC_REREAD("재판독"),
    DOC_APPROVE("승인"),
    DOC_UNAPPROVE("승인 취소"),
    ITEM_UPDATE("품목 수정"),
    ITEM_RERESOLVE("코드 다시 정함"),
    ITEM_ADD("품목 추가"),
    ITEM_REMOVE("품목 삭제"),
    ITEM_DELETE("품목 삭제(재판독)"),
    ALIAS_CREATE("별칭 등록"),
    ALIAS_UPDATE("별칭 변경"),
    ALIAS_DEACTIVATE("별칭 해제"),
    ALIAS_ACTIVATE("별칭 복구"),
    PART_CREATE("부품 추가"),
    PART_UPDATE("부품 정보 변경"),
    STOCK_ADJUST("재고 조정"),
    USER_CREATE("사용자 등록"),
    USER_UPDATE("사용자·권한 변경"),
    USER_LOCK("로그인 잠김"),
    USER_UNLOCK("로그인 잠금 해제"),
    USER_DELETE("사용자 삭제"),
    /** 임시 비밀번호 발급·인증 앱·복구 코드는 2026-12-23에 없어져 새로 남기지 않는다. 예전 이력을 읽을 수 있게 둔다 */
    USER_TEMP_PASSWORD("임시 비밀번호 발급"),
    USER_PASSWORD_CHANGE("비밀번호 변경"),
    USER_OTP_REGISTER("인증 앱 등록"),
    USER_OTP_RESET("인증 앱 해제"),
    USER_RECOVERY("복구 코드 사용"),
    SHIFT_CLOSE("근무조 마감"),
    SHIFT_CLOSE_CHANGE("마감 결과 변경"),
    /** PRD v0.17에서 없어져 새로 남기지 않는다. 예전 이력을 읽을 수 있게 둔다 */
    SHIFT_RESOLVE("마감 미확인 정리"),
    MASTER_CREATE("기준 정보 추가"),
    MASTER_UPDATE("기준 정보 변경"),
    SETTING_UPDATE("설정 변경"),
    IMPORT("파일 가져오기"),
    CANDIDATE_REGISTER("기존 기록 등록"),
    CANDIDATE_EXCLUDE("기존 기록 제외");

    private final String label;

    AuditAction(String label) {
        this.label = label;
    }

    @Override
    public String label() {
        return label;
    }
}
