package com.jeju.inventory.resolve;

import static org.assertj.core.api.Assertions.assertThat;

import com.jeju.inventory.document.Direction;
import com.jeju.inventory.master.PartScope;
import com.jeju.inventory.master.Powertrain;
import com.jeju.inventory.resolve.MasterSnapshot.AliasInfo;
import com.jeju.inventory.resolve.MasterSnapshot.KindInfo;
import com.jeju.inventory.resolve.MasterSnapshot.PartNumberInfo;
import java.math.BigDecimal;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.Test;

/**
 * 표준코드 결정 규칙(PRD 7장 라) 단위 시험. DB v3 데이터 일부를 그대로 옮겨 만든다.
 * 차종 id: E1=1, E2=2, E4=4, D1=6, D5=10. 거래처 id: 한라부품상사=1, 아라브레이크=13.
 */
class CodeResolverTest {

    static final long PAD_FR = 1, ENGINE_OIL = 9, GREASE = 10, OIL_FILTER = 17, AIR_FILTER = 18, WIPER = 30;
    static final long HALLA = 1, ARA = 13;

    static final VehicleInfo D1_2017 = new VehicleInfo(72, 6, "D1", Powertrain.DIESEL, 2017);   // 79아3172
    static final VehicleInfo E1_2023 = new VehicleInfo(2, 1, "E1", Powertrain.ELECTRIC, 2023);  // 79아3101
    static final VehicleInfo E1_2024 = new VehicleInfo(1, 1, "E1", Powertrain.ELECTRIC, 2024);  // 79아3100

    final MasterSnapshot master = new MasterSnapshot(
            List.of(new KindInfo(PAD_FR, "브레이크 패드(전륜)"), new KindInfo(ENGINE_OIL, "엔진오일"),
                    new KindInfo(GREASE, "그리스"), new KindInfo(OIL_FILTER, "오일필터"),
                    new KindInfo(AIR_FILTER, "에어필터"), new KindInfo(WIPER, "와이퍼 블레이드")),
            List.of(
                    part(101, "BRK-E1-001", PAD_FR, PartScope.TYPE_YEAR, null, null, 2023, Set.of(1L)),
                    part(102, "BRK-E1-002", PAD_FR, PartScope.TYPE_YEAR, null, 2024, null, Set.of(1L)),
                    part(103, "BRK-E2-001", PAD_FR, PartScope.TYPE, null, null, null, Set.of(2L, 4L)),
                    part(105, "BRK-D1-001", PAD_FR, PartScope.TYPE, null, null, null, Set.of(6L, 10L)),
                    part(201, "OIL-IC-001", ENGINE_OIL, PartScope.POWERTRAIN, Powertrain.DIESEL, null, null, Set.of()),
                    part(202, "OIL-ALL-001", GREASE, PartScope.ALL, null, null, null, Set.of()),
                    part(301, "FLT-D1-001", OIL_FILTER, PartScope.TYPE, null, null, null, Set.of(6L, 10L)),
                    part(302, "FLT-D2-001", OIL_FILTER, PartScope.TYPE, null, null, null, Set.of(7L)),
                    part(311, "FLT-D1-002", AIR_FILTER, PartScope.TYPE, null, null, null, Set.of(6L, 10L)),
                    part(312, "FLT-D2-002", AIR_FILTER, PartScope.TYPE, null, null, null, Set.of(7L)),
                    part(401, "ELC-EV-001", WIPER, PartScope.POWERTRAIN, Powertrain.ELECTRIC, null, null, Set.of()),
                    part(402, "ELC-IC-001", WIPER, PartScope.POWERTRAIN, Powertrain.DIESEL, null, null, Set.of())),
            List.of(
                    alias(3, "PD(전)", PAD_FR, null, null, true),
                    alias(117, "PD(전)", PAD_FR, 103L, HALLA, true),
                    alias(22, "E/OIL", ENGINE_OIL, null, null, true),
                    alias(24, "구리스", GREASE, null, null, true),
                    alias(40, "오일필타", OIL_FILTER, null, null, true),
                    alias(44, "에어 필타", AIR_FILTER, null, null, true),
                    alias(69, "와이퍼 고무", WIPER, null, null, true),
                    alias(271, "유니 펌프-핸들 M13", WIPER, 402L, HALLA, true),
                    // 기호를 빼면 같은 이름이 두 부품종류에 걸리는 경우
                    alias(801, "가-나", OIL_FILTER, null, null, true),
                    alias(802, "가/나", AIR_FILTER, null, null, true),
                    // 기호를 빼면 같은데 고정코드만 다른 경우
                    alias(803, "다-라", OIL_FILTER, 301L, null, true),
                    alias(804, "다/라", OIL_FILTER, 302L, null, true),
                    alias(805, "튜브 22.5", GREASE, null, null, true),
                    alias(901, "해제-표기", GREASE, null, null, false),
                    alias(900, "해제된표기", GREASE, null, null, false)),
            List.of(
                    new PartNumberInfo("58101-E210", 103, null),
                    new PartNumberInfo("HL-BP2201", 103, HALLA),
                    new PartNumberInfo("AR-FP-E23", 101, ARA),
                    new PartNumberInfo("58302-I10", 105, null),
                    new PartNumberInfo("57100-8D151", 402, null),
                    new PartNumberInfo("B79", 301, null),
                    // 느슨하게 보면 같은 품번이 두 부품에 걸리는 경우(I/1만 다름)
                    new PartNumberInfo("AB-I20", 301, null),
                    new PartNumberInfo("AB-120", 302, null)));

