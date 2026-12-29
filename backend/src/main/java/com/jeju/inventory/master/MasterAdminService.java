package com.jeju.inventory.master;

import com.jeju.inventory.audit.AuditAction;
import com.jeju.inventory.audit.AuditService;
import com.jeju.inventory.audit.AuditTarget;
import com.jeju.inventory.auth.LoginUser;
import com.jeju.inventory.common.ApiException;
import com.jeju.inventory.common.Texts;
import com.jeju.inventory.document.UnitKind;
import com.jeju.inventory.master.MasterViews.AliasView;
import com.jeju.inventory.master.MasterViews.PartView;
import com.jeju.inventory.master.MasterViews.VehicleView;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Sort;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 기준 정보 관리(A-13 별칭, A-14 부품·차량·거래처). 바꾼 값은 수정이력에 남긴다.
 * 표준코드는 한 번 정하면 바꾸지 않는다(확정 문서가 가리키므로). 지우지 않고 사용 중지만 한다.
 */
@Service
@RequiredArgsConstructor
public class MasterAdminService {

    /** vehicles.plate_no 길이 */
    private static final int PLATE_MAX = 20;
    private static final int MIN_MODEL_YEAR = 1990;
    /** 묶음 하나에 든 개수·양의 최댓값. 잘못 적은 큰 수를 막는다 */
    private static final BigDecimal PACKAGING_MAX = BigDecimal.valueOf(100_000);
    private static final Pattern TYPE_CODE = Pattern.compile("^[A-Z0-9]{2,3}$");
    private static final Pattern GROUP_CODE = Pattern.compile("^[A-Z]{3}$");
    private static final Pattern CODE = Pattern.compile("^[A-Z]{3}-[A-Z0-9]{2,3}-\\d{3}$");

    private final AliasRepository aliasRepository;
    private final PartKindRepository partKindRepository;
    private final PartGroupRepository partGroupRepository;
    private final PartRepository partRepository;
    private final VendorRepository vendorRepository;
    private final VendorAliasRepository vendorAliasRepository;
    private final VehicleRepository vehicleRepository;
    private final VehicleTypeRepository vehicleTypeRepository;
    private final PartNumberRepository partNumberRepository;
    private final SynonymRepository synonymRepository;
    private final AuditService audit;
    private final JdbcClient jdbc;
    private final Clock clock;

    // ───────────── 별칭 ─────────────

    @Transactional(readOnly = true)
    public List<AliasView> aliases() {
        return aliasRepository.findAllWithRelations().stream().map(AliasView::of).toList();
    }

    @Transactional
    public AliasView createAlias(LoginUser me, String aliasText, Long kindId, Long fixedPartId, Long fixedVendorId) {
        if (Texts.isBlank(aliasText)) {
            throw ApiException.badRequest("ALIAS_REQUIRED", "별칭 표기를 입력하세요.");
        }
        PartKind kind = kind(kindId);
        Part fixedPart = fixedPartId == null ? null : part(fixedPartId);
        checkFixedPart(kind, fixedPart);
        Vendor vendor = fixedVendorId == null ? null : vendor(fixedVendorId);
        if (aliasRepository.findByKey(Texts.normalize(aliasText), fixedVendorId).isPresent()) {
            throw ApiException.conflict("ALIAS_EXISTS", "같은 표기(같은 고정거래처)의 별칭이 이미 있습니다.");
        }
        Alias alias = aliasRepository.save(new Alias(aliasText, kind, fixedPart, vendor, AliasSource.OPERATION,
                me.id(), Instant.now(clock)));
        Map<String, Object> detail = new LinkedHashMap<>();
        detail.put("부품종류", kind.getName());
        detail.put("고정코드", fixedPart == null ? null : fixedPart.getCode());
        detail.put("고정거래처", vendor == null ? null : vendor.getName());
        audit.entry(AuditAction.ALIAS_CREATE, AuditTarget.ALIAS, alias.getId()).label(alias.getAliasText())
                .detail(detail).by(me.id()).save();
        return AliasView.of(alias);
    }

    /** 별칭이 가리키는 부품종류·고정코드 바꾸기. 이미 확정된 문서의 코드는 그대로다. */
    @Transactional
    public AliasView updateAlias(LoginUser me, Long id, Long kindId, Long fixedPartId) {
        Alias alias = aliasRepository.findById(id).orElseThrow(() -> ApiException.notFound("별칭"));
        PartKind kind = kind(kindId);
        Part fixedPart = fixedPartId == null ? null : part(fixedPartId);
        checkFixedPart(kind, fixedPart);
        audit.entry(AuditAction.ALIAS_UPDATE, AuditTarget.ALIAS, alias.getId()).label(alias.getAliasText())
                .field("target", AliasService.describe(alias.getPartKind(), alias.getFixedPart()),
                        AliasService.describe(kind, fixedPart))
                .by(me.id()).saveIfChanged();
        alias.changeTarget(kind, fixedPart);
        return AliasView.of(alias);
    }

    /** 별칭 해제·복구. 해제는 지우지 않고 사용 안 함으로 둔다(예전 기록이 그 별칭을 가리킬 수 있음). */
    @Transactional
    public AliasView setAliasActive(LoginUser me, Long id, boolean active, String reason) {
        Alias alias = aliasRepository.findById(id).orElseThrow(() -> ApiException.notFound("별칭"));
        if (alias.isActive() != active) {
            audit.entry(active ? AuditAction.ALIAS_ACTIVATE : AuditAction.ALIAS_DEACTIVATE, AuditTarget.ALIAS,
                            alias.getId()).label(alias.getAliasText()).field("active", alias.isActive(), active)
                    .reason(Texts.trimToNull(reason)).by(me.id()).save();
            alias.changeActive(active);
        }
        return AliasView.of(alias);
    }

    // ───────────── 부품(표준코드) ─────────────

    public record PartInput(String code, String name, Long partKindId, PartScope scope, Powertrain powertrain,
                            Integer yearFrom, Integer yearTo, List<Long> vehicleTypeIds, String unit,
                            BigDecimal safetyStock, BigDecimal openingStock, BigDecimal lastPrice,
                            Packaging packaging) {
    }

