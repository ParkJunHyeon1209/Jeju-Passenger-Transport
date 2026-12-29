package com.jeju.inventory.master;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;

/** 기준 정보 화면 값. */
public final class MasterViews {

    private MasterViews() {
    }

    public record VehicleTypeView(Long id, String code, String name, Powertrain powertrain, String maker,
                                  String segment, boolean active) {
        static VehicleTypeView of(VehicleType t) {
            return new VehicleTypeView(t.getId(), t.getCode(), t.getName(), t.getPowertrain(), t.getMaker(),
                    t.getSegment(), t.isActive());
        }
    }

    public record VehicleView(Long id, String plateNo, Long typeId, String typeCode, String typeName,
                              Powertrain powertrain, int modelYear, boolean active) {
        static VehicleView of(Vehicle v) {
            VehicleType t = v.getVehicleType();
            return new VehicleView(v.getId(), v.getPlateNo(), t.getId(), t.getCode(), t.getName(), t.getPowertrain(),
                    v.getModelYear(), v.isActive());
        }
    }

    /** 거래처 표기 한 개(서류에 찍히는 다른 이름). */
    public record VendorAliasView(Long id, String alias) {
    }

    /** 거래처. vatIncluded: 서류 단가에 부가세가 들어 있는지(true 포함 · false 공급가액 · null 모름, DB v4.2) */
    public record VendorView(Long id, String name, boolean active, Boolean vatIncluded, List<VendorAliasView> aliases) {
    }

    /** 품번. vendorId가 있으면 그 거래처 명세서에서만 쓰는 번호. */
    public record PartNumberView(Long id, Long partId, String partCode, String partName, String partNo, Long vendorId,
                                 String vendorName) {
        static PartNumberView of(PartNumber n) {
            return new PartNumberView(n.getId(), n.getPart().getId(), n.getPart().getCode(), n.getPart().getName(),
                    n.getPartNo(), n.getVendor() == null ? null : n.getVendor().getId(),
                    n.getVendor() == null ? null : n.getVendor().getName());
        }
    }

    public record PartGroupView(Long id, String code, String name) {

        static PartGroupView of(PartGroup g) {
            return new PartGroupView(g.getId(), g.getCode(), g.getName());
        }
    }

    public record PartKindView(Long id, String name, String partGroup, long codeCount) {
    }

    public record PartView(Long id, String code, String name, Long kindId, String kindName, PartScope scope,
                           Powertrain powertrain, Integer yearFrom, Integer yearTo, List<Long> vehicleTypeIds,
                           List<String> vehicleTypeCodes,
                           String unit, BigDecimal safetyStock, BigDecimal openingStock, BigDecimal lastPrice,
                           boolean active, Integer unitsPerSet, BigDecimal containerCapacity, String containerUnit) {
        static PartView of(Part p) {
            return new PartView(p.getId(), p.getCode(), p.getName(), p.getPartKind().getId(),
                    p.getPartKind().getName(), p.getScope(), p.getPowertrain(), p.getYearFrom(), p.getYearTo(),
                    p.getVehicleTypes().stream().map(VehicleType::getId).sorted().toList(),
                    p.getVehicleTypes().stream().map(VehicleType::getCode).sorted().toList(), p.getUnit(),
                    p.getSafetyStock(), p.getOpeningStock(), p.getLastPrice(), p.isActive(),
                    p.getUnitsPerSet(), p.getContainerCapacity(), p.getContainerUnit());
        }
    }

    public record AliasView(Long id, String aliasText, Long kindId, String kindName, Long fixedPartId,
                            String fixedPartCode, Long fixedVendorId, String fixedVendorName, AliasSource source,
                            boolean active, Long createdBy, Instant createdAt) {
        static AliasView of(Alias a) {
            return new AliasView(a.getId(), a.getAliasText(), a.getPartKind().getId(), a.getPartKind().getName(),
                    a.getFixedPart() == null ? null : a.getFixedPart().getId(),
                    a.getFixedPart() == null ? null : a.getFixedPart().getCode(),
                    a.getFixedVendor() == null ? null : a.getFixedVendor().getId(),
                    a.getFixedVendor() == null ? null : a.getFixedVendor().getName(),
                    a.getSource(), a.isActive(), a.getCreatedBy(), a.getCreatedAt());
        }
    }

    public record SynonymView(Long id, int sortOrder, String fromText, String toText, String note) {
    }
}
