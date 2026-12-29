package com.jeju.inventory.photo;

import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/**
 * 서류 사진 메타데이터. 파일 자체는 사진 저장소(PhotoStorage)에 둔다.
 * 화면과 판독은 줄인 사진(storageKey)을 쓰고, 찍은 그대로의 원본(originalKey)은 증빙으로 보관만 한다(R-11).
 */
@Entity
@Table(name = "photos")
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class Photo {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    private String storageKey;

    /** 원본 사진 저장 키. 2026-12-29 전에 등록한 사진은 줄인 사진만 있어 null이다 */
    private String originalKey;

    private String contentType;

    private long sizeBytes;

    private Long uploadedBy;

    private Instant uploadedAt;

    public Photo(String storageKey, String contentType, long sizeBytes, Long uploadedBy, Instant uploadedAt) {
        this(storageKey, null, contentType, sizeBytes, uploadedBy, uploadedAt);
    }

    public Photo(String storageKey, String originalKey, String contentType, long sizeBytes, Long uploadedBy,
                 Instant uploadedAt) {
        this.storageKey = storageKey;
        this.originalKey = originalKey;
        this.contentType = contentType;
        this.sizeBytes = sizeBytes;
        this.uploadedBy = uploadedBy;
        this.uploadedAt = uploadedAt;
    }
}
