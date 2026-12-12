package com.jeju.inventory.auth;

import com.jeju.inventory.common.ApiException;
import java.nio.charset.StandardCharsets;
import java.util.Locale;

/**
 * 비밀번호 규칙. 고시는 구성 규칙을 정하지 않고 우리가 정하게 한다(안내서 145쪽).
 * 정비원이 휴대폰으로 넣어야 해서 특수문자는 강제하지 않고, 쉽게 맞힐 수 있는 것만 막는다.
 */
final class PasswordPolicy {

    private static final int MIN_LENGTH = 8;
    /** bcrypt는 72바이트까지만 읽는다. 넘는 비밀번호를 받으면 뒷부분이 달라도 같은 비밀번호가 된다. */
    private static final int MAX_BYTES = 72;

    private PasswordPolicy() {
    }

    static void check(String password, String email) {
        if (password == null || password.length() < MIN_LENGTH) {
            throw weak("비밀번호는 " + MIN_LENGTH + "자 이상이어야 합니다.");
        }
        if (password.getBytes(StandardCharsets.UTF_8).length > MAX_BYTES) {
            throw weak("비밀번호가 너무 깁니다. 영문·숫자 기준 " + MAX_BYTES + "자까지 쓸 수 있습니다.");
        }
        if (password.chars().allMatch(Character::isDigit)) {
            throw weak("숫자만으로는 쓸 수 없습니다. 글자를 섞어 주세요.");
        }
        if (password.chars().distinct().count() < 4) {
            throw weak("같은 글자만 되풀이한 비밀번호는 쓸 수 없습니다.");
        }
        String id = email.substring(0, email.indexOf('@')).toLowerCase(Locale.ROOT);
        if (id.length() >= 4 && password.toLowerCase(Locale.ROOT).contains(id)) {
            throw weak("이메일 아이디가 들어간 비밀번호는 쓸 수 없습니다.");
        }
    }

    private static ApiException weak(String message) {
        return ApiException.badRequest("PASSWORD_WEAK", message);
    }
}
