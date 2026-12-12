package com.jeju.inventory.importing;

import com.jeju.inventory.audit.AuditAction;
import com.jeju.inventory.audit.AuditService;
import com.jeju.inventory.audit.AuditTarget;
import com.jeju.inventory.auth.LoginUser;
import com.jeju.inventory.common.ApiException;
import com.jeju.inventory.common.TableFiles;
import com.jeju.inventory.common.Texts;
import com.jeju.inventory.master.AliasService;
import com.jeju.inventory.master.PartKind;
import com.jeju.inventory.master.PartKindRepository;
import com.jeju.inventory.master.Synonym;
import com.jeju.inventory.master.SynonymRepository;
import com.jeju.inventory.reading.ReadMode;
import com.jeju.inventory.reading.ReadingEngine;
import com.jeju.inventory.reading.SimulationReadingEngine;
import com.jeju.inventory.resolve.MasterSnapshot;
import com.jeju.inventory.resolve.MasterSnapshotLoader;
import com.jeju.inventory.setting.SettingKey;
import com.jeju.inventory.setting.SettingService;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import org.springframework.data.domain.Sort;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 기존 기록 정리(A-09). 회사가 쓰던 엑셀 대장의 품명 표기를 모아 부품종류에 잇는다.
 * 올린 파일은 서버에 남기지 않고, 아직 어느 부품종류인지 모르는 표기만 후보로 남긴다.
 * 등록한 표기는 별칭이 되어 다음 판독부터 바로 연결된다.
 */
@Service
public class ImportService {

    private static final int SAMPLE_ROWS = 5;
    private static final int NAME_MAX = 200;
    /** AI 한 번 부를 때 시간이 걸리므로 요청 하나에서는 조금만 하고, 화면이 남은 수를 보고 이어서 부른다. */
    private static final int SUGGEST_PER_CALL = 5;

    private final JdbcClient jdbc;
    private final SynonymRepository synonymRepository;
    private final PartKindRepository partKindRepository;
    private final MasterSnapshotLoader snapshotLoader;
    private final AliasService aliasService;
    private final SettingService settings;
    private final AuditService audit;
    private final Map<ReadMode, ReadingEngine> engines;
    private final Clock clock;

    public ImportService(JdbcClient jdbc, SynonymRepository synonymRepository, PartKindRepository partKindRepository,
                         MasterSnapshotLoader snapshotLoader, AliasService aliasService, SettingService settings,
                         AuditService audit, List<ReadingEngine> engines, Clock clock) {
        this.jdbc = jdbc;
        this.synonymRepository = synonymRepository;
        this.partKindRepository = partKindRepository;
        this.snapshotLoader = snapshotLoader;
        this.aliasService = aliasService;
        this.settings = settings;
        this.audit = audit;
        this.engines = engines.stream().collect(Collectors.toMap(ReadingEngine::mode, e -> e));
        this.clock = clock;
    }

    public record FilePreview(String fileName, List<String> columns, List<List<String>> sample, int rowCount) {
    }

    /**
     * @param alreadyLinked 이미 별칭·부품종류 이름으로 연결되는 표기 수(후보로 만들지 않음)
     * @param alreadyListed 전에 올려서 이미 목록에 있는 표기 수
     */
    public record CreateResult(int rowCount, int distinctNames, int created, int alreadyLinked, int alreadyListed,
                               int skipped) {
    }

    public record CandidateItem(Long id, String rawText, String rawPartNo, int count) {
    }

    /** 같은 부품으로 보이는 표기 묶음. 줄임말을 풀고 기호를 뺀 글자가 같으면 한 묶음이다. */
    public record CandidateGroup(String groupKey, String suggestedKind, String status, int count, String partKindName,
                                 String excludeReason, List<CandidateItem> items) {
    }

    public record SuggestResult(int suggested, int remaining) {
    }

    /** 1단계: 파일의 열 이름과 앞 몇 줄만 보여 준다. 저장하지 않는다. */
    public FilePreview preview(String fileName, byte[] bytes) {
        TableFiles.Table table = read(fileName, bytes);
        return new FilePreview(fileName, table.columns(),
                table.rows().subList(0, Math.min(SAMPLE_ROWS, table.rows().size())), table.rows().size());
    }

