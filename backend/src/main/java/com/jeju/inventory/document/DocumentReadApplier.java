package com.jeju.inventory.document;

import com.jeju.inventory.audit.AuditAction;
import com.jeju.inventory.audit.AuditService;
import com.jeju.inventory.audit.AuditTarget;
import com.jeju.inventory.common.ApiException;
import com.jeju.inventory.common.Texts;
import com.jeju.inventory.common.TimeConfig;
import com.jeju.inventory.master.Vehicle;
import com.jeju.inventory.master.Vendor;
import com.jeju.inventory.reading.ReadResult;
import com.jeju.inventory.reading.ReadingResultParser;
import com.jeju.inventory.reading.WrittenDate;
import com.jeju.inventory.resolve.CodeResolver;
import com.jeju.inventory.resolve.MappingMethod;
import com.jeju.inventory.resolve.MasterSnapshot;
import com.jeju.inventory.resolve.MasterSnapshotLoader;
import com.jeju.inventory.resolve.ResolveResult;
import com.jeju.inventory.setting.SettingKey;
import com.jeju.inventory.setting.SettingService;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.IdentityHashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 판독 결과를 문서에 반영한다(판독 작업이 부른다). 줄마다 코드 결정 규칙으로 표준코드를 정한다.
 * 다시 읽기(재판독)라면 지워지는 이전 줄과 바뀌는 머리 정보를 수정이력으로 남긴다.
 *
 * <p>출고 정비일지·메모는 한 장에 차량이 여러 대(실제 3~13대) 적혀 있는데 서류 한 건에 차량은 하나라서,
 * 품목 줄에 적힌 차량번호로 차량마다 서류를 나눈다(2026-12-21, DB v4는 품목마다 차량번호).
 * 첫 묶음은 원래 서류에, 나머지는 같은 사진·등록자·근무조의 새 서류에 넣는다. 입고는 나누지 않는다.
 * <ol>
 *   <li>번호가 적힌 줄은 그 번호의 서류로, 번호가 없는 줄은 바로 위 줄의 차량을 따라간다</li>
 *   <li>번호가 적혔는데 알아볼 수 없으면(30%, OCR에 없는 번호) 위를 따라가지 않고 새 "차량 미확인" 서류가 된다</li>
 *   <li>같은 번호가 떨어져 두 번 나오면 한 서류로 합친다(차량이 연결되면 차량으로, 아니면 글자로 비교)</li>
 *   <li>품목에 번호가 하나도 없으면 지금처럼 서류 전체의 차량번호로 1건. 나눈 결과가 1건이어도 서류 전체의 번호를 먼저 쓴다</li>
 *   <li>첫 번호 앞의 줄은 번호가 한 종류이고 서류 전체의 차량번호와 같으면 그 차량으로, 아니면 "차량 미확인" 서류로</li>
 *   <li>사진에서 찾은 등록 차량이 한 대뿐이면, 그 번호에서 숫자가 하나 빠지거나 더 붙은 번호의 줄도 그 차량 서류로 합친다</li>
 * </ol>
 * 같은 사진에서 나온 다른 서류(형제 서류)가 있으면, 다시 읽거나 같은 종이를 다시 찍어도 그 차량의 부품을 또 넣지 않는다.
 */
@Service
@RequiredArgsConstructor
public class DocumentReadApplier {

    /** 재판독으로 생긴 줄은 상세의 "작업"으로 구분한다(사유 칸 reason은 사람이 입력한 사유 전용). */
    private static final String REREAD = "다시 읽기";
    /** 적힌 차량번호(raw_plate) 칸의 길이 */
    private static final int RAW_PLATE_MAX = 50;

    private final DocumentRepository documentRepository;
    private final HeaderMatcher headerMatcher;
    private final MasterSnapshotLoader snapshotLoader;
    private final SettingService settings;
    private final AuditService audit;
    private final DocNoGenerator docNoGenerator;
    private final Clock clock;