    final CodeResolver resolver = new CodeResolver(master);

    @Test
    void 입고_별칭의_고정코드와_고정거래처가_맞으면_그_코드() {
        var r = resolver.resolve(in("PD(전)", null, HALLA));
        assertThat(r).isEqualTo(new ResolveResult(MappingMethod.REGISTERED_MATCH, PAD_FR, 103L));
    }

    @Test
    void 입고_다른_거래처면_고정거래처_별칭은_쓰지_않고_후보_선택_필요() {
        var r = resolver.resolve(in("PD(전)", null, ARA));
        assertThat(r).isEqualTo(new ResolveResult(MappingMethod.CANDIDATE_REQUIRED, PAD_FR, null));
    }

    @Test
    void 입고_부품종류에_코드가_하나면_등록_표기_일치() {
        assertThat(resolver.resolve(in("구리스", null, HALLA)).method()).isEqualTo(MappingMethod.REGISTERED_MATCH);
        assertThat(resolver.resolve(in("구리스", null, HALLA)).partId()).isEqualTo(202L);
    }

    @Test
    void 입고_코드가_여럿이면_후보_선택_필요() {
        assertThat(resolver.resolve(in("에어 필타", null, HALLA)).method())
                .isEqualTo(MappingMethod.CANDIDATE_REQUIRED);
    }

    @Test
    void 품번이_먼저이고_공백_대소문자는_무시한다() {
        assertThat(resolver.resolve(in("아무 표기", " 58101-e210 ", null)))
                .isEqualTo(new ResolveResult(MappingMethod.PART_NO_MATCH, PAD_FR, 103L));
    }

    @Test
    void 품명_칸에_품번만_적혀도_이름으로_못_찾으면_품번으로_찾는다() {
        for (String name : List.of("58101-E210", " 58101-e210 ", "번호:58101-E210", "58101E210")) {
            assertThat(resolver.resolve(in(name, null, null))).as(name)
                    .isEqualTo(new ResolveResult(MappingMethod.PART_NO_MATCH, PAD_FR, 103L));
        }
        // 짧은 품번(B79)은 규격일 수 있고, 다른 글자가 섞이거나 등록되지 않은 번호는 찾지 않는다
        for (String name : List.of("B79", "톱니벨트 58101-E210", "58101-E219", "58101")) {
            assertThat(resolver.resolve(in(name, null, null)).method()).as(name).isEqualTo(MappingMethod.UNREGISTERED);
        }
        // 거래처 고유 품번은 품명 칸에 적혀도 다른 거래처에서 쓰지 않고, 품번 칸에 다른 번호가 있으면 품명으로 짐작하지 않는다
        assertThat(resolver.resolve(in("AR-FP-E23", null, HALLA)).method()).isEqualTo(MappingMethod.UNREGISTERED);
        assertThat(resolver.resolve(in("58101-E210", "99999-99999", null)).method())
                .isEqualTo(MappingMethod.UNREGISTERED);
    }

    @Test
    void 품번의_D를_0으로_읽어도_찾는다() {
        // 태우상사 거래명세서의 57100-8D151을 57100-80151로 읽어 연결되지 않았다(2026-12-28 staging)
        assertThat(resolver.resolve(in("유니 펌프 - 핸들 M13 [유니]", "57100-80151", null)))
                .isEqualTo(new ResolveResult(MappingMethod.PART_NO_MATCH, WIPER, 402L));
    }

