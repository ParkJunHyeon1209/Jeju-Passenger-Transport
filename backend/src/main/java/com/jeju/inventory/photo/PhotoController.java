package com.jeju.inventory.photo;

import com.jeju.inventory.auth.LoginUser;
import com.jeju.inventory.common.ApiException;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

/** 사진은 로그인한 관리팀과 등록한 본인만 열람한다(PRD 8장 보안). */
@RestController
@RequiredArgsConstructor
public class PhotoController {

    private final PhotoRepository photoRepository;
    private final PhotoStorage photoStorage;

    @GetMapping("/api/photos/{id}")
    public ResponseEntity<byte[]> get(@PathVariable Long id, @AuthenticationPrincipal LoginUser me) {
        Photo photo = photoRepository.findById(id).orElseThrow(() -> ApiException.notFound("사진"));
        if (!me.isManager() && !photo.getUploadedBy().equals(me.id())) {
            throw ApiException.forbidden("본인이 올린 사진만 볼 수 있습니다.");
        }
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(photo.getContentType()))
                .cacheControl(CacheControl.noStore())
                .body(photoStorage.load(photo.getStorageKey()));
    }
}