    public record Pending(Long documentId, Direction direction, String storageKey, String originalKey,
                          String contentType) {
    }

    /** @param similarKinds 품명이 비슷한 부품종류 이름(출고만). AI 추천보다 먼저 보여 준다 */
    public record RecommendTarget(Long itemId, String rawName, List<String> similarKinds) {
    }

    /** 서류 한 건에 들어갈 묶음: 적힌 차량번호(없으면 null), 연결된 차량(없으면 null), 품목 줄(위에서 아래 순서) */
    private record Group(String rawPlate, Vehicle vehicle, List<ReadResult.Line> lines) {

        /** 번호를 알아볼 수 없어 "차량 미확인"인 묶음 */
        boolean unknown() {
            return rawPlate == null && vehicle == null;
        }
    }

    /** 판독 시작: 판독 중으로 바꾸고 사진 위치를 돌려준다. */
    @Transactional
    public Pending startRead(Long documentId) {
        Document doc = documentRepository.findById(documentId).orElseThrow(() -> ApiException.notFound("문서"));
        doc.markReading(Instant.now(clock));
        return new Pending(doc.getId(), doc.getDirection(), doc.getPhoto().getStorageKey(),
                doc.getPhoto().getOriginalKey(),
                doc.getPhoto().getContentType());
    }

    /**
     * 판독 결과 반영. 차량마다 서류를 나누면 새 서류까지 한 트랜잭션에서 만든다(중간에 실패하면 모두 없던 일).
     *
     * @return 추천이 필요한 줄(미등록)이 있는 서류 id. 차량마다 나뉘면 여러 건일 수 있다
     */
    @Transactional
    public List<Long> applyRead(Long documentId, ReadResult result, Long requestedBy) {
        Document doc = documentRepository.findDetail(documentId).orElseThrow(() -> ApiException.notFound("문서"));
        Instant now = Instant.now(clock);
        if (result.retake()) {
            applyRetake(doc, result.retakeReason(), requestedBy, now);
            return List.of();
        }
        boolean reread = !doc.getItems().isEmpty();
        Vendor vendor = headerMatcher.matchVendor(result.vendor());
        LocalDate docDate = docDateOf(doc, result.rawDate());

        if (result.failed()) {
            applyHeader(doc, result, vendor, result.plate(), headerMatcher.matchVehicle(result.plate()), docDate,
                    reread, requestedBy);
            fail(doc, result.failReason() == null ? "품목을 읽지 못했습니다" : result.failReason(), now);
            return List.of();
        }

        List<Group> groups = groupByVehicle(doc, result);
        List<Document> siblings = siblingsOf(doc);
        if (!siblings.isEmpty()) {
            // 다시 읽기: 사진 전체를 읽되 이 서류의 차량 묶음만 반영한다. 다른 차량은 형제 서류에 이미 있다
            List<Group> own = groups.stream().filter(g -> sameVehicle(g, doc)).toList();
            if (own.size() != 1) {
                failKeepingHeader(doc, "다시 읽은 사진에서 이 서류의 차량(" + plateText(doc) + ")을 찾지 못했습니다",
                        reread, requestedBy, now);
                return List.of();
            }
            groups = own;
        } else if (doc.getReshootOf() != null) {
            // 한 건만 반려돼 같은 종이를 통째로 다시 찍어도, 반려되지 않은 형제 서류의 차량은 이미 등록돼 있으므로 버린다
            List<Document> taken = siblingsOf(doc.getReshootOf());
            List<Group> left = groups.stream().filter(g -> taken.stream().noneMatch(t -> sameVehicle(g, t))).toList();
            if (left.isEmpty()) {
                failKeepingHeader(doc, "같은 사진에서 나온 다른 서류에 이미 있는 차량만 적혀 있습니다", reread, requestedBy,
                        now);
                return List.of();
            }
            // 형제 서류가 없는 종이를 다시 찍은 것이면 처음 찍은 것과 똑같이 합친다
            groups = taken.isEmpty() ? mergeMisread(left, result) : left;
        } else {
            groups = mergeMisread(groups, result);
        }

        CodeResolver resolver = new CodeResolver(snapshotLoader.load());
        Group first = groups.get(0);
        applyHeader(doc, result, vendor, first.rawPlate(), first.vehicle(), docDate, reread, requestedBy);
        fill(doc, first.lines(), resolver, now);
        startDeadline(doc, now);
        List<Document> filled = new ArrayList<>(List.of(doc));
        for (Group g : groups.subList(1, groups.size())) {
            filled.add(split(doc, g, result, vendor, docDate, resolver, requestedBy, now));
        }
        return filled.stream()
                .filter(d -> d.getItems().stream().anyMatch(i -> i.getMappingMethod() == MappingMethod.UNREGISTERED))
                .map(Document::getId).toList();
    }