    @Test
    void 똑같은_품명이_없으면_기호와_전각_반각을_무시하고_찾는다() {
        var pump = new ResolveResult(MappingMethod.REGISTERED_MATCH, WIPER, 402L);
        assertThat(resolver.resolve(in("유니 펌프 핸들 M13", null, HALLA))).isEqualTo(pump);
        assertThat(resolver.resolve(in("유니펌프(핸들) Ｍ１３", null, HALLA))).isEqualTo(pump);
        // 부품종류명도 같은 규칙으로 찾는다
        assertThat(resolver.resolve(in("브레이크 패드 전륜", null, null)).kindId()).isEqualTo(PAD_FR);
    }

    @Test
    void 기호를_무시해도_다른_거래처의_별칭과_해제된_별칭은_쓰지_않는다() {
        assertThat(resolver.resolve(in("유니 펌프 핸들 M13", null, ARA)).method()).isEqualTo(MappingMethod.UNREGISTERED);
        assertThat(resolver.resolve(in("해제/표기", null, null)).method()).isEqualTo(MappingMethod.UNREGISTERED);
    }

    @Test
    void 기호를_무시해서_부품종류가_둘_이상_걸리면_연결하지_않는다() {
        assertThat(resolver.resolve(in("가나", null, null)).method()).isEqualTo(MappingMethod.UNREGISTERED);
        // 똑같은 이름은 그대로 연결한다
        assertThat(resolver.resolve(in("가-나", null, null)).kindId()).isEqualTo(OIL_FILTER);
        // 종류는 하나인데 고정코드가 다르면 관리팀이 코드를 고른다
        assertThat(resolver.resolve(in("다라", null, null)))
                .isEqualTo(new ResolveResult(MappingMethod.CANDIDATE_REQUIRED, OIL_FILTER, null));
    }

    @Test
    void 글자가_다르거나_숫자_사이_기호가_다르면_연결하지_않는다() {
        // [유니]처럼 글자가 더 붙었거나 한 글자가 다른 이름은 비슷해도 다른 이름이다
        assertThat(resolver.resolve(in("유니 펌프 - 핸들 M13 [유니]", null, HALLA)).method())
                .isEqualTo(MappingMethod.UNREGISTERED);
        assertThat(resolver.resolve(in("오잉필타", null, null)).method()).isEqualTo(MappingMethod.UNREGISTERED);
        assertThat(resolver.resolve(in("튜브(22.5)", null, null)).kindId()).isEqualTo(GREASE);
        assertThat(resolver.resolve(in("튜브 225", null, null)).method()).isEqualTo(MappingMethod.UNREGISTERED);
        assertThat(resolver.resolve(in("---", null, null)).method()).isEqualTo(MappingMethod.UNREGISTERED);
    }

    @Test
    void 똑같은_품번이_없으면_I와_1_O와_0_하이픈을_무시하고_찾는다() {
        // OCR이 영문 I를 숫자 1로, 하이픈을 빠뜨리고 읽는 경우(2026-12-16 시험에서 8곳)
        var same = new ResolveResult(MappingMethod.PART_NO_MATCH, PAD_FR, 105L);
        assertThat(resolver.resolve(in("아무 표기", "58302-110", null))).isEqualTo(same);
        assertThat(resolver.resolve(in("아무 표기", "583021I0", null))).isEqualTo(same);
        assertThat(resolver.resolve(in("아무 표기", "58101E210", null)))
                .isEqualTo(new ResolveResult(MappingMethod.PART_NO_MATCH, PAD_FR, 103L));
    }

    @Test
    void 품번_앞의_H_빈칸과_번호_콜론은_떼고_찾는다() {
        // 조양상사 영수증 "H 39210 2F600", 입출고 대장 "번호:0501215084" 형식(DB v4 실제 자료)
        var same = new ResolveResult(MappingMethod.PART_NO_MATCH, PAD_FR, 103L);
        assertThat(resolver.resolve(in("아무 표기", "H 58101 E210", null))).isEqualTo(same);
        assertThat(resolver.resolve(in("아무 표기", "h 58101-E210", null))).isEqualTo(same);
        assertThat(resolver.resolve(in("아무 표기", "번호:58101-E210", null))).isEqualTo(same);
        assertThat(resolver.resolve(in("아무 표기", "번호 : 58101-E210", null))).isEqualTo(same);
    }

