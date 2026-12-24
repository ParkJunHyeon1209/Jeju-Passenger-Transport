package com.jeju.inventory.seed;

import com.jeju.inventory.common.AppProperties;
import com.jeju.inventory.common.TimeConfig;
import com.jeju.inventory.document.Direction;
import com.jeju.inventory.document.DocNoGenerator;
import com.jeju.inventory.document.Document;
import com.jeju.inventory.document.DocumentChecks;
import com.jeju.inventory.document.DocumentReadApplier;
import com.jeju.inventory.document.DocumentRepository;
import com.jeju.inventory.photo.LocalDiskPhotoStorage;
import com.jeju.inventory.photo.Photo;
import com.jeju.inventory.photo.PhotoRepository;
import com.jeju.inventory.reading.ReadResult;
import com.jeju.inventory.setting.SettingKey;
import com.jeju.inventory.setting.SettingService;
import com.jeju.inventory.shift.ClosingResult;
import com.jeju.inventory.shift.ShiftCalculator;
import com.jeju.inventory.shift.ShiftClosing;
import com.jeju.inventory.shift.ShiftClosingRepository;
import com.jeju.inventory.user.ShiftType;
import com.jeju.inventory.user.User;
import com.jeju.inventory.user.UserRepository;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * 개발 DB에 지난 7일의 승인까지 끝난 가상 입출고 문서 30건과 근무조 마감을 넣는다(npm run db:sample).
 * 개발 DB는 PC마다 따로라서, 팀원이 같은 기록으로 재고·결산·정비원별 화면을 확인하게 하려는 것이다.
 *
 * <p>SeedLoader와 달리 이미 쓰던 개발 DB에도 들어간다. 있던 문서·마감은 바꾸지 않고, 두 번 실행해도 다시 넣지 않는다.
 * 표준코드는 CSV에 적지 않고 실제 판독 결과를 반영하는 길(DocumentReadApplier)로 정한다. 규칙이 바뀌어도 화면과 어긋나지 않게.</p>
 *
 * <p>수정이력(audit_logs)은 남기지 않는다. 사람이 확인·승인한 일이 아니라서 남기면 거짓 기록이 된다.</p>
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class SampleDocumentLoader {

    private static final String DOCUMENTS = "seed/sample_documents.csv";
    private static final String ITEMS = "seed/sample_document_items.csv";
    private static final String PHOTO = "seed/sample_photo.png";
    private static final String PHOTO_KEY = "sample/%s.png";
    private static final String ADMIN = "admin.a@example.com";
    private static final DateTimeFormatter WRITTEN_DATE = DateTimeFormatter.ofPattern("yyyy.MM.dd");
    private static final int DAYS = 7;

    private final AppProperties props;
    private final UserRepository userRepository;
    private final PhotoRepository photoRepository;
    private final ObjectProvider<LocalDiskPhotoStorage> localPhotos;
    private final DocumentRepository documentRepository;
    private final DocNoGenerator docNoGenerator;
    private final DocumentReadApplier readApplier;
    private final DocumentChecks checks;
    private final ShiftClosingRepository closingRepository;
    private final SettingService settings;
    private final JdbcClient jdbc;
    private final Clock clock;

    /** @return 이번에 넣은 문서 수. 이미 넣었으면 0 */
    @Transactional
    public int load() {
        LocalDiskPhotoStorage photos = localPhotos.getIfAvailable();
        requireDevDatabase(props, photos != null);
        var rows = CsvReader.read(DOCUMENTS);
        if (photoRepository.existsByStorageKey(PHOTO_KEY.formatted(rows.get(0).get("no")))) {
            log.info("가상 입출고 기록: 이미 넣었으므로 다시 넣지 않습니다.");
            return 0;
        }
        LocalDate today = LocalDate.ofInstant(Instant.now(clock), TimeConfig.KST);
        Long adminId = user(ADMIN).getId();
        byte[] image = image();
        Map<String, User> mechanics = new LinkedHashMap<>();
        int leftForReview = 0;
        for (var row : rows) {
            User mechanic = mechanics.computeIfAbsent(row.get("user"), this::user);
            Instant at = at(today.minusDays(Integer.parseInt(row.get("days_ago"))), LocalTime.parse(row.get("time")));
            Document doc = register(row, mechanic, at, photos, image);
            if (!approve(doc, adminId, at)) {
                leftForReview++;
            }
        }
        documentRepository.flush(); // 마감의 출고 건수를 SQL로 세므로 먼저 내보낸다
        int closings = close(mechanics.values(), today);
        log.info("가상 입출고 기록을 넣었습니다: 문서 {}건, 근무조 마감 {}건", rows.size(), closings);
        if (leftForReview > 0) {
            log.warn("기준 정보가 처음과 달라 승인 조건이 맞지 않는 문서 {}건은 승인하지 않고 검토 대기로 두었습니다.", leftForReview);
        }
        return rows.size();
    }

    /** 가짜 입출고가 실제 재고·결산에 섞이지 않게, 개발용 설정이 모두 켜진 곳에서만 넣는다. */
    static void requireDevDatabase(AppProperties props, boolean localPhotos) {
        if (!props.auth().devLoginEnabled() || !props.seed().enabled() || !localPhotos) {
            throw new IllegalStateException("가상 입출고 기록은 개발 DB에만 넣을 수 있습니다(npm run db:setup 으로 만든 DB).");
        }
    }

    private Document register(Map<String, String> row, User mechanic, Instant at, LocalDiskPhotoStorage photos,
                              byte[] image) {
        // 사진은 등록한 본인만 열 수 있어 문서마다 따로 둔다. 저장 키가 정해져 있어 이미 넣었는지도 이것으로 안다
        String key = PHOTO_KEY.formatted(row.get("no"));
        photos.storeAs(key, image);
        Photo photo = photoRepository.save(new Photo(key, "image/png", image.length, mechanic.getId(), at));
        LocalDate day = LocalDate.ofInstant(at, TimeConfig.KST);
        LocalDate shiftDate = ShiftCalculator.shiftDate(at, mechanic.getShiftType(),
                settings.getTime(SettingKey.SHIFT_DAY_START), settings.getTime(SettingKey.SHIFT_NIGHT_START),
                TimeConfig.KST);
        Direction direction = Direction.valueOf(row.get("direction"));
        Document doc = documentRepository.save(new Document(docNoGenerator.next(day), direction, photo, mechanic, at,
                shiftDate, null));

        var items = CsvReader.read(ITEMS).stream().filter(i -> i.get("doc_no").equals(row.get("no"))).toList();
        boolean in = direction == Direction.IN;
        readApplier.applyRead(doc.getId(), new ReadResult(row.get("doc_type"), in ? row.get("party") : null,
                in ? null : row.get("party"), day.format(WRITTEN_DATE), ReadResult.Outcome.SUCCESS, null,
                items.stream().map(i -> new ReadResult.Line(i.get("raw_name"), i.get("raw_part_no"),
                        new BigDecimal(i.get("quantity")), decimal(i.get("unit_price")), null, null, false,
                        i.get("raw_unit"))).toList(), null, null),
                mechanic.getId());
        for (int i = 0; i < items.size(); i++) {
            doc.getItems().get(i).changeNotPart("true".equals(items.get(i).get("not_part")));
        }
        return doc;
    }

    /** 정비원 확인과 승인까지 끝난 문서로 만든다. 승인 조건이 안 맞으면 검토 대기로 두고 false. */
    private boolean approve(Document doc, Long adminId, Instant at) {
        Instant read = at.plus(Duration.ofMinutes(1));
        // 판독 반영은 기한을 지금부터 재므로, 그때 등록한 문서처럼 등록 시각에 맞춘다
        doc.startMechanicDeadline(read.plus(Duration.ofMinutes(settings.getInt(SettingKey.MECHANIC_CONFIRM_MINUTES))));
        doc.confirmByMechanic(at.plus(Duration.ofMinutes(3)));
        documentRepository.flush(); // 승인 조건의 직전단가를 SQL로 찾으므로 먼저 내보낸다
        if (!checks.evaluate(doc).result().canApprove()) {
            return false;
        }
        doc.approve(adminId, approvedAt(at));
        return true;
    }

    /** 승인한 시각: 17시 전에 등록한 문서는 그날 17:30, 그 뒤는 다음 날 09:00. 아침 일찍 실행해도 앞날이 되지 않게 한다. */
    private Instant approvedAt(Instant registeredAt) {
        var local = registeredAt.atZone(TimeConfig.KST);
        Instant approved = local.getHour() < 17 ? at(local.toLocalDate(), LocalTime.of(17, 30))
                : at(local.toLocalDate().plusDays(1), LocalTime.of(9, 0));
        Instant now = Instant.now(clock);
        return approved.isAfter(now) ? now : approved;
    }

    /** 지난 7일 근무조 마감. 이미 마감한 근무조는 그대로 둔다. 출고가 없던 날은 "사용 부품 없음". */
    private int close(Collection<User> mechanics, LocalDate today) {
        int count = 0;
        for (User mechanic : mechanics) {
            LocalTime closedAt = mechanic.getShiftType() == ShiftType.NIGHT ? LocalTime.of(23, 50) : LocalTime.of(13, 50);
            for (int ago = DAYS; ago >= 1; ago--) {
                LocalDate day = today.minusDays(ago);
                if (closingRepository.findByUserIdAndShiftDate(mechanic.getId(), day).isPresent()) {
                    continue;
                }
                int out = outCount(mechanic.getId(), day);
                closingRepository.save(new ShiftClosing(mechanic.getId(), day, mechanic.getShiftType(),
                        out > 0 ? ClosingResult.REGISTERED_ALL : ClosingResult.NO_USAGE, out, at(day, closedAt),
                        mechanic.getId(), null));
                count++;
            }
        }
        return count;
    }

    /** 근무조 출고 건수. 세는 기준은 ShiftService와 같다. */
    private int outCount(Long userId, LocalDate day) {
        return jdbc.sql("""
                        SELECT COUNT(*) FROM documents
                        WHERE direction = 'OUT' AND registered_by = :userId AND shift_date = :day
                          AND status <> 'MECHANIC_CANCELLED' AND reject_resolution IS NULL
                        """).param("userId", userId).param("day", day).query(Integer.class).single();
    }

    private User user(String email) {
        return userRepository.findByEmail(email).orElseThrow(() -> new IllegalStateException(
                "가상 계정 " + email + "이(가) 없어 가상 입출고 기록을 넣지 못했습니다."));
    }

    private static Instant at(LocalDate day, LocalTime time) {
        return day.atTime(time).atZone(TimeConfig.KST).toInstant();
    }

    private static BigDecimal decimal(String value) {
        return value == null ? null : new BigDecimal(value);
    }

    private static byte[] image() {
        try (var in = new ClassPathResource(PHOTO).getInputStream()) {
            return in.readAllBytes();
        } catch (IOException e) {
            throw new UncheckedIOException("초기 데이터 파일을 읽지 못했습니다: " + PHOTO, e);
        }
    }
}