    /** 2단계: 고른 품명·품번 열에서 후보를 만든다. */
    @Transactional
    public CreateResult create(LoginUser me, String fileName, byte[] bytes, String nameColumn, String partNoColumn) {
        TableFiles.Table table = read(fileName, bytes);
        int nameAt = column(table, nameColumn);
        Integer partNoAt = Texts.isBlank(partNoColumn) ? null : column(table, partNoColumn);

        Map<String, Found> byText = new LinkedHashMap<>();
        int skipped = 0;
        for (List<String> row : table.rows()) {
            String text = nameAt < row.size() ? Texts.trimToNull(row.get(nameAt)) : null;
            String normalized = text == null ? "" : Texts.normalize(text);
            if (normalized.isEmpty() || text.length() > NAME_MAX) {
                skipped++;
                continue;
            }
            Found found = byText.computeIfAbsent(normalized, k -> new Found(text));
            found.count++;
            if (found.partNo == null && partNoAt != null && partNoAt < row.size()) {
                found.partNo = Texts.trimToNull(row.get(partNoAt));
            }
        }
        Set<String> linked = linkedTexts();
        Set<String> listed = new HashSet<>(jdbc.sql("SELECT normalized_text FROM import_candidates")
                .query(String.class).list());
        List<Synonym> synonyms = synonyms();
        List<String> kindNames = partKindRepository.findAllByOrderByIdAsc().stream().map(PartKind::getName).toList();
        int created = 0;
        int alreadyLinked = 0;
        int alreadyListed = 0;
        for (var e : byText.entrySet()) {
            if (linked.contains(e.getKey())) {
                alreadyLinked++;
                continue;
            }
            if (listed.contains(e.getKey())) {
                alreadyListed++;
                continue;
            }
            Found f = e.getValue();
            List<String> suggestions = SimulationReadingEngine.recommendBy(f.text, kindNames, synonyms);
            jdbc.sql("""
                            INSERT INTO import_candidates (group_key, type, source_name, raw_text, normalized_text,
                                raw_part_no, count, suggested_kind, status, created_by, created_at)
                            VALUES (:groupKey, 'NAME', :source, :text, :normalized, :partNo, :count, :kind, 'PENDING',
                                :by, :at)""")
                    .param("groupKey", groupKey(f.text, synonyms)).param("source", cut(fileName, 200))
                    .param("text", f.text).param("normalized", e.getKey()).param("partNo", cut(f.partNo, 100))
                    .param("count", f.count).param("kind", suggestions.isEmpty() ? null : suggestions.get(0))
                    .param("by", me.id()).param("at", Timestamp.from(Instant.now(clock))).update();
            created++;
        }
        CreateResult result = new CreateResult(table.rows().size(), byText.size(), created, alreadyLinked,
                alreadyListed, skipped);
        Map<String, Object> detail = new LinkedHashMap<>();
        detail.put("종류", "기존 기록 정리");
        detail.put("줄수", result.rowCount());
        detail.put("표기수", result.distinctNames());
        detail.put("새_후보", created);
        detail.put("이미_연결됨", alreadyLinked);
        detail.put("이미_목록에_있음", alreadyListed);
        detail.put("건너뛴_줄", skipped);
        audit.entry(AuditAction.IMPORT, AuditTarget.FILE, null).label(cut(fileName, 200)).detail(detail).by(me.id())
                .save();
        return result;
    }

