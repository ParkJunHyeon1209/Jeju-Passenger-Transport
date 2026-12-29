package com.jeju.inventory.resolve;

import com.jeju.inventory.common.Texts;
import com.jeju.inventory.document.Direction;
import com.jeju.inventory.master.PartScope;
import com.jeju.inventory.resolve.MasterSnapshot.AliasInfo;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * 표준코드 결정 규칙(PRD 7장 라). AI 없이 동작하며 DB도 쓰지 않는 순수 규칙이라 단위 시험으로 검증한다.
 *
 * <p>품명은 별칭으로 부품종류에 연결하고, 표준코드는 부품종류 안에서 품번 또는 차량(동력원·차종·연식) 조건으로 정한다.
 * 결과의 매핑방법이 관리팀 확인 항목이면 승인이 막힌다.</p>
 */
public final class CodeResolver {

    /**
     * 품번 앞에 붙어 나오는, 품번이 아닌 글자. 조양상사 영수증은 "H 39210 2F600", 입출고 대장은 "번호:0501215084"처럼 적어
     * 등록된 품번(39210-2F600)과 이어지지 않았다(DB v4 실제 자료, 2026-12-21). "H" 뒤에 빈칸과 숫자가 올 때만 지운다:
     * 붙여 쓴 영문(HL-BP2201)은 진짜 품번의 앞부분일 수 있어서다. 비교할 때만 지우고 원문 품번은 그대로 남긴다.
     */
    private static final Pattern PART_NO_PREFIX = Pattern.compile("^\\s*(?:번호\\s*[:：]|[Hh]\\s+(?=\\d))\\s*");

    /** 영문·숫자·하이픈으로만 된 글자 */
    private static final Pattern PART_NO_SHAPE = Pattern.compile("[A-Z0-9-]+");

    /** 품번 바로 뒤에 수량이 붙은 품명: 앞 글자, 영문으로 시작하는 품번과 수량, 단위 */
    private static final Pattern PART_NO_AND_QUANTITY = Pattern.compile(
            "(.*?)([A-Z][A-Z0-9-]*\\d)\\s*(개|EA)", Pattern.CASE_INSENSITIVE);

    /** 품명과 수량을 나눈 것. unit은 적힌 단위 글자 */
    public record NameAndQuantity(String name, BigDecimal quantity, String unit) {
    }

    private final MasterSnapshot master;

    /** 정한 부품의 정보(수량을 재고 단위로 바꿀 때 씀). 부품이 없으면 null */
    public PartInfo part(Long partId) {
        return master.part(partId).orElse(null);
    }

    public CodeResolver(MasterSnapshot master) {
        this.master = master;
    }

