package com.jeju.inventory.master;

import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface PartGroupRepository extends JpaRepository<PartGroup, Long> {

    boolean existsByName(String name);

    List<PartGroup> findAllByOrderByIdAsc();
}
