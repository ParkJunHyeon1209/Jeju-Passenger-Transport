package com.jeju.inventory.reading;

import java.math.BigDecimal;
import java.util.List;

/**
 * 판독 결과(AI 응답 JSON을 옮긴 값). 판독상태가 실패이거나 품목이 없으면 문서는 판독 실패가 된다.
 *
 * @param rawDate 서류에 적힌 일자 글자 그대로("12/3"). 날짜로 바꾸고 연도를 붙이는 일은 문서에 반영할 때 한다(등록일이 필요해서)
 * @param raw AI(또는 시뮬레이션)가 돌려준 원문. 판독 로그에 남긴다
 * @param retakeReason 사진 상태 때문에 읽지 않고 다시 찍게 할 때의 사유 문장(정비원 화면에 그대로 보임). 아니면 null
 */
public record ReadResult(String docType, String vendor, String plate, String rawDate, Outcome outcome,
                         String failReason, List<Line> lines, String raw, String retakeReason) {

    /** 사진 상태 판정에 걸려 읽지 않은 결과. raw에는 판정 근거(잰 숫자와 그때 기준)를 남긴다 */
    public static ReadResult retake(String reason, String raw) {
        return new ReadResult(null, null, null, null, Outcome.FAILED, reason, List.of(), raw, reason);
    }

    public boolean retake() {
        return retakeReason != null;
    }

    /** 판독상태: 성공 | 일부 | 실패. */
    public enum Outcome { SUCCESS, PARTIAL, FAILED }

    /**
     * @param amount     줄 금액(수량×단가) 칸에 적힌 숫자. 단가 칸 없이 금액만 적힌 영수증에서 단가를 계산하는 데만 쓰고
     *                   문서에는 저장하지 않는다(UnitPriceFromAmount, 2026-12-18)
     * @param rawPlate   그 줄에 적힌 차량번호 글자(끝의 ":" "."은 뗌). 적히지 않았거나 OCR에 없어 믿을 수 없으면 null.
     *                   정비일지·메모 한 장에 차량이 여러 대라 차량마다 서류를 나누는 데 쓴다(DocumentReadApplier, 2026-12-21)
     * @param newVehicle 그 줄에 차량번호가 적혀 있었는지. rawPlate가 null이어도 true면 "알아볼 수 없는 번호"라
     *                   윗줄 차량을 따라가지 않고 새 "차량 미확인" 서류가 된다(30%: 처럼 잘못 읽힌 번호)
     * @param rawUnit    수량 뒤나 단위 칸에 적힌 단위 글자(SET, 세트, 개 등). 없으면 null. SET로 관리하는 부품을
     *                   낱개로 환산하는 데 쓴다(DocumentItem, DB v4.2)
     * @param firstName 두 번째 크기로 읽은 글자를 쓴 줄에서 첫 번째에 읽은 품명. 아니면 null(SecondReading, 2026-12-29)
     * @param quantityGuessed OCR은 수량을 읽지 못했고 AI가 사진에서 읽은 값만 있는지. 관리팀에 확인 표시를 보인다(2026-12-29)
     */
    public record Line(String rawName, String rawPartNo, BigDecimal quantity, BigDecimal unitPrice, BigDecimal amount,
                       String rawPlate, boolean newVehicle, String rawUnit, boolean quantityGuessed,
                       String firstName) {

        /** 한 번만 읽은 결과 */
        public Line(String rawName, String rawPartNo, BigDecimal quantity, BigDecimal unitPrice, BigDecimal amount,
                    String rawPlate, boolean newVehicle, String rawUnit, boolean quantityGuessed) {
            this(rawName, rawPartNo, quantity, unitPrice, amount, rawPlate, newVehicle, rawUnit, quantityGuessed, null);
        }

        /** 금액 칸이 없는 결과(시뮬레이션 예시·시드 문서) */
        public Line(String rawName, String rawPartNo, BigDecimal quantity, BigDecimal unitPrice) {
            this(rawName, rawPartNo, quantity, unitPrice, null);
        }

        /** 줄마다 차량번호가 없는 결과(입고 서류, 차량이 한 대인 출고 서류) */
        public Line(String rawName, String rawPartNo, BigDecimal quantity, BigDecimal unitPrice, BigDecimal amount) {
            this(rawName, rawPartNo, quantity, unitPrice, amount, null, false);
        }

        /** 단위가 적히지 않은 결과 */
        public Line(String rawName, String rawPartNo, BigDecimal quantity, BigDecimal unitPrice, BigDecimal amount,
                    String rawPlate, boolean newVehicle) {
            this(rawName, rawPartNo, quantity, unitPrice, amount, rawPlate, newVehicle, null);
        }

        /** 수량을 짐작하지 않은 결과 */
        public Line(String rawName, String rawPartNo, BigDecimal quantity, BigDecimal unitPrice, BigDecimal amount,
                    String rawPlate, boolean newVehicle, String rawUnit) {
            this(rawName, rawPartNo, quantity, unitPrice, amount, rawPlate, newVehicle, rawUnit, false);
        }
    }

    public boolean failed() {
        return outcome == Outcome.FAILED || lines.isEmpty();
    }
}
