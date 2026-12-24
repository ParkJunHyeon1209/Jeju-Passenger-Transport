package com.jeju.inventory.master;

import com.jeju.inventory.audit.AuditAction;
import com.jeju.inventory.audit.AuditService;
import com.jeju.inventory.audit.AuditTarget;
import com.jeju.inventory.auth.LoginUser;
import com.jeju.inventory.common.ApiException;
import com.jeju.inventory.common.TableFiles;
import com.jeju.inventory.common.Texts;
import com.jeju.inventory.setting.SettingKey;
import com.jeju.inventory.setting.SettingService;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * 기준 정보 CSV 내보내기·가져오기(A-16).
 *
 * <p>가져오기는 한 줄씩 화면에서 고칠 때와 같은 규칙(MasterAdminService)을 거친다. 미리보기는 실제로 반영해 본 뒤
 * 되돌리는 방식이라, 미리보기에서 된 것이 반영에서 안 되는 일이 없다. 오류 줄이 하나라도 있으면 아무것도 반영하지 않는다.</p>
 */
@Service
public class MasterCsvService {

    private static final String LIST_SEPARATOR = ";";

    private final MasterAdminService admin;
    private final VehicleRepository vehicles;
    private final VehicleTypeRepository vehicleTypes;
    private final VendorRepository vendors;
    private final VendorAliasRepository vendorAliases;
    private final PartRepository parts;
    private final PartKindRepository partKinds;
    private final AliasRepository aliases;
    private final SettingService settings;
    private final AuditService audit;
    private final TransactionTemplate tx;

    public MasterCsvService(MasterAdminService admin, VehicleRepository vehicles, VehicleTypeRepository vehicleTypes,
                            VendorRepository vendors, VendorAliasRepository vendorAliases, PartRepository parts,
                            PartKindRepository partKinds, AliasRepository aliases, SettingService settings,
                            AuditService audit, PlatformTransactionManager transactionManager) {
        this.admin = admin;
        this.vehicles = vehicles;
        this.vehicleTypes = vehicleTypes;
        this.vendors = vendors;
        this.vendorAliases = vendorAliases;
        this.parts = parts;
        this.partKinds = partKinds;
        this.aliases = aliases;
        this.settings = settings;
        this.audit = audit;
        this.tx = new TransactionTemplate(transactionManager);
    }

    /** 주소에 쓰는 이름(vehicles 등)과 열 이름. 열 이름은 파일 첫 줄에 그대로 나온다. */
    public enum CsvType {
        VEHICLES("vehicles", "차량", List.of("차량번호", "차종코드", "연식", "사용")),
        VENDORS("vendors", "거래처", List.of("거래처명", "표기", "사용")),
        PARTS("parts", "부품", List.of("표준코드", "품명", "부품종류", "적용범위", "동력원", "적용차종", "연식시작",
                "연식끝", "단위", "안전재고", "기초재고", "초기단가", "사용")),
        ALIASES("aliases", "별칭", List.of("별칭", "부품종류", "고정코드", "고정거래처", "사용"));

        private final String path;
        private final String label;
        private final List<String> columns;

        CsvType(String path, String label, List<String> columns) {
            this.path = path;
            this.label = label;
            this.columns = columns;
        }

        public String label() {
            return label;
        }

        static CsvType of(String path) {
            return Arrays.stream(values()).filter(t -> t.path.equals(path)).findFirst()
                    .orElseThrow(() -> ApiException.notFound("CSV 종류"));
        }
    }

    public enum RowAction {
        CREATE, UPDATE, SAME, ERROR
    }

    /** lineNo는 엑셀에서 보이는 줄 번호(열 이름이 1번 줄). */
    public record RowResult(int lineNo, String name, RowAction action, List<String> changes, String error) {
    }

    public record ImportResult(String fileName, boolean applied, int created, int updated, int same, int errors,
                               List<RowResult> rows) {
    }

    // ───────────── 내보내기 ─────────────

