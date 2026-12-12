package com.jeju.inventory.master;

import com.jeju.inventory.common.Texts;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import java.time.Instant;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/**
 * 별칭(표기 사전). 원문 품명 표기 → 부품종류. 고정코드가 있으면 그 코드로 바로 정하고,
 * 고정거래처가 있으면 그 거래처 서류에서만 쓴다. 해제는 지우지 않고 active=false(7장 바).
 */
@Entity
@Table(name = "aliases")
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class Alias {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    private String aliasText;

    private String normalizedText;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "part_kind_id")
    private PartKind partKind;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "fixed_part_id")
    private Part fixedPart;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "fixed_vendor_id")
    private Vendor fixedVendor;

    @Enumerated(EnumType.STRING)
    private AliasSource source;

    private boolean active;

    private Long createdBy;

    private Instant createdAt;

    public Alias(String aliasText, PartKind partKind, Part fixedPart, Vendor fixedVendor, AliasSource source,
                 Long createdBy, Instant createdAt) {
        this.aliasText = aliasText.trim();
        this.normalizedText = Texts.normalize(aliasText);
        this.partKind = partKind;
        this.fixedPart = fixedPart;
        this.fixedVendor = fixedVendor;
        this.source = source;
        this.active = true;
        this.createdBy = createdBy;
        this.createdAt = createdAt;
    }

    public void changeTarget(PartKind partKind, Part fixedPart) {
        this.partKind = partKind;
        this.fixedPart = fixedPart;
    }

    public void changeActive(boolean active) {
        this.active = active;
    }
}
