package com.jeju.inventory.document;

import com.jeju.inventory.master.Vehicle;
import com.jeju.inventory.master.Vendor;
import com.jeju.inventory.photo.Photo;
import com.jeju.inventory.user.User;
import jakarta.persistence.CascadeType;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.OneToMany;
import jakarta.persistence.OrderBy;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/**
 * 문서(입고 거래명세서·영수증, 출고 정비일지). 모든 입출고는 documents에 모이고 document_items가 표준코드를 가리킨다.
 * 상태 변경은 이 클래스의 메서드로만 하고, 규칙 검사(누가·언제 할 수 있는지)는 서비스가 한다.
 */
@Entity
@Table(name = "documents")
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class Document {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    private String docNo;

    @Enumerated(EnumType.STRING)
    private Direction direction;

    private String docType;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "vendor_id")
    private Vendor vendor;

    private String rawVendor;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "vehicle_id")
    private Vehicle vehicle;

    private String rawPlate;

    /** 서류에 적힌 일자 글자 그대로(V5). 날짜로 바꾼 값이 docDate */
    private String rawDocDate;

    private LocalDate docDate;

    private LocalDate shiftDate;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "photo_id")
    private Photo photo;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "registered_by")
    private User registeredBy;

    private Instant registeredAt;

    @Enumerated(EnumType.STRING)
    private DocumentStatus status;

    @Enumerated(EnumType.STRING)
    private ReadStatus readStatus;

    private String readError;

    /** 다시 찍기 사유(V4). 사진 상태 때문에 판독이 다시 찍으라고 한 문장. 있으면 확인·자동 넘김을 막는다 */
    private String retakeReason;

    private Instant mechanicDeadlineAt;

    private Instant mechanicConfirmedAt;

    private boolean autoForwarded;

    private Long approvedBy;

    private Instant approvedAt;

    private String cancelReason;

    private Long rejectedBy;

    private Instant rejectedAt;

    private String rejectReason;

    @Enumerated(EnumType.STRING)
    private RejectResolution rejectResolution;

    private Instant rejectResolvedAt;

    /** 다시 찍은 문서가 가리키는 반려 문서. */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "reshoot_of")
    private Document reshootOf;

    private Instant updatedAt;

    @Version
    private long version;

    @OneToMany(mappedBy = "document", cascade = CascadeType.ALL, orphanRemoval = true)
    @OrderBy("lineNo ASC")
    private List<DocumentItem> items = new ArrayList<>();

    public Document(String docNo, Direction direction, Photo photo, User registeredBy, Instant registeredAt,
                    LocalDate shiftDate, Document reshootOf) {
        this.docNo = docNo;
        this.direction = direction;
        this.photo = photo;
        this.registeredBy = registeredBy;
        this.registeredAt = registeredAt;
        this.shiftDate = shiftDate;
        this.reshootOf = reshootOf;
        this.status = DocumentStatus.MECHANIC_PENDING;
        this.readStatus = ReadStatus.WAITING;
        this.updatedAt = registeredAt;
    }

    /** 문서나 그 품목이 바뀌었음을 표시한다. version이 올라가 화면이 가진 옛 version으로는 저장할 수 없게 된다. */
    public void touch(Instant now) {
        this.updatedAt = now;
    }

    public void markReadWaiting(Instant now) {
        this.readStatus = ReadStatus.WAITING;
        this.readError = null;
        this.retakeReason = null;
        touch(now);
    }

    public void markReading(Instant now) {
        this.readStatus = ReadStatus.READING;
        touch(now);
    }

    public void applyReadHeader(String docType, String rawVendor, Vendor vendor, String rawPlate, Vehicle vehicle,
                                String rawDocDate, LocalDate docDate) {
        this.docType = docType;
        this.rawVendor = rawVendor;
        this.vendor = vendor;
        this.rawPlate = rawPlate;
        this.vehicle = vehicle;
        this.rawDocDate = rawDocDate;
        this.docDate = docDate;
    }

    public void markReadDone(Instant now) {
        this.readStatus = ReadStatus.DONE;
        this.readError = null;
        this.retakeReason = null;
        touch(now);
    }

    public void markReadFailed(String error, Instant now) {
        this.readStatus = ReadStatus.FAILED;
        this.readError = error;
        this.retakeReason = null;
        touch(now);
    }

    /**
     * 사진 상태 때문에 읽지 않고 다시 찍게 한다. 판독 실패(시스템 오류)와 달리 재판독해도 같은 사진이라 소용이 없으므로
     * 정비원이 다시 찍거나 등록을 취소해야 한다. 정비원 확인 기한도 정하지 않는다(관리팀으로 자동으로 넘어가지 않게).
     */
    public void markRetake(String reason, Instant now) {
        this.readStatus = ReadStatus.FAILED;
        this.readError = null;
        this.retakeReason = reason;
        touch(now);
    }

    /** 판독이 다시 찍으라고 했는데 정비원이 아직 다시 찍지도 등록을 취소하지도 않은 문서. */
    public boolean isRetakeOpen() {
        return status == DocumentStatus.MECHANIC_PENDING && retakeReason != null;
    }

    public void replaceItems(List<DocumentItem> newItems) {
        this.items.clear();
        for (DocumentItem item : newItems) {
            item.attachTo(this);
            this.items.add(item);
        }
    }

    public void confirmByMechanic(Instant now) {
        this.status = DocumentStatus.REVIEW_PENDING;
        this.mechanicConfirmedAt = now;
        touch(now);
    }

    public void cancelByMechanic(Instant now) {
        this.status = DocumentStatus.MECHANIC_CANCELLED;
        touch(now);
    }

    /** 판독이 끝난 순간부터 정비원 확인 기한을 잰다(R-37). 이미 관리팀으로 넘어간 문서의 재판독에는 기한이 없다. null이면 기한을 비운다. */
    public void startMechanicDeadline(Instant deadline) {
        if (status == DocumentStatus.MECHANIC_PENDING) {
            this.mechanicDeadlineAt = deadline;
        }
    }

    /** 정비원이 기한 안에 확인하지 않아 자동으로 넘어감(정비원 미확인 표시). */
    public void autoForward(Instant now) {
        this.status = DocumentStatus.REVIEW_PENDING;
        this.autoForwarded = true;
        touch(now);
    }

    public void approve(Long userId, Instant now) {
        this.status = DocumentStatus.CONFIRMED;
        this.approvedBy = userId;
        this.approvedAt = now;
        this.cancelReason = null;
        touch(now);
    }

    /** 승인 취소: 상태 검토 대기, 승인자·승인일시 비움, 취소사유 기록(7장 마 3). */
    public void unapprove(String reason, Instant now) {
        this.status = DocumentStatus.REVIEW_PENDING;
        this.approvedBy = null;
        this.approvedAt = null;
        this.cancelReason = reason;
        touch(now);
    }

    /** 반려(A-05): 재고에 반영하지 않고 정비원에게 돌려보낸다. */
    public void reject(Long userId, String reason, Instant now) {
        this.status = DocumentStatus.REJECTED;
        this.rejectedBy = userId;
        this.rejectedAt = now;
        this.rejectReason = reason;
        touch(now);
    }

    public void resolveReject(RejectResolution resolution, Instant now) {
        this.rejectResolution = resolution;
        this.rejectResolvedAt = now;
        touch(now);
    }

    /** 반려됐는데 정비원이 아직 다시 찍지도 등록을 취소하지도 않은 문서. */
    public boolean isRejectOpen() {
        return status == DocumentStatus.REJECTED && rejectResolution == null;
    }

    public void addItem(DocumentItem item) {
        item.attachTo(this);
        this.items.add(item);
    }

    public void removeItem(DocumentItem item) {
        this.items.remove(item);
    }

    public void changeVehicle(Vehicle vehicle, Instant now) {
        this.vehicle = vehicle;
        touch(now);
    }

    public void changeVendor(Vendor vendor, Instant now) {
        this.vendor = vendor;
        touch(now);
    }

    public void changeDocDate(LocalDate docDate, Instant now) {
        this.docDate = docDate;
        touch(now);
    }

    public void changeDirection(Direction direction, LocalDate shiftDate, Instant now) {
        this.direction = direction;
        this.shiftDate = shiftDate;
        touch(now);
    }

    public boolean isEditableByAdmin() {
        return status == DocumentStatus.REVIEW_PENDING;
    }
}
