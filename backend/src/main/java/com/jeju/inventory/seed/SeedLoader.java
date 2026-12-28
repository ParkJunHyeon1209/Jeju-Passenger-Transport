package com.jeju.inventory.seed;

import com.jeju.inventory.common.AppProperties;
import com.jeju.inventory.master.Alias;
import com.jeju.inventory.master.AliasRepository;
import com.jeju.inventory.master.AliasSource;
import com.jeju.inventory.master.Part;
import com.jeju.inventory.master.PartKind;
import com.jeju.inventory.master.PartKindRepository;
import com.jeju.inventory.master.PartNumber;
import com.jeju.inventory.master.PartNumberRepository;
import com.jeju.inventory.master.PartRepository;
import com.jeju.inventory.master.PartScope;
import com.jeju.inventory.master.Powertrain;
import com.jeju.inventory.master.Synonym;
import com.jeju.inventory.master.SynonymRepository;
import com.jeju.inventory.master.Vehicle;
import com.jeju.inventory.master.VehicleRepository;
import com.jeju.inventory.master.VehicleType;
import com.jeju.inventory.master.VehicleTypeRepository;
import com.jeju.inventory.master.Vendor;
import com.jeju.inventory.master.VendorAlias;
import com.jeju.inventory.master.VendorAliasRepository;
import com.jeju.inventory.master.VendorRepository;
import com.jeju.inventory.user.Role;
import com.jeju.inventory.user.ShiftType;
import com.jeju.inventory.user.User;
import com.jeju.inventory.user.UserRepository;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.Instant;
import java.util.Arrays;
import java.util.HashMap;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.core.annotation.Order;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * 개발·시험용 초기 데이터(DB v4, 거래처·품번·단가는 실제 자료)를 넣는다. app.seed.enabled=true(local 프로필)이고
 * 차종 표가 비어 있을 때만 한 번 넣는다. 운영 DB에는 켜지 않는다.
 *
 * <p>CSV는 DB v4 문서의 탭을 그대로 옮긴 것이며, 다른 표를 가리키는 칸은 id 대신 이름·코드로 적혀 있다(DB v4 작성 규칙).</p>
 */
@Slf4j
@Component
@Order(15)
@RequiredArgsConstructor
public class SeedLoader implements ApplicationRunner {

    private static final String DIR = "seed/";

