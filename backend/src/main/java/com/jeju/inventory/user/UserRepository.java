package com.jeju.inventory.user;

import jakarta.persistence.LockModeType;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;

public interface UserRepository extends JpaRepository<User, Long> {

    Optional<User> findByEmail(String email);

    /** 로그인용: 같은 사람에 대한 요청이 겹쳐도 틀린 횟수가 빠지지 않게 줄을 잠그고 읽는다. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select u from User u where u.email = :email")
    Optional<User> findForLoginByEmail(String email);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select u from User u where u.id = :id")
    Optional<User> findForLoginById(Long id);

    boolean existsByRoleIn(Collection<Role> roles);

    List<User> findByRole(Role role);

    List<User> findByRoleAndActiveTrueAndShiftTypeNotNullOrderByIdAsc(Role role);

    List<User> findAllByOrderByIdAsc();
}
