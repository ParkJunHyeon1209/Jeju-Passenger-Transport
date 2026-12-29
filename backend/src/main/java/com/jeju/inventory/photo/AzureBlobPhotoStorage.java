package com.jeju.inventory.photo;

import com.azure.core.util.BinaryData;
import com.azure.storage.blob.BlobContainerClient;
import com.azure.storage.blob.BlobServiceClientBuilder;
import com.azure.storage.blob.models.BlobHttpHeaders;
import com.azure.storage.blob.options.BlobParallelUploadOptions;
import com.jeju.inventory.common.AppProperties;
import com.jeju.inventory.common.Texts;
import java.time.Clock;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

/**
 * 운영용 사진 저장소: Azure Blob Storage(BE-3). app.photo.store=azure일 때만 켜진다.
 * 사진 주소를 밖에 공개하지 않는다. 화면은 늘 서버(/api/photos/{id})를 거쳐 받으므로 권한 확인을 빠져나갈 수 없다.
 * 저장소를 갈아 끼워도 DB의 저장 키는 같은 모양(날짜/무작위 이름)이라, 파일만 옮기면 예전 사진도 그대로 열린다.
 */
@Component
@ConditionalOnProperty(name = "app.photo.store", havingValue = "azure")
public class AzureBlobPhotoStorage implements PhotoStorage {

    private final BlobContainerClient container;
    private final Clock clock;

    public AzureBlobPhotoStorage(AppProperties properties, Clock clock) {
        AppProperties.Photo photo = properties.photo();
        if (Texts.isBlank(photo.azureConnectionString())) {
            throw new IllegalStateException("사진을 Azure에 저장하려면 APP_PHOTO_AZURE_CONNECTION_STRING이 필요합니다.");
        }
        this.container = new BlobServiceClientBuilder().connectionString(photo.azureConnectionString())
                .buildClient().getBlobContainerClient(photo.azureContainer());
        this.clock = clock;
    }

    @Override
    public String store(byte[] bytes, String contentType) {
        return upload(PhotoKeys.next(contentType, clock), bytes, contentType);
    }

    @Override
    public String storeOriginal(byte[] bytes, String contentType) {
        return upload(PhotoKeys.nextOriginal(contentType, clock), bytes, contentType);
    }

    private String upload(String key, byte[] bytes, String contentType) {
        // 공개 설정 없이 만들면 비공개다. 이미 있으면 그대로 쓴다
        container.createIfNotExists();
        container.getBlobClient(key).uploadWithResponse(new BlobParallelUploadOptions(BinaryData.fromBytes(bytes))
                .setHeaders(new BlobHttpHeaders().setContentType(contentType)), null, null);
        return key;
    }

    @Override
    public byte[] load(String storageKey) {
        return container.getBlobClient(storageKey).downloadContent().toBytes();
    }

    @Override
    public boolean isWritable() {
        try {
            container.createIfNotExists();
            return true;
        } catch (RuntimeException e) {
            return false;
        }
    }
}
