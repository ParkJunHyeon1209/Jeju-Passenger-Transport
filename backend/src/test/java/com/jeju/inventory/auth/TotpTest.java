package com.jeju.inventory.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.jeju.inventory.common.AppProperties;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import org.junit.jupiter.api.Test;

/** 인증 앱 번호 계산과 비밀값 암호화. 번호는 RFC 6238 부록 B의 시험 값(뒤 6자리)과 같아야 실제 앱과 맞는다. */
class TotpTest {

    private static final String SECRET = Totp.encodeBase32("12345678901234567890".getBytes(StandardCharsets.US_ASCII));

    @Test
    void RFC_6238_시험_값과_같다() {
        assertThat(Totp.codeAt(SECRET, Instant.ofEpochSecond(59))).isEqualTo("287082");
        assertThat(Totp.codeAt(SECRET, Instant.ofEpochSecond(1111111109))).isEqualTo("081804");
        assertThat(Totp.codeAt(SECRET, Instant.ofEpochSecond(2000000000))).isEqualTo("279037");
    }

    @Test
    void 앞뒤_30초까지만_받고_이미_쓴_번호는_받지_않는다() {
        Instant now = Instant.ofEpochSecond(1111111109);
        String code = Totp.codeAt(SECRET, now);
        assertThat(Totp.match(SECRET, code, now.plusSeconds(30), null)).isPresent();
        assertThat(Totp.match(SECRET, code, now.plusSeconds(90), null)).isEmpty();
        long used = Totp.match(SECRET, code, now, null).getAsLong();
        assertThat(Totp.match(SECRET, code, now, used)).isEmpty();
        assertThat(Totp.match(SECRET, "28708", now, null)).isEmpty();
        assertThat(Totp.match(SECRET, null, now, null)).isEmpty();
    }

    @Test
    void 비밀값은_암호화해서_저장하고_운영에서_열쇠가_없으면_켜지지_않는다() {
        OtpSecretCipher cipher = cipher(false, "0123456789-0123456789-0123456789");
        String stored = cipher.encrypt(SECRET);
        assertThat(stored).doesNotContain(SECRET);
        assertThat(cipher.decrypt(stored)).isEqualTo(SECRET);
        assertThat(cipher.encrypt(SECRET)).isNotEqualTo(stored);

        assertThatThrownBy(() -> cipher(false, "")).hasMessageContaining("APP_AUTH_SECRET_KEY");
        assertThatThrownBy(() -> cipher(false, "짧은열쇠")).hasMessageContaining("APP_AUTH_SECRET_KEY");
        assertThat(cipher(true, "").decrypt(cipher(true, null).encrypt(SECRET))).isEqualTo(SECRET);
    }

    private static OtpSecretCipher cipher(boolean devLogin, String key) {
        return new OtpSecretCipher(new AppProperties(new AppProperties.Auth(devLogin, null, key), null, null, null, null, null, null));
    }
}