    /**
     * 품목 줄을 차량별 묶음으로 나눈다(클래스 설명의 규칙 1~5). 입고이거나 품목에 번호가 하나도 없으면
     * 지금처럼 서류 전체의 차량번호로 한 묶음이다.
     */
    private List<Group> groupByVehicle(Document doc, ReadResult result) {
        boolean written = doc.getDirection() == Direction.OUT
                && result.lines().stream().anyMatch(ReadResult.Line::newVehicle);
        if (!written) {
            return List.of(new Group(result.plate(), headerMatcher.matchVehicle(result.plate()), result.lines()));
        }
        Map<String, Group> byKey = new LinkedHashMap<>();
        List<ReadResult.Line> beforeFirst = new ArrayList<>();
        Group current = null;
        for (ReadResult.Line line : result.lines()) {
            if (line.newVehicle()) {
                Vehicle vehicle = line.rawPlate() == null ? null : headerMatcher.matchVehicle(line.rawPlate());
                // 알아볼 수 없는 번호는 다른 것과 합치지 않는다(어느 차량인지 모르므로 각각 따로 "차량 미확인")
                String key = vehicle != null ? "차량 " + vehicle.getId()
                        : line.rawPlate() != null ? "번호 " + Texts.normalize(line.rawPlate()) : "미확인 " + byKey.size();
                current = byKey.computeIfAbsent(key, k -> new Group(line.rawPlate(), vehicle, new ArrayList<>()));
            }
            (current == null ? beforeFirst : current.lines()).add(line);
        }
        List<Group> groups = new ArrayList<>(byKey.values());
        if (!beforeFirst.isEmpty()) {
            if (groups.size() == 1 && samePlate(groups.get(0), result.plate())) {
                groups.get(0).lines().addAll(0, beforeFirst);
            } else {
                // 어느 차량의 부품인지 모르는 줄을 아무 차량에나 붙이지 않는다
                groups.add(0, new Group(null, null, beforeFirst));
            }
        }
        if (groups.size() == 1 && result.plate() != null) {
            // 나뉘지 않았으면 지금처럼 서류 전체의 차량번호를 먼저 쓴다
            return List.of(new Group(result.plate(), headerMatcher.matchVehicle(result.plate()), groups.get(0).lines()));
        }
        return groups;
    }

