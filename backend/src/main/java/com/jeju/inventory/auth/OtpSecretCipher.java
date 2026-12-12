package com.jeju.inventory.auth;

import com.jeju.inventory.common.AppProperties;
import com.jeju.inventory.common.Texts;
import org.springframework.security.crypto.encrypt.Encryptors;
import org.springframework.security.crypto.keygen.KeyGenerators;
import org.springframework.stereotype.Component;

/**
 * 인증 앱 비밀값을 암호화해 저장한다(AES-GCM). DB 백업만 새어 나가서는 6자리 번호를 만들 수 없게 하려고,
 * 열쇠는 DB가 아니라 환경변수 APP_AUTH_SECRET_KEY 에 둔다.
 */
@Component
class OtpSecretCipher {

    private static final int MIN_KEY_LENGTH = 32;
    private static final String DEV_KEY = "local-development-only-not-a-secret";

    private final String key;

    OtpSecretCipher(AppProperties properties) {
        String configured = properties.auth().secretKey();
        if (!Texts.isBlank(configured) && configured.trim().length() >= MIN_KEY_LENGTH) {
            this.key = configured.trim();
        } else if (properties.auth().devLoginEnabled() && Texts.isBlank(configured)) {
            this.key = DEV_KEY;
        } else {
            // 열쇠 없이 켜지면 관리팀이 등록 도중에 막힌다. 배포한 사람이 바로 알 수 있게 시작할 때 멈춘다
            throw new IllegalStateException("환경변수 APP_AUTH_SECRET_KEY 를 " + MIN_KEY_LENGTH
                    + "자 이상의 무작위 글자로 넣어 주세요. 인증 앱 비밀값을 암호화하는 열쇠입니다.");
        }
    }

    String encrypt(String plain) {
        String salt = KeyGenerators.string().generateKey();
        return salt + ":" + Encryptors.delux(key, salt).encrypt(plain);
    }

    String decrypt(String stored) {
        int at = stored.indexOf(':');
        return Encryptors.delux(key, stored.substring(0, at)).decrypt(stored.substring(at + 1));
    }
}
