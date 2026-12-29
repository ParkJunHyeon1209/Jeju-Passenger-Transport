package com.jeju.inventory.photo;

import com.jeju.inventory.common.AppProperties;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

/** 개발용 사진 저장소: app.photo.dir 아래에 날짜별 폴더로 저장한다. */
@Component
@ConditionalOnProperty(name = "app.photo.store", havingValue = "local", matchIfMissing = true)
public class LocalDiskPhotoStorage implements PhotoStorage {

    private final Path baseDir;
    private final Clock clock;

    public LocalDiskPhotoStorage(AppProperties properties, Clock clock) {
        this.clock = clock;
        this.baseDir = Path.of(properties.photo().dir()).toAbsolutePath().normalize();
    }

    @Override
    public String store(byte[] bytes, String contentType) {
        String key = PhotoKeys.next(contentType, clock);
        storeAs(key, bytes);
        return key;
    }

    @Override
    public String storeOriginal(byte[] bytes, String contentType) {
        String key = PhotoKeys.nextOriginal(contentType, clock);
        storeAs(key, bytes);
        return key;
    }

    /** 정해진 키로 저장한다(개발용 가상 입출고 기록). 같은 키가 있으면 덮어쓴다. */
    public void storeAs(String key, byte[] bytes) {
        Path target = resolve(key);
        try {
            Files.createDirectories(target.getParent());
            Files.write(target, bytes);
        } catch (IOException e) {
            throw new UncheckedIOException("사진을 저장하지 못했습니다: " + key, e);
        }
    }

    @Override
    public byte[] load(String storageKey) {
        try {
            return Files.readAllBytes(resolve(storageKey));
        } catch (IOException e) {
            throw new UncheckedIOException("사진을 읽지 못했습니다: " + storageKey, e);
        }
    }

    @Override
    public boolean isWritable() {
        try {
            Files.createDirectories(baseDir);
            return Files.isWritable(baseDir);
        } catch (IOException e) {
            return false;
        }
    }

    private Path resolve(String key) {
        Path path = baseDir.resolve(key).normalize();
        if (!path.startsWith(baseDir)) {
            throw new IllegalArgumentException("잘못된 저장 키: " + key);
        }
        return path;
    }
}
