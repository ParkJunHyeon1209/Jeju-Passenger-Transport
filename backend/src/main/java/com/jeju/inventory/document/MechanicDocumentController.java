package com.jeju.inventory.document;

import com.jeju.inventory.auth.LoginUser;
import com.jeju.inventory.document.DocumentViews.MechanicDocumentView;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.http.MediaType;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

/** 정비원 모바일 화면 API(M-01~M-06, M-08). 본인이 등록한 문서만 다룬다. */
@RestController
@RequestMapping("/api/documents/mine")
@RequiredArgsConstructor
public class MechanicDocumentController {

    private final DocumentRegistrationService registrationService;
    private final DocumentQueryService queryService;

    /** 사진 등록: multipart(direction=IN|OUT, photo=줄인 사진, original=원본). 판독은 따로 돌고 응답은 바로 온다. */
    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public MechanicDocumentView register(@AuthenticationPrincipal LoginUser me,
                                         @RequestParam Direction direction,
                                         @RequestPart("photo") MultipartFile photo,
                                         @RequestPart(value = "original", required = false) MultipartFile original) {
        return registrationService.register(me, direction, photo, original);
    }

    /** 최근 등록 15건(M-02). 판독 상태를 보려고 화면이 몇 초마다 다시 부른다. */
    @GetMapping
    public List<MechanicDocumentView> recent(@AuthenticationPrincipal LoginUser me) {
        return queryService.mechanicRecent(me.id());
    }

    /** 처리하지 않은 반려 문서(M-08). */
    @GetMapping("/rejected")
    public List<MechanicDocumentView> rejected(@AuthenticationPrincipal LoginUser me) {
        return queryService.mechanicRejected(me.id());
    }

    /** 반려 문서 다시 촬영: multipart(photo=줄인 사진, original=원본). 구분은 반려 문서와 같다. 응답은 새 문서. */
    @PostMapping(value = "/{id}/reshoot", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public MechanicDocumentView reshoot(@AuthenticationPrincipal LoginUser me, @PathVariable Long id,
                                        @RequestPart("photo") MultipartFile photo,
                                        @RequestPart(value = "original", required = false) MultipartFile original) {
        return registrationService.reshoot(me, id, photo, original);
    }

    /** 반려 문서 등록 취소. */
    @PostMapping("/{id}/withdraw")
    public MechanicDocumentView withdraw(@AuthenticationPrincipal LoginUser me, @PathVariable Long id) {
        return registrationService.withdraw(me, id);
    }

    @GetMapping("/{id}")
    public MechanicDocumentView detail(@AuthenticationPrincipal LoginUser me, @PathVariable Long id) {
        return queryService.mechanicDetail(id, me.id());
    }

    @PostMapping("/{id}/confirm")
    public MechanicDocumentView confirm(@AuthenticationPrincipal LoginUser me, @PathVariable Long id) {
        return registrationService.confirm(me, id);
    }

    public record CancelRequest(String reason) {
    }

    @PostMapping("/{id}/cancel")
    public MechanicDocumentView cancel(@AuthenticationPrincipal LoginUser me, @PathVariable Long id,
                                       @RequestBody(required = false) CancelRequest body) {
        return registrationService.cancel(me, id, body == null ? null : body.reason());
    }

    /** 재판독: 같은 사진을 다시 읽는다. 판독은 따로 돌고 응답은 바로 온다. */
    @PostMapping("/{id}/reread")
    public MechanicDocumentView reread(@AuthenticationPrincipal LoginUser me, @PathVariable Long id) {
        return registrationService.reread(me, id);
    }

    public record DirectionRequest(Direction direction) {
    }

    @PostMapping("/{id}/direction")
    public MechanicDocumentView changeDirection(@AuthenticationPrincipal LoginUser me, @PathVariable Long id,
                                                @RequestBody DirectionRequest body) {
        return registrationService.changeDirection(me, id, body.direction());
    }
}
