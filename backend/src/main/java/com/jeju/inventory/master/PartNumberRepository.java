package com.jeju.inventory.master;

import java.util.List;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;

public interface PartNumberRepository extends JpaRepository<PartNumber, Long> {

    @EntityGraph(attributePaths = {"part", "vendor"})
    List<PartNumber> findAllByOrderByIdAsc();
}
