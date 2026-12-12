package com.jeju.inventory.master;

import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

public interface AliasRepository extends JpaRepository<Alias, Long> {

    @EntityGraph(attributePaths = {"partKind", "fixedPart", "fixedVendor"})
    @Query("select a from Alias a order by a.id")
    List<Alias> findAllWithRelations();

    /** (정규화 표기, 고정거래처)는 유일하다. 거래처 없음끼리도 같다고 본다(NULLS NOT DISTINCT). */
    Optional<Alias> findByNormalizedTextAndFixedVendorIsNull(String normalizedText);

    Optional<Alias> findByNormalizedTextAndFixedVendor_Id(String normalizedText, Long vendorId);

    default Optional<Alias> findByKey(String normalizedText, Long vendorId) {
        return vendorId == null
                ? findByNormalizedTextAndFixedVendorIsNull(normalizedText)
                : findByNormalizedTextAndFixedVendor_Id(normalizedText, vendorId);
    }
}
