package com.jeju.inventory.document;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.jeju.inventory.master.Vehicle;
import com.jeju.inventory.master.VehicleRepository;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** 차량번호 찾기 규칙. 글자는 정비일지 60장을 OCR이 실제로 읽은 것이다(2026-12-16). */
class HeaderMatcherTest {

    private final VehicleRepository vehicles = mock(VehicleRepository.class);
    private final HeaderMatcher matcher = new HeaderMatcher(null, null, vehicles);

    @BeforeEach
    void fleet() {
        Vehicle stopped = new Vehicle("79아3188", null, 2020);
        stopped.changeActive(false);
        when(vehicles.findAll()).thenReturn(List.of(car("79아3109"), car("79아3114"), car("79아3124"),
                car("79아3141"), car("79아3164"), car("79아3174"), stopped));
    }

    @Test
    void 번호_전체가_같으면_예전처럼_연결한다() {
        assertThat(plate("79아3114")).isEqualTo("79아3114");
        assertThat(plate("79아 3114")).isEqualTo("79아3114");
    }

    @Test
    void 끝_4자리가_같은_차량이_1대면_연결한다() {
        assertThat(plate("3114")).isEqualTo("79아3114");
        assertThat(plate("3114번 차")).isEqualTo("79아3114");
        assertThat(plate("제주79아3114")).isEqualTo("79아3114");
        assertThat(plate("790 3174")).isEqualTo("79아3174");
        assertThat(plate("79013164")).isEqualTo("79아3164");
        assertThat(plate("79+3164")).isEqualTo("79아3164");
    }

    @Test
    void 끝_2자리만_적힌_번호는_그_번호로_끝나는_차량이_1대여도_연결하지_않는다() {
        // 2026-12-21 결정: 끝 2자리로 찾으면 "34번차"가 79아3134에 붙는 등 잘못 연결될 위험이 커서 뺐다(차량 미확인으로 둠)
        for (String read : List.of("74", "74호", "74번", "74번 차", " 74 ")) {
            assertThat(plate(read)).as(read).isNull();
        }
    }

    @Test
    void 사진_전체_글자에서_차량을_셀_때는_끝_2자리를_쓰지_않는다() {
        // 수량 14·날짜 24가 3114·3124호로 세어지면 멀쩡한 서류가 다시 찍기에 갇힌다
        assertThat(found("3174", "14", "24", "09", "64번")).containsExactly("79아3174");
    }

    @Test
    void 숫자_사이의_l은_1로_보고_찾는다() {
        assertThat(plate("3l09호")).isEqualTo("79아3109");
        assertThat(plate("31l4")).isEqualTo("79아3114");
    }

    @Test
    void 비스듬히_쓴_1을_빗금으로_읽은_번호는_1로_보고_찾는다() {
        // 2026-12-28 staging 정비일지: 3181 → 3/81, 3132 → 3/32, 3147 → 3/47
        assertThat(plate("3/74")).isEqualTo("79아3174");
        assertThat(plate("3 / 74")).isEqualTo("79아3174");
        assertThat(plate("3//4")).isEqualTo("79아3114");
        assertThat(plate("314/")).isEqualTo("79아3141");
        assertThat(plate("79아3/74")).isEqualTo("79아3174");
        assertThat(HeaderMatcher.matchedOnlyByLastDigits("3/74", car("79아3174"))).isFalse();
        // 숫자가 틀리거나 빠지거나 더 들어간 번호, 등록되지 않은 번호, 사용 중지 차량은 짐작하지 않는다
        for (String read : List.of("174", "3/474", "/74", "/174", "3/99", "3/88", "12/9", "2026/3/74")) {
            assertThat(plate(read)).as(read).isNull();
        }
        // 날짜(3/14)와 헷갈리지 않게, 사진 전체 글자에서 차량을 셀 때는 쓰지 않는다
        assertThat(found("3/14", "3/74")).isEmpty();
    }

    @Test
    void 첫_숫자_3을_7로_읽은_번호는_3으로_바꿔_한_대면_연결하고_확인_표시를_한다() {
        // 2026-12-28 staging 정비일지: 3143 → 7143
        for (String read : List.of("7174", "7174호", "79아7174", "79017174", "7l74")) {
            assertThat(plate(read)).as(read).isEqualTo("79아3174");
            assertThat(HeaderMatcher.matchedOnlyByLastDigits(read, car("79아3174"))).as(read).isTrue();
        }
        // 첫 숫자가 7이 아니거나, 바꿔도 없거나, 사용 중지 차량이거나, 차량번호 모양이 아니면 짐작하지 않는다
        for (String read : List.of("1174", "9174", "7199", "7188", "717", "7/74", "43147174", "80바7174", "7174, 7164", "01012347174")) {
            assertThat(plate(read)).as(read).isNull();
        }
        // 사진 전체 글자에서 차량을 셀 때는 쓰지 않는다
        assertThat(found("7174", "3114")).containsExactly("79아3114");
    }

    @Test
    void 칠로_시작하는_차량이_등록되어_있거나_바꾼_번호가_두_대면_3으로_바꾸지_않는다() {
        when(vehicles.findAll()).thenReturn(List.of(car("79아3174"), car("79아7174")));
        assertThat(plate("7174")).isEqualTo("79아7174");
        assertThat(HeaderMatcher.matchedOnlyByLastDigits("7174", car("79아7174"))).isFalse();

        Vehicle stopped = new Vehicle("79아7174", null, 2020);
        stopped.changeActive(false);
        when(vehicles.findAll()).thenReturn(List.of(car("79아3174"), stopped));
        assertThat(plate("7174")).isNull();

        when(vehicles.findAll()).thenReturn(List.of(car("79아3174"), car("80바3174")));
        assertThat(plate("7174")).isNull();
    }