    /**
     * 한 차량의 번호가 줄마다 다르게 읽힌 묶음을 한 서류로 합친다. 2026-12-28 staging 정비일지: 네 줄 모두 3147인데
     * 147, 3/47, 3/447로 읽혀 서류가 3건이 됐다. 사진에서 찾은 등록 차량이 한 대뿐이고, 못 찾은 번호가 그 차량의 끝 4자리에서
     * 숫자 하나만 빠지거나 더 붙었을 때만 합친다. 번호를 짐작한 것이므로 적힌 글자를 모두 남기고 관리팀에 확인 표시를 보인다.
     * 이미 여러 서류로 나뉜 사진에는 쓰지 않는다. 합치면 형제 서류에 있는 부품이 이 서류에 또 들어간다.
     */
    private List<Group> mergeMisread(List<Group> groups, ReadResult result) {
        List<Group> known = groups.stream().filter(g -> g.vehicle() != null).toList();
        if (groups.size() < 2 || known.size() != 1) {
            return groups;
        }
        Group sure = known.get(0);
        Vehicle vehicle = sure.vehicle();
        Vehicle header = headerMatcher.matchVehicle(ReadingResultParser.plateOf(result.plate()));
        if (HeaderMatcher.matchedOnlyByLastDigits(sure.rawPlate(), vehicle)
                || header != null && !header.getId().equals(vehicle.getId())) {
            return groups; // 기준이 될 차량부터 확실하지 않다
        }
        List<Group> same = groups.stream().filter(g -> g == sure || g.vehicle() == null
                && HeaderMatcher.oneDigitMissingOrExtra(g.rawPlate(), vehicle)).toList();
        if (same.size() < 2) {
            return groups;
        }
        String written = sure.rawPlate();
        for (Group g : same) {
            String next = written + HeaderMatcher.PLATE_JOIN + g.rawPlate();
            if (g != sure && next.length() <= RAW_PLATE_MAX) {
                written = next;
            }
        }
        // 품목은 서류에 적힌 순서(위에서 아래)를 지킨다
        Set<ReadResult.Line> own = Collections.newSetFromMap(new IdentityHashMap<>());
        same.forEach(g -> own.addAll(g.lines()));
        Group merged = new Group(written, vehicle, result.lines().stream().filter(own::contains).toList());
        List<Group> out = new ArrayList<>();
        for (Group g : groups) {
            if (g == same.get(0)) {
                out.add(merged);
            } else if (!same.contains(g)) {
                out.add(g);
            }
        }
        return out;
    }

    /** 묶음의 번호와 서류 전체의 차량번호가 같은 차량인지 */
    private boolean samePlate(Group g, String headerPlate) {
        String header = ReadingResultParser.plateOf(headerPlate);
        if (header == null) {
            return false;
        }
        Vehicle vehicle = headerMatcher.matchVehicle(header);
        if (g.vehicle() != null && vehicle != null) {
            return g.vehicle().getId().equals(vehicle.getId());
        }
        return g.rawPlate() != null && Texts.normalize(g.rawPlate()).equals(Texts.normalize(header));
    }

    /**
     * 묶음이 이 서류의 차량인지. 차량이 둘 다 연결됐으면 차량으로, 아니면 적힌 번호 글자로 비교한다.
     * 둘 다 번호를 알아볼 수 없는 "차량 미확인"이면 같은 것으로 본다(같은 종이를 다시 찍어도 그 부품이 또 들어오지 않게).
     */
    private static boolean sameVehicle(Group g, Document d) {
        if (g.vehicle() != null && d.getVehicle() != null) {
            return g.vehicle().getId().equals(d.getVehicle().getId());
        }
        String docPlate = ReadingResultParser.plateOf(d.getRawPlate());
        if (g.rawPlate() != null && docPlate != null) {
            return Texts.normalize(g.rawPlate()).equals(Texts.normalize(docPlate));
        }
        return g.unknown() && docPlate == null && d.getVehicle() == null;
    }

    private static String plateText(Document d) {
        if (d.getVehicle() != null) {
            return d.getVehicle().getPlateNo();
        }
        return d.getRawPlate() == null ? "차량 미확인" : d.getRawPlate();
    }

    /** 같은 사진에서 나온 다른 서류(상태와 상관없이) */
    private List<Document> siblingsOf(Document doc) {
        return documentRepository.findByPhoto_IdAndIdNotOrderByIdAsc(doc.getPhoto().getId(), doc.getId());
    }