    @Transactional(readOnly = true)
    public byte[] export(CsvType type) {
        List<List<Object>> rows = switch (type) {
            case VEHICLES -> vehicles.findAll().stream().sorted((a, b) -> a.getPlateNo().compareTo(b.getPlateNo()))
                    .map(v -> row(v.getPlateNo(), v.getVehicleType().getCode(), v.getModelYear(), use(v.isActive())))
                    .toList();
            case VENDORS -> {
                Map<Long, String> names = vendorAliases.findAll().stream().collect(Collectors.groupingBy(
                        a -> a.getVendor().getId(),
                        Collectors.mapping(VendorAlias::getAlias, Collectors.joining(LIST_SEPARATOR))));
                yield vendors.findAll().stream()
                        .map(v -> row(v.getName(), names.getOrDefault(v.getId(), ""), use(v.isActive()))).toList();
            }
            case PARTS -> parts.findAllWithRelations().stream().sorted((a, b) -> a.getCode().compareTo(b.getCode()))
                    .map(p -> row(p.getCode(), p.getName(), p.getPartKind().getName(), p.getScope().label(),
                            p.getPowertrain() == null ? null : p.getPowertrain().label(),
                            p.getVehicleTypes().stream().map(VehicleType::getCode).sorted()
                                    .collect(Collectors.joining(LIST_SEPARATOR)),
                            p.getYearFrom(), p.getYearTo(), p.getUnit(), p.getSafetyStock(), p.getOpeningStock(),
                            p.getLastPrice(), use(p.isActive()))).toList();
            case ALIASES -> aliases.findAllWithRelations().stream()
                    .map(a -> row(a.getAliasText(), a.getPartKind().getName(),
                            a.getFixedPart() == null ? null : a.getFixedPart().getCode(),
                            a.getFixedVendor() == null ? null : a.getFixedVendor().getName(), use(a.isActive())))
                    .toList();
        };
        return TableFiles.csv(type.columns, rows);
    }

    // ───────────── 가져오기 ─────────────

    /** apply가 false면 미리보기만 한다(DB는 그대로). */
    public ImportResult importFile(LoginUser me, CsvType type, String fileName, byte[] bytes, boolean apply) {
        TableFiles.Table table = TableFiles.read(fileName, bytes, settings.getInt(SettingKey.IMPORT_MAX_ROWS));
        List<String> missing = type.columns.stream().filter(c -> !table.columns().contains(c)).toList();
        if (!missing.isEmpty()) {
            throw ApiException.badRequest("COLUMNS_MISSING", "열이 빠졌습니다: " + String.join(", ", missing)
                    + ". 내보낸 파일의 첫 줄을 그대로 두고 고쳐 주세요.");
        }
        return tx.execute(status -> {
            ImportResult result = run(me, type, fileName, table, apply);
            if (!result.applied()) {
                status.setRollbackOnly();
            }
            return result;
        });
    }

    private ImportResult run(LoginUser me, CsvType type, String fileName, TableFiles.Table table, boolean apply) {
        List<RowResult> results = new ArrayList<>();
        List<String> changed = new ArrayList<>();
        Map<String, Integer> seen = new HashMap<>();
        for (int i = 0; i < table.rows().size(); i++) {
            int lineNo = i + 2;
            Map<String, String> cells = cells(table, i);
            String name = cells.get(type.columns.get(0));
            try {
                String key = Texts.normalize(Objects.toString(name, "")) + "|"
                        + (type == CsvType.ALIASES ? Objects.toString(cells.get("고정거래처"), "") : "");
                Integer before = seen.putIfAbsent(key, lineNo);
                if (before != null) {
                    throw ApiException.badRequest("DUPLICATE_ROW", before + "번 줄과 같은 값입니다.");
                }
                // 한 줄에서 생긴 수정이력을 모아 두었다가, 끝에 실행 1회를 한 줄로 남긴다(PRD 7장 마 5)
                List<AuditService.Collected> audits = audit.collect(() -> importRow(me, type, cells));
                RowAction action = audits.isEmpty() ? RowAction.SAME
                        : audits.get(0).created() ? RowAction.CREATE : RowAction.UPDATE;
                List<String> changes = audits.stream().map(AuditService.Collected::text).toList();
                results.add(new RowResult(lineNo, name, action, changes, null));
                changed.addAll(changes);
            } catch (ApiException e) {
                results.add(new RowResult(lineNo, name, RowAction.ERROR, List.of(), e.getMessage()));
            }
        }
        int errors = count(results, RowAction.ERROR);
        boolean applied = apply && errors == 0;
        if (applied && !changed.isEmpty()) {
            Map<String, Object> detail = new LinkedHashMap<>();
            detail.put("종류", type.label());
            detail.put("줄수", results.size());
            detail.put("추가", count(results, RowAction.CREATE));
            detail.put("변경", count(results, RowAction.UPDATE));
            detail.put("그대로", count(results, RowAction.SAME));
            detail.put("바뀐_내용", changed);
            audit.entry(AuditAction.IMPORT, AuditTarget.FILE, null).label(fileName).detail(detail).by(me.id()).save();
        }
        return new ImportResult(fileName, applied, count(results, RowAction.CREATE), count(results, RowAction.UPDATE),
                count(results, RowAction.SAME), errors, results);
    }

