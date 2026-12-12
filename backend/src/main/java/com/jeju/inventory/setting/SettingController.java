package com.jeju.inventory.setting;

import com.jeju.inventory.auth.LoginUser;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** A-15 설정 관리(관리팀만. AI 연결 설정은 서버 관리 담당만). */
@RestController
@RequestMapping("/api/settings")
@RequiredArgsConstructor
public class SettingController {

    private final SettingService settingService;

    public record UpdateRequest(String value) {
    }

    @GetMapping
    public List<SettingService.SettingView> list() {
        return settingService.list();
    }

    @PutMapping("/{key}")
    public SettingService.SettingView update(@PathVariable String key, @RequestBody UpdateRequest request,
                                             @AuthenticationPrincipal LoginUser me) {
        return settingService.update(key, request.value(), me);
    }
}
