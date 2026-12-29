package com.jeju.inventory.resolve;

import com.jeju.inventory.common.Texts;
import java.text.Normalizer;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.function.Function;
import java.util.function.Predicate;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import java.util.stream.Stream;

/**
 * 코드 결정에 필요한 기준 정보를 한 시점에 읽어 둔 것. 부품 150개·별칭 119개 규모라 문서 한 건마다 새로 읽는다.
 * 엔티티가 아니라 단순 값이므로 DB 없이 단위 시험에서 직접 만들 수 있다.
 */
public final class MasterSnapshot {

    public record KindInfo(long id, String name) {
    }

    /** @param text 등록한 글자 그대로(경유휠타 1차완품). 잘못 읽은 품명을 이 이름으로 고칠 때 쓴다 */
    public record AliasInfo(long id, String normalized, long kindId, Long fixedPartId, Long fixedVendorId,
                            boolean active, String text) {
    }

    public record PartNumberInfo(String normalized, long partId, Long vendorId) {
    }

    /** 품명으로 찾은 부품종류와 고정코드(없으면 null) */
    record NameMatch(long kindId, PartInfo fixedPart) {
    }

    /**
     * 품명을 느슨하게 비교할 때 지우는 기호. 숫자 사이의 기호(22.5, 1-2)는 지우면 다른 숫자(225, 12)가 되므로 남긴다.
     */
    private static final Pattern NAME_SYMBOLS = Pattern.compile(
            "(?<![\\d[^\\p{L}\\p{N}]])[^\\p{L}\\p{N}]+|[^\\p{L}\\p{N}]++(?!\\d)");

    /** 오일 점도의 W를 0으로 읽은 글자(15W-40 → 150-40). 품번의 일부가 아니게 앞뒤로 숫자가 이어지지 않아야 한다 */
    private static final Pattern VISCOSITY = Pattern.compile("(?<![\\d-])(\\d{1,2})0-(\\d{2})(?![\\d-])");

    /** 이만큼 비슷해야 같은 이름을 잘못 읽은 것으로 본다(챙바·챔바 0.8). 0.7이면 "와이퍼 모터"가 "와이퍼 고무"에 붙는다 */
    private static final double SIMILAR_ENOUGH = 0.8;
    /** 다른 부품의 이름보다 이만큼은 더 비슷해야 한다. 후황 벨트(소)·(대)처럼 한 글자만 다른 부품을 가른다 */
    private static final double CLEARLY_CLOSER = 0.1;
    private static final double ROUNDING = 1e-9;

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
        // 손글씨 거래명세서에서는 영문 D를 0으로 읽었다(2026-12-28 staging: 57100-8D151 → 57100-80151).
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