    /**
     * 묶음 단위(DB v4.2 SET 환산·v4.3 용량 환산). PartInput에 없으면 지금 값을 그대로 둔다.
     *
     * @param unit SET·통·드럼. 비우면 묶음으로 관리하지 않는 부품
     * @param size 1SET에 든 개수, 또는 1통·1드럼에 든 양(부품의 단위 L·KG)
     */
    public record Packaging(String unit, BigDecimal size) {
    }

    /** 다음 표준코드 제안: 같은 앞부분(BRK-D1)의 가장 큰 번호 + 1. */
    @Transactional(readOnly = true)
    public String nextCode(String prefix) {
        String p = Texts.trimToNull(prefix);
        if (p == null || !p.matches("^[A-Z]{3}-[A-Z0-9]{2,3}$")) {
            throw ApiException.badRequest("INVALID_PREFIX", "부품군-적용 형식으로 입력하세요(예: BRK-D1).");
        }
        int max = partRepository.findByCodeStartingWith(p + "-").stream()
                .map(Part::getCode).mapToInt(c -> Integer.parseInt(c.substring(c.lastIndexOf('-') + 1)))
                .max().orElse(0);
        return p + "-%03d".formatted(max + 1);
    }

    @Transactional
    public PartView createPart(LoginUser me, PartInput in) {
        String code = Texts.trimToNull(in.code());
        if (code == null || !CODE.matcher(code).matches()) {
            throw ApiException.badRequest("INVALID_CODE", "표준코드 형식은 부품군-적용-번호입니다(예: BRK-D1-007).");
        }
        if (partRepository.findByCode(code).isPresent()) {
            throw ApiException.conflict("CODE_EXISTS", "이미 있는 표준코드입니다.");
        }
        if (Texts.isBlank(in.name()) || Texts.isBlank(in.unit())) {
            throw ApiException.badRequest("PART_REQUIRED", "표준품명과 단위를 입력하세요.");
        }
        checkSafetyStock(in.safetyStock());
        PartKind kind = kind(in.partKindId());
        Set<VehicleType> types = vehicleTypes(in.vehicleTypeIds());
        checkApplication(in.scope(), in.powertrain(), in.yearFrom(), in.yearTo(), types);
        checkCodeMatches(code, kind, in.scope(), in.powertrain(), types);
        Part part = new Part(code, in.name().trim(), kind, in.scope(), in.powertrain(), in.yearFrom(), in.yearTo(),
                in.unit().trim(), orZero(in.safetyStock()), orZero(in.openingStock()), in.lastPrice());
        if (in.packaging() != null) {
            checkPackaging(part, in.packaging(), part.getUnit());
            applyPackaging(part, in.packaging());
        }
        part.changeApplication(in.scope(), in.powertrain(), in.yearFrom(), in.yearTo(), types);
        part = partRepository.save(part);
        Map<String, Object> detail = new LinkedHashMap<>();
        detail.put("표준품명", part.getName());
        detail.put("부품종류", kind.getName());
        detail.put("적용범위", part.getScope().name());
        detail.put("적용차종", types.stream().map(VehicleType::getCode).sorted().toList());
        detail.put("기초재고", part.getOpeningStock());
        if (in.packaging() != null && !Texts.isBlank(in.packaging().unit())) {
            detail.put("묶음 단위", describePackaging(part));
        }
        audit.entry(AuditAction.PART_CREATE, AuditTarget.PART, part.getId()).label(part.getCode()).detail(detail)
                .by(me.id()).save();
        return PartView.of(part);
    }

    /**
     * 부품 정보 바꾸기. 기초재고는 확정 입출고와 재고 조정이 하나도 없을 때만 바꾼다(R-32: 운영 중 기초재고를 바꾸면 과거 재고가 달라짐).
     */
    @Transactional
    public PartView updatePart(LoginUser me, Long id, PartInput in) {
        Part part = part(id);
        checkSafetyStock(in.safetyStock());
        String label = part.getCode();
        if (!Texts.isBlank(in.name())) {
            audit.entry(AuditAction.PART_UPDATE, AuditTarget.PART, id).label(label)
                    .field("name", part.getName(), in.name().trim()).by(me.id()).saveIfChanged();
            part.changeName(in.name().trim());
        }
        String packagingBefore = describePackaging(part);
        if (in.packaging() != null) {
            String unit = Texts.isBlank(in.unit()) ? part.getUnit() : in.unit().trim();
            checkPackaging(part, in.packaging(), unit);
            checkStockUnitChange(part, in.packaging(), unit);
            applyPackaging(part, in.packaging());
        }
        if (!Texts.isBlank(in.unit())) {
            // 재고·단가가 모두 L·KG로 계산되어 있어 단위 글자만 "통"으로 바꾸면 200L가 200통으로 보인다
            if (in.packaging() == null && part.getContainerCapacity() != null
                    && !in.unit().trim().equals(part.getUnit())) {
                throw ApiException.badRequest("UNIT_LOCKED", "재고를 " + part.getUnit() + "로 세는 부품이라 단위를 바꿀 수 없습니다. "
                        + part.getUnit() + "로 적어 주세요.");
            }
            audit.entry(AuditAction.PART_UPDATE, AuditTarget.PART, id).label(label)
                    .field("unit", part.getUnit(), in.unit().trim()).by(me.id()).saveIfChanged();
            part.changeUnit(in.unit().trim());
        }
        audit.entry(AuditAction.PART_UPDATE, AuditTarget.PART, id).label(label)
                .field("packaging", packagingBefore, describePackaging(part)).by(me.id()).saveIfChanged();
        if (in.safetyStock() != null) {
            audit.entry(AuditAction.PART_UPDATE, AuditTarget.PART, id).label(label)
                    .field("safetyStock", part.getSafetyStock(), in.safetyStock()).by(me.id()).saveIfChanged();
            part.changeSafetyStock(in.safetyStock());
        }
        if (in.openingStock() != null && in.openingStock().compareTo(part.getOpeningStock()) != 0) {
            Long moved = jdbc.sql("""
                            SELECT COUNT(*) FROM document_items di JOIN documents d ON d.id = di.document_id
                            WHERE di.part_id = :id AND d.status = 'CONFIRMED' AND di.not_part = false
                            """).param("id", id).query(Long.class).single()
                    + jdbc.sql("SELECT COUNT(*) FROM stock_adjustments WHERE part_id = :id")
                            .param("id", id).query(Long.class).single();
            if (moved > 0) {
                throw ApiException.conflict("OPENING_LOCKED", "확정된 입출고나 재고 조정이 있는 부품은 기초재고를 바꿀 수 없습니다.");
            }
            audit.entry(AuditAction.PART_UPDATE, AuditTarget.PART, id).label(label)
                    .field("openingStock", part.getOpeningStock(), in.openingStock()).by(me.id()).save();
            part.changeOpeningStock(in.openingStock());
        }
        if (in.scope() != null) {
            Set<VehicleType> types = vehicleTypes(in.vehicleTypeIds());
            checkApplication(in.scope(), in.powertrain(), in.yearFrom(), in.yearTo(), types);
            String before = describeApplication(part.getScope(), part.getPowertrain(), part.getYearFrom(),
                    part.getYearTo(), part.getVehicleTypes());
            String after = describeApplication(in.scope(), in.powertrain(), in.yearFrom(), in.yearTo(), types);
            audit.entry(AuditAction.PART_UPDATE, AuditTarget.PART, id).label(label)
                    .field("application", before, after).by(me.id()).saveIfChanged();
            part.changeApplication(in.scope(), in.powertrain(), in.yearFrom(), in.yearTo(), types);
        }
        return PartView.of(part);
    }

