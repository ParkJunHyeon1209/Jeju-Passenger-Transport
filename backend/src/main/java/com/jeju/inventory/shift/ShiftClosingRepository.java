package com.jeju.inventory.shift;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ShiftClosingRepository extends JpaRepository<ShiftClosing, Long> {

    Optional<ShiftClosing> findByUserIdAndShiftDate(Long userId, LocalDate shiftDate);

    List<ShiftClosing> findByShiftDateGreaterThanEqual(LocalDate from);

    List<ShiftClosing> findByUserIdAndShiftDateBetweenOrderByShiftDateDesc(Long userId, LocalDate from, LocalDate to);
}
