package com.jeju.inventory.user;

import com.jeju.inventory.audit.AuditAction;
import com.jeju.inventory.audit.AuditService;
import com.jeju.inventory.audit.AuditTarget;
import com.jeju.inventory.auth.LoginService;
import com.jeju.inventory.auth.LoginUser;
import com.jeju.inventory.common.ApiException;
import com.jeju.inventory.common.Texts;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** A-14 사용자·역할 관리(서버 관리자만. 관리팀은 정비원 목록만 봄). 잠금 해제·접속기록처럼 로그인에 관한 일은 /api/auth(AuthAdminController)에 있다. 등록 이메일·역할 변경은 수정이력에 남긴다(R-16). */
@RestController
@RequestMapping("/api/users")
@RequiredArgsConstructor
public class UserAdminController {

    private final UserRepository userRepository;
    private final AuditService audit;
    private final LoginService loginService;

    public record UserResponse(Long id, String name, String email, Role role,
                               ShiftType shiftType, boolean active, boolean locked, boolean passwordSet,
                               boolean passwordTemporary) {

        public static UserResponse of(User u) {
            return new UserResponse(u.getId(), u.getName(), u.getEmail(), u.getRole(),
                    u.getShiftType(), u.isActive(), u.isLocked(), u.getPasswordHash() != null,
                    u.isPasswordTemporary());
        }
    }

    /** password: 등록할 때는 꼭 필요하고, 수정할 때 비우면 지금 비밀번호를 그대로 둔다. */
    public record UserRequest(@NotBlank String name, @NotBlank @Email String email, @NotNull Role role,
                              ShiftType shiftType, String password) {
    }

    public record ActiveRequest(boolean active) {
    }

    @GetMapping
    @Transactional(readOnly = true)
    public List<UserResponse> list(@AuthenticationPrincipal LoginUser me) {
        // 관리팀은 정비원별 현황에 필요한 정비원만 본다. 관리팀·서버 관리자 계정은 설정 화면에서만 보인다
        return userRepository.findAllByOrderByIdAsc().stream()
                .filter(u -> me.isServerAdmin() || u.getRole() == Role.MECHANIC)
                .map(UserResponse::of).toList();
    }

    @PostMapping
    @Transactional
    public UserResponse create(@Valid @RequestBody UserRequest request, @AuthenticationPrincipal LoginUser me) {
        if (request.role() == Role.SERVER_ADMIN) {
            throw serverAdminNotReady(); // 본인이 들어올 수 있는지 아직 모르는 계정이다
        }
        requireShift(request);
        String email = User.normalizeEmail(request.email());
        if (userRepository.findByEmail(email).isPresent()) {
            throw ApiException.conflict("EMAIL_EXISTS", "이미 등록된 이메일입니다.");
        }
        User user = new User(request.name().trim(), email, request.role(),
                request.role() == Role.MECHANIC ? request.shiftType() : null);
        loginService.setInitialPassword(user, request.password());
        userRepository.save(user);
        audit.entry(AuditAction.USER_CREATE, AuditTarget.USER, user.getId())
                .label(user.getName())
                .detail(Map.of("email", user.getEmail(), "role", user.getRole().name()))
                .by(me.id()).save();
        return UserResponse.of(user);
    }

    @PutMapping("/{id}")
    @Transactional
    public UserResponse update(@PathVariable Long id, @Valid @RequestBody UserRequest request,
                               @AuthenticationPrincipal LoginUser me) {
        User user = userRepository.findById(id).orElseThrow(() -> ApiException.notFound("사용자"));
        if (id.equals(me.id()) && request.role() != user.getRole()) {
            // 서버 관리자가 자기 권한을 내리면 되돌릴 사람이 없다
            throw ApiException.badRequest("SELF_ROLE", "자기 역할은 바꿀 수 없습니다. 넘기려면 다른 사람을 서버 관리자로 정하세요.");
        }
        if (request.role() == Role.SERVER_ADMIN && user.getRole() != Role.SERVER_ADMIN && !canSignIn(user)) {
            throw serverAdminNotReady();
        }
        requireShift(request);
        String email = User.normalizeEmail(request.email());
        userRepository.findByEmail(email).filter(other -> !other.getId().equals(id)).ifPresent(other -> {
            throw ApiException.conflict("EMAIL_EXISTS", "이미 다른 사용자가 쓰는 이메일입니다.");
        });
        ShiftType shift = request.role() == Role.MECHANIC ? request.shiftType() : null;

        record(user, me, "name", user.getName(), request.name().trim());
        record(user, me, "email", user.getEmail(), email);
        record(user, me, "role", user.getRole(), request.role());
        record(user, me, "shift_type", user.getShiftType(), shift);

        user.changeName(request.name().trim());
        user.changeEmail(email);
        user.changeRole(request.role());
        user.changeShiftType(shift);
        if (!Texts.isBlank(request.password())) {
            loginService.resetPassword(user, request.password(), me);
        }
        releaseOtherServerAdmins(user, me);
        return UserResponse.of(user);
    }