    /** 화면과 같은 범위. 음수면 재고가 모자라도 부족으로 나오지 않는다. */
    private static void checkSafetyStock(BigDecimal safetyStock) {
        if (safetyStock != null && safetyStock.signum() < 0) {
            throw ApiException.badRequest("VALUE_INVALID", "안전재고는 0 이상으로 적어 주세요.");
        }
    }

    /** 묶음 단위와 부품의 단위(재고를 세는 단위)가 서로 맞는지. SET은 낱개, 통·드럼은 L·KG로 센다. */
    private static void checkPackaging(Part part, Packaging p, String stockUnit) {
        if (Texts.isBlank(p.unit())) {
            return;
        }
        String unit = p.unit().trim();
        boolean set = unit.equals("SET");
        // 요소수처럼 L로 사 오는 부품은 초기 데이터에만 있다. 이미 그런 부품은 다른 값을 고칠 수 있어야 한다
        if (!set && !unit.equals("통") && !unit.equals("드럼") && !unit.equals(part.getContainerUnit())) {
            throw ApiException.badRequest("INVALID_PACKAGING", "묶음 단위는 SET·통·드럼 중에서 고르세요.");
        }
        BigDecimal size = p.size();
        if (set && (size == null || size.stripTrailingZeros().scale() > 0 || size.compareTo(BigDecimal.valueOf(2)) < 0
                || size.compareTo(PACKAGING_MAX) > 0)) {
            throw ApiException.badRequest("INVALID_PACKAGING_SIZE", "1SET에 든 개수는 2 이상 정수로 입력하세요.");
        }
        if (!set && (size == null || size.stripTrailingZeros().scale() > 2 || size.signum() <= 0
                || size.compareTo(PACKAGING_MAX) > 0)) {
            throw ApiException.badRequest("INVALID_PACKAGING_SIZE",
                    "1" + packagingName(unit) + "에 든 양은 0보다 큰 수로, 소수 둘째 자리까지 입력하세요.");
        }
        UnitKind kind = UnitKind.fromWritten(stockUnit);
        if (set ? kind != UnitKind.EA : kind != UnitKind.L && kind != UnitKind.KG) {
            throw ApiException.badRequest("INVALID_STOCK_UNIT", set ? "SET로 관리하는 부품의 단위는 EA여야 합니다."
                    : "통·드럼으로 관리하는 부품의 단위는 L 또는 KG여야 합니다.");
        }
    }

    /**
     * 묶음 단위 때문에 재고를 세는 단위가 바뀌면(EA → L) 지금까지의 숫자를 다른 뜻으로 읽게 된다(10개 → 10L).
     * 재고·단가·서류가 하나도 없을 때만 바꾼다. 용량이나 개수만 고치는 것은 다음 서류부터 적용되므로 언제나 된다.
     */
    private void checkStockUnitChange(Part part, Packaging p, String unit) {
        boolean packaged = part.getUnitsPerSet() != null || part.getContainerCapacity() != null
                || !Texts.isBlank(p.unit());
        UnitKind before = UnitKind.fromWritten(part.getUnit());
        UnitKind after = UnitKind.fromWritten(unit);
        if (!packaged || part.getUnit().equals(unit) || before != null && before == after) {
            return;
        }
        Long used = jdbc.sql("""
                        SELECT COUNT(*) FROM document_items di JOIN documents d ON d.id = di.document_id
                        WHERE di.part_id = :id AND d.status NOT IN ('REJECTED', 'MECHANIC_CANCELLED') AND di.not_part = false
                        """).param("id", part.getId()).query(Long.class).single()
                + jdbc.sql("SELECT COUNT(*) FROM stock_adjustments WHERE part_id = :id")
                        .param("id", part.getId()).query(Long.class).single();
        if (used > 0 || part.getOpeningStock().signum() != 0 || part.getLastPrice() != null) {
            throw ApiException.conflict("STOCK_UNIT_LOCKED", "재고·단가·서류 기록이 있는 부품은 재고 단위를 " + part.getUnit()
                    + "에서 " + unit + "로 바꿀 수 없습니다. 새 부품으로 추가하고 이 부품은 사용 중지하세요.");
        }
    }

    private static void applyPackaging(Part part, Packaging p) {
        boolean none = Texts.isBlank(p.unit());
        boolean set = !none && p.unit().trim().equals("SET");
        part.changeUnitsPerSet(set ? p.size().intValueExact() : null);
        part.changeContainer(none || set ? null : p.size(), none || set ? null : p.unit().trim());
    }

    /** 묶음을 부르는 말. 요소수처럼 L로 사 오는 부품은 통으로 부른다 */
    private static String packagingName(String unit) {
        return unit.equals("드럼") ? unit : "통";
    }

    /** 수정이력에 남길 글. 예: "1드럼 = 200L", "1SET = 10개". 묶음이 없으면 null */
    private static String describePackaging(Part part) {
        if (part.getContainerCapacity() != null) {
            return "1" + packagingName(part.getContainerUnit()) + " = "
                    + part.getContainerCapacity().stripTrailingZeros().toPlainString() + part.getUnit();
        }
        return part.getUnitsPerSet() == null ? null : "1SET = " + part.getUnitsPerSet() + "개";
    }