    /** 많이 나온 묶음부터. */
    @Transactional(readOnly = true)
    public List<CandidateGroup> groups(String status) {
        record Row(Long id, String groupKey, String suggestedKind, String rawText, String rawPartNo, int count,
                   String kindName, String excludeReason) {
        }
        List<Row> rows = jdbc.sql("""
                        SELECT c.id, c.group_key, c.suggested_kind, c.raw_text, c.raw_part_no, c.count,
                               k.name AS kind_name, c.exclude_reason
                        FROM import_candidates c LEFT JOIN part_kinds k ON k.id = c.part_kind_id
                        WHERE c.status = :status ORDER BY c.count DESC, c.id""")
                .param("status", status)
                .query((rs, i) -> new Row(rs.getLong("id"), rs.getString("group_key"), rs.getString("suggested_kind"),
                        rs.getString("raw_text"), rs.getString("raw_part_no"), rs.getInt("count"),
                        rs.getString("kind_name"), rs.getString("exclude_reason"))).list();
        return rows.stream().collect(Collectors.groupingBy(Row::groupKey, LinkedHashMap::new, Collectors.toList()))
                .values().stream()
                .map(g -> new CandidateGroup(g.get(0).groupKey(),
                        g.stream().map(Row::suggestedKind).filter(k -> k != null).findFirst().orElse(null), status,
                        g.stream().mapToInt(Row::count).sum(), g.get(0).kindName(), g.get(0).excludeReason(),
                        g.stream().map(r -> new CandidateItem(r.id(), r.rawText(), r.rawPartNo(), r.count())).toList()))
                .sorted(Comparator.comparingInt(CandidateGroup::count).reversed()).toList();
    }

    /**
     * AI에게 부품종류를 물어 제안을 채운다(제안이 없는 묶음만). AI를 부르는 동안 DB 연결을 잡고 있지 않도록
     * 트랜잭션을 걸지 않는다. 시뮬레이션 모드에서는 규칙으로만 답한다.
     */
    public SuggestResult suggest() {
        List<CandidateGroup> targets = groups("PENDING").stream().filter(g -> g.suggestedKind() == null).toList();
        List<String> kindNames = partKindRepository.findAllByOrderByIdAsc().stream().map(PartKind::getName).toList();
        ReadingEngine engine = engines.get(settings.readMode());
        int suggested = 0;
        List<CandidateGroup> now = targets.subList(0, Math.min(SUGGEST_PER_CALL, targets.size()));
        for (CandidateGroup g : now) {
            List<String> names;
            try {
                names = engine.recommend(g.items().get(0).rawText(), kindNames).kindNames();
            } catch (RuntimeException e) {
                throw new ApiException(org.springframework.http.HttpStatus.BAD_GATEWAY, "AI_FAILED",
                        "AI 서버가 답하지 않았습니다. 잠시 뒤 다시 하거나 부품종류를 직접 고르세요.");
            }
            String picked = names.stream().filter(kindNames::contains).findFirst().orElse(null);
            // 답이 없던 묶음은 빈 글자로 남겨 다음에 또 묻지 않는다
            jdbc.sql("UPDATE import_candidates SET suggested_kind = :kind WHERE group_key = :key AND status = 'PENDING'")
                    .param("kind", picked == null ? "" : picked).param("key", g.groupKey()).update();
            if (picked != null) {
                suggested++;
            }
        }
        return new SuggestResult(suggested, targets.size() - now.size());
    }

    /** 고른 표기들을 부품종류의 별칭으로 등록한다. */
    @Transactional
    public int register(LoginUser me, List<Long> ids, Long partKindId) {
        PartKind kind = partKindRepository.findById(partKindId).orElseThrow(() -> ApiException.notFound("부품종류"));
        List<Target> targets = lockPending(ids);
        for (Target t : targets) {
            aliasService.learn(t.rawText(), kind, null, null, me.id(), t.source(), "기존 기록 정리");
            finish(t.id(), "REGISTERED", kind.getId(), null, me.id());
        }
        Map<String, Object> detail = new LinkedHashMap<>();
        detail.put("표기", targets.stream().map(Target::rawText).toList());
        audit.entry(AuditAction.CANDIDATE_REGISTER, AuditTarget.CANDIDATE, null).label(kind.getName())
                .detail(detail).by(me.id()).save();
        return targets.size();
    }

    /** 부품이 아니거나 쓰지 않을 표기를 목록에서 뺀다. 지우지 않으므로 되돌릴 수 있다. */
    @Transactional
    public int exclude(LoginUser me, List<Long> ids, String reason) {
        String r = Texts.trimToNull(reason);
        List<Target> targets = lockPending(ids);
        targets.forEach(t -> finish(t.id(), "EXCLUDED", null, r, me.id()));
        audit.entry(AuditAction.CANDIDATE_EXCLUDE, AuditTarget.CANDIDATE, null).label(targets.get(0).rawText())
                .reason(r).detail(Map.of("표기", targets.stream().map(Target::rawText).toList())).by(me.id()).save();
        return targets.size();
    }