    @Test
    void 붙여_쓴_H나_H_뒤에_숫자가_아니면_진짜_품번으로_보고_떼지_않는다() {
        // HL-BP2201은 한라부품상사의 진짜 품번. 앞의 H를 떼면 연결되지 않아야 맞다
        assertThat(resolver.resolve(in("x", "HL-BP2201", HALLA)).partId()).isEqualTo(103L);
        assertThat(CodeResolver.withoutPrefix("HL-BP2201")).isEqualTo("HL-BP2201");
        assertThat(CodeResolver.withoutPrefix("H58101E210")).isEqualTo("H58101E210");
        assertThat(CodeResolver.withoutPrefix("H L-BP2201")).isEqualTo("H L-BP2201");
        assertThat(CodeResolver.withoutPrefix(null)).isNull();
    }

    @Test
    void 느슨하게_봐서_부품이_둘_이상_걸리면_품번으로_연결하지_않는다() {
        // 똑같은 품번은 그대로 연결하고, 어느 쪽인지 모를 때만 품번을 쓰지 않는다
        assertThat(resolver.resolve(in("x", "AB-I20", null)).partId()).isEqualTo(301L);
        assertThat(resolver.resolve(in("x", "AB-120", null)).partId()).isEqualTo(302L);
        assertThat(resolver.resolve(in("x", "ab-i20", null)).partId()).isEqualTo(301L);
        assertThat(resolver.resolve(in("x", "AB120", null)).method()).isEqualTo(MappingMethod.UNREGISTERED);
    }

    @Test
    void 거래처_고유_품번은_그_거래처_서류에서만_연결한다() {
        assertThat(resolver.resolve(in("x", "HL-BP2201", HALLA)).partId()).isEqualTo(103L);
        assertThat(resolver.resolve(in("x", "HL-BP2201", ARA)).method()).isEqualTo(MappingMethod.UNREGISTERED);
    }

    @Test
    void 별칭이_없으면_미등록이고_해제된_별칭도_쓰지_않는다() {
        assertThat(resolver.resolve(in("운반비", null, HALLA)).method()).isEqualTo(MappingMethod.UNREGISTERED);
        assertThat(resolver.resolve(in("해제된표기", null, HALLA)).method()).isEqualTo(MappingMethod.UNREGISTERED);
    }

    @Test
    void 출고_차량을_모르면_차량_미확인() {
        assertThat(resolver.resolve(out("E/OIL", null))).isEqualTo(
                new ResolveResult(MappingMethod.VEHICLE_UNKNOWN, ENGINE_OIL, null));
    }

    @Test
    void 출고_차량을_몰라도_공통_코드_하나뿐인_부품종류는_그_코드다() {
        // 공용소모품(그리스 등)은 회사 대장에서도 차량번호 없이 출고한다(2026-12-21)
        assertThat(resolver.resolve(out("구리스", null)))
                .isEqualTo(new ResolveResult(MappingMethod.REGISTERED_MATCH, GREASE, 202L));
    }

    @Test
    void 출고_차량을_모를_때_공통_코드가_있어도_코드가_여럿이면_차량_미확인() {
        MasterSnapshot mixed = new MasterSnapshot(master.allKinds(),
                List.of(part(202, "OIL-ALL-001", GREASE, PartScope.ALL, null, null, null, Set.of()),
                        part(203, "OIL-D1-009", GREASE, PartScope.TYPE, null, null, null, Set.of(6L))),
                List.of(alias(24, "구리스", GREASE, null, null, true)), List.of());
        assertThat(new CodeResolver(mixed).resolve(out("구리스", null)))
                .isEqualTo(new ResolveResult(MappingMethod.VEHICLE_UNKNOWN, GREASE, null));
    }

    @Test
    void 출고_고정코드가_공통이면_차량_없이_그_코드이고_차량별_고정코드는_차량_미확인() {
        MasterSnapshot withFixed = new MasterSnapshot(master.allKinds(),
                List.of(part(202, "OIL-ALL-001", GREASE, PartScope.ALL, null, null, null, Set.of()),
                        part(103, "BRK-E2-001", PAD_FR, PartScope.TYPE, null, null, null, Set.of(2L, 4L))),
                List.of(alias(1, "엔진세척제", GREASE, 202L, null, true),
                        alias(2, "E2패드", PAD_FR, 103L, null, true)), List.of());
        CodeResolver r = new CodeResolver(withFixed);
        assertThat(r.resolve(out("엔진세척제", null)))
                .isEqualTo(new ResolveResult(MappingMethod.REGISTERED_MATCH, GREASE, 202L));
        assertThat(r.resolve(out("E2패드", null)))
                .isEqualTo(new ResolveResult(MappingMethod.VEHICLE_UNKNOWN, PAD_FR, null));
    }