    @Transactional
    public PartView setPartActive(LoginUser me, Long id, boolean active) {
        Part part = part(id);
        audit.entry(AuditAction.PART_UPDATE, AuditTarget.PART, id).label(part.getCode())
                .field("active", part.isActive(), active).by(me.id()).saveIfChanged();
        part.changeActive(active);
        return PartView.of(part);
    }

    // ───────────── 차량·거래처 ─────────────

    @Transactional
    public VehicleView createVehicle(LoginUser me, String plateNo, Long typeId, Integer modelYear) {
        if (Texts.isBlank(plateNo) || modelYear == null) {
            throw ApiException.badRequest("VEHICLE_REQUIRED", "차량번호와 연식을 입력하세요.");
        }
        checkModelYear(modelYear);
        String plate = availablePlate(plateNo, null);
        Vehicle v = vehicleRepository.save(new Vehicle(plate, usableType(typeId), modelYear));
        audit.entry(AuditAction.MASTER_CREATE, AuditTarget.VEHICLE, v.getId()).label(v.getPlateNo())
                .detail(Map.of("차종", v.getVehicleType().getCode(), "연식", modelYear)).by(me.id()).save();
        return VehicleView.of(v);
    }

    /**
     * 차량번호·차종·연식 바꾸기. 비운 값은 그대로 둔다. 확정 문서의 코드는 그대로이고, 검토 대기 문서는 차량번호 다시 고르기로 반영한다.
     * 문서는 차량을 id로 가리키므로, 차량번호를 고치면 예전 문서에도 새 번호로 나온다(바꾸기 전 번호는 수정이력에 남는다).
     */
    @Transactional
    public VehicleView updateVehicle(LoginUser me, Long id, String plateNo, Long typeId, Integer modelYear) {
        Vehicle v = vehicleRepository.findById(id).orElseThrow(() -> ApiException.notFound("차량"));
        // 이미 그 차종인 차량은 차종이 중지된 뒤에도 연식·번호를 고칠 수 있어야 한다
        VehicleType type = typeId == null || typeId.equals(v.getVehicleType().getId()) ? v.getVehicleType()
                : usableType(typeId);
        int year = modelYear == null ? v.getModelYear() : modelYear;
        if (year != v.getModelYear()) {
            checkModelYear(year); // 예전에 들어간 연식이 범위 밖이어도 차량번호는 고칠 수 있게 바뀔 때만 본다
        }
        String plate = Texts.isBlank(plateNo) ? v.getPlateNo() : availablePlate(plateNo, id);
        audit.entry(AuditAction.MASTER_UPDATE, AuditTarget.VEHICLE, id).label(v.getPlateNo())
                .field("plateNo", v.getPlateNo(), plate).by(me.id()).saveIfChanged();
        audit.entry(AuditAction.MASTER_UPDATE, AuditTarget.VEHICLE, id).label(v.getPlateNo())
                .field("vehicle", v.getVehicleType().getCode() + " " + v.getModelYear(), type.getCode() + " " + year)
                .by(me.id()).saveIfChanged();
        v.change(plate, type, year);
        return VehicleView.of(v);
    }

    /** 화면·파일 가져오기와 같은 범위. 틀린 연식이 들어가면 연식을 따지는 부품이 그 차에 연결되지 않는다. */
    void checkModelYear(int year) {
        int max = LocalDate.now(clock).getYear() + 1;
        if (year < MIN_MODEL_YEAR || year > max) {
            throw ApiException.badRequest("VALUE_INVALID", "연식은 " + MIN_MODEL_YEAR + "~" + max
                    + " 사이로 적어 주세요.");
        }
    }

    /** 공백을 지운 차량번호. 너무 길거나 다른 차량이 쓰고 있으면 거절한다(selfId = 고치는 차량, 추가할 때는 null). */
    private String availablePlate(String plateNo, Long selfId) {
        String plate = plateNo.replaceAll("\\s+", "");
        if (plate.length() > PLATE_MAX) {
            throw ApiException.badRequest("PLATE_TOO_LONG", "차량번호는 " + PLATE_MAX + "자까지 입력할 수 있습니다.");
        }
        if (vehicleRepository.findAll().stream()
                .anyMatch(v -> !v.getId().equals(selfId) && v.getPlateNo().equals(plate))) {
            throw ApiException.conflict("PLATE_EXISTS", "이미 있는 차량번호입니다.");
        }
        return plate;
    }

    @Transactional
    public VehicleView setVehicleActive(LoginUser me, Long id, boolean active) {
        Vehicle v = vehicleRepository.findById(id).orElseThrow(() -> ApiException.notFound("차량"));
        audit.entry(AuditAction.MASTER_UPDATE, AuditTarget.VEHICLE, id).label(v.getPlateNo())
                .field("active", v.isActive(), active).by(me.id()).saveIfChanged();
        v.changeActive(active);
        return VehicleView.of(v);
    }

    @Transactional
    public MasterViews.VendorView createVendor(LoginUser me, String name) {
        if (Texts.isBlank(name)) {
            throw ApiException.badRequest("VENDOR_REQUIRED", "거래처명을 입력하세요.");
        }
        String n = name.trim();
        if (vendorRepository.findAll().stream().anyMatch(v -> v.getName().equals(n))) {
            throw ApiException.conflict("VENDOR_EXISTS", "이미 있는 거래처입니다.");
        }
        Vendor v = vendorRepository.save(new Vendor(n));
        audit.entry(AuditAction.MASTER_CREATE, AuditTarget.VENDOR, v.getId()).label(v.getName()).by(me.id()).save();
        return vendorView(v);
    }