    /**
     * 나뉜 차량의 새 서류. 같은 사진·등록자·등록 시각·근무조 날짜, 번호는 원래 등록일로 새로 받는다.
     * 정비원 확인 기한은 원래 서류와 같고, 원래 서류가 이미 관리팀에 있으면(다시 읽기) 새 서류도 검토 대기로 둔다.
     */
    private Document split(Document doc, Group g, ReadResult result, Vendor vendor, LocalDate docDate,
                           CodeResolver resolver, Long requestedBy, Instant now) {
        LocalDate registeredDate = LocalDate.ofInstant(doc.getRegisteredAt(), TimeConfig.KST);
        Document extra = new Document(docNoGenerator.next(registeredDate), doc.getDirection(), doc.getPhoto(),
                doc.getRegisteredBy(), doc.getRegisteredAt(), doc.getShiftDate(), null);
        extra.applyReadHeader(result.docType(), result.vendor(), vendor, g.rawPlate(), g.vehicle(), result.rawDate(),
                docDate);
        fill(extra, g.lines(), resolver, now);
        documentRepository.save(extra);
        extra.startMechanicDeadline(doc.getMechanicDeadlineAt());
        if (doc.getStatus() != DocumentStatus.MECHANIC_PENDING) {
            extra.autoForward(now);
        }
        Map<String, Object> detail = new LinkedHashMap<>();
        detail.put("나뉜_사진의_서류", doc.getDocNo());
        detail.put("적힌_차량번호", g.rawPlate());
        detail.put("연결된_차량", g.vehicle() == null ? null : g.vehicle().getPlateNo());
        detail.put("상태", extra.getStatus().name());
        audit.entry(AuditAction.DOC_SPLIT, AuditTarget.DOCUMENT, extra.getId()).label(extra.getDocNo())
                .document(extra.getId()).detail(detail).by(requestedBy).save();
        return extra;
    }

    /** 머리 정보를 바꾸고 이전 줄을 지운다. 다시 읽기면 지워지는 줄과 바뀌는 머리 정보를 수정이력에 먼저 남긴다. */
    private void applyHeader(Document doc, ReadResult result, Vendor vendor, String rawPlate, Vehicle vehicle,
                             LocalDate docDate, boolean reread, Long requestedBy) {
        if (reread) {
            recordReread(doc, result.docType(), result.vendor(), vendor, rawPlate, vehicle, docDate, requestedBy);
        }
        doc.applyReadHeader(result.docType(), result.vendor(), vendor, rawPlate, vehicle, result.rawDate(), docDate);
        // 같은 (문서, 줄번호)가 겹치지 않도록 이전 줄을 먼저 지운다
        doc.replaceItems(List.of());
        documentRepository.flush();
    }

    private void fill(Document doc, List<ReadResult.Line> lines, CodeResolver resolver, Instant now) {
        List<DocumentItem> items = new ArrayList<>();
        int lineNo = 1;
        for (ReadResult.Line line : lines) {
            DocumentItem item = new DocumentItem(lineNo++, line.rawName(), line.rawPartNo(), line.quantity(),
                    line.unitPrice(), line.rawUnit());
            if (line.quantityGuessed()) {
                item.markQuantityGuessed();
            }
            if (line.firstName() != null) {
                item.markFirstName(line.firstName());
            }
            items.add(item);
        }
        doc.replaceItems(items);
        // 코드 결정은 서류마다 그 서류의 차량으로 한다(출고 고정코드도 차량 조건을 본다)
        for (DocumentItem item : doc.getItems()) {
            if (doc.getDirection() == Direction.OUT) {
                splitGluedQuantity(item, resolver);
            }
            ResolveResult r = Resolutions.fresh(resolver, doc, item);
            item.applyResolution(r, resolver.part(r.partId()));
        }
        doc.markReadDone(now);
    }

