package com.jeju.inventory.master;

import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface PartKindRepository extends JpaRepository<PartKind, Long> {

    Optional<PartKind> findByName(String name);

    List<PartKind> findAllByOrderByIdAsc();
}
