package com.jeju.inventory.importing;

import com.jeju.inventory.auth.LoginUser;
import com.jeju.inventory.common.ApiException;
import com.jeju.inventory.common.UploadedFile;
import jakarta.validation.constraints.NotNull;
import java.util.List;
import java.util.Map;
import java.util.Set;
import lombok.RequiredArgsConstructor;
import org.springframework.http.MediaType;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

/**
 * 기존 기록 정리 API(A-09). 화면은 같은 파일을 두 번 보낸다: preview로 열 이름을 보고, 고른 열로 candidates를 만든다.
 * 서버가 파일을 보관하지 않으려고 이렇게 했다(대장에 정리와 상관없는 내용이 들어 있을 수 있음).
 */
@RestController
@RequestMapping("/api/import")
@RequiredArgsConstructor
public class ImportController {

    private static final Set<String> STATUSES = Set.of("PENDING", "REGISTERED", "EXCLUDED");

    private final ImportService service;

    @PostMapping(value = "/preview", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ImportService.FilePreview preview(@RequestPart("file") MultipartFile file) {
        UploadedFile f = UploadedFile.of(file);
        return service.preview(f.name(), f.bytes());
    }

    @PostMapping(value = "/candidates", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ImportService.CreateResult create(@AuthenticationPrincipal LoginUser me,
                                             @RequestPart("file") MultipartFile file,
                                             @RequestParam String nameColumn,
                                             @RequestParam(required = false) String partNoColumn) {
        UploadedFile f = UploadedFile.of(file);
        return service.create(me, f.name(), f.bytes(), nameColumn, partNoColumn);
    }

    @GetMapping("/candidates")
    public List<ImportService.CandidateGroup> groups(@RequestParam(defaultValue = "PENDING") String status) {
        if (!STATUSES.contains(status)) {
            throw ApiException.badRequest("INVALID_INPUT", "상태 값이 올바르지 않습니다.");
        }
        return service.groups(status);
    }

    @PostMapping("/candidates/suggest")
    public ImportService.SuggestResult suggest() {
        return service.suggest();
    }

    public record RegisterRequest(List<Long> ids, @NotNull Long partKindId) {
    }

    @PostMapping("/candidates/register")
    public Map<String, Integer> register(@AuthenticationPrincipal LoginUser me,
                                         @jakarta.validation.Valid @RequestBody RegisterRequest body) {
        return Map.of("count", service.register(me, body.ids(), body.partKindId()));
    }

    public record ExcludeRequest(List<Long> ids, String reason) {
    }

    @PostMapping("/candidates/exclude")
    public Map<String, Integer> exclude(@AuthenticationPrincipal LoginUser me, @RequestBody ExcludeRequest body) {
        return Map.of("count", service.exclude(me, body.ids(), body.reason()));
    }

    @PostMapping("/candidates/restore")
    public Map<String, Integer> restore(@AuthenticationPrincipal LoginUser me, @RequestBody ExcludeRequest body) {
        return Map.of("count", service.restore(me, body.ids()));
    }
}