    /** 거래처 이름 바꾸기. 예전 이름으로 찍힌 서류도 계속 찾도록 옛 이름을 표기로 남긴다. */
    @Transactional
    public MasterViews.VendorView renameVendor(LoginUser me, Long id, String name) {
        Vendor v = vendor(id);
        if (Texts.isBlank(name)) {
            throw ApiException.badRequest("VENDOR_REQUIRED", "거래처명을 입력하세요.");
        }
        String n = name.trim();
        if (n.equals(v.getName())) {
            return vendorView(v);
        }
        if (vendorRepository.findAll().stream().anyMatch(o -> o.getName().equals(n))) {
            throw ApiException.conflict("VENDOR_EXISTS", "이미 있는 거래처입니다.");
        }
        String before = v.getName();
        changed(me, AuditTarget.VENDOR, id, before, "name", before, n);
        v.changeName(n);
        if (aliasesOf(id).stream().noneMatch(a -> a.getAlias().equals(before))) {
            vendorAliasRepository.save(new VendorAlias(v, before));
        }
        return vendorView(v);
    }

    /** 잘못 넣은 거래처 표기 지우기. 문서는 거래처를 직접 가리키므로 지워도 예전 기록은 그대로다. */
    @Transactional
    public MasterViews.VendorView removeVendorAlias(LoginUser me, Long aliasId) {
        VendorAlias alias = vendorAliasRepository.findById(aliasId)
                .orElseThrow(() -> ApiException.notFound("거래처 표기"));
        Vendor v = alias.getVendor();
        changed(me, AuditTarget.VENDOR, v.getId(), v.getName(), "alias", alias.getAlias(), null);
        vendorAliasRepository.delete(alias);
        vendorAliasRepository.flush();
        return vendorView(v);
    }

    @Transactional
    public MasterViews.VendorView addVendorAlias(LoginUser me, Long vendorId, String alias) {
        Vendor v = vendor(vendorId);
        if (Texts.isBlank(alias)) {
            throw ApiException.badRequest("ALIAS_REQUIRED", "거래처 표기를 입력하세요.");
        }
        if (aliasesOf(vendorId).stream().anyMatch(a -> a.getAlias().equals(alias.trim()))) {
            throw ApiException.conflict("ALIAS_EXISTS", "이미 있는 거래처 표기입니다.");
        }
        aliasOwner(vendorId, alias).ifPresent(owner -> {
            throw ApiException.conflict("ALIAS_EXISTS", aliasTaken(owner, alias));
        });
        vendorAliasRepository.save(new VendorAlias(v, alias.trim()));
        audit.entry(AuditAction.MASTER_UPDATE, AuditTarget.VENDOR, v.getId()).label(v.getName())
                .field("alias", null, alias.trim()).by(me.id()).save();
        return vendorView(v);
    }

    @Transactional
    public MasterViews.VendorView setVendorActive(LoginUser me, Long id, boolean active) {
        Vendor v = vendor(id);
        audit.entry(AuditAction.MASTER_UPDATE, AuditTarget.VENDOR, id).label(v.getName())
                .field("active", v.isActive(), active).by(me.id()).saveIfChanged();
        v.changeActive(active);
        return vendorView(v);
    }

    /**
     * 거래처의 부가세 포함 여부 바꾸기(true 포함 · false 공급가액 · null 모름). 결산 금액과 단가 오차 판단이 바로 새 기준을 따르므로
     * 지난 결산 금액도 바뀐다(서류 이름 설정을 바꿀 때와 같음). 그때 값은 수정이력에 남는다.
     */
    @Transactional
    public MasterViews.VendorView setVendorVatIncluded(LoginUser me, Long id, Boolean vatIncluded) {
        Vendor v = vendor(id);
        changed(me, AuditTarget.VENDOR, id, v.getName(), "vatIncluded", v.getVatIncluded(), vatIncluded);
        v.changeVatIncluded(vatIncluded);
        return vendorView(v);
    }

    /**
     * 이 표기를 이미 쓰는 다른 거래처. 두 곳에 있으면 서류가 어느 거래처로 연결될지 알 수 없어 한 곳에만 둔다.
     * 서류에서 찾을 때처럼 띄어쓰기는 무시하고 거래처명도 견주며, 서류에 연결되지 않는 중지한 거래처는 보지 않는다.
     */
    Optional<Vendor> aliasOwner(Long vendorId, String alias) {
        String key = Texts.normalize(alias);
        return Stream.concat(
                        vendorRepository.findAll().stream().filter(v -> Texts.normalize(v.getName()).equals(key)),
                        vendorAliasRepository.findAll(Sort.by("id")).stream()
                                .filter(a -> Texts.normalize(a.getAlias()).equals(key)).map(VendorAlias::getVendor))
                .filter(v -> v.isActive() && !v.getId().equals(vendorId)).findFirst();
    }

    static String aliasTaken(Vendor owner, String alias) {
        return "\"" + alias.trim() + "\" 표기는 이미 " + owner.getName() + "에 있습니다. 한 거래처에만 적어 주세요.";
    }

    private List<VendorAlias> aliasesOf(Long vendorId) {
        return vendorAliasRepository.findAll(Sort.by("id")).stream()
                .filter(a -> a.getVendor().getId().equals(vendorId)).toList();
    }

    private MasterViews.VendorView vendorView(Vendor v) {
        return new MasterViews.VendorView(v.getId(), v.getName(), v.isActive(), v.getVatIncluded(), aliasesOf(v.getId()).stream()
                .map(a -> new MasterViews.VendorAliasView(a.getId(), a.getAlias())).toList());
    }

    // ───────────── 차종 ─────────────

    @Transactional
    public MasterViews.VehicleTypeView createVehicleType(LoginUser me, String code, String name, Powertrain powertrain,
                                                         String maker, String segment) {
        String c = Texts.trimToNull(code);
        if (c == null || !TYPE_CODE.matcher(c).matches()) {
            throw ApiException.badRequest("INVALID_TYPE_CODE", "차종 코드는 영문 대문자와 숫자 2~3자리입니다(예: E6).");
        }
        if (Texts.isBlank(name) || powertrain == null) {
            throw ApiException.badRequest("TYPE_REQUIRED", "차종 이름과 동력원을 입력하세요.");
        }
        if (vehicleTypeRepository.findAll().stream()
                .anyMatch(t -> t.getCode().equals(c) || t.getName().equals(name.trim()))) {
            throw ApiException.conflict("TYPE_EXISTS", "이미 있는 차종 코드 또는 이름입니다.");
        }
        VehicleType t = vehicleTypeRepository.save(new VehicleType(c, name.trim(), powertrain,
                Texts.trimToNull(maker), Texts.trimToNull(segment)));
        audit.entry(AuditAction.MASTER_CREATE, AuditTarget.VEHICLE_TYPE, t.getId()).label(t.getCode())
                .detail(Map.of("이름", t.getName(), "동력원", powertrain.name())).by(me.id()).save();
        return MasterViews.VehicleTypeView.of(t);
    }

