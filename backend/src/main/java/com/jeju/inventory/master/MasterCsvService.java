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
import java.time.Clock;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.stream.Collectors;
import java.util.stream.Stream;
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
    /** 없어도 되는 열. 차종 이름을 넣기 전에 내려받은 차량 파일도 그대로 올릴 수 있게 한다. */
    private static final String TYPE_NAME = "차종";
    /** 차량 추가·수정 화면이 받는 가장 이른 연식 */
    private static final int MIN_MODEL_YEAR = 1990;
    /** 바뀐 항목을 부르는 말. 수정이력 화면(frontend auditLog.ts)과 같은 말을 써야 관리자가 같은 항목인 줄 안다. */
    private static final Map<String, String> FIELD_LABELS = Map.of("active", "상태", "name", "이름", "unit", "단위", "safetyStock", "안전재고", "openingStock", "기초재고",
            "application", "적용 조건", "target", "연결 대상", "alias", "다른 표기");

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
    private final Clock clock;
    private final TransactionTemplate tx;

    public MasterCsvService(MasterAdminService admin, VehicleRepository vehicles, VehicleTypeRepository vehicleTypes,
                            VendorRepository vendors, VendorAliasRepository vendorAliases, PartRepository parts,
                            PartKindRepository partKinds, AliasRepository aliases, SettingService settings,
                            AuditService audit, Clock clock, PlatformTransactionManager transactionManager) {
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
        this.clock = clock;
        this.tx = new TransactionTemplate(transactionManager);
    }

    /** 주소에 쓰는 이름(vehicles 등)과 열 이름. 열 이름은 파일 첫 줄에 그대로 나온다. */
    public enum CsvType {
        VEHICLES("vehicles", "차량", List.of("차량번호", "차종코드", TYPE_NAME, "연식", "사용")),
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
            // 엑셀에서 같은 차종끼리 모여 보이게 차종코드, 차량번호 순서로 내보낸다
            case VEHICLES -> vehicles.findAll().stream()
                    .sorted(Comparator.comparing((Vehicle v) -> v.getVehicleType().getCode())
                            .thenComparing(Vehicle::getPlateNo))
                    .map(v -> row(v.getPlateNo(), v.getVehicleType().getCode(), v.getVehicleType().getName(),
                            v.getModelYear(), use(v.isActive())))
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
        List<String> missing = type.columns.stream()
                .filter(c -> !c.equals(TYPE_NAME) && !table.columns().contains(c)).toList();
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
        Map<String, String> typeNames = vehicleTypes.findAll().stream()
                .collect(Collectors.toMap(VehicleType::getCode, VehicleType::getName));
        for (int i = 0; i < table.rows().size(); i++) {
            int lineNo = i + 2;
            Map<String, String> cells = cells(table, i);
            String name = cells.get(type.columns.get(0));
            try {
                String first = Objects.toString(name, "");
                String key = Texts.normalize(type == CsvType.VEHICLES ? plate(first) : first) + "|"
                        + (type == CsvType.ALIASES ? Objects.toString(cells.get("고정거래처"), "") : "");
                Integer before = seen.putIfAbsent(key, lineNo);
                if (before != null) {
                    throw ApiException.badRequest("DUPLICATE_ROW", before + "번 줄과 같은 " + type.columns.get(0)
                            + "입니다. 한 줄만 남겨 주세요.");
                }
                // 한 줄에서 생긴 수정이력을 모아 두었다가, 끝에 실행 1회를 한 줄로 남긴다(PRD 7장 마 5)
                List<AuditService.Collected> audits = audit.collect(() -> importRow(me, type, cells));
                RowAction action = audits.isEmpty() ? RowAction.SAME
                        : audits.get(0).created() ? RowAction.CREATE : RowAction.UPDATE;
                // 미리보기는 이름과 결과가 옆 칸에 있어 바뀐 것만, 이력은 한 줄에 모이므로 무엇인지까지 적는다
                List<String> changes = new ArrayList<>();
                for (AuditService.Collected a : audits) {
                    List<String> lines = describe(a, typeNames);
                    changes.addAll(lines);
                    if (a.field() == null) {
                        changed.add(a.target() + " 추가" + (lines.isEmpty() ? "" : " · " + lines.get(0)));
                    } else {
                        lines.forEach(l -> changed.add(a.target() + " " + l));
                    }
                }
                results.add(new RowResult(lineNo, name, action, changes, null));
            } catch (ApiException e) {
                results.add(new RowResult(lineNo, name, RowAction.ERROR, List.of(), e.getMessage()));
            }
        }
        if (type == CsvType.VEHICLES) {
            results = withMissingVehicles(results, seen);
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

    /**
     * 추가되는 차와 차종·연식이 같은 등록된 차가 파일에 없으면 그 줄에 알린다. 엑셀에서 차량번호를 고치면 새 차가 하나 더 생기고
     * 예전 번호도 "사용"으로 남는데, "추가"라고만 나오면 모르고 지나친다. 정말 새로 산 차일 수도 있어 막지는 않는다.
     * 빠진 차가 추가되는 차보다 많으면 새 차 몇 대만 적은 파일로 보고 알리지 않는다.
     */
    private List<RowResult> withMissingVehicles(List<RowResult> rows, Map<String, Integer> seen) {
        List<Vehicle> all = vehicles.findAll();
        List<Vehicle> missing = all.stream()
                .filter(v -> v.isActive() && !seen.containsKey(Texts.normalize(plate(v.getPlateNo())) + "|"))
                .sorted(Comparator.comparing(Vehicle::getPlateNo)).toList();
        if (missing.isEmpty() || missing.size() > count(rows, RowAction.CREATE)) {
            return rows;
        }
        Map<String, Vehicle> byPlate = all.stream()
                .collect(Collectors.toMap(v -> plate(v.getPlateNo()), v -> v, (a, b) -> a));
        return rows.stream().map(r -> {
            Vehicle added = r.action() == RowAction.CREATE ? byPlate.get(plate(r.name())) : null;
            String plates = added == null ? "" : missing.stream()
                    .filter(v -> v.getVehicleType().getId().equals(added.getVehicleType().getId())
                            && v.getModelYear() == added.getModelYear())
                    .map(Vehicle::getPlateNo).collect(Collectors.joining(", "));
            if (plates.isEmpty()) {
                return r;
            }
            List<String> changes = new ArrayList<>(r.changes());
            changes.add("등록된 " + plates + " 차량이 파일에 없습니다. 번호를 바꾼 것이라면 이 줄을 빼고 화면에서 수정해 주세요.");
            return new RowResult(r.lineNo(), r.name(), r.action(), changes, r.error());
        }).toList();
    }

    private void importRow(LoginUser me, CsvType type, Map<String, String> c) {
        boolean active = active(c.get("사용"));
        switch (type) {
            case VEHICLES -> {
                String plate = plate(required(c, "차량번호"));
                Long typeId = vehicleType(c).getId();
                int year = modelYear(c);
                Long id = vehicles.findAll().stream().filter(v -> plate(v.getPlateNo()).equals(plate)).findFirst()
                        .map(v -> admin.updateVehicle(me, v.getId(), null, typeId, year).id())
                        .orElseGet(() -> admin.createVehicle(me, fullPlate(plate), typeId, year).id());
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
                whole(c, "연식시작"), whole(c, "연식끝"), types, required(c, "단위"), decimal(c, "안전재고"),
                decimal(c, "기초재고"), lastPrice);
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

    /**
     * 바뀐 것을 관리자가 읽을 말로. 반영하기 전에 읽고 판단하는 글이라 "active true → false" 같은 코드 안의 말을 쓰지
     * 않는다. 예: "연식: 2023 → 2020", 새로 만든 것은 "차종: 일렉시티Ⅱ EV · 연식: 2024"(남긴 내용이 없으면 빈 목록).
     */
    private static List<String> describe(AuditService.Collected change, Map<String, String> typeNames) {
        String field = change.field();
        if (field == null) {
            String created = change.detail().entrySet().stream().filter(e -> !text(e.getValue()).isEmpty())
                    .sorted(Comparator.comparing(e -> !e.getKey().equals(TYPE_NAME))) // 차종 다음에 연식
                    .map(e -> e.getKey() + ": " + value(e.getKey(), text(e.getValue()), typeNames))
                    .collect(Collectors.joining(" · "));
            return created.isEmpty() ? List.of() : List.of(created);
        }
        if (field.equals("vehicle")) {
            // 이력에는 "E1 2023"으로 붙어 있다. 어느 쪽이 바뀌었는지 바로 보이게 나누고, 그대로인 쪽은 뺀다
            String[] before = change.before().split(" ");
            String[] after = change.after().split(" ");
            return Stream.of(line(TYPE_NAME, TYPE_NAME, before[0], after[0], typeNames),
                    line("연식", "연식", before[1], after[1], typeNames)).filter(Objects::nonNull).toList();
        }
        return List.of(line(field, FIELD_LABELS.getOrDefault(field, field), change.before(), change.after(), typeNames));
    }

    /** "항목: 전 → 후". 같으면 null */
    private static String line(String field, String label, String before, String after, Map<String, String> typeNames) {
        return Objects.equals(before, after) ? null
                : label + ": " + value(field, before, typeNames) + " → " + value(field, after, typeNames);
    }

    private static String value(String field, String value, Map<String, String> typeNames) {
        if (value == null || value.isEmpty()) {
            return "없음";
        }
        return switch (field) {
            case "active" -> value.equals("true") ? "사용" : "중지";
            case TYPE_NAME -> typeNames.getOrDefault(value, value); // 관리자는 E1이 무슨 차인지 모른다
            case "application", "적용범위" -> Arrays.stream(value.split(" ")).map(MasterCsvService::codeLabel)
                    .collect(Collectors.joining(" "));
            default -> value;
        };
    }

    /** 적용 조건에 남는 영문 코드(TYPE_YEAR, DIESEL)를 화면의 말로. 연식·차종코드는 그대로 둔다. */
    private static String codeLabel(String word) {
        return Stream.concat(Arrays.stream(PartScope.values()).filter(s -> s.name().equals(word)).map(PartScope::label),
                Arrays.stream(Powertrain.values()).filter(p -> p.name().equals(word)).map(Powertrain::label))
                .findFirst().orElse(word);
    }

    private static String text(Object value) {
        if (value instanceof List<?> list) {
            return list.stream().map(String::valueOf).collect(Collectors.joining(", "));
        }
        return value instanceof BigDecimal d ? d.stripTrailingZeros().toPlainString() : Objects.toString(value, "");
    }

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

    /**
     * 차량의 차종. 관리자는 E1 같은 코드를 모르므로 차종 이름만 적어도 찾는다. 둘 다 적혀 있는데 서로 다르면
     * 한쪽만 고친 것이라, 어느 쪽이 맞는지 짐작하지 않고 오류로 알린다.
     */
    private VehicleType vehicleType(Map<String, String> c) {
        String code = c.get("차종코드");
        String name = c.get(TYPE_NAME);
        if (code == null && name == null) {
            throw ApiException.badRequest("VALUE_REQUIRED", "차종코드와 차종 칸이 모두 비어 있습니다. 둘 중 하나를 적어 주세요.");
        }
        List<VehicleType> all = vehicleTypes.findAll();
        if (code == null) {
            return all.stream().filter(t -> sameName(t, name)).findFirst().orElseThrow(() -> unknownType(TYPE_NAME, c));
        }
        VehicleType type = all.stream().filter(t -> t.getCode().equalsIgnoreCase(code)).findFirst()
                .orElseThrow(() -> unknownType("차종코드", c));
        if (name != null && !sameName(type, name)) {
            throw ApiException.badRequest("VALUE_INVALID", "차종코드와 차종이 서로 다릅니다. " + type.getCode() + "의 차종은 "
                    + type.getName() + "입니다. 맞는 것만 남기고 한 칸은 비워 주세요.");
        }
        return type;
    }

    /**
     * 엑셀에 손으로 적은 "2024년"도 받는다. 범위는 차량 추가·수정 화면과 같다. "20"처럼 줄여 적은 값이 그대로 들어가면
     * 연식을 따지는 부품이 그 차에 연결되지 않는다.
     */
    private int modelYear(Map<String, String> c) {
        int year;
        try {
            year = Integer.parseInt(required(c, "연식").replaceFirst("\\s*년$", ""));
        } catch (NumberFormatException e) {
            throw ApiException.badRequest("VALUE_INVALID", "연식은 숫자 네 자리로 적어 주세요(예: 1990).");
        }
        if (year < 1000 || year > 9999) {
            throw ApiException.badRequest("VALUE_INVALID", "연식은 네 자리를 전부 적어 주세요(예: 1990).");
        }
        int max = LocalDate.now(clock).getYear() + 1;
        if (year < MIN_MODEL_YEAR || year > max) {
            throw ApiException.badRequest("VALUE_INVALID", "연식은 " + MIN_MODEL_YEAR + "~" + max
                    + " 사이로 적어 주세요.");
        }
        return year;
    }

    /**
     * 공백과 앞의 "제주"를 지운 차량번호(PRD 7장의 차량 찾기와 같음). 회사 목록에 번호판 그대로 "제주79아3100"이라고 적혀 있어도
     * 이미 있는 79아3100과 같은 차로 본다. 둘로 등록되면 끝 네 자리만 적은 정비일지가 어느 차인지 몰라 차량 미확인이 된다.
     */
    private static String plate(String text) {
        return text.replaceAll("\\s+", "").replaceFirst("^제주", "");
    }

    /**
     * 새로 추가할 차량번호. "3122"처럼 숫자만 적으면 79아3122를 고치려던 것이어도 없는 차가 하나 더 생긴다.
     * 끝 네 자리가 같은 차가 여러 대일 수 있어 짐작해 잇지 않고 오류로 알린다.
     */
    private static String fullPlate(String plate) {
        if (plate.matches("\\d+")) {
            throw ApiException.badRequest("VALUE_INVALID", "차량번호를 전부 적어 주세요(예: 79아3122).");
        }
        return plate;
    }

    private static boolean sameName(VehicleType type, String name) {
        return Texts.normalize(type.getName()).equals(Texts.normalize(name));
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

    private static Integer whole(Map<String, String> c, String column) {
        String value = c.get(column);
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

    /** 없는 차종은 잘못 적었거나 새로 들인 버스다. 둘 다 스스로 풀 수 있게 할 일을 알린다(화면은 문구에 나온 열 이름으로 틀린 칸을 찾는다). */
    private static ApiException unknownType(String column, Map<String, String> c) {
        return ApiException.badRequest("VALUE_INVALID", "등록되지 않은 " + column + " \"" + c.get(column)
                + "\"입니다. 이름을 확인하고, 새 차종이면 차종을 먼저 추가해 주세요.");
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
        throw ApiException.badRequest("VALUE_INVALID", "사용 칸에는 사용 또는 중지만 적을 수 있습니다.");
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
