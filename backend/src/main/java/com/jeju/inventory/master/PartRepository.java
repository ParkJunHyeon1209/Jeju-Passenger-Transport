package com.jeju.inventory.master;

import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

public interface PartRepository extends JpaRepository<Part, Long> {

    Optional<Part> findByCode(String code);

    /** 코드 결정에 쓰는 전체 부품(적용 차종 포함). 부품 150개 규모라 한 번에 읽는다. */
    @EntityGraph(attributePaths = {"partKind", "vehicleTypes"})
    @Query("select distinct p from Part p order by p.code")
    List<Part> findAllWithRelations();

    List<Part> findByCodeStartingWith(String prefix);
}