    /** 제외한 표기를 다시 목록으로. 등록한 표기는 별칭 화면에서 해제한다. */
    @Transactional
    public int restore(LoginUser me, List<Long> ids) {
        int count = jdbc.sql("""
                        UPDATE import_candidates SET status = 'PENDING', exclude_reason = NULL, processed_by = NULL,
                               processed_at = NULL
                        WHERE id IN (:ids) AND status = 'EXCLUDED'""").param("ids", requireIds(ids)).update();
        if (count > 0) {
            audit.entry(AuditAction.CANDIDATE_EXCLUDE, AuditTarget.CANDIDATE, null).label("제외 되돌리기")
                    .field("status", "EXCLUDED", "PENDING").detail(Map.of("개수", count)).by(me.id()).save();
        }
        return count;
    }

    // ───────────── 도우미 ─────────────

    private static final class Found {
        private final String text;
        private String partNo;
        private int count;

        private Found(String text) {
            this.text = text;
        }
    }

    private record Target(Long id, String rawText, String source) {
    }

    private List<Target> lockPending(List<Long> ids) {
        List<Target> targets = jdbc.sql("""
                        SELECT id, raw_text, source_name FROM import_candidates
                        WHERE id IN (:ids) AND status = 'PENDING' ORDER BY id FOR UPDATE""")
                .param("ids", requireIds(ids))
                .query((rs, i) -> new Target(rs.getLong("id"), rs.getString("raw_text"), rs.getString("source_name")))
                .list();
        if (targets.isEmpty()) {
            throw ApiException.conflict("ALREADY_PROCESSED", "이미 처리한 표기입니다. 목록을 새로 고쳐 주세요.");
        }
        return targets;
    }

    private static List<Long> requireIds(List<Long> ids) {
        if (ids == null || ids.isEmpty()) {
            throw ApiException.badRequest("IDS_REQUIRED", "표기를 하나 이상 고르세요.");
        }
        return ids;
    }

    private void finish(Long id, String status, Long kindId, String reason, Long userId) {
        jdbc.sql("""
                        UPDATE import_candidates SET status = :status, part_kind_id = :kind, exclude_reason = :reason,
                               processed_by = :by, processed_at = :at WHERE id = :id""")
                .param("status", status).param("kind", kindId).param("reason", reason).param("by", userId)
                .param("at", Timestamp.from(Instant.now(clock))).param("id", id).update();
    }

    private TableFiles.Table read(String fileName, byte[] bytes) {
        return TableFiles.read(fileName, bytes, settings.getInt(SettingKey.IMPORT_MAX_ROWS));
    }

    private static int column(TableFiles.Table table, String name) {
        int at = table.columns().indexOf(name);
        if (at < 0) {
            throw ApiException.badRequest("COLUMN_NOT_FOUND", "파일에 없는 열입니다: " + name);
        }
        return at;
    }

    /** 이미 부품종류로 연결되는 글자들: 쓰고 있는 일반 별칭, 부품종류 이름, 표준품명(판독 때와 같은 규칙). */
    private Set<String> linkedTexts() {
        MasterSnapshot snapshot = snapshotLoader.load();
        Set<String> texts = new HashSet<>();
        snapshot.allKinds().forEach(k -> texts.add(Texts.normalize(k.name())));
        texts.addAll(jdbc.sql("SELECT normalized_text FROM aliases WHERE active AND fixed_vendor_id IS NULL")
                .query(String.class).list());
        jdbc.sql("SELECT name FROM parts WHERE active").query(String.class).list()
                .forEach(n -> texts.add(Texts.normalize(n)));
        return texts;
    }

    private List<Synonym> synonyms() {
        return new ArrayList<>(synonymRepository.findAll(Sort.by("sortOrder")));
    }

    static String groupKey(String text, List<Synonym> synonyms) {
        String key = SimulationReadingEngine.applySynonyms(text, synonyms).replaceAll("[^\\p{L}\\p{N}]", "");
        return cut(key.isEmpty() ? Texts.normalize(text) : key, 200);
    }

    private static String cut(String text, int max) {
        return text == null || text.length() <= max ? text : text.substring(0, max);
    }
}
