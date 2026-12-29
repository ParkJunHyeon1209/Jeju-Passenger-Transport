package com.jeju.inventory.resolve;

import com.jeju.inventory.common.Texts;
import com.jeju.inventory.master.AliasRepository;
import com.jeju.inventory.master.PartKindRepository;
import com.jeju.inventory.master.PartNumberRepository;
import com.jeju.inventory.master.PartRepository;
import com.jeju.inventory.master.Vehicle;
import com.jeju.inventory.master.VehicleType;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/** DB의 기준 정보를 코드 결정용 스냅샷으로 읽는다. 캐시 없이 매번 읽는다(R-13). */
@Component
@RequiredArgsConstructor
public class MasterSnapshotLoader {

    private final PartKindRepository kindRepository;
    private final PartRepository partRepository;
    private final AliasRepository aliasRepository;
    private final PartNumberRepository partNumberRepository;

    @Transactional(readOnly = true)
    public MasterSnapshot load() {
        var kinds = kindRepository.findAll().stream()
                .map(k -> new MasterSnapshot.KindInfo(k.getId(), k.getName())).toList();
        var parts = partRepository.findAllWithRelations().stream()
                .map(p -> new PartInfo(p.getId(), p.getCode(), p.getName(), p.getPartKind().getId(), p.getScope(),
                        p.getPowertrain(), p.getYearFrom(), p.getYearTo(),
                        p.getVehicleTypes().stream().map(VehicleType::getId).collect(Collectors.toSet()),
                        p.isActive(), p.getUnitsPerSet(), p.getUnit(), p.getContainerCapacity(), p.getContainerUnit()))
                .toList();
        var aliases = aliasRepository.findAllWithRelations().stream()
                .map(a -> new MasterSnapshot.AliasInfo(a.getId(), a.getNormalizedText(), a.getPartKind().getId(),
                        a.getFixedPart() == null ? null : a.getFixedPart().getId(),
                        a.getFixedVendor() == null ? null : a.getFixedVendor().getId(), a.isActive(),
                        a.getAliasText()))
                .toList();
        var partNumbers = partNumberRepository.findAll().stream()
                .map(pn -> new MasterSnapshot.PartNumberInfo(Texts.normalize(pn.getPartNo()), pn.getPart().getId(),
                        pn.getVendor() == null ? null : pn.getVendor().getId()))
                .toList();
        return new MasterSnapshot(kinds, parts, aliases, partNumbers);
    }

    /** 차량 엔티티를 코드 결정용 차량 조건으로 바꾼다. 동력원은 차종에서 가져온다. */
    public static VehicleInfo toInfo(Vehicle vehicle) {
        if (vehicle == null) {
            return null;
        }
        VehicleType type = vehicle.getVehicleType();
        return new VehicleInfo(vehicle.getId(), type.getId(), type.getCode(), type.getPowertrain(),
                vehicle.getModelYear());
    }
}
