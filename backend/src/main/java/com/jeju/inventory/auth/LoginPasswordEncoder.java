package com.jeju.inventory.auth;

import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.crypto.password.Pbkdf2PasswordEncoder;
import org.springframework.security.crypto.password.Pbkdf2PasswordEncoder.SecretKeyFactoryAlgorithm;

/**
 * 비밀번호를 저장하는 방식은 bcrypt 하나다. 서버 도우미가 만든 임시 비밀번호만 PBKDF2로 바꾼 값을 받아 비교한다.
 * 도우미는 윈도우 기본 기능만 써서 bcrypt를 만들 수 없고, 원문을 Azure에 남기지 않으려면 PC에서 바꿔 보내야 하기 때문이다.
 * 첫 로그인 때 비밀번호를 새로 정하므로 PBKDF2 값은 오래 남지 않는다.
 */
public final class LoginPasswordEncoder implements PasswordEncoder {

    /** 도우미(server-helper.ps1의 New-RecoveryHash)와 같아야 하는 값: 소금 16바이트, 31만 번, SHA-256, 결과 32바이트 */
    public static final String RECOVERY_PREFIX = "{pbkdf2}";
    private static final int SALT_BYTES = 16;
    private static final int ITERATIONS = 310_000;

    private final BCryptPasswordEncoder bcrypt = new BCryptPasswordEncoder(12);
    private final Pbkdf2PasswordEncoder recovery = new Pbkdf2PasswordEncoder("", SALT_BYTES, ITERATIONS,
            SecretKeyFactoryAlgorithm.PBKDF2WithHmacSHA256);

    public LoginPasswordEncoder() {
        recovery.setEncodeHashAsBase64(true);
    }

    @Override
    public String encode(CharSequence rawPassword) {
        return bcrypt.encode(rawPassword);
    }

    @Override
    public boolean matches(CharSequence rawPassword, String encodedPassword) {
        if (encodedPassword != null && encodedPassword.startsWith(RECOVERY_PREFIX)) {
            return recovery.matches(rawPassword, encodedPassword.substring(RECOVERY_PREFIX.length()));
        }
        return bcrypt.matches(rawPassword, encodedPassword);
    }
}
