package com.jeju.inventory.resolve;

import com.jeju.inventory.common.Texts;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.function.Function;
import java.util.function.Predicate;
import java.util.stream.Collectors;
import java.util.stream.Stream;

/**
 * 코드 결정에 필요한 기준 정보를 한 시점에 읽어 둔 것. 부품 150개·별칭 119개 규모라 문서 한 건마다 새로 읽는다.
 * 엔티티가 아니라 단순 값이므로 DB 없이 단위 시험에서 직접 만들 수 있다.
 */
public final class MasterSnapshot {

    public record KindInfo(long id, String name) {
    }

    public record AliasInfo(long id, String normalized, long kindId, Long fixedPartId, Long fixedVendorId,
                            boolean active) {
    }

    public record PartNumberInfo(String normalized, long partId, Long vendorId) {
    }

    private final Map<Long, KindInfo> kinds;
    private final Map<Long, PartInfo> parts;
    private final List<AliasInfo> aliases;
    private final List<PartNumberInfo> partNumbers;
    private final Map<String, KindInfo> kindByName;
    private final Map<String, PartInfo> activePartByName;
    private final Map<Long, List<PartInfo>> activePartsByKind;

    public MasterSnapshot(List<KindInfo> kinds, List<PartInfo> parts, List<AliasInfo> aliases,
                          List<PartNumberInfo> partNumbers) {
        this.kinds = kinds.stream().collect(Collectors.toMap(KindInfo::id, Function.identity()));
        this.parts = parts.stream().collect(Collectors.toMap(PartInfo::id, Function.identity()));
        this.aliases = List.copyOf(aliases);
        this.partNumbers = List.copyOf(partNumbers);
        this.kindByName = kinds.stream()
                .collect(Collectors.toMap(k -> Texts.normalize(k.name()), Function.identity(), (a, b) -> a));
        this.activePartByName = parts.stream().filter(PartInfo::active)
                .collect(Collectors.toMap(p -> Texts.normalize(p.name()), Function.identity(), (a, b) -> a));
        this.activePartsByKind = parts.stream().filter(PartInfo::active)
                .sorted(Comparator.comparing(PartInfo::code))
                .collect(Collectors.groupingBy(PartInfo::kindId));
    }

    public Optional<KindInfo> kind(Long id) {
        return Optional.ofNullable(id == null ? null : kinds.get(id));
    }

    public Optional<PartInfo> part(Long id) {
        return Optional.ofNullable(id == null ? null : parts.get(id));
    }

    public List<KindInfo> allKinds() {
        return kinds.values().stream().sorted(Comparator.comparing(KindInfo::id)).toList();
    }

    public Optional<KindInfo> kindByName(String name) {
        return Optional.ofNullable(kindByName.get(Texts.normalize(name)));
    }

    /** 부품종류의 사용 중인 코드(표준코드 순). 후보 선택 화면에도 쓴다. */
    public List<PartInfo> activePartsOfKind(long kindId) {
        return activePartsByKind.getOrDefault(kindId, List.of());
    }

    Optional<KindInfo> kindByNormalizedName(String normalized) {
        return Optional.ofNullable(kindByName.get(normalized));
    }

    Optional<PartInfo> activePartByNormalizedName(String normalized) {
        return Optional.ofNullable(activePartByName.get(normalized));
    }

    /**
     * 품번으로 코드 찾기. 거래처 고유 품번(vendorId 있음)을 먼저 보고, 없으면 모든 거래처에 쓰는 품번을 본다.
     * 거래처 고유 품번은 그 거래처 서류에서만 연결한다(R-05).
     */
    Optional<PartInfo> findByPartNo(String normalizedPartNo, Long vendorId) {
        Optional<PartInfo> exact = findByPartNo(pn -> pn.normalized().equals(normalizedPartNo), vendorId, false);
        if (exact.isPresent()) {
            return exact;
        }
        // 똑같은 품번이 없을 때만 헷갈리는 글자를 무시하고 본다. OCR이 품번의 영문 I를 숫자 1로,
        // 하이픈을 빠뜨리고 읽는 일이 잦다(2026-12-16 120장 시험: 58302-I10 → 58302-110, 79310-E310 → 79310E310).
        // 이렇게 봐서 부품이 둘 이상 걸리면 어느 것인지 모르므로 연결하지 않는다(다른 부품으로 잘못 넣지 않게)
        String loose = loosePartNo(normalizedPartNo);
        return findByPartNo(pn -> loosePartNo(pn.normalized()).equals(loose), vendorId, true);
    }

    /** 거래처 고유 품번을 먼저, 없으면 모든 거래처에 쓰는 품번을 본다. onlyOne이면 걸린 부품이 하나일 때만 돌려준다 */
    private Optional<PartInfo> findByPartNo(Predicate<PartNumberInfo> same, Long vendorId,
                                            boolean onlyOne) {
        if (vendorId != null) {
            Optional<PartInfo> own = pick(partNumbers.stream()
                    .filter(pn -> same.test(pn) && vendorId.equals(pn.vendorId())), onlyOne);
            if (own.isPresent()) {
                return own;
            }
        }
        return pick(partNumbers.stream().filter(pn -> same.test(pn) && pn.vendorId() == null), onlyOne);
    }

    private Optional<PartInfo> pick(Stream<PartNumberInfo> found, boolean onlyOne) {
        List<PartInfo> hits = found.map(pn -> parts.get(pn.partId())).filter(Objects::nonNull)
                .filter(PartInfo::active).distinct().toList();
        if (hits.isEmpty() || (onlyOne && hits.size() > 1)) {
            return Optional.empty();
        }
        return Optional.of(hits.get(0));
    }

    /** 품번을 느슨하게 비교할 모양: 하이픈을 빼고 I→1, O→0으로 바꾼다(normalize로 이미 띄어쓰기 없음·대문자) */
    static String loosePartNo(String normalized) {
        return normalized.replace("-", "").replace('I', '1').replace('O', '0');
    }

    /**
     * 별칭 찾기. 해제된 별칭은 건너뛴다. 이 거래처에 고정된 별칭을 먼저, 없으면 거래처 없는 별칭을 쓴다.
     * 다른 거래처에 고정된 별칭은 쓰지 않는다.
     */
    Optional<AliasInfo> findAlias(String normalizedName, Long vendorId) {
        if (vendorId != null) {
            Optional<AliasInfo> own = aliases.stream()
                    .filter(a -> a.active() && a.normalized().equals(normalizedName)
                            && vendorId.equals(a.fixedVendorId()))
                    .findFirst();
            if (own.isPresent()) {
                return own;
            }
        }
        return aliases.stream()
                .filter(a -> a.active() && a.normalized().equals(normalizedName) && a.fixedVendorId() == null)
                .findFirst();
    }
}