    private void importRow(LoginUser me, CsvType type, Map<String, String> c) {
        boolean active = active(c.get("사용"));
        switch (type) {
            case VEHICLES -> {
                String plate = required(c, "차량번호").replaceAll("\\s+", "");
                Long typeId = vehicleTypes.findAll().stream().filter(t -> t.getCode().equals(required(c, "차종코드")))
                        .findFirst().orElseThrow(() -> invalid("차종코드", c)).getId();
                int year = whole(c, "연식", true);
                Long id = vehicles.findAll().stream().filter(v -> v.getPlateNo().equals(plate)).findFirst()
                        .map(v -> admin.updateVehicle(me, v.getId(), null, typeId, year).id())
                        .orElseGet(() -> admin.createVehicle(me, plate, typeId, year).id());
                admin.setVehicleActive(me, id, active);
            }
            case VENDORS -> {
                String name = required(c, "거래처명");
                Long id = vendors.findAll().stream().filter(v -> v.getName().equals(name)).findFirst()
                        .map(Vendor::getId).orElseGet(() -> admin.createVendor(me, name).id());
                List<String> existing = vendorAliases.findAll().stream().filter(a -> a.getVendor().getId().equals(id))
                        .map(VendorAlias::getAlias).toList();
                for (String alias : list(c.get("표기"))) {
                    if (!existing.contains(alias)) {
                        admin.addVendorAlias(me, id, alias);
                    }
                }
                admin.setVendorActive(me, id, active);
            }
            case PARTS -> importPart(me, c, active);
            case ALIASES -> {
                PartKind kind = kind(c);
                String code = c.get("고정코드");
                Long partId = code == null ? null : parts.findByCode(code).orElseThrow(() -> invalid("고정코드", c)).getId();
                String vendorName = c.get("고정거래처");
                Long vendorId = vendorName == null ? null : vendors.findAll().stream()
                        .filter(v -> v.getName().equals(vendorName)).findFirst()
                        .orElseThrow(() -> invalid("고정거래처", c)).getId();
                String text = required(c, "별칭");
                Long id = aliases.findByKey(Texts.normalize(text), vendorId)
                        .map(a -> admin.updateAlias(me, a.getId(), kind.getId(), partId).id())
                        .orElseGet(() -> admin.createAlias(me, text, kind.getId(), partId, vendorId).id());
                admin.setAliasActive(me, id, active, null);
            }
        }
    }

