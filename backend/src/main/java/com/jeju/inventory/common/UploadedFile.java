package com.jeju.inventory.common;

import java.io.IOException;
import org.springframework.web.multipart.MultipartFile;

/** 올린 파일의 이름과 내용. 빈 파일은 여기서 거절한다. */
public record UploadedFile(String name, byte[] bytes) {

    public static UploadedFile of(MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw ApiException.badRequest("FILE_REQUIRED", "파일을 골라 주세요.");
        }
        try {
            return new UploadedFile(file.getOriginalFilename() == null ? "파일" : file.getOriginalFilename(),
                    file.getBytes());
        } catch (IOException e) {
            throw ApiException.badRequest("FILE_READ", "파일을 읽지 못했습니다.");
        }
    }
}