    @Test
    void 숫자가_하나_빠지거나_더_붙은_번호만_같은_차량으로_볼_수_있다() {
        for (String read : List.of("147", "3/447", "347", "31477", "79아147", "147호")) {
            assertThat(HeaderMatcher.oneDigitMissingOrExtra(read, car("79아3147"))).as(read).isTrue();
        }
        for (String read : List.of("3149", "9147", "3147", "47", "174", "30%", "80바147", "313147", "")) {
            assertThat(HeaderMatcher.oneDigitMissingOrExtra(read, car("79아3147"))).as(read).isFalse();
        }
        assertThat(plate("164")).isNull(); // 이 번호만으로는 차량을 연결하지 않는다
        // 합친 서류는 확인 표시를 하고, 관리팀이 다른 차량을 고르면 표시하지 않는다
        assertThat(HeaderMatcher.matchedOnlyByLastDigits("3/47, 147", car("79아3147"))).isTrue();
        assertThat(HeaderMatcher.matchedOnlyByLastDigits("3/47, 147", car("79아3101"))).isFalse();
    }

    @Test
    void 알_수_없는_번호는_연결하지_않는다() {
        assertThat(plate("34번차")).isNull();
        assertThat(plate("310번")).isNull();
        assertThat(plate("3786번")).isNull();
        assertThat(plate("")).isNull();
        assertThat(plate(null)).isNull();
        assertThat(plate("3164, 3124")).isNull(); // 어느 차량인지 모름
        assertThat(plate("01012343114")).isNull(); // 전화번호
    }

    @Test
    void 끝_4자리가_같은_차량이_2대면_고르지_않는다() {
        when(vehicles.findAll()).thenReturn(List.of(car("79아3114"), car("80바3114")));
        assertThat(plate("3114호")).isNull();
        assertThat(plate("80바3114")).isEqualTo("80바3114");
    }

    @Test
    void 사용_중지_차량은_연결하지도_세지도_않는다() {
        assertThat(plate("79아3188")).isNull();
        assertThat(plate("3188번 차")).isNull();
        assertThat(found("3188번차", "3114")).containsExactly("79아3114");
    }

    @Test
    void 한_장에_적힌_서로_다른_차량을_센다() {
        assertThat(found("2026-12-06", "3164", "와이퍼 날", "3124", "LED 헤드램프")).containsExactly("79아3164", "79아3124");
        assertThat(found("3164, 3124")).containsExactly("79아3164", "79아3124");
        assertThat(found("79아 3164 / 79아 3124")).containsExactly("79아3164", "79아3124");
        assertThat(found("79아3114", "3114호")).containsExactly("79아3114"); // 같은 차를 두 번 적음
    }

    @Test
    void 품번_주행거리_날짜는_차량으로_세지_않는다() {
        assertThat(found("3114", "43141-D220", "43141", "313124", "313,124", "3124km", "20263124", "064-750-3124",
                "JY-정비-03(2026.11 개정)")).containsExactly("79아3114");
    }

    @Test
    void 제대로_읽었거나_규칙으로_풀리는_오독은_경고하지_않는다() {
        for (String read : List.of("79아3174", "79아 3174", "3174", "3174호", "3174번 차", "3174번사",
                "제주79아3174", "790 3174", "7903174", "79013174", "79+3174", "790+3174", "T9아 3174", "구9아3174",
                "3l74호", "79O3174")) {
            assertThat(plate(read)).as(read).isEqualTo("79아3174");
            assertThat(HeaderMatcher.matchedOnlyByLastDigits(read, car("79아3174"))).as(read).isFalse();
        }
    }

    @Test
    void 끝_4자리는_같지만_앞부분이_다르면_경고한다() {
        for (String read : List.of("80바3174", "12가3174", "93174", "x3174y")) {
            assertThat(plate(read)).as(read).isEqualTo("79아3174");
            assertThat(HeaderMatcher.matchedOnlyByLastDigits(read, car("79아3174"))).as(read).isTrue();
        }
    }

    @Test
    void 연결되지_않았거나_관리팀이_직접_고른_차량에는_경고하지_않는다() {
        assertThat(HeaderMatcher.matchedOnlyByLastDigits("34번차", car("79아3114"))).isFalse();
        assertThat(HeaderMatcher.matchedOnlyByLastDigits("80바3174", car("79아3114"))).isFalse();
        assertThat(HeaderMatcher.matchedOnlyByLastDigits("34번차", null)).isFalse();
        assertThat(HeaderMatcher.matchedOnlyByLastDigits(null, car("79아3114"))).isFalse();
    }

    private String plate(String raw) {
        Vehicle v = matcher.matchVehicle(raw);
        return v == null ? null : v.getPlateNo();
    }

    private List<String> found(String... texts) {
        return matcher.vehiclesIn(List.of(texts)).stream().map(Vehicle::getPlateNo).toList();
    }

    private static Vehicle car(String plateNo) {
        return new Vehicle(plateNo, null, 2022);
    }
}