    /** 이름·제조사·구분만 바꾼다. 코드는 표준코드(BRK-E1-001)에 들어 있고, 동력원은 부품 적용 조건이라 바꾸지 않는다. */
    @Transactional
    public MasterViews.VehicleTypeView updateVehicleType(LoginUser me, Long id, String name, String maker,
                                                         String segment) {
        VehicleType t = vehicleType(id);
        if (Texts.isBlank(name)) {
            throw ApiException.badRequest("TYPE_REQUIRED", "차종 이름을 입력하세요.");
        }
        if (vehicleTypeRepository.findAll().stream()
                .anyMatch(o -> !o.getId().equals(id) && o.getName().equals(name.trim()))) {
            throw ApiException.conflict("TYPE_EXISTS", "이미 있는 차종 이름입니다.");
        }
        changed(me, AuditTarget.VEHICLE_TYPE, id, t.getCode(), "name", t.getName(), name.trim());
        changed(me, AuditTarget.VEHICLE_TYPE, id, t.getCode(), "maker", t.getMaker(), Texts.trimToNull(maker));
        changed(me, AuditTarget.VEHICLE_TYPE, id, t.getCode(), "segment", t.getSegment(), Texts.trimToNull(segment));
        t.change(name.trim(), Texts.trimToNull(maker), Texts.trimToNull(segment));
        return MasterViews.VehicleTypeView.of(t);
    }

    @Transactional
    public MasterViews.VehicleTypeView setVehicleTypeActive(LoginUser me, Long id, boolean active) {
        VehicleType t = vehicleType(id);
        changed(me, AuditTarget.VEHICLE_TYPE, id, t.getCode(), "active", t.isActive(), active);
        t.changeActive(active);
        return MasterViews.VehicleTypeView.of(t);
    }

    // ───────────── 부품군 ─────────────

    /** 새 부품군. code는 표준코드의 앞 세 글자가 된다. 이름과 코드 모두 겹칠 수 없다(이름은 띄어쓰기만 달라도 같은 것으로 본다). */
    @Transactional
    public MasterViews.PartGroupView createPartGroup(LoginUser me, String code, String name) {
        String c = Texts.trimToNull(code);
        String n = Texts.trimToNull(name);
        if (n == null || c == null) {
            throw ApiException.badRequest("GROUP_REQUIRED", "부품군 이름과 영문 코드를 모두 입력하세요.");
        }
        if (!GROUP_CODE.matcher(c).matches()) {
            throw ApiException.badRequest("INVALID_GROUP_CODE", "부품군 코드는 영문 대문자 3글자입니다(예: BRK).");
        }
        if (n.length() > 50) {
            throw ApiException.badRequest("INVALID_INPUT", "부품군 이름은 50자까지 입력하세요.");
        }
        for (PartGroup g : partGroupRepository.findAll()) {
            if (g.getCode().equals(c)) {
                throw ApiException.conflict("GROUP_EXISTS", c + "는 이미 '" + g.getName() + "' 부품군이 쓰는 코드입니다.");
            }
            if (g.getName().replaceAll("\\s+", "").equalsIgnoreCase(n.replaceAll("\\s+", ""))) {
                throw ApiException.conflict("GROUP_EXISTS", "이미 있는 부품군입니다: " + g.getCode() + " " + g.getName());
            }
        }
        PartGroup g = partGroupRepository.save(new PartGroup(c, n));
        audit.entry(AuditAction.MASTER_CREATE, AuditTarget.PART_GROUP, g.getId()).label(g.getName())
                .detail(Map.of("코드", g.getCode())).by(me.id()).save();
        return MasterViews.PartGroupView.of(g);
    }

    // ───────────── 부품종류 ─────────────

    /** 새 부품종류. 기존 기록 정리(A-09)에서도 쓴다. */
    @Transactional
    public MasterViews.PartKindView createPartKind(LoginUser me, String name, String partGroup) {
        checkPartKind(null, name, partGroup);
        PartKind k = partKindRepository.save(new PartKind(name.trim(), partGroup.trim()));
        audit.entry(AuditAction.MASTER_CREATE, AuditTarget.PART_KIND, k.getId()).label(k.getName())
                .detail(Map.of("부품군", k.getPartGroup())).by(me.id()).save();
        return new MasterViews.PartKindView(k.getId(), k.getName(), k.getPartGroup(), 0);
    }

    /** 이름을 바꿔도 별칭·부품이 따라간다(R-04: 이름이 아니라 번호로 가리킴). */
    @Transactional
    public MasterViews.PartKindView updatePartKind(LoginUser me, Long id, String name, String partGroup) {
        PartKind k = kind(id);
        checkPartKind(id, name, partGroup);
        changed(me, AuditTarget.PART_KIND, id, k.getName(), "partGroup", k.getPartGroup(), partGroup.trim());
        changed(me, AuditTarget.PART_KIND, id, k.getName(), "name", k.getName(), name.trim());
        k.change(name.trim(), partGroup.trim());
        long codes = partRepository.findAll().stream()
                .filter(p -> p.isActive() && p.getPartKind().getId().equals(id)).count();
        return new MasterViews.PartKindView(k.getId(), k.getName(), k.getPartGroup(), codes);
    }

    private void checkPartKind(Long id, String name, String partGroup) {
        if (Texts.isBlank(name) || Texts.isBlank(partGroup)) {
            throw ApiException.badRequest("KIND_REQUIRED", "부품종류 이름과 부품군을 입력하세요.");
        }
        if (!partGroupRepository.existsByName(partGroup.trim())) {
            throw ApiException.badRequest("GROUP_NOT_FOUND", "등록되지 않은 부품군입니다. 부품군을 먼저 추가해 주세요.");
        }
        partKindRepository.findByName(name.trim()).filter(k -> !k.getId().equals(id)).ifPresent(k -> {
            throw ApiException.conflict("KIND_EXISTS", "이미 있는 부품종류입니다.");
        });
    }

