package com.jeju.inventory.reading;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.LocalDate;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;

/** 서류에 적힌 일자 → 날짜 규칙. 예시는 가상 정비일지 60장에 적힌 일자와 OCR이 실제로 읽은 글자다. */
class WrittenDateTest {

    private static final LocalDate DEC_16 = LocalDate.parse("2026-12-16");

    @ParameterizedTest
    @CsvSource(delimiter = '|', value = {
            "2026.12.10|2026-12-10", "2026-12-03|2026-12-03", "2026년 12월 3일|2026-12-03", "2026. 12. 3.(목)|2026-12-03",
            "26.12.10|2026-12-10", "2025.11.25|2025-11-25", "2026-12-02 13:55|2026-12-02",
            "2026-12-0213:55|2026-12-02", "2026-12-313:55|2026-12-03"}) // 영수증은 시각이 붙는다
    void 적힌_연도는_바꾸지_않는다(String written, LocalDate expected) {
        assertThat(resolve(written, DEC_16)).isEqualTo(expected);
        assertThat(WrittenDate.parse(written).year()).isNotNull(); // 연도 보완이 아님
    }

    /** staging에서 올린 실제 명세서의 일자 모양(2026-12-28). 글자를 맞게 읽어도 서류 일자가 비었다 */
    @ParameterizedTest
    @CsvSource(delimiter = '|', value = {
            "2026 年 12月 2日|2026-12-02", "2026年12月2日|2026-12-02",       // 한자로 인쇄된 명세서
            "26-10-19 08시 47분 05초|2026-10-19", "126-10-19 08시 47분 05초|2026-10-19", "26-10-19 08시47분|2026-10-19", // 출력일시
            "2026/12/05 -1|2026-12-05", "2026/12/05-1|2026-12-05"})          // 그날 첫 번째 명세서
    void 한자와_시각과_명세서_번호가_붙은_일자도_읽는다(String written, LocalDate expected) {
        assertThat(resolve(written, LocalDate.of(2026, 12, 28))).isEqualTo(expected);
    }

    @ParameterizedTest
    @CsvSource(delimiter = '|', value = {
            "2026,12.10|2026-12-10", "20261130|2026-11-30", "202612.01|2026-12-01", "2026.12,01|2026-12-01"})
    void 구분_기호만_틀린_일자는_숫자로_읽는다(String written, LocalDate expected) {
        assertThat(resolve(written, DEC_16)).isEqualTo(expected);
    }

    @ParameterizedTest
    @CsvSource(delimiter = '|', value = {
            "2026-12-16|12/3|2026-12-03", "2026-12-16|11월 30일|2026-11-30",
            "2026-12-16|12/16|2026-12-16",  // 등록한 날은 미래가 아니다
            "2027-01-05|12/20|2026-12-20",  // 해를 넘기면 전년도
            "2027-01-05|12/3|2026-12-03",   // PRD 9장 라 예시(33일 전)
            "2027-02-01|1/30|2027-01-30",   // 제대로 읽은 1월 서류는 그대로
            "2026-12-16|11/15|2026-11-15",  // 30일보다 오래돼도 비우지 않는다(일자 확인 경고만)
            "2026-12-16|1/30|2026-01-30",   // 11/30을 잘못 읽은 것이어도 서버는 모른다
            "2026-12-16|12/17|2025-12-17"}) // 등록일보다 하루라도 미래면 전년도
    void 연도가_없으면_등록일에서_가장_가까운_지난_날짜(LocalDate registered, String written, LocalDate expected) {
        assertThat(resolve(written, registered)).isEqualTo(expected);
        assertThat(WrittenDate.parse(written).year()).isNull();
    }

    @ParameterizedTest
    @ValueSource(strings = {"17월30일", "18월 40일", "2026.71.25", "2026.13.40", "2026.2.29"})
    void 없는_날짜는_빈칸(String written) {
        assertThat(resolve(written, DEC_16)).isNull();
    }

    @ParameterizedTest
    @ValueSource(strings = {"", "일자", "2026.12", "20:6 1210", "12", "261210", "3114 12/3", "2026-1207-20",
            "2026-12-05-123", "26-12-05-1", "2026/12/05 3114", "26-10-19 08시 47분 3114", "126-10-19", "3126-10-19 08시"})
    void 일자_모양이_아니면_읽지_않는다(String written) {
        assertThat(WrittenDate.parse(written)).isNull();
    }

    @Test
    void 글자가_없으면_null() {
        assertThat(WrittenDate.parse(null)).isNull();
    }

    private static LocalDate resolve(String written, LocalDate registered) {
        return WrittenDate.parse(written).resolve(registered);
    }
}
