package com.jeju.inventory.photo;

import com.jeju.inventory.common.TimeConfig;
import java.time.Clock;
import java.time.LocalDate;
import java.util.UUID;

/** 사진 저장 키: 2026/12/12/무작위.jpg. 저장소가 어디든 같은 모양을 쓴다. */
final class PhotoKeys {

    private PhotoKeys() {
    }

    static String next(String contentType, Clock clock) {
        String ext = switch (contentType == null ? "" : contentType) {
            case "image/png" -> ".png";
            case "image/webp" -> ".webp";
            default -> ".jpg";
        };
        LocalDate today = LocalDate.ofInstant(clock.instant(), TimeConfig.KST);
        return "%d/%02d/%02d/%s%s".formatted(today.getYear(), today.getMonthValue(), today.getDayOfMonth(),
                UUID.randomUUID(), ext);
    }
}