    /** 품번에 붙은 수량(B791개)은 수량이 비었거나 AI가 읽은 수량과 같을 때만 나눈다. 읽은 글자는 줄에 남긴다. */
    private static void splitGluedQuantity(DocumentItem item, CodeResolver resolver) {
        resolver.gluedQuantity(item.getRawName())
                .filter(s -> item.getQuantity() == null || item.getQuantity().signum() == 0
                        || item.getQuantity().compareTo(s.quantity()) == 0)
                .ifPresent(s -> item.splitQuantity(s.name(), s.quantity(), s.unit()));
    }

    private void fail(Document doc, String reason, Instant now) {
        doc.replaceItems(List.of(DocumentItem.readFailed(reason)));
        doc.markReadFailed(reason, now);
        startDeadline(doc, now);
    }

    /** 이 서류의 차량을 찾지 못한 다시 읽기·다시 찍기. 머리 정보는 그대로 두고 판독 실패로 사유를 남긴다 */
    private void failKeepingHeader(Document doc, String reason, boolean reread, Long requestedBy, Instant now) {
        if (reread) {
            recordRemovedItems(doc, requestedBy);
        }
        doc.replaceItems(List.of());
        documentRepository.flush();
        fail(doc, reason, now);
    }

    /** 적힌 일자를 날짜로. 재판독이어도 처음 등록한 날을 기준으로 연도를 붙여 결과가 달라지지 않게 한다. */
    private LocalDate docDateOf(Document doc, String rawDate) {
        WrittenDate written = WrittenDate.parse(rawDate);
        return written == null ? null
                : written.resolve(LocalDate.ofInstant(doc.getRegisteredAt(), TimeConfig.KST));
    }

    /**
     * 사진 상태 판정에 걸린 문서. 정비원 확인 대기 문서는 다시 찍게 하고(확인 기한을 정하지 않아 자동으로 넘어가지 않음),
     * 이미 관리팀에 있는 문서(재판독)는 다시 찍을 사람이 없으므로 판독 실패로 둔다. 앞서 읽은 줄은 지운다.
     */
    private void applyRetake(Document doc, String reason, Long requestedBy, Instant now) {
        recordRemovedItems(doc, requestedBy);
        doc.replaceItems(List.of());
        documentRepository.flush();
        if (doc.getStatus() == DocumentStatus.MECHANIC_PENDING) {
            doc.markRetake(reason, now);
            return;
        }
        doc.replaceItems(List.of(DocumentItem.readFailed(reason)));
        doc.markReadFailed(reason, now);
    }

    /**
     * 판독을 끝내지 못한 문서(연결 오류 등). 다시 읽기였다면 앞서 읽은 줄이 지워지므로, 성공한 다시 읽기와 똑같이
     * 지운 줄을 수정이력에 먼저 남긴다. 남기지 않으면 무엇이 있었는지 아무도 알 수 없다.
     */
    @Transactional
    public void failRead(Long documentId, String reason, Long requestedBy) {
        Document doc = documentRepository.findDetail(documentId).orElseThrow(() -> ApiException.notFound("문서"));
        recordRemovedItems(doc, requestedBy);
        doc.replaceItems(List.of());
        documentRepository.flush();
        doc.replaceItems(List.of(DocumentItem.readFailed(reason)));
        Instant now = Instant.now(clock);
        doc.markReadFailed(reason, now);
        startDeadline(doc, now);
    }

    private void startDeadline(Document doc, Instant now) {
        doc.startMechanicDeadline(now.plus(Duration.ofMinutes(settings.getInt(SettingKey.MECHANIC_CONFIRM_MINUTES))));
    }

    /** 추천할 줄: 미등록이고 부품 아님이 아닌 줄. */
    @Transactional(readOnly = true)
    public List<RecommendTarget> recommendTargets(Long documentId) {
        Document doc = documentRepository.findDetail(documentId).orElseThrow(() -> ApiException.notFound("문서"));
        CodeResolver resolver = new CodeResolver(snapshotLoader.load());
        return doc.getItems().stream()
                .filter(i -> i.getMappingMethod() == MappingMethod.UNREGISTERED && !i.isNotPart())
                .map(i -> new RecommendTarget(i.getId(), i.getRawName(),
                        resolver.similarKinds(Resolutions.input(doc, i)))).toList();
    }