    /**
     * 잘못 등록한 사람처럼 아무 기록도 없는 계정만 지운다. 서류·마감·수정이력·접속기록이 가리키는 사람을 지우면
     * 누가 한 일인지 알 수 없게 되므로(1년 이상 보관) 그때는 사용 중지로 안내한다. 참조는 DB의 외래 키가 빠짐없이 막는다.
     */
    @DeleteMapping("/{id}")
    @Transactional
    public void delete(@PathVariable Long id, @AuthenticationPrincipal LoginUser me) {
        if (id.equals(me.id())) {
            throw ApiException.badRequest("SELF_DELETE", "자기 계정은 삭제할 수 없습니다.");
        }
        User user = userRepository.findById(id).orElseThrow(() -> ApiException.notFound("사용자"));
        Map<String, Object> detail = Map.of("email", user.getEmail(), "role", user.getRole().name());
        try {
            userRepository.delete(user);
            userRepository.flush();
        } catch (DataIntegrityViolationException e) {
            throw ApiException.conflict("USER_HAS_RECORDS",
                    "로그인했거나 등록한 기록이 있어 삭제할 수 없습니다. 대신 사용 중지해 주세요.");
        }
        audit.entry(AuditAction.USER_DELETE, AuditTarget.USER, id).label(user.getName()).detail(detail)
                .by(me.id()).save();
    }

    /** 기록이 있는 사람은 삭제 대신 사용 중지(7장 바). 지난 문서가 등록자로 참조하기 때문. */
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

    /**
     * 서버 관리자는 1명이다(PRD 2장 나). 새로 정하면 앞사람은 저절로 관리팀이 된다.
     * 앞사람을 먼저 내리게 하면 사용자를 바꿀 수 있는 사람이 없어져 새로 정할 수 없다.
     */
    private void releaseOtherServerAdmins(User designated, LoginUser me) {
        if (designated.getRole() != Role.SERVER_ADMIN) {
            return;
        }
        for (User before : userRepository.findByRole(Role.SERVER_ADMIN)) {
            if (!before.getId().equals(designated.getId())) {
                record(before, me, "role", Role.SERVER_ADMIN, Role.ADMIN);
                before.changeRole(Role.ADMIN);
            }
        }
    }

    /** 앞사람은 바로 권한을 잃으므로, 들어올 수 없는 사람에게 넘기면 설정을 다룰 사람이 없어진다. */
    private static boolean canSignIn(User user) {
        return user.isActive() && !user.isLocked() && user.getPasswordHash() != null && !user.isPasswordTemporary();
    }

    /** 근무조가 없는 정비원은 마감할 수 없고 마감 현황에도 나오지 않는다. */
    private static void requireShift(UserRequest request) {
        if (request.role() == Role.MECHANIC && request.shiftType() == null) {
            throw ApiException.badRequest("SHIFT_REQUIRED", "정비원은 근무조를 골라 주세요.");
        }
    }

    private static ApiException serverAdminNotReady() {
        return ApiException.badRequest("SERVER_ADMIN_NOT_READY",
                "서버 관리자는 비밀번호를 정하고 로그인할 수 있는 사람에게만 넘길 수 있습니다. 관리팀으로 먼저 등록하세요.");
    }

    private void record(User user, LoginUser me, String field, Object before, Object after) {
        audit.entry(AuditAction.USER_UPDATE, AuditTarget.USER, user.getId())
                .label(user.getName())
                .field(field, before, after)
                .by(me.id()).saveIfChanged();
    }
}