    /** 처음부터 정하기(판독 직후, 구분 변경 후). */
    public ResolveResult resolve(ResolveInput in) {
        Long vendorForLookup = in.direction() == Direction.IN ? in.vendorId() : null;

        // 1. 품번이 부품 품번과 같으면 그 코드(품번 일치). 거래처 고유 품번은 그 거래처 명세서에서만
        String partNo = Texts.normalize(withoutPrefix(in.rawPartNo()));
        if (!partNo.isEmpty()) {
            Optional<PartInfo> byNo = master.findByPartNo(partNo, vendorForLookup);
            if (byNo.isPresent()) {
                return ResolveResult.of(MappingMethod.PART_NO_MATCH, byNo.get().kindId(), byNo.get().id());
            }
        }

        // 2. 별칭으로 부품종류 찾기(별칭 우선). 없으면 부품종류명·표준품명과 같은지 본다
        String name = Texts.normalize(in.rawName());
        Long kindId = null;
        PartInfo fixedPart = null;
        Optional<AliasInfo> alias = name.isEmpty() ? Optional.empty() : master.findAlias(name, vendorForLookup);
        if (alias.isPresent()) {
            kindId = alias.get().kindId();
            fixedPart = master.part(alias.get().fixedPartId()).filter(PartInfo::active).orElse(null);
        } else if (!name.isEmpty()) {
            Optional<MasterSnapshot.KindInfo> kind = master.kindByNormalizedName(name);
            if (kind.isPresent()) {
                kindId = kind.get().id();
            } else {
                Optional<PartInfo> byStdName = master.activePartByNormalizedName(name);
                if (byStdName.isPresent()) {
                    kindId = byStdName.get().kindId();
                    fixedPart = byStdName.get();
                } else {
                    // 똑같은 이름이 없을 때만 기호와 전각·반각을 무시하고 한 번 더 찾는다(2026-12-28)
                    Optional<MasterSnapshot.NameMatch> loose = master.findByLooseName(name, vendorForLookup);
                    if (loose.isPresent()) {
                        kindId = loose.get().kindId();
                        fixedPart = loose.get().fixedPart();
                    }
                }
            }
        }
        if (kindId == null && partNo.isEmpty()) {
            // 품명 칸에 품번만 적은 줄(정비일지에는 품번 칸이 없다). 이름으로 못 찾았을 때만 본다
            Optional<PartInfo> byNo = partNoInName(in.rawName())
                    .flatMap(no -> master.findByPartNo(no, vendorForLookup));
            if (byNo.isPresent()) {
                return ResolveResult.of(MappingMethod.PART_NO_MATCH, byNo.get().kindId(), byNo.get().id());
            }
        }
        if (kindId == null) {
            // 별칭 없음 → AI 추천 전(미등록). 추천은 비동기 작업이 이어서 채운다
            return ResolveResult.of(MappingMethod.UNREGISTERED, null, null);
        }

        // 3. 고정코드(별칭의 고정코드 또는 표준품명 일치)
        if (fixedPart != null) {
            if (in.direction() == Direction.IN) {
                return ResolveResult.of(MappingMethod.REGISTERED_MATCH, kindId, fixedPart.id());
            }
            // 출고는 고정코드라도 차량 조건을 확인한다(예: 디젤용 배터리 표기가 전기버스 정비일지에 나오면 관리팀 확인)
            if (in.vehicle() == null) {
                // 공통 부품(엔진세척제·가스켓 본드·그리스 등)은 어느 차량에나 맞아 차량 없이도 코드가 정해진다.
                // 회사 대장도 공용소모품은 차량번호 없이 출고한다(비고 "공용소모품" 66줄, 2026-12-21)
                return fixedPart.scope() == PartScope.ALL
                        ? ResolveResult.of(MappingMethod.REGISTERED_MATCH, kindId, fixedPart.id())
                        : ResolveResult.of(MappingMethod.VEHICLE_UNKNOWN, kindId, null);
            }
            return fixedPart.fits(in.vehicle())
                    ? ResolveResult.of(MappingMethod.REGISTERED_MATCH, kindId, fixedPart.id())
                    : ResolveResult.of(MappingMethod.NO_TYPE_CODE, kindId, null);
        }

        // 4. 부품종류 안에서 코드 고르기
        return selectCodeForKind(kindId, in.direction(), in.vehicle());
    }

    /**
     * 부품종류는 정해졌고 코드만 정하기. 차량번호 변경 재결정, 관리팀의 부품종류 지정, AI 추천 승인에서 쓴다.
     * <ul>
     *   <li>입고: 코드가 하나면 자동 연결, 여러 개면 후보 선택 필요(명세서에는 차종이 없으므로 관리팀이 고름)</li>
     *   <li>출고: 차량 조건에 맞는 코드가 하나면 자동 연결. 단일 코드라도 차량 조건을 확인한다.
     *       공통·단일이면 등록 표기 일치, 차량 조건으로 골랐으면 등록 표기 + 차종. 맞는 코드가 없으면 차종 코드 없음.
     *       차량을 모르면 차량 미확인이지만, 공통 코드 하나뿐인 부품종류는 차량 없이 등록 표기 일치</li>
     * </ul>
     */
    public ResolveResult selectCodeForKind(long kindId, Direction direction, VehicleInfo vehicle) {
        List<PartInfo> codes = master.activePartsOfKind(kindId);
        if (direction == Direction.IN) {
            if (codes.size() == 1) {
                return ResolveResult.of(MappingMethod.REGISTERED_MATCH, kindId, codes.get(0).id());
            }
            return ResolveResult.of(MappingMethod.CANDIDATE_REQUIRED, kindId, null);
        }

        if (vehicle == null) {
            // 부품종류의 코드가 공통 하나뿐이면 차량을 몰라도 그 코드다(공용소모품 출고, 2026-12-21).
            // 코드가 여럿이면 차량을 알아야 고를 수 있으므로 지금처럼 차량 미확인
            return codes.size() == 1 && codes.get(0).scope() == PartScope.ALL
                    ? ResolveResult.of(MappingMethod.REGISTERED_MATCH, kindId, codes.get(0).id())
                    : ResolveResult.of(MappingMethod.VEHICLE_UNKNOWN, kindId, null);
        }
        List<PartInfo> fitting = codes.stream().filter(p -> p.fits(vehicle)).toList();
        if (fitting.size() == 1) {
            PartInfo chosen = fitting.get(0);
            MappingMethod method = (codes.size() == 1 || chosen.scope() == PartScope.ALL)
                    ? MappingMethod.REGISTERED_MATCH
                    : MappingMethod.REGISTERED_WITH_VEHICLE;
            return ResolveResult.of(method, kindId, chosen.id());
        }
        if (fitting.isEmpty()) {
            // 예: 전기버스에 엔진오일. 오판독·차량번호 오류 가능성이 높아 관리팀 확인 항목
            return ResolveResult.of(MappingMethod.NO_TYPE_CODE, kindId, null);
        }
        // DB v4 점검상 생기지 않지만(차량 90대 × 부품종류 88개 모두 1개 이하), 데이터가 바뀌면 생길 수 있다
        return ResolveResult.of(MappingMethod.CANDIDATE_REQUIRED, kindId, null);
    }

