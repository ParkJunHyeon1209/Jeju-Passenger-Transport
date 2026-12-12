package com.jeju.inventory.shift;

import com.jeju.inventory.auth.LoginUser;
import java.time.LocalDate;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

/** 근무조 마감 API: 정비원 마감(M-07), 관리팀 마감 미확인 정리(A-12). */
@RestController
@RequiredArgsConstructor
public class ShiftController {

    private final ShiftService shiftService;

    @GetMapping("/api/shift/mine")
    public List<ShiftService.ShiftStatusView> status(@AuthenticationPrincipal LoginUser me) {
        return shiftService.mechanicStatus(me);
    }

    public record CloseRequest(LocalDate shiftDate, ClosingResult result, String note) {
    }

    @PostMapping("/api/shift/mine")
    public ShiftService.ShiftStatusView close(@AuthenticationPrincipal LoginUser me, @RequestBody CloseRequest body) {
        return shiftService.close(me, body.shiftDate(), body.result(), body.note());
    }

    @GetMapping("/api/shift/unclosed")
    public List<ShiftService.UnclosedView> unclosed() {
        return shiftService.unclosed();
    }

    public record ResolveRequest(Long userId, LocalDate shiftDate, ClosingResult result, String note) {
    }

    @PostMapping("/api/shift/resolve")
    public ShiftService.UnclosedView resolve(@AuthenticationPrincipal LoginUser me, @RequestBody ResolveRequest body) {
        return shiftService.resolve(me, body.userId(), body.shiftDate(), body.result(), body.note());
    }
}
