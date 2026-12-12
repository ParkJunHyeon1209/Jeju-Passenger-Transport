package com.jeju.inventory.common;

import lombok.Getter;
import org.springframework.http.HttpStatus;

/**
 * 업무 규칙 위반을 화면에 그대로 전달하기 위한 예외.
 * code는 화면이 분기할 때 쓰는 고정 값, message는 관리자가 읽고 판단할 수 있는 한국어 문장.
 */
@Getter
public class ApiException extends RuntimeException {

    private final HttpStatus status;
    private final String code;

    public ApiException(HttpStatus status, String code, String message) {
        super(message);
        this.status = status;
        this.code = code;
    }

    public static ApiException notFound(String what) {
        return new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND", what + "을(를) 찾을 수 없습니다.");
    }

    public static ApiException badRequest(String code, String message) {
        return new ApiException(HttpStatus.BAD_REQUEST, code, message);
    }

    public static ApiException conflict(String code, String message) {
        return new ApiException(HttpStatus.CONFLICT, code, message);
    }

    public static ApiException forbidden(String message) {
        return new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN", message);
    }

    /** 낙관적 잠금: 화면이 가진 version이 지금 version과 다르면 나중 저장을 거부한다(8장 신뢰성). */
    public static ApiException staleVersion() {
        return conflict("STALE_VERSION", "다른 사람이 먼저 이 문서를 고쳤습니다. 새로고침한 뒤 다시 시도하세요.");
    }
}