    private final AppProperties props;
    private final VehicleTypeRepository vehicleTypeRepository;
    private final VehicleRepository vehicleRepository;
    private final VendorRepository vendorRepository;
    private final VendorAliasRepository vendorAliasRepository;
    private final PartKindRepository partKindRepository;
    private final PartRepository partRepository;
    private final PartNumberRepository partNumberRepository;
    private final AliasRepository aliasRepository;
    private final SynonymRepository synonymRepository;
    private final UserRepository userRepository;
    private final JdbcClient jdbc;
    private final Clock clock;

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        if (!props.seed().enabled()) {
            return;
        }
        if (vehicleTypeRepository.count() > 0) {
            log.info("초기 데이터: 이미 기준 정보가 있어 넣지 않습니다.");
        } else {
            load();
        }
        loadPartVendors();
    }

    /**
     * 부품별 구매 거래처(DB v4.3 구매거래처 탭). 나중에 생긴 표라, 이미 쓰던 개발 DB에도 비어 있으면 넣는다.
     * 그사이 이름을 바꿔 찾을 수 없는 부품·거래처는 건너뛴다. 단가는 시트의
     * 단위(unit)당 값이라, 드럼·통 단가는 용기당 용량으로 나눠 L·KG당으로 넣고, 단위가 다르면 모름으로 둔다.
     */
    private void loadPartVendors() {
        if (jdbc.sql("SELECT EXISTS (SELECT 1 FROM part_vendors)").query(Boolean.class).single()) {
            return;
        }
        int saved = 0;
        for (var r : CsvReader.read(DIR + "part_vendors.csv")) {
            saved += jdbc.sql("""
                            INSERT INTO part_vendors (part_id, vendor_id, last_in_date, last_unit_price)
                            SELECT p.id, v.id, CAST(:date AS date),
                                   CASE WHEN p.unit = :unit THEN CAST(:price AS numeric)
                                        WHEN p.container_unit = :unit
                                            THEN ROUND(CAST(:price AS numeric) / p.container_capacity, 2) END
                            FROM parts p, vendors v WHERE p.code = :code AND v.name = :vendor
                            """)
                    .param("date", r.get("last_in_date")).param("price", r.get("last_unit_price"))
                    .param("unit", r.get("unit")).param("code", r.get("code")).param("vendor", r.get("vendor")).update();
        }
        log.info("부품별 구매 거래처를 넣었습니다: {}건", saved);
    }

    @Transactional
    public void load() {
        Instant now = Instant.now(clock);

        Map<String, VehicleType> types = new HashMap<>();
        for (var r : CsvReader.read(DIR + "vehicle_types.csv")) {
            VehicleType t = vehicleTypeRepository.save(new VehicleType(r.get("code"), r.get("name"),
                    Powertrain.valueOf(r.get("powertrain")), r.get("maker"), r.get("segment")));
            types.put(t.getCode(), t);
        }
        for (var r : CsvReader.read(DIR + "vehicles.csv")) {
            vehicleRepository.save(new Vehicle(r.get("plate_no"), require(types, r.get("type_code"), "차종"),
                    Integer.parseInt(r.get("model_year"))));
        }

        Map<String, Vendor> vendors = new HashMap<>();
        for (var r : CsvReader.read(DIR + "vendors.csv")) {
            Vendor v = new Vendor(r.get("name"));
            // 부가세 포함 여부(DB v4.2 거래처 탭). 빈칸이면 모름 → 서류 이름으로 판단
            v.changeVatIncluded(r.get("vat_included") == null ? null : Boolean.valueOf(r.get("vat_included")));
            v = vendorRepository.save(v);
            vendors.put(v.getName(), v);
        }
        for (var r : CsvReader.read(DIR + "vendor_aliases.csv")) {
            vendorAliasRepository.save(new VendorAlias(require(vendors, r.get("vendor"), "거래처"), r.get("alias")));
        }

        Map<String, PartKind> kinds = new HashMap<>();
        for (var r : CsvReader.read(DIR + "part_kinds.csv")) {
            PartKind k = partKindRepository.save(new PartKind(r.get("name"), r.get("part_group")));
            kinds.put(k.getName(), k);
        }

        Map<String, Part> parts = new HashMap<>();
        for (var r : CsvReader.read(DIR + "parts.csv")) {
            // 용량 환산 부품(DB v4.3)은 시트에 드럼·통으로 적힌 재고·단가를 L·KG 기준으로 바꿔 넣는다. 시트가 이미 L이면(요소수) 그대로
            BigDecimal capacity = toDecimal(r.get("container_capacity"));
            String stockUnit = capacity == null ? r.get("unit") : r.get("capacity_unit");
            BigDecimal factor = stockUnit.equals(r.get("unit")) ? BigDecimal.ONE : capacity;
            BigDecimal price = toDecimal(r.get("last_price"));
            Part p = new Part(r.get("code"), r.get("name"), require(kinds, r.get("kind"), "부품종류"),
                    PartScope.valueOf(r.get("scope")),
                    r.get("powertrain") == null ? null : Powertrain.valueOf(r.get("powertrain")),
                    toInt(r.get("year_from")), toInt(r.get("year_to")), stockUnit,
                    // DB v4.3: 사 온 기록이 없는 부품(모터오일 등)은 안전재고·기초재고가 빈칸이다. DB는 빈칸을 받지 않아 화면에서 부품을
                    // 추가할 때(MasterAdminService)처럼 0으로 넣는다. 단가 빈칸은 "모름"이라 0원으로 바꾸지 않고 비워 둔다
                    orZero(toDecimal(r.get("safety_stock"))).multiply(factor),
                    orZero(toDecimal(r.get("opening_stock"))).multiply(factor),
                    price == null ? null : price.divide(factor, 2, RoundingMode.HALF_UP));
            p.changeContainer(capacity, capacity == null ? null : r.get("unit"));
            // SET당 개수(DB v4.2 R열). 빈칸이면 SET로 관리하지 않는 부품
            p.changeUnitsPerSet(toInt(r.get("units_per_set")));
            // DB v4.3 부품 탭 "사용여부". 타이어는 고려타이어 월 관리비 계약이라 재고로 세지 않는다. 사용 중이면 늘 부족으로 보인다
            p.changeActive(Boolean.parseBoolean(r.get("active")));
            parts.put(p.getCode(), p);
        }
        for (var r : CsvReader.read(DIR + "part_vehicle_types.csv")) {
            Part p = require(parts, r.get("code"), "표준코드");
            var applied = Arrays.stream(r.get("type_codes").split(";"))
                    .map(code -> require(types, code, "차종")).collect(Collectors.toSet());
            p.changeApplication(p.getScope(), p.getPowertrain(), p.getYearFrom(), p.getYearTo(), applied);
        }
        partRepository.saveAll(parts.values());

        for (var r : CsvReader.read(DIR + "part_numbers.csv")) {
            partNumberRepository.save(new PartNumber(require(parts, r.get("code"), "표준코드"), r.get("part_no"),
                    r.get("vendor") == null ? null : require(vendors, r.get("vendor"), "거래처")));
        }
        for (var r : CsvReader.read(DIR + "aliases.csv")) {
            Alias a = new Alias(r.get("alias"), require(kinds, r.get("kind"), "부품종류"),
                    r.get("fixed_code") == null ? null : require(parts, r.get("fixed_code"), "표준코드"),
                    r.get("fixed_vendor") == null ? null : require(vendors, r.get("fixed_vendor"), "거래처"),
                    AliasSource.valueOf(r.get("source")), null, now);
            // DB v4.3 별칭 탭 "사용여부". 해제된 별칭(한 품명이 여러 부품으로 오던 것)이 다시 쓰이면 엉뚱한 부품에 이어진다
            a.changeActive(Boolean.parseBoolean(r.get("active")));
            aliasRepository.save(a);
        }
        for (var r : CsvReader.read(DIR + "synonyms.csv")) {
            // 바꿀 말이 빈 줄은 그 글자를 지우는 규칙이다(34번 L/R). CSV의 빈 칸은 null로 읽히므로 빈 글자로 넣는다
            synonymRepository.save(new Synonym(r.get("from_text"), r.get("to_text") == null ? "" : r.get("to_text"),
                    Integer.parseInt(r.get("sort_order")), r.get("note")));
        }

        Map<String, User> existing = userRepository.findAll().stream()
                .collect(Collectors.toMap(User::getEmail, Function.identity()));
        for (var r : CsvReader.read(DIR + "users.csv")) {
            if (existing.containsKey(User.normalizeEmail(r.get("email")))) {
                continue;
            }
            userRepository.save(new User(r.get("name"), r.get("email"), Role.valueOf(r.get("role")),
                    r.get("shift_type") == null ? null : ShiftType.valueOf(r.get("shift_type"))));
        }
        log.info("초기 데이터를 넣었습니다: 차종 {}, 차량 {}, 거래처 {}, 부품종류 {}, 부품 {}, 별칭 {}",
                types.size(), vehicleRepository.count(), vendors.size(), kinds.size(), parts.size(),
                aliasRepository.count());
    }

    private static <T> T require(Map<String, T> map, String key, String what) {
        T value = map.get(key);
        if (value == null) {
            throw new IllegalStateException("초기 데이터의 " + what + " '" + key + "'을(를) 찾을 수 없습니다.");
        }
        return value;
    }

    private static Integer toInt(String value) {
        return value == null ? null : Integer.valueOf(value);
    }

    private static BigDecimal toDecimal(String value) {
        return value == null ? null : new BigDecimal(value);
    }

    private static BigDecimal orZero(BigDecimal value) {
        return value == null ? BigDecimal.ZERO : value;
    }
}
