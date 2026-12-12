package com.jeju.inventory.photo;

/**
 * 사진 저장소. 개발은 서버 디스크(LocalDiskPhotoStorage), 운영은 Azure(AzureBlobPhotoStorage)를 쓴다.
 * 설정 app.photo.store(local·azure)로 고른다(PRD 9장 나 사진 저장소, R-11).
 */
public interface PhotoStorage {

    /** 저장하고 저장 키를 돌려준다. */
    String store(byte[] bytes, String contentType);

    byte[] load(String storageKey);

    /** 상태 점검용: 저장소에 쓸 수 있는지. */
    boolean isWritable();
}
