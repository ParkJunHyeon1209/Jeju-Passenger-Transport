package com.jeju.inventory.common;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * 배포 환경마다 달라지는 값(application.yml의 app.*). 업무 기준값은 여기가 아니라 settings 테이블(A-15)에 둔다.
 * 비밀값(AI API 키)은 환경변수로만 받는다.
 */
@ConfigurationProperties("app")
public record AppProperties(Auth auth, BootstrapAdmin bootstrapAdmin, Seed seed, Photo photo, Ai ai,
                            GoogleVision googleVision, Reading reading) {

    /**
     * devLoginEnabled: 가상 계정에 개발용 비밀번호를 넣을지(로컬 개발 전용). 비밀번호는 운영처럼 꼭 넣어야 한다.
     * devPassword: 가상 계정이 함께 쓰는 개발용 비밀번호. PC마다 npm run db:setup 이 무작위로 만든다.
     */
    public record Auth(boolean devLoginEnabled, String devPassword) {
    }

    /** 관리팀이 한 명도 없을 때 만들 첫 관리팀 계정(운영 첫 배포용). password는 첫 로그인 때 바꿔야 하는 임시 비밀번호. */
    public record BootstrapAdmin(String email, String name, String password) {
    }

    /**
     * enabled: 초기 데이터(DB v4)를 빈 DB에 넣을지. 개발·시연 환경에서만 켠다.
     * documents: 가상 입출고 기록을 넣고 바로 끝낼지. npm run db:sample 이 그 실행에만 켠다.
     */
    public record Seed(boolean enabled, boolean documents) {
    }

    /** store: local(서버 디스크, dir 아래) 또는 azure. 연결 문자열은 비밀값이라 환경변수로만 받는다. */
    public record Photo(String store, String dir, String azureConnectionString, String azureContainer) {
    }

    public record Ai(String apiKey) {
    }

    /** 입고·출고 서류를 읽는 구글 Vision 열쇠(출고 2026-12-18, 입고 2026-12-21). 비어 있으면 OCR 없이 AI가 사진만 보고 읽는다 */
    public record GoogleVision(String apiKey) {
    }

    public record Reading(boolean schedulerEnabled, long pollIntervalMs, int concurrency) {
    }
}