    @Transactional(readOnly = true)
    public List<String> kindNames() {
        return snapshotLoader.load().allKinds().stream().map(MasterSnapshot.KindInfo::name).toList();
    }

    /** 추천 반영. 목록에 없는 이름은 버리고 3개까지만 둔다. 그사이 사람이 고친 줄은 건드리지 않는다. */
    @Transactional
    public void applyRecommendations(Long documentId, Map<Long, List<String>> byItem) {
        Document doc = documentRepository.findDetail(documentId).orElseThrow(() -> ApiException.notFound("문서"));
        Set<String> known = new HashSet<>(kindNames());
        boolean changed = false;
        for (DocumentItem item : doc.getItems()) {
            List<String> names = byItem.get(item.getId());
            if (names == null || item.getMappingMethod() != MappingMethod.UNREGISTERED) {
                continue;
            }
            item.applyRecommendations(names.stream().filter(known::contains).distinct().limit(3).toList());
            changed = true;
        }
        if (changed) {
            doc.touch(Instant.now(clock));
        }
    }

    private void recordReread(Document doc, String docType, String rawVendor, Vendor vendor, String rawPlate,
                              Vehicle vehicle, LocalDate docDate, Long userId) {
        recordRemovedItems(doc, userId);
        String label = doc.getDocNo();
        Map<String, Object> work = Map.of("작업", REREAD);
        audit.entry(AuditAction.DOC_UPDATE, AuditTarget.DOCUMENT, doc.getId()).label(label).document(doc.getId())
                .field("docType", doc.getDocType(), docType).detail(work).by(userId).saveIfChanged();
        audit.entry(AuditAction.DOC_UPDATE, AuditTarget.DOCUMENT, doc.getId()).label(label).document(doc.getId())
                .field("vendor", doc.getVendor() == null ? doc.getRawVendor() : doc.getVendor().getName(),
                        vendor == null ? rawVendor : vendor.getName())
                .detail(work).by(userId).saveIfChanged();
        audit.entry(AuditAction.DOC_UPDATE, AuditTarget.DOCUMENT, doc.getId()).label(label).document(doc.getId())
                .field("vehicle", doc.getVehicle() == null ? doc.getRawPlate() : doc.getVehicle().getPlateNo(),
                        vehicle == null ? rawPlate : vehicle.getPlateNo())
                .detail(work).by(userId).saveIfChanged();
        audit.entry(AuditAction.DOC_UPDATE, AuditTarget.DOCUMENT, doc.getId()).label(label).document(doc.getId())
                .field("docDate", doc.getDocDate(), docDate).detail(work).by(userId).saveIfChanged();
    }

    /** 다시 읽기로 지워지는 줄을 수정이력에 남긴다. 처음 읽는 문서는 줄이 없어 아무것도 남지 않는다. */
    private void recordRemovedItems(Document doc, Long userId) {
        for (DocumentItem old : doc.getItems()) {
            Map<String, Object> detail = new LinkedHashMap<>();
            detail.put("원문품명", old.getRawName());
            if (old.getReadName() != null) {
                detail.put("읽은품명", old.getReadName());
            }
            detail.put("매핑방법", old.getMappingMethod() == null ? null : old.getMappingMethod().name());
            detail.put("표준코드ID", old.getPartId());
            detail.put("수량", old.getQuantity());
            detail.put("단가", old.getUnitPrice());
            detail.put("작업", REREAD);
            audit.entry(AuditAction.ITEM_DELETE, AuditTarget.ITEM, old.getId())
                    .label(old.itemNo()).document(doc.getId()).detail(detail).by(userId).save();
        }
    }
}
