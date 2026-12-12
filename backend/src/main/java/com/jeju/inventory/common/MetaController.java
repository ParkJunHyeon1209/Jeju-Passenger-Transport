package com.jeju.inventory.common;

import com.jeju.inventory.audit.AuditAction;
import com.jeju.inventory.audit.AuditTarget;
import com.jeju.inventory.auth.LoginEvent;
import com.jeju.inventory.document.CheckCode;
import com.jeju.inventory.document.Direction;
import com.jeju.inventory.document.DocumentStatus;
import com.jeju.inventory.document.ReadStatus;
import com.jeju.inventory.document.RejectResolution;
import com.jeju.inventory.master.AliasSource;
import com.jeju.inventory.master.PartScope;
import com.jeju.inventory.master.Powertrain;
import com.jeju.inventory.reading.ReadMode;
import com.jeju.inventory.resolve.MappingMethod;
import com.jeju.inventory.shift.ClosingResult;
import com.jeju.inventory.stock.StockStatus;
import com.jeju.inventory.user.Role;
import com.jeju.inventory.user.ShiftType;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * 코드값과 기본 표시 이름 목록. 화면은 API가 주는 영문 코드(REVIEW_PENDING 등)를 이 목록으로 바꿔 보여 준다.
 * 화면 문구를 바꾸고 싶으면 프론트에서 덮어쓴다(백엔드는 값만 책임).
 */
@RestController
public class MetaController {

    public record Code(String code, String label) {
    }

    @GetMapping("/api/meta/codes")
    public Map<String, List<Code>> codes() {
        Map<String, List<Code>> result = new LinkedHashMap<>();
        put(result, "Direction", Direction.values());
        put(result, "DocumentStatus", DocumentStatus.values());
        put(result, "ReadStatus", ReadStatus.values());
        put(result, "MappingMethod", MappingMethod.values());
        put(result, "CheckCode", CheckCode.values());
        put(result, "PartScope", PartScope.values());
        put(result, "Powertrain", Powertrain.values());
        put(result, "AliasSource", AliasSource.values());
        put(result, "ClosingResult", ClosingResult.values());
        put(result, "StockStatus", StockStatus.values());
        put(result, "Role", Role.values());
        put(result, "ShiftType", ShiftType.values());
        put(result, "ReadMode", ReadMode.values());
        put(result, "AuditAction", AuditAction.values());
        put(result, "AuditTarget", AuditTarget.values());
        put(result, "RejectResolution", RejectResolution.values());
        put(result, "LoginEvent", LoginEvent.values());
        return result;
    }

    private static void put(Map<String, List<Code>> map, String name, LabeledCode[] values) {
        map.put(name, Arrays.stream(values).map(v -> new Code(v.name(), v.label())).toList());
    }
}