    @Test
    void 출고_단일_코드도_차량_조건을_본다_전기버스에_엔진오일은_차종_코드_없음() {
        assertThat(resolver.resolve(out("E/OIL", D1_2017)))
                .isEqualTo(new ResolveResult(MappingMethod.REGISTERED_MATCH, ENGINE_OIL, 201L));
        assertThat(resolver.resolve(out("E/OIL", E1_2024)))
                .isEqualTo(new ResolveResult(MappingMethod.NO_TYPE_CODE, ENGINE_OIL, null));
    }

    @Test
    void 출고_차량_조건으로_고르면_등록_표기_더하기_차종() {
        assertThat(resolver.resolve(out("오일필타", D1_2017)))
                .isEqualTo(new ResolveResult(MappingMethod.REGISTERED_WITH_VEHICLE, OIL_FILTER, 301L));
        assertThat(resolver.resolve(out("와이퍼 고무", D1_2017)))
                .isEqualTo(new ResolveResult(MappingMethod.REGISTERED_WITH_VEHICLE, WIPER, 402L));
    }

    @Test
    void 출고_차종_연식으로_코드가_갈린다() {
        assertThat(resolver.selectCodeForKind(PAD_FR, Direction.OUT, E1_2023).partId()).isEqualTo(101L);
        assertThat(resolver.selectCodeForKind(PAD_FR, Direction.OUT, E1_2024).partId()).isEqualTo(102L);
    }

    @Test
    void 출고는_거래처를_보지_않아_거래처_고정_별칭을_쓰지_않는다() {
        // PD(전)의 한라부품상사 고정 별칭(BRK-E2-001)이 있어도, 출고는 거래처 없는 별칭 + 차량 조건으로 고른다
        var r = resolver.resolve(new ResolveInput(Direction.OUT, "PD(전)", null, HALLA, D1_2017));
        assertThat(r).isEqualTo(new ResolveResult(MappingMethod.REGISTERED_WITH_VEHICLE, PAD_FR, 105L));
    }

    @Test
    void 출고는_고정코드라도_차량에_안_맞으면_차종_코드_없음() {
        MasterSnapshot withFixed = new MasterSnapshot(master.allKinds(),
                List.of(part(103, "BRK-E2-001", PAD_FR, PartScope.TYPE, null, null, null, Set.of(2L, 4L))),
                List.of(alias(1, "E2패드", PAD_FR, 103L, null, true)), List.of());
        assertThat(new CodeResolver(withFixed).resolve(out("E2패드", D1_2017)))
                .isEqualTo(new ResolveResult(MappingMethod.NO_TYPE_CODE, PAD_FR, null));
    }

    @Test
    void 출고에서_잘못_읽은_품명은_비슷한_이름의_부품종류를_추천만_한다() {
        assertThat(resolver.similarKinds(out("와이퍼 고우", D1_2017))).containsExactly("와이퍼 블레이드");
        // 60% 이상이면 비슷한 것부터 모두 올린다
        assertThat(resolver.similarKinds(out("에어 필다", D1_2017))).startsWith("에어필터");
        // 차량을 모르면 추천하고, 이 차량에 맞는 부품이 없는 종류는 추천하지 않는다(전기버스에 에어필터)
        assertThat(resolver.similarKinds(out("와이퍼 고우", null))).containsExactly("와이퍼 블레이드");
        assertThat(resolver.similarKinds(out("에어 필다", E1_2024))).isEmpty();
        // 입고와 비슷하지 않은 이름은 추천하지 않는다
        assertThat(resolver.similarKinds(in("와이퍼 고우", null, null))).isEmpty();
        assertThat(resolver.similarKinds(out("운반비", D1_2017))).isEmpty();
        // 추천할 뿐 자동으로 연결하지 않는다
        assertThat(resolver.resolve(out("와이퍼 고우", D1_2017)).method()).isEqualTo(MappingMethod.UNREGISTERED);
    }