    // ───────────── 품번 ─────────────

    @Transactional
    public MasterViews.PartNumberView addPartNumber(LoginUser me, Long partId, String partNo, Long vendorId) {
        Part part = part(partId);
        checkPartNumber(null, partNo, vendorId);
        Vendor vendor = vendorId == null ? null : vendor(vendorId);
        PartNumber n = partNumberRepository.save(new PartNumber(part, partNo.trim(), vendor));
        audit.entry(AuditAction.PART_UPDATE, AuditTarget.PART, partId).label(part.getCode())
                .field("partNo", null, describe(n)).by(me.id()).save();
        return MasterViews.PartNumberView.of(n);
    }

    /** 연결할 부품을 바꾸면 두 부품의 이력에 각각 남긴다: 옛 부품에서는 빠지고, 새 부품에는 붙은 것으로. */
    @Transactional
    public MasterViews.PartNumberView updatePartNumber(LoginUser me, Long id, Long partId, String partNo,
                                                       Long vendorId) {
        PartNumber n = partNumberRepository.findById(id).orElseThrow(() -> ApiException.notFound("품번"));
        Part part = part(partId);
        checkPartNumber(id, partNo, vendorId);
        Part oldPart = n.getPart();
        String before = describe(n);
        n.change(part, partNo.trim(), vendorId == null ? null : vendor(vendorId));
        if (oldPart.getId().equals(part.getId())) {
            partNumberChanged(me, part, before, describe(n));
        } else {
            partNumberChanged(me, oldPart, before, null);
            partNumberChanged(me, part, null, describe(n));
        }
        return MasterViews.PartNumberView.of(n);
    }

    @Transactional
    public void removePartNumber(LoginUser me, Long id) {
        PartNumber n = partNumberRepository.findById(id).orElseThrow(() -> ApiException.notFound("품번"));
        audit.entry(AuditAction.PART_UPDATE, AuditTarget.PART, n.getPart().getId()).label(n.getPart().getCode())
                .field("partNo", describe(n), null).by(me.id()).save();
        partNumberRepository.delete(n);
    }

    /** 같은 거래처(없음 포함)에 같은 품번은 하나뿐이다. 수정할 때는 자기 자신을 빼고 본다. */
    private void checkPartNumber(Long selfId, String partNo, Long vendorId) {
        if (Texts.isBlank(partNo)) {
            throw ApiException.badRequest("PART_NO_REQUIRED", "품번을 입력하세요.");
        }
        String key = Texts.normalize(partNo);
        partNumberRepository.findAllByOrderByIdAsc().stream()
                .filter(n -> !n.getId().equals(selfId) && Texts.normalize(n.getPartNo()).equals(key)
                        && Objects.equals(vendorId, n.getVendor() == null ? null : n.getVendor().getId()))
                .findFirst().ifPresent(n -> {
                    throw ApiException.conflict("PART_NO_EXISTS", "이미 " + n.getPart().getCode() + "에 있는 품번입니다.");
                });
    }

    private void partNumberChanged(LoginUser me, Part part, String before, String after) {
        audit.entry(AuditAction.PART_UPDATE, AuditTarget.PART, part.getId()).label(part.getCode())
                .field("partNo", before, after).by(me.id()).saveIfChanged();
    }

    private static String describe(PartNumber n) {
        return n.getVendor() == null ? n.getPartNo() : n.getPartNo() + " (" + n.getVendor().getName() + ")";
    }

    // ───────────── 줄임말 ─────────────

    public record SynonymInput(String fromText, String toText, Integer sortOrder, String note) {
    }

    @Transactional
    public MasterViews.SynonymView createSynonym(LoginUser me, SynonymInput in) {
        checkSynonym(in);
        int order = in.sortOrder() != null ? in.sortOrder() : synonymRepository.findAll().stream()
                .mapToInt(Synonym::getSortOrder).max().orElse(0) + 1;
        Synonym s = synonymRepository.save(new Synonym(in.fromText().trim(), toText(in), order,
                Texts.trimToNull(in.note())));
        audit.entry(AuditAction.MASTER_CREATE, AuditTarget.SYNONYM, s.getId()).label(s.getFromText())
                .detail(Map.of("바꿀_말", s.getToText(), "순서", order)).by(me.id()).save();
        return synonymView(s);
    }

    @Transactional
    public MasterViews.SynonymView updateSynonym(LoginUser me, Long id, SynonymInput in) {
        Synonym s = synonymRepository.findById(id).orElseThrow(() -> ApiException.notFound("줄임말"));
        checkSynonym(in);
        int order = in.sortOrder() == null ? s.getSortOrder() : in.sortOrder();
        String label = s.getFromText();
        changed(me, AuditTarget.SYNONYM, id, label, "fromText", s.getFromText(), in.fromText().trim());
        changed(me, AuditTarget.SYNONYM, id, label, "toText", s.getToText(), toText(in));
        changed(me, AuditTarget.SYNONYM, id, label, "sortOrder", s.getSortOrder(), order);
        s.change(in.fromText().trim(), toText(in), order, Texts.trimToNull(in.note()));
        return synonymView(s);
    }

    /** 줄임말은 다른 기록이 가리키지 않으므로 지운다. 지운 내용은 수정이력에 남는다. */
    @Transactional
    public void removeSynonym(LoginUser me, Long id) {
        Synonym s = synonymRepository.findById(id).orElseThrow(() -> ApiException.notFound("줄임말"));
        changed(me, AuditTarget.SYNONYM, id, s.getFromText(), "synonym", s.getFromText() + " → " + s.getToText(),
                null);
        synonymRepository.delete(s);
    }

    /**
     * 바꿀 말은 비워도 된다: 비우면 그 글자를 지운다(DB v4 34번 "L/R" → 좌우 표기를 빼고 묶음).
     * 재고는 왼쪽·오른쪽 부품을 따로 세지 않아 L/R을 빼도 다른 부품끼리 합쳐지지 않는다.
     */
    private static void checkSynonym(SynonymInput in) {
        if (Texts.isBlank(in.fromText())) {
            throw ApiException.badRequest("SYNONYM_REQUIRED", "줄임말을 입력하세요.");
        }
    }

    private static String toText(SynonymInput in) {
        return in.toText() == null ? "" : in.toText().trim();
    }

