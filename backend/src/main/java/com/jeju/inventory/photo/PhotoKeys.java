package com.jeju.inventory.photo;

import com.jeju.inventory.common.TimeConfig;
import java.time.Clock;
import java.time.LocalDate;
import java.util.UUID;

/** 사진 저장 키: 2026/12/12/무작위.jpg. 저장소가 어디든 같은 모양을 쓴다. */
final class PhotoKeys {

    private static final String ORIGINAL_FOLDER = "original/";

    private PhotoKeys() {
    }

    /** 원본 사진 저장 키: original/2026/12/12/무작위.jpg */
    static String nextOriginal(String contentType, Clock clock) {
        return ORIGINAL_FOLDER + next(contentType, clock);
    }

    static String next(String contentType, Clock clock) {
        String ext = switch (contentType == null ? "" : contentType) {
            case "image/png" -> ".png";
            case "image/webp" -> ".webp";
            // 원본만 이 형식으로 온다(아이폰). 판독용 사진은 화면이 JPEG로 바꿔 보낸다
            case "image/heic" -> ".heic";
            case "image/heif" -> ".heif";
            case "application/octet-stream" -> ".bin";
            default -> ".jpg";
        };
        LocalDate today = LocalDate.ofInstant(clock.instant(), TimeConfig.KST);
        return "%d/%02d/%02d/%s%s".formatted(today.getYear(), today.getMonthValue(), today.getDayOfMonth(),
                UUID.randomUUID(), ext);
    }
}
