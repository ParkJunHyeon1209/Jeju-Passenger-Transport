package com.jeju.inventory.master;

import com.jeju.inventory.audit.AuditAction;
import com.jeju.inventory.audit.AuditService;
import com.jeju.inventory.audit.AuditTarget;
import com.jeju.inventory.common.Texts;
import java.time.Clock;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 별칭 학습. 관리팀이 "다음에도 이렇게"를 고르거나 AI 추천을 승인하면 원문 표기를 별칭으로 남긴다(PRD 7장 마 4).
 * 같은 (표기, 고정거래처)가 이미 있으면 새로 만들지 않고 가리키는 곳을 바꾼다(유일 제약).
 */
@Service
@RequiredArgsConstructor
public class AliasService {

    private final AliasRepository aliasRepository;
    private final AuditService audit;
    private final Clock clock;

    @Transactional
    /**
     * 검토 중 고른 결과를 별칭으로 배운다. 어느 문서에서 어떤 작업으로 배웠는지는 상세(detail)에 남긴다
     * (사유 칸 reason은 사람이 입력한 사유 전용).
     */
    public Optional<Alias> learn(String rawName, PartKind kind, Part fixedPart, Vendor fixedVendor, Long userId,
                                 String sourceDocNo, String work) {
        Map<String, Object> source = new LinkedHashMap<>();
        source.put("출처문서", sourceDocNo);
        source.put("작업", work);
        String normalized = Texts.normalize(rawName);
        if (normalized.isEmpty()) {
            return Optional.empty();
        }
        Long vendorId = fixedVendor == null ? null : fixedVendor.getId();
        Optional<Alias> found = aliasRepository.findByKey(normalized, vendorId);
        if (found.isPresent()) {
            Alias alias = found.get();
            boolean sameTarget = Objects.equals(alias.getPartKind().getId(), kind.getId())
                    && Objects.equals(idOf(alias.getFixedPart()), idOf(fixedPart));
            if (!sameTarget) {
                audit.entry(AuditAction.ALIAS_UPDATE, AuditTarget.ALIAS, alias.getId())
                        .label(alias.getAliasText())
                        .field("target", describe(alias.getPartKind(), alias.getFixedPart()), describe(kind, fixedPart))
                        .detail(source).by(userId).save();
                alias.changeTarget(kind, fixedPart);
            }
            if (!alias.isActive()) {
                alias.changeActive(true);
                audit.entry(AuditAction.ALIAS_ACTIVATE, AuditTarget.ALIAS, alias.getId())
                        .label(alias.getAliasText()).field("active", false, true)
                        .detail(source).by(userId).save();
            }
            return Optional.of(alias);
        }
        Alias alias = aliasRepository.save(new Alias(rawName, kind, fixedPart, fixedVendor, AliasSource.OPERATION,
                userId, Instant.now(clock)));
        Map<String, Object> detail = new LinkedHashMap<>();
        detail.put("부품종류", kind.getName());
        detail.put("고정코드", fixedPart == null ? null : fixedPart.getCode());
        detail.put("고정거래처", fixedVendor == null ? null : fixedVendor.getName());
        detail.putAll(source);
        audit.entry(AuditAction.ALIAS_CREATE, AuditTarget.ALIAS, alias.getId())
                .label(alias.getAliasText()).detail(detail).by(userId).save();
        return Optional.of(alias);
    }

    static String describe(PartKind kind, Part fixedPart) {
        return fixedPart == null ? kind.getName() : kind.getName() + " / " + fixedPart.getCode();
    }

    private static Long idOf(Part part) {
        return part == null ? null : part.getId();
    }
}