    @Test
    void 숫자가_다르거나_60퍼센트보다_덜_비슷한_이름은_추천하지_않는다() {
        CodeResolver r = new CodeResolver(new MasterSnapshot(master.allKinds(),
                List.of(part(1, "A", OIL_FILTER, PartScope.ALL, null, null, null, Set.of()),
                        part(2, "B", AIR_FILTER, PartScope.ALL, null, null, null, Set.of()),
                        part(3, "C", WIPER, PartScope.ALL, null, null, null, Set.of())),
                List.of(alias(1, "연료휠타 1차", OIL_FILTER, null, null, true),
                        alias(2, "후황 벨트(소)", OIL_FILTER, null, null, true),
                        alias(3, "후황 벨트(대)", AIR_FILTER, null, null, true),
                        alias(4, "클러치 삼발이", AIR_FILTER, null, HALLA, true),
                        alias(5, "정차벨 스위치", AIR_FILTER, null, null, false),
                        alias(6, "휠센서", WIPER, null, null, true)), List.of()));
        assertThat(r.similarKinds(out("연료휠다 1차", D1_2017))).containsExactly("오일필터");
        assertThat(r.similarKinds(out("연료휠타 2차", D1_2017))).isEmpty();
        // 비슷한 부품종류가 둘이면 둘 다 올려 관리팀이 고른다
        assertThat(r.similarKinds(out("후황 벨트(초)", D1_2017))).containsExactlyInAnyOrder("오일필터", "에어필터");
        // 2026-12-29 staging: 훨씬서는 휠센서와 62.5%라 추천하고, 55.6%인 "휠고무"는 추천하지 않는다
        assertThat(r.similarKinds(out("훨씬서", D1_2017))).containsExactly("와이퍼 블레이드");
        assertThat(r.similarKinds(out("휠고무", D1_2017))).isEmpty();
        // 거래처 고정 별칭과 해제된 별칭은 보지 않는다
        assertThat(r.similarKinds(out("클러치 삼발미", D1_2017))).isEmpty();
        assertThat(r.similarKinds(out("정차벨 스위지", D1_2017))).isEmpty();
    }

    @Test
    void 점도의_W를_0으로_읽은_엔진오일은_W_자리만_바꿔_등록된_이름과_같을_때만_추천한다() {
        CodeResolver r = new CodeResolver(new MasterSnapshot(master.allKinds(),
                List.of(part(1, "A", OIL_FILTER, PartScope.ALL, null, null, null, Set.of())),
                List.of(alias(1, "엔오 15W-40", OIL_FILTER, null, null, true)), List.of()));
        assertThat(r.similarKinds(out("엔오 150-40", D1_2017))).containsExactly("오일필터");
        // 다른 점도, 더 긴 숫자, 다른 품명은 추천하지 않는다
        for (String name : List.of("엔오 100-40", "엔오 150-30", "엔오 1150-40", "엔오 150-401", "부동액 150-40")) {
            assertThat(r.similarKinds(out(name, D1_2017))).as(name).isEmpty();
        }
    }

    @Test
    void 등록된_품번_뒤에_붙은_수량만_나눈다() {
        assertThat(resolver.gluedQuantity("톱니 벨트 B791개"))
                .contains(new CodeResolver.NameAndQuantity("톱니 벨트 B79", BigDecimal.ONE, "개"));
        for (String name : List.of("톱니 벨트 B79개", "톱니 벨트 B811개", "톱니 벨트 B790개", "톱니 벨트 B79", "데루등 1개")) {
            assertThat(resolver.gluedQuantity(name)).as(name).isEmpty();
        }
    }

    private static ResolveInput in(String name, String partNo, Long vendorId) {
        return new ResolveInput(Direction.IN, name, partNo, vendorId, null);
    }

    private static ResolveInput out(String name, VehicleInfo vehicle) {
        return new ResolveInput(Direction.OUT, name, null, null, vehicle);
    }

    private static PartInfo part(long id, String code, long kindId, PartScope scope, Powertrain powertrain,
                                 Integer from, Integer to, Set<Long> types) {
        return new PartInfo(id, code, code, kindId, scope, powertrain, from, to, types, true, null, "EA", null, null);
    }

    private static AliasInfo alias(long id, String text, long kindId, Long fixedPart, Long fixedVendor,
                                   boolean active) {
        return new AliasInfo(id, com.jeju.inventory.common.Texts.normalize(text), kindId, fixedPart, fixedVendor,
                active, text);
    }
}
