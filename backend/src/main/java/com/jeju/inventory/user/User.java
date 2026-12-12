package com.jeju.inventory.user;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.Locale;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

@Entity
@Table(name = "users")
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class User {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    private String name;

    private String email;

    @Enumerated(EnumType.STRING)
    private Role role;

    @Column(name = "is_server_admin")
    private boolean serverAdmin;

    @Enumerated(EnumType.STRING)
    private ShiftType shiftType;

    private boolean active;

    private Instant createdAt;

    private String passwordHash;

    private boolean passwordTemporary;

    private Instant tempPasswordExpiresAt;

    private Instant passwordChangedAt;

    private int loginFailCount;

    private Instant lockedAt;

    private String otpSecret;

    private Instant otpConfirmedAt;

    private Long otpLastStep;

    private int sessionVersion;

    public User(String name, String email, Role role, boolean serverAdmin, ShiftType shiftType) {
        this.name = name;
        this.email = normalizeEmail(email);
        this.role = role;
        this.serverAdmin = serverAdmin;
        this.shiftType = shiftType;
        this.active = true;
        this.createdAt = Instant.now();
    }

    public static String normalizeEmail(String email) {
        return email == null ? null : email.trim().toLowerCase(Locale.ROOT);
    }

    public void changeName(String name) {
        this.name = name;
    }

    public void changeEmail(String email) {
        this.email = normalizeEmail(email);
    }

    public void changeRole(Role role) {
        if (this.role != role) {
            endSessions();
        }
        this.role = role;
    }

    public void changeServerAdmin(boolean serverAdmin) {
        if (this.serverAdmin != serverAdmin) {
            endSessions();
        }
        this.serverAdmin = serverAdmin;
    }

    public void changeShiftType(ShiftType shiftType) {
        this.shiftType = shiftType;
    }

    public void changeActive(boolean active) {
        if (this.active != active) {
            endSessions();
        }
        this.active = active;
    }

    /** 이미 들어와 있는 로그인을 모두 끝낸다(다른 기기 포함). 다음 요청에서 SessionGuardFilter가 막는다. */
    private void endSessions() {
        this.sessionVersion++;
    }

    public boolean isMechanic() {
        return role == Role.MECHANIC;
    }

    public void giveTemporaryPassword(String passwordHash, Instant expiresAt) {
        endSessions();
        this.passwordHash = passwordHash;
        this.passwordTemporary = true;
        this.tempPasswordExpiresAt = expiresAt;
    }

    public void changePassword(String passwordHash, Instant at) {
        endSessions();
        this.passwordHash = passwordHash;
        this.passwordTemporary = false;
        this.tempPasswordExpiresAt = null;
        this.passwordChangedAt = at;
    }

    public int addLoginFailure() {
        return ++loginFailCount;
    }

    public void lock(Instant at) {
        this.lockedAt = at;
    }

    public void clearLoginFailures() {
        this.loginFailCount = 0;
        this.lockedAt = null;
    }

    public boolean isLocked() {
        return lockedAt != null;
    }

    /** 암호화한 비밀값만 넣어 둔다. 번호를 한 번 맞혀야(confirmOtp) 등록된 것으로 본다. */
    public void prepareOtp(String encryptedSecret) {
        this.otpSecret = encryptedSecret;
        this.otpConfirmedAt = null;
        this.otpLastStep = null;
    }

    public void confirmOtp(long step, Instant at) {
        this.otpConfirmedAt = at;
        this.otpLastStep = step;
    }

    public void useOtp(long step) {
        this.otpLastStep = step;
    }

    public void clearOtp() {
        endSessions();
        prepareOtp(null);
    }

    public boolean isOtpRegistered() {
        return otpConfirmedAt != null;
    }
}
