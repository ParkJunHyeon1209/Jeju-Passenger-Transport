package com.jeju.inventory.auth;

import com.jeju.inventory.user.Role;
import com.jeju.inventory.user.ShiftType;
import com.jeju.inventory.user.User;
import java.io.Serializable;

/**
 * 세션에 담기는 로그인 사용자. 권한 확인은 모든 API에서 서버가 이 값으로 한다(PRD 2장 나).
 * sessionVersion이 DB 값과 달라지면 이 로그인은 끝난 것이다(SessionGuardFilter).
 */
public record LoginUser(Long id, String name, String email, Role role, ShiftType shiftType,
                        int sessionVersion)
        implements Serializable {

    public static LoginUser from(User user) {
        return new LoginUser(user.getId(), user.getName(), user.getEmail(), user.getRole(),
                user.getShiftType(), user.getSessionVersion());
    }

    /** 관리팀이 하는 일을 할 수 있는지(관리팀·서버 관리자). */
    public boolean isManager() {
        return role.isManager();
    }

    public boolean isServerAdmin() {
        return role == Role.SERVER_ADMIN;
    }
}