    private static MasterViews.SynonymView synonymView(Synonym s) {
        return new MasterViews.SynonymView(s.getId(), s.getSortOrder(), s.getFromText(), s.getToText(), s.getNote());
    }

    private void changed(LoginUser me, AuditTarget target, Long id, String label, String field, Object before,
                         Object after) {
        audit.entry(AuditAction.MASTER_UPDATE, target, id).label(label).field(field, before, after).by(me.id())
                .saveIfChanged();
    }

    // ───────────── 도우미 ─────────────

    private static void checkFixedPart(PartKind kind, Part fixedPart) {
        if (fixedPart != null && !Objects.equals(fixedPart.getPartKind().getId(), kind.getId())) {
            throw ApiException.badRequest("KIND_MISMATCH", "고정코드가 다른 부품종류의 표준코드입니다. 부품종류와 고정코드를 맞춰 주세요.");
        }
    }

    /**
     * 새 표준코드의 앞 두 칸이 부품종류의 부품군·적용범위와 맞는지. 코드는 만든 뒤 바꿀 수 없어 만들 때 막는다(화면과 파일 가져오기 모두).
     * 콜론 앞에 적은 열 이름을 가져오기 창이 틀린 칸으로 표시한다.
     */
    private void checkCodeMatches(String code, PartKind kind, PartScope scope, Powertrain powertrain, Set<VehicleType> types) {
        String group = partGroupRepository.findByName(kind.getPartGroup())
                .orElseThrow(() -> ApiException.badRequest("GROUP_NOT_FOUND", "부품종류의 부품군 '" + kind.getPartGroup()
                        + "'이(가) 등록되어 있지 않습니다. 부품군을 먼저 추가해 주세요.")).getCode();
        String[] cells = code.split("-");
        if (!cells[0].equals(group)) {
            throw ApiException.badRequest("CODE_GROUP_MISMATCH", "표준코드의 앞 세 글자가 부품종류와 맞지 않습니다: '"
                    + kind.getName() + "'은(는) " + group + "(으)로 시작해야 합니다.");
        }
        List<String> uses = switch (scope) {
            case ALL -> List.of("ALL");
            case POWERTRAIN -> List.of(powertrain == Powertrain.DIESEL ? "IC" : "EV");
            case TYPE, TYPE_YEAR -> types.stream().map(VehicleType::getCode).sorted().toList();
        };
        if (!uses.contains(cells[1])) {
            throw ApiException.badRequest("CODE_USE_MISMATCH", "표준코드의 가운데 칸이 적용범위와 맞지 않습니다: "
                    + String.join(", ", uses) + (uses.size() > 1 ? " 중 하나여야 합니다." : "이어야 합니다."));
        }
    }

    private static void checkApplication(PartScope scope, Powertrain powertrain, Integer yearFrom, Integer yearTo,
                                         Set<VehicleType> types) {
        if (scope == null) {
            throw ApiException.badRequest("SCOPE_REQUIRED", "적용범위를 고르세요.");
        }
        switch (scope) {
            case POWERTRAIN -> {
                if (powertrain == null) {
                    throw ApiException.badRequest("POWERTRAIN_REQUIRED", "적용 동력원을 고르세요.");
                }
            }
            case TYPE -> {
                if (types.isEmpty()) {
                    throw ApiException.badRequest("TYPES_REQUIRED", "적용 차종을 하나 이상 고르세요.");
                }
            }
            case TYPE_YEAR -> {
                if (types.isEmpty() || yearFrom == null && yearTo == null) {
                    throw ApiException.badRequest("TYPE_YEAR_REQUIRED", "적용 차종과 연식(시작 또는 끝)을 입력하세요.");
                }
            }
            default -> {
            }
        }
    }

    private static String describeApplication(PartScope scope, Powertrain powertrain, Integer from, Integer to,
                                              Set<VehicleType> types) {
        return scope.name() + (powertrain == null ? "" : " " + powertrain.name())
                + (from == null && to == null ? "" : " " + (from == null ? "" : from) + "~" + (to == null ? "" : to))
                + (types.isEmpty() ? "" : " " + types.stream().map(VehicleType::getCode).sorted()
                .collect(Collectors.joining(",")));
    }

    private static BigDecimal orZero(BigDecimal v) {
        return v == null ? BigDecimal.ZERO : v;
    }

    private Set<VehicleType> vehicleTypes(List<Long> ids) {
        if (ids == null || ids.isEmpty()) {
            return new HashSet<>();
        }
        List<VehicleType> found = vehicleTypeRepository.findAllById(ids);
        if (found.size() != new HashSet<>(ids).size()) {
            throw ApiException.notFound("차종");
        }
        return new HashSet<>(found);
    }

    private PartKind kind(Long id) {
        if (id == null) {
            throw ApiException.badRequest("KIND_REQUIRED", "부품종류를 고르세요.");
        }
        return partKindRepository.findById(id).orElseThrow(() -> ApiException.notFound("부품종류"));
    }

    private Part part(Long id) {
        return partRepository.findById(id).orElseThrow(() -> ApiException.notFound("표준코드"));
    }

    private Vendor vendor(Long id) {
        return vendorRepository.findById(id).orElseThrow(() -> ApiException.notFound("거래처"));
    }

    /**
     * 차량에 새로 붙일 차종. 화면은 중지한 차종을 고를 수 없게 하지만 파일 가져오기는 화면을 거치지 않으므로 여기서 막는다.
     * 가져오기 창은 문구에 나온 열 이름으로 틀린 칸을 찾는다. "사용"이라고 쓰면 사용 칸까지 틀린 것으로 보여 넣지 않는다.
     */
    private VehicleType usableType(Long id) {
        VehicleType type = vehicleType(id);
        if (!type.isActive()) {
            throw ApiException.badRequest("TYPE_INACTIVE", "중지한 차종 \"" + type.getName()
                    + "\"입니다. 다시 쓰려면 차종을 먼저 복구해 주세요.");
        }
        return type;
    }

    private VehicleType vehicleType(Long id) {
        if (id == null) {
            throw ApiException.badRequest("TYPE_REQUIRED", "차종을 고르세요.");
        }
        return vehicleTypeRepository.findById(id).orElseThrow(() -> ApiException.notFound("차종"));
    }
}