    /**
     * 품명이 통째로 품번 모양이면 그 품번(2026-12-28 staging 정비일지: 품명 칸의 29630-84300을 맞게 읽고도 못 찾았다).
     * 숫자가 다섯 개보다 적으면 보지 않는다. B79·6206·661처럼 짧은 품번은 규격이나 차량번호와 구별할 수 없다.
     */
    private static Optional<String> partNoInName(String rawName) {
        String no = Texts.normalize(withoutPrefix(rawName));
        return PART_NO_SHAPE.matcher(no).matches() && no.chars().filter(Character::isDigit).count() >= 5
                ? Optional.of(no) : Optional.empty();
    }

    /** 등록된 품번·별칭·부품종류명·표준품명으로 찾을 수 있는 품명인지(차량은 보지 않음) */
    public boolean isRegisteredName(String rawName) {
        return resolve(new ResolveInput(Direction.OUT, rawName, null, null, null)).method() != MappingMethod.UNREGISTERED;
    }

    /** 적힌 품번이 등록된 품번인지. 거래처와 관계없이 보고, 하이픈과 헷갈리는 글자(I·1, O·D·0) 차이는 무시한다 */
    public boolean isRegisteredPartNo(String rawPartNo) {
        String partNo = Texts.normalize(withoutPrefix(rawPartNo));
        return !partNo.isEmpty() && master.hasPartNo(partNo);
    }

    /**
     * 출고에서 적힌 품명과 비슷한 이름을 가진 부품종류(추천용). 잘못 읽은 글자를 서버가 바꾸면 사진과 다른 글자가 서류에
     * 남으므로, 글자는 그대로 두고 관리팀이 고르게 한다(2026-12-29). 이 차량에 맞는 부품이 없는 종류는 뺀다.
     */
    public List<String> similarKinds(ResolveInput in) {
        if (in.direction() != Direction.OUT || Texts.isBlank(in.rawName())) {
            return List.of();
        }
        return master.similarKinds(in.rawName()).stream()
                .filter(k -> selectCodeForKind(k.id(), in.direction(), in.vehicle()).method() != MappingMethod.NO_TYPE_CODE)
                .map(MasterSnapshot.KindInfo::name).toList();
    }

    /**
     * 품번과 수량이 띄어쓰기 없이 붙은 품명을 나눈다("톱니 벨트 B791개" → "톱니 벨트 B79", 1개. 2026-12-28 staging).
     * 숫자만 봐서는 B791인지 B79와 1인지 모르므로, 등록된 품번(B79)으로 끊기는 자리가 하나뿐일 때만 나눈다.
     */
    public Optional<NameAndQuantity> gluedQuantity(String rawName) {
        Matcher m = PART_NO_AND_QUANTITY.matcher(rawName == null ? "" : rawName.strip());
        if (!m.matches() || master.isPartNo(Texts.normalize(m.group(2)))) {
            return Optional.empty();
        }
        String glued = m.group(2);
        List<NameAndQuantity> found = new ArrayList<>();
        for (int cut = glued.length() - 1; cut > 0 && Character.isDigit(glued.charAt(cut)); cut--) {
            String partNo = glued.substring(0, cut);
            BigDecimal quantity = new BigDecimal(glued.substring(cut));
            if (quantity.signum() > 0 && master.isPartNo(Texts.normalize(partNo))) {
                found.add(new NameAndQuantity(m.group(1) + partNo, quantity, m.group(3)));
            }
        }
        return found.size() == 1 ? Optional.of(found.get(0)) : Optional.empty();
    }

    /** 품번 앞의 "H "·"번호:"를 뗀 글자. 비어 있으면 그대로 */
    static String withoutPrefix(String rawPartNo) {
        return rawPartNo == null ? null : PART_NO_PREFIX.matcher(rawPartNo).replaceFirst("");
    }
}