    private void importPart(LoginUser me, Map<String, String> c, boolean active) {
        String code = required(c, "표준코드");
        PartKind kind = kind(c);
        PartScope scope = Arrays.stream(PartScope.values())
                .filter(s -> s.label().equals(c.get("적용범위")) || s.name().equals(c.get("적용범위")))
                .findFirst().orElseThrow(() -> invalid("적용범위", c));
        Powertrain powertrain = c.get("동력원") == null ? null : Arrays.stream(Powertrain.values())
                .filter(p -> p.label().equals(c.get("동력원")) || p.name().equals(c.get("동력원")))
                .findFirst().orElseThrow(() -> invalid("동력원", c));
        Map<String, Long> typeIds = vehicleTypes.findAll().stream()
                .collect(Collectors.toMap(VehicleType::getCode, VehicleType::getId));
        List<Long> types = new ArrayList<>();
        for (String t : list(c.get("적용차종"))) {
            if (!typeIds.containsKey(t)) {
                throw invalid("적용차종", c);
            }
            types.add(typeIds.get(t));
        }
        BigDecimal lastPrice = decimal(c, "초기단가");
        var input = new MasterAdminService.PartInput(code, required(c, "품명"), kind.getId(), scope, powertrain,
                whole(c, "연식시작", false), whole(c, "연식끝", false), types, required(c, "단위"), decimal(c, "안전재고"),
                decimal(c, "기초재고"), lastPrice, null, null, null, null); // 출고 방식·공용소모품·용기당 용량은 파일에 없는 열이라 지금 값 그대로 둔다
        Part found = parts.findByCode(code).orElse(null);
        Long id;
        if (found == null) {
            id = admin.createPart(me, input).id();
        } else {
            if (!found.getPartKind().getId().equals(kind.getId())) {
                throw ApiException.badRequest("KIND_LOCKED", "이미 있는 표준코드의 부품종류는 바꿀 수 없습니다. 새 코드를 만드세요.");
            }
            BigDecimal before = found.getLastPrice();
            if (lastPrice == null ? before != null : before == null || lastPrice.compareTo(before) != 0) {
                throw ApiException.badRequest("PRICE_LOCKED", "초기단가는 처음 만들 때만 넣습니다. 그 뒤에는 확정된 입고 단가를 씁니다.");
            }
            id = admin.updatePart(me, found.getId(), input).id();
        }
        admin.setPartActive(me, id, active);
    }

    // ───────────── 도우미 ─────────────

    private static int count(List<RowResult> rows, RowAction action) {
        return (int) rows.stream().filter(r -> r.action() == action).count();
    }

    private static Map<String, String> cells(TableFiles.Table table, int index) {
        List<String> values = table.rows().get(index);
        Map<String, String> cells = new HashMap<>();
        for (int i = 0; i < table.columns().size(); i++) {
            cells.put(table.columns().get(i), i < values.size() ? Texts.trimToNull(values.get(i)) : null);
        }
        return cells;
    }

    private PartKind kind(Map<String, String> c) {
        return partKinds.findByName(required(c, "부품종류")).orElseThrow(() -> invalid("부품종류", c));
    }

    private static String required(Map<String, String> c, String column) {
        String value = c.get(column);
        if (value == null) {
            throw ApiException.badRequest("VALUE_REQUIRED", column + " 칸이 비어 있습니다.");
        }
        return value;
    }

    private static Integer whole(Map<String, String> c, String column, boolean needed) {
        String value = needed ? required(c, column) : c.get(column);
        try {
            return value == null ? null : Integer.valueOf(value);
        } catch (NumberFormatException e) {
            throw invalid(column, c);
        }
    }

    private static BigDecimal decimal(Map<String, String> c, String column) {
        String value = c.get(column);
        try {
            return value == null ? null : new BigDecimal(value.replace(",", ""));
        } catch (NumberFormatException e) {
            throw invalid(column, c);
        }
    }

    private static ApiException invalid(String column, Map<String, String> c) {
        return ApiException.badRequest("VALUE_INVALID", column + " 값이 올바르지 않습니다: " + c.get(column));
    }

    private static boolean active(String value) {
        if (value == null || value.equals("사용")) {
            return true;
        }
        if (value.equals("중지")) {
            return false;
        }
        throw ApiException.badRequest("VALUE_INVALID", "사용 칸에는 사용 또는 중지만 넣을 수 있습니다: " + value);
    }

    private static String use(boolean active) {
        return active ? "사용" : "중지";
    }

    private static List<String> list(String value) {
        return value == null ? List.of()
                : Arrays.stream(value.split(LIST_SEPARATOR)).map(String::trim).filter(s -> !s.isEmpty()).toList();
    }

    private static List<Object> row(Object... values) {
        return new ArrayList<>(Arrays.asList(values));
    }
}