    /** 품번을 느슨하게 비교할 모양: 하이픈을 빼고 I→1, O·D→0으로 바꾼다(normalize로 이미 띄어쓰기 없음·대문자) */
    static String loosePartNo(String normalized) {
        return normalized.replace("-", "").replace('I', '1').replace('O', '0').replace('D', '0');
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

    /**
     * 똑같은 품명이 없을 때만 기호와 전각·반각을 무시하고 별칭·부품종류명·표준품명에서 찾는다
     * ("유니 펌프 핸들 M13" → "유니 펌프-핸들 M13", 2026-12-28). 이 거래처에 고정된 별칭이 있으면 그것만 본다.
     * 부품종류가 둘 이상 걸리면 연결하지 않고, 종류는 하나인데 고정코드가 서로 다르면 종류만 정해 관리팀이 코드를 고르게 한다.
     * 비슷한 글자(유사도)로는 찾지 않는다: 오일필터와 에어필터, 후황 벨트(소)와 (대)처럼 비슷한 다른 부품이 많다.
     * 출고에서 잘못 읽은 품명은 조건을 걸어 따로 고친다({@link #findSimilarName}).
     */
    Optional<NameMatch> findByLooseName(String name, Long vendorId) {
        String loose = looseName(name);
        if (loose.isEmpty()) {
            return Optional.empty();
        }
        List<AliasInfo> found = aliases.stream()
                .filter(a -> a.active() && looseName(a.normalized()).equals(loose)).toList();
        List<NameMatch> hits = found.stream()
                .filter(a -> vendorId != null && vendorId.equals(a.fixedVendorId())).map(this::toMatch).toList();
        if (hits.isEmpty()) {
            hits = Stream.of(
                    found.stream().filter(a -> a.fixedVendorId() == null).map(this::toMatch),
                    kinds.values().stream().filter(k -> looseName(k.name()).equals(loose))
                            .map(k -> new NameMatch(k.id(), null)),
                    parts.values().stream().filter(p -> p.active() && looseName(p.name()).equals(loose))
                            .map(p -> new NameMatch(p.kindId(), p))).flatMap(Function.identity()).toList();
        }
        if (hits.stream().map(NameMatch::kindId).distinct().count() != 1) {
            return Optional.empty();
        }
        List<NameMatch> distinct = hits.stream().distinct().toList();
        return Optional.of(distinct.size() == 1 ? distinct.get(0) : new NameMatch(distinct.get(0).kindId(), null));
    }

    private record Similar(String name, NameMatch match, double score) {
    }

    /**
     * 잘못 읽은 품명과 아주 비슷한 등록 이름 하나(챙바 → 챔바, 2026-12-29). 별칭과 부품종류명에서 찾는다.
     * 가상 정비일지 60장의 등록되지 않은 이름 45개로 확인한 기준이다(다른 부품에 붙은 것 0개).
     * <ul>
     *   <li>적힌 숫자가 모두 같아야 한다. 1차·2차, 15W-40처럼 숫자는 한 글자만 달라도 다른 부품이다</li>
     *   <li>충분히 비슷하고({@link #SIMILAR_ENOUGH}), 다른 부품의 이름보다 뚜렷하게 더 비슷해야 한다</li>
     *   <li>특정 거래처에만 쓰는 별칭은 보지 않는다</li>
     *   <li>숫자가 달라도 고치는 것은 점도 하나뿐이다. 150-40은 W 자리만 바꾸면 등록된 이름(엔오 15W-40)과 똑같을 때만
     *       고친다. 메모를 다섯 크기로 읽혀도 모두 150-40으로 읽혔고, 150-40이라는 점도는 없다(2026-12-29)</li>
     * </ul>
     */
    Optional<String> findSimilarName(String rawName) {
        String loose = looseName(rawName);
        if (loose.isEmpty()) {
            return Optional.empty();
        }
        String viscosity = looseName(VISCOSITY.matcher(rawName).replaceAll("$1W-$2"));
        if (!viscosity.equals(loose)) {
            Optional<String> oil = aliases.stream().filter(a -> a.active() && a.fixedVendorId() == null)
                    .map(AliasInfo::text).filter(t -> looseName(t).equals(viscosity)).findFirst();
            if (oil.isPresent()) {
                return oil;
            }
        }
        String jamo = Jamo.split(loose);
        String digits = digitsOf(loose);
        List<Similar> found = Stream.concat(
                        aliases.stream().filter(a -> a.active() && a.fixedVendorId() == null)
                                .map(a -> similar(a.text(), toMatch(a), jamo, digits)),
                        kinds.values().stream().map(k -> similar(k.name(), new NameMatch(k.id(), null), jamo, digits)))
                .filter(Objects::nonNull)
                .sorted(Comparator.comparingDouble(Similar::score).reversed().thenComparing(Similar::name)).toList();
        if (found.isEmpty() || found.get(0).score() < SIMILAR_ENOUGH - ROUNDING) {
            return Optional.empty();
        }
        Similar best = found.get(0);
        double other = found.stream().filter(s -> !s.match().equals(best.match())).mapToDouble(Similar::score)
                .findFirst().orElse(0);
        return best.score() - other >= CLEARLY_CLOSER - ROUNDING ? Optional.of(best.name()) : Optional.empty();
    }

    private static Similar similar(String name, NameMatch match, String jamo, String digits) {
        String loose = looseName(name);
        return digitsOf(loose).equals(digits) ? new Similar(name, match, Jamo.similarity(jamo, Jamo.split(loose))) : null;
    }

    /** 적힌 숫자만 차례로(B79 1개 → "79 1"). 이어진 숫자와 떨어진 숫자를 구별한다 */
    private static String digitsOf(String text) {
        return text.replaceAll("\\D+", " ").strip();
    }

    /** 등록된 품번인지(모든 거래처에 쓰는 품번만, 글자 그대로) */
    boolean isPartNo(String normalized) {
        return partNumbers.stream().anyMatch(pn -> pn.vendorId() == null && pn.normalized().equals(normalized));
    }

    private NameMatch toMatch(AliasInfo alias) {
        return new NameMatch(alias.kindId(), part(alias.fixedPartId()).filter(PartInfo::active).orElse(null));
    }

    /** 품명을 느슨하게 비교할 모양. 전각 글자(ＡＳＳＹ)와 Ⅱ 같은 글자를 보통 글자로 바꾸고 기호를 뺀다 */
    static String looseName(String name) {
        String plain = Normalizer.normalize(name, Normalizer.Form.NFKC).replaceAll("\\s+", "").toUpperCase(Locale.ROOT);
        return NAME_SYMBOLS.matcher(plain).replaceAll("");
    }
}
