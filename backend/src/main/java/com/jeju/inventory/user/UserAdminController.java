package com.jeju.inventory.user;

import com.jeju.inventory.audit.AuditAction;
import com.jeju.inventory.audit.AuditService;
import com.jeju.inventory.audit.AuditTarget;
import com.jeju.inventory.auth.LoginUser;
import com.jeju.inventory.common.ApiException;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** A-14 사용자·역할 관리(관리팀만). 잠금 해제·임시 비밀번호처럼 로그인에 관한 일은 /api/auth(AuthAdminController)에 있다. 등록 이메일·역할 변경은 수정이력에 남긴다(R-16). */
@RestController
@RequestMapping("/api/users")
@RequiredArgsConstructor
public class UserAdminController {

    private final UserRepository userRepository;
    private final AuditService audit;

    public record UserResponse(Long id, String name, String email, Role role, boolean serverAdmin,
                               ShiftType shiftType, boolean active, boolean locked, boolean passwordSet,
                               boolean passwordTemporary, boolean otpRegistered) {

        public static UserResponse of(User u) {
            return new UserResponse(u.getId(), u.getName(), u.getEmail(), u.getRole(), u.isServerAdmin(),
                    u.getShiftType(), u.isActive(), u.isLocked(), u.getPasswordHash() != null,
                    u.isPasswordTemporary(), u.isOtpRegistered());
        }
    }

    public record UserRequest(@NotBlank String name, @NotBlank @Email String email, @NotNull Role role,
                              boolean serverAdmin, ShiftType shiftType) {
    }

    public record ActiveRequest(boolean active) {
    }

    @GetMapping
    @Transactional(readOnly = true)
    public List<UserResponse> list() {
        return userRepository.findAllByOrderByIdAsc().stream().map(UserResponse::of).toList();
    }

    @PostMapping
    @Transactional
    public UserResponse create(@Valid @RequestBody UserRequest request, @AuthenticationPrincipal LoginUser me) {
        String email = User.normalizeEmail(request.email());
        if (userRepository.findByEmail(email).isPresent()) {
            throw ApiException.conflict("EMAIL_EXISTS", "이미 등록된 이메일입니다.");
        }
        boolean serverAdmin = serverAdminOf(request);
        User user = userRepository.save(new User(request.name().trim(), email, request.role(),
                serverAdmin, request.role() == Role.MECHANIC ? request.shiftType() : null));
        audit.entry(AuditAction.USER_CREATE, AuditTarget.USER, user.getId())
                .label(user.getName())
                .detail(Map.of("email", user.getEmail(), "role", user.getRole().name(), "server_admin", serverAdmin))
                .by(me.id()).save();
        if (serverAdmin) {
            releaseOtherServerAdmins(user, me);
        }
        return UserResponse.of(user);
    }

    @PutMapping("/{id}")
    @Transactional
    public UserResponse update(@PathVariable Long id, @Valid @RequestBody UserRequest request,
                               @AuthenticationPrincipal LoginUser me) {
        User user = userRepository.findById(id).orElseThrow(() -> ApiException.notFound("사용자"));
        if (id.equals(me.id()) && (request.role() != user.getRole() || request.serverAdmin() != user.isServerAdmin())) {
            // 관리팀이 혼자일 때 자기 권한을 내리면 되돌릴 사람이 없다
            throw ApiException.badRequest("SELF_ROLE", "자기 역할과 서버 관리 담당은 바꿀 수 없습니다. 다른 관리팀이 바꿔야 합니다.");
        }
        String email = User.normalizeEmail(request.email());
        userRepository.findByEmail(email).filter(other -> !other.getId().equals(id)).ifPresent(other -> {
            throw ApiException.conflict("EMAIL_EXISTS", "이미 다른 사용자가 쓰는 이메일입니다.");
        });
        ShiftType shift = request.role() == Role.MECHANIC ? request.shiftType() : null;
        boolean serverAdmin = serverAdminOf(request);

        record(user, me, "name", user.getName(), request.name().trim());
        record(user, me, "email", user.getEmail(), email);
        record(user, me, "role", user.getRole(), request.role());
        record(user, me, "is_server_admin", user.isServerAdmin(), serverAdmin);
        record(user, me, "shift_type", user.getShiftType(), shift);

        user.changeName(request.name().trim());
        user.changeEmail(email);
        user.changeRole(request.role());
        user.changeServerAdmin(serverAdmin);
        user.changeShiftType(shift);
        if (serverAdmin) {
            releaseOtherServerAdmins(user, me);
        }
        return UserResponse.of(user);
    }

    /** 삭제 대신 사용 중지(7장 바). 지난 문서가 등록자로 참조하기 때문. */
    @PutMapping("/{id}/active")
    @Transactional
    public UserResponse setActive(@PathVariable Long id, @RequestBody ActiveRequest request,
                                  @AuthenticationPrincipal LoginUser me) {
        if (id.equals(me.id()) && !request.active()) {
            throw ApiException.badRequest("SELF_DEACTIVATE", "자기 계정은 사용 중지할 수 없습니다.");
        }
        User user = userRepository.findById(id).orElseThrow(() -> ApiException.notFound("사용자"));
        record(user, me, "active", user.isActive(), request.active());
        user.changeActive(request.active());
        return UserResponse.of(user);
    }

    /** 서버 관리 담당은 관리팀에서만 정한다(PRD 2장 나). 정비원이면 관리팀의 근무조처럼 비워 둔다. */
    private static boolean serverAdminOf(UserRequest request) {
        return request.role() == Role.ADMIN && request.serverAdmin();
    }

    /**
     * 서버 관리 담당은 1명이다(PRD 2장 나). 새로 정하면 앞사람은 저절로 풀린다.
     * 앞사람을 먼저 풀게 하면 자기 권한은 스스로 못 내려서(SELF_ROLE) 넘겨주려면 다른 관리팀이 한 명 더 필요해진다.
     */
    private void releaseOtherServerAdmins(User designated, LoginUser me) {
        for (User before : userRepository.findByServerAdminTrue()) {
            if (!before.getId().equals(designated.getId())) {
                record(before, me, "is_server_admin", true, false);
                before.changeServerAdmin(false);
            }
        }
    }

    private void record(User user, LoginUser me, String field, Object before, Object after) {
        audit.entry(AuditAction.USER_UPDATE, AuditTarget.USER, user.getId())
                .label(user.getName())
                .field(field, before, after)
                .by(me.id()).saveIfChanged();
    }
}
