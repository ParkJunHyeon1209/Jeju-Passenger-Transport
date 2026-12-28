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
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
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
                Integer before = seen.putIfAbsent(rowKey(type, name, cells.get("고정거래처")), lineNo);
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
        results = withMissing(type, results, seen);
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

    /** 등록된 항목 하나. looks가 하나라도 겹치면 첫 열만 다른 같은 항목일 수 있다고 본다. */
    private record Registered(String key, String label, boolean active, Set<Object> looks) {
    }

    /**
     * 추가되는 줄과 내용이 같은 등록된 항목이 파일에 없으면 그 줄에 알린다. 엑셀에서 차량번호·거래처명처럼 첫 열을 고치면 새 항목이
     * 하나 더 생기고 예전 것도 "사용"으로 남는데, "추가"라고만 나오면 모르고 지나친다. 정말 새 항목일 수도 있어 막지는 않는다.
     * 빠진 항목이 추가되는 줄보다 많거나 등록된 항목이 하나도 없는 파일은 새 항목만 적은 것으로 보고 알리지 않는다.
     */
    private List<RowResult> withMissing(CsvType type, List<RowResult> rows, Map<String, Integer> seen) {
        List<Registered> all = registered(type);
        List<Registered> missing = all.stream().filter(r -> r.active() && !seen.containsKey(r.key()))
                .sorted(Comparator.comparing(Registered::label)).toList();
        int created = count(rows, RowAction.CREATE);
        if (missing.isEmpty() || missing.size() > created || rows.size() == created) {
            return rows;
        }
        Map<String, Registered> byKey = all.stream()
                .collect(Collectors.toMap(Registered::key, r -> r, (a, b) -> a));
        Map<Integer, Registered> byLine = new HashMap<>();
        seen.forEach((key, lineNo) -> byLine.put(lineNo, byKey.get(key)));
        return rows.stream().map(r -> {
            Registered added = r.action() == RowAction.CREATE ? byLine.get(r.lineNo()) : null;
            String labels = added == null ? "" : missing.stream()
                    .filter(m -> !Collections.disjoint(m.looks(), added.looks()))
                    .map(Registered::label).collect(Collectors.joining(", "));
            if (labels.isEmpty()) {
                return r;
            }
            List<String> changes = new ArrayList<>(r.changes());
            changes.add(switch (type) {
                case VEHICLES -> "등록된 " + labels + " 차량이 파일에 없습니다. 번호를 바꾼 것이라면 이 줄을 빼고, 차량 관리에서 "
                        + labels + "의 수정을 눌러 바꿔 주세요.";
                case VENDORS -> "등록된 " + labels + " 거래처가 파일에 없습니다. " + renamed(labels);
                // 표준코드는 화면에서도 바꿀 수 없다(재고·문서가 그 코드로 남아 있음)
                case PARTS -> "등록된 " + labels + " 부품이 파일에 없습니다. 표준코드는 바꿀 수 없으니, 코드를 바꾼 것이라면 원래 코드로 되돌려 주세요.";
                // 예전 별칭이 남아 있어도 같은 부품을 찾으므로 줄을 빼라고 하지 않는다
                case ALIASES -> "등록된 " + labels + " 별칭이 파일에 없습니다. 지워지지 않고 남으니, 더는 쓰지 않으면 별칭 관리에서 "
                        + labels + "의 삭제를 눌러 주세요.";
            });
            return new RowResult(r.lineNo(), r.name(), r.action(), changes, r.error());
        }).toList();
    }

    private static String renamed(String vendorName) {
        return "이름을 바꾼 것이라면 이 줄을 빼고, 거래처 관리에서 " + vendorName + "의 수정을 눌러 바꿔 주세요.";
    }

    private List<Registered> registered(CsvType type) {
        return switch (type) {
            case VEHICLES -> vehicles.findAll().stream().map(v -> new Registered(rowKey(type, v.getPlateNo(), null),
                    v.getPlateNo(), v.isActive(), Set.of(List.of(v.getVehicleType().getId(), v.getModelYear()))))
                    .toList();
            // 거래처는 이름 말고 견줄 값이 없어, 파일에서 빠진 거래처를 모두 알린다
            case VENDORS -> vendors.findAll().stream().map(v -> new Registered(rowKey(type, v.getName(), null),
                    v.getName(), v.isActive(), Set.of(type))).toList();
            case PARTS -> parts.findAllWithRelations().stream().map(p -> new Registered(rowKey(type, p.getCode(), null),
                    p.getCode(), p.isActive(), Set.of(Arrays.asList(p.getPartKind().getId(), p.getScope(),
                    p.getPowertrain(), p.getYearFrom(), p.getYearTo(), p.getVehicleTypes().stream()
                            .map(VehicleType::getId).collect(Collectors.toSet()))))).toList();
            // 표기를 고쳤으면 가리키는 부품이 같고, 고정거래처를 고쳤으면 표기가 같다
            case ALIASES -> aliases.findAllWithRelations().stream().map(a -> new Registered(rowKey(type,
                    a.getAliasText(), a.getFixedVendor() == null ? null : a.getFixedVendor().getName()),
                    "\"" + a.getAliasText() + "\"", a.isActive(), Set.of(Texts.normalize(a.getAliasText()),
                    Arrays.asList(a.getPartKind().getId(), a.getFixedPart() == null ? null : a.getFixedPart().getId(),
                            a.getFixedVendor() == null ? null : a.getFixedVendor().getId())))).toList();
        };
    }

    /** 같은 항목인지 견주는 값. 별칭은 같은 표기라도 고정거래처가 다르면 다른 항목이다. */
    private static String rowKey(CsvType type, String first, String vendor) {
        String text = Objects.toString(first, "");
        return Texts.normalize(type == CsvType.VEHICLES ? plate(text) : text) + "|"
                + (type == CsvType.ALIASES ? Texts.normalize(vendor) : "");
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
                Vendor found = vendor(name).orElse(null);
                Long id = found == null ? admin.createVendor(me, name).id() : found.getId();
                List<String> existing = vendorAliases.findAll().stream().filter(a -> a.getVendor().getId().equals(id))
                        .map(VendorAlias::getAlias).toList();
                List<String> written = list(c.get("표기"));
                // 파일은 표기를 더하기만 한다. 지운 줄을 "그대로"로 넘기면 관리자는 지워진 줄 안다
                String removed = existing.stream().filter(a -> !written.contains(a)).map(a -> "\"" + a + "\"")
                        .collect(Collectors.joining(", "));
                if (!removed.isEmpty()) {
                    throw ApiException.badRequest("VALUE_INVALID", "엑셀에서는 표기를 지울 수 없습니다. 빠진 표기(" + removed
                            + ")를 다시 적어 주세요. 정말 지우려면 거래처 관리에서 이 거래처의 수정을 눌러 지워 주세요.");
                }
                for (String alias : written) {
                    if (!existing.contains(alias)) {
                        // 엑셀에서 거래처명을 고치면 표기까지 딸려 와 이 오류가 먼저 난다. 이름을 바꾸는 방법도 같이 알린다
                        Vendor owner = found == null ? admin.aliasOwner(id, alias).orElse(null) : null;
                        if (owner != null) {
                            throw ApiException.conflict("ALIAS_EXISTS", MasterAdminService.aliasTaken(owner, alias)
                                    + " 거래처명을 바꾼 것이라면 이 줄을 빼고, 거래처 관리에서 " + owner.getName()
                                    + "의 수정을 눌러 바꿔 주세요.");
                        }
                        admin.addVendorAlias(me, id, alias);
                    }
                }
                admin.setVendorActive(me, id, active);
            }
            case PARTS -> importPart(me, c, active);
            case ALIASES -> {
                PartKind kind = kind(c);
                String code = c.get("고정코드");
                Long partId = code == null ? null : parts.findByCode(code)
                        .orElseThrow(() -> unknown("고정코드", c, "부품목록에 있는 표준코드로 적어 주세요.")).getId();
                String vendorName = c.get("고정거래처");
                Long vendorId = vendorName == null ? null : vendor(vendorName).orElseThrow(() -> unknown("고정거래처", c,
                        "이름을 확인하고, 새 거래처면 거래처 관리에서 먼저 추가해 주세요.")).getId();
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
        String scopeText = required(c, "적용범위");
        // 콜론 앞에 "동력원"이 있으면 가져오기 창이 동력원 칸까지 틀린 것으로 표시한다
        PartScope scope = Arrays.stream(PartScope.values())
                .filter(s -> s.label().equals(scopeText) || s.name().equals(scopeText))
                .findFirst().orElseThrow(() -> ApiException.badRequest("VALUE_INVALID",
                        "적용범위는 네 가지 중 하나로 적어 주세요: 공통, 동력원, 차종, 차종+연식"));
        Powertrain powertrain = c.get("동력원") == null ? null : Arrays.stream(Powertrain.values())
                .filter(p -> p.label().equals(c.get("동력원")) || p.name().equals(c.get("동력원")))
                .findFirst().orElseThrow(() -> ApiException.badRequest("VALUE_INVALID",
                        "동력원은 디젤 또는 전기로 적어 주세요."));
        // 차량 파일처럼 차종코드와 차종 이름을 모두 받는다. 중지한 차종도 받는다: 이미 있는 버스에 쓸 부품은 계속 등록해야 한다
        List<VehicleType> allTypes = vehicleTypes.findAll();
        List<Long> types = list(c.get("적용차종")).stream().map(text -> allTypes.stream()
                .filter(t -> t.getCode().equalsIgnoreCase(text) || sameName(t, text)).findFirst()
                .orElseThrow(() -> ApiException.badRequest("VALUE_INVALID", "등록되지 않은 적용차종 \"" + text
                        + "\"입니다. 이름을 확인하고, 새 차종이면 차종을 먼저 추가해 주세요.")).getId()).distinct().toList();
        Integer yearFrom = partYear(c, "연식시작");
        Integer yearTo = partYear(c, "연식끝");
        if (scope == PartScope.POWERTRAIN && powertrain == null) {
            throw ApiException.badRequest("VALUE_REQUIRED", "동력원 칸이 비어 있습니다. 디젤 또는 전기로 적어 주세요.");
        }
        if ((scope == PartScope.TYPE || scope == PartScope.TYPE_YEAR) && types.isEmpty()) {
            throw ApiException.badRequest("VALUE_REQUIRED", "적용차종 칸이 비어 있습니다. 어느 차종에 쓰는지 적어 주세요.");
        }
        if (scope == PartScope.TYPE_YEAR && yearFrom == null && yearTo == null) {
            throw ApiException.badRequest("VALUE_REQUIRED", "연식시작과 연식끝 칸이 모두 비어 있습니다. 둘 중 하나는 적어 주세요.");
        }
        BigDecimal lastPrice = decimal(c, "초기단가");
        var input = new MasterAdminService.PartInput(code, required(c, "품명"), kind.getId(), scope, powertrain,
                yearFrom, yearTo, types, required(c, "단위"), decimal(c, "안전재고"),
                decimal(c, "기초재고"), lastPrice, null);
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
        return partKinds.findByName(required(c, "부품종류")).orElseThrow(() -> unknown("부품종류", c, "이름을 확인해 주세요."));
    }

    private static String required(Map<String, String> c, String column) {
        String value = c.get(column);
        if (value == null) {
            throw ApiException.badRequest("VALUE_REQUIRED", column + " 칸이 비어 있습니다.");
        }
        return value;
    }

    /** 부품의 연식 범위. 비워도 된다. "20"처럼 줄여 적으면 모든 차에 맞거나 아무 차에도 안 맞아 네 자리만 받는다. */
    private static Integer partYear(Map<String, String> c, String column) {
        String value = c.get(column);
        if (value == null) {
            return null;
        }
        String year = value.replaceFirst("\\s*년$", "");
        if (!year.matches("\\d{4}")) {
            throw ApiException.badRequest("VALUE_INVALID", column + "은 숫자 네 자리로 적어 주세요(예: 2024).");
        }
        return Integer.valueOf(year);
    }

    private static BigDecimal decimal(Map<String, String> c, String column) {
        String value = c.get(column);
        try {
            return value == null ? null : new BigDecimal(value.replace(",", ""));
        } catch (NumberFormatException e) {
            throw ApiException.badRequest("VALUE_INVALID", column + "는 숫자로만 적어 주세요(예: 3).");
        }
    }

    /** 없는 차종은 잘못 적었거나 새로 들인 버스다. 둘 다 스스로 풀 수 있게 할 일을 알린다(화면은 문구에 나온 열 이름으로 틀린 칸을 찾는다). */
    private static ApiException unknownType(String column, Map<String, String> c) {
        return unknown(column, c, "이름을 확인하고, 새 차종이면 차종을 먼저 추가해 주세요.");
    }

    private static ApiException unknown(String column, Map<String, String> c, String todo) {
        return ApiException.badRequest("VALUE_INVALID", "등록되지 않은 " + column + " \"" + c.get(column) + "\"입니다. " + todo);
    }

    /** 띄어쓰기만 다른 이름은 같은 거래처다. 둘로 등록되면 거래처를 정해 둔 별칭이 새 거래처의 서류에는 맞지 않는다. */
    private Optional<Vendor> vendor(String name) {
        List<Vendor> all = vendors.findAll();
        return all.stream().filter(v -> v.getName().equals(name)).findFirst()
                .or(() -> all.stream().filter(v -> Texts.normalize(v.getName()).equals(Texts.normalize(name))).findFirst());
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
