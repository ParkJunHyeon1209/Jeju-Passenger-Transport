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

/** 원본 사진 메타데이터. 파일 자체는 사진 저장소(PhotoStorage)에 둔다. 원본 사진은 증빙이다. */
@Entity
@Table(name = "photos")
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class Photo {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    private String storageKey;

    private String contentType;

    private long sizeBytes;

    private Long uploadedBy;

    private Instant uploadedAt;

    public Photo(String storageKey, String contentType, long sizeBytes, Long uploadedBy, Instant uploadedAt) {
        this.storageKey = storageKey;
        this.contentType = contentType;
        this.sizeBytes = sizeBytes;
        this.uploadedBy = uploadedBy;
        this.uploadedAt = uploadedAt;
    }
}
