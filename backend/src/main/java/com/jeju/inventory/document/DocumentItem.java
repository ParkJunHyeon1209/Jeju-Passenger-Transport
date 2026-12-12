package com.jeju.inventory.document;

import com.jeju.inventory.resolve.MappingMethod;
import com.jeju.inventory.resolve.ResolveResult;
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
import java.math.BigDecimal;
import java.util.List;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

/** 문서품목(한 줄). 원문품명·원문품번은 증빙이므로 고치지 않는다. */
@Entity
@Table(name = "document_items")
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class DocumentItem {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "document_id")
    private Document document;

    private int lineNo;

    private String rawName;

    private String rawPartNo;

    private Long partKindId;

    private Long partId;

    @Enumerated(EnumType.STRING)
    private MappingMethod mappingMethod;

    /** AI 추천 부품종류 이름(최대 3개). 추천은 코드가 아니라 부품종류다(7장 마 3). */
    @JdbcTypeCode(SqlTypes.JSON)
    private List<String> recommendations;

    private BigDecimal quantity;

    private BigDecimal unitPrice;

    private boolean notPart;

    public DocumentItem(int lineNo, String rawName, String rawPartNo, BigDecimal quantity, BigDecimal unitPrice) {
        this.lineNo = lineNo;
        this.rawName = rawName;
        this.rawPartNo = rawPartNo;
        this.quantity = quantity;
        this.unitPrice = unitPrice;
        this.mappingMethod = MappingMethod.UNREGISTERED;
    }

    /** 판독 실패 사유를 담은 줄(매핑방법 판독 실패). 재판독 전까지 승인을 막는다. */
    public static DocumentItem readFailed(String reason) {
        DocumentItem item = new DocumentItem(1, "(판독 실패) " + reason, null, null, null);
        item.mappingMethod = MappingMethod.READ_FAILED;
        return item;
    }

    void attachTo(Document document) {
        this.document = document;
    }

    public void applyResolution(ResolveResult result) {
        this.mappingMethod = result.method();
        this.partKindId = result.kindId();
        this.partId = result.partId();
    }

    public void applyRecommendations(List<String> kindNames) {
        this.recommendations = kindNames;
        this.mappingMethod = kindNames.isEmpty() ? MappingMethod.NO_RECOMMENDATION : MappingMethod.AI_RECOMMENDED;
    }

    public void changeQuantity(BigDecimal quantity) {
        this.quantity = quantity;
    }

    public void changeUnitPrice(BigDecimal unitPrice) {
        this.unitPrice = unitPrice;
    }

    public void changeNotPart(boolean notPart) {
        this.notPart = notPart;
    }

    /** 화면 표시용 품목 번호: 문서번호-줄번호 2자리(D261124-003-02). */
    public String itemNo() {
        return document.getDocNo() + "-%02d".formatted(lineNo);
    }
}
