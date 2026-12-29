package com.jeju.inventory.master;

import com.jeju.inventory.master.MasterViews.PartKindView;
import com.jeju.inventory.master.MasterViews.PartView;
import com.jeju.inventory.master.MasterViews.SynonymView;
import com.jeju.inventory.master.MasterViews.VehicleTypeView;
import com.jeju.inventory.master.MasterViews.VehicleView;
import com.jeju.inventory.master.MasterViews.VendorView;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Sort;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** 기준 정보 조회(관리팀). 화면의 고르기 목록에 쓴다. */
@RestController
@RequestMapping("/api/master")
@RequiredArgsConstructor
public class MasterQueryController {

    private final VehicleTypeRepository vehicleTypeRepository;
    private final VehicleRepository vehicleRepository;
    private final VendorRepository vendorRepository;
    private final VendorAliasRepository vendorAliasRepository;
    private final PartKindRepository partKindRepository;
    private final PartGroupRepository partGroupRepository;
    private final PartRepository partRepository;
    private final SynonymRepository synonymRepository;
    private final PartNumberRepository partNumberRepository;

    @GetMapping("/vehicle-types")
    @Transactional(readOnly = true)
    public List<VehicleTypeView> vehicleTypes() {
        return vehicleTypeRepository.findAll(Sort.by("id")).stream().map(VehicleTypeView::of).toList();
    }

    @GetMapping("/vehicles")
    @Transactional(readOnly = true)
    public List<VehicleView> vehicles() {
        return vehicleRepository.findAll(Sort.by("plateNo")).stream().map(VehicleView::of).toList();
    }

    @GetMapping("/vendors")
    @Transactional(readOnly = true)
    public List<VendorView> vendors() {
        Map<Long, List<MasterViews.VendorAliasView>> aliases = vendorAliasRepository.findAll(Sort.by("id")).stream()
                .collect(Collectors.groupingBy(a -> a.getVendor().getId(), Collectors.mapping(
                        a -> new MasterViews.VendorAliasView(a.getId(), a.getAlias()), Collectors.toList())));
        return vendorRepository.findAll(Sort.by("id")).stream()
                .map(v -> new VendorView(v.getId(), v.getName(), v.isActive(), v.getVatIncluded(), aliases.getOrDefault(v.getId(), List.of())))
                .toList();
    }

    @GetMapping("/part-numbers")
    @Transactional(readOnly = true)
    public List<MasterViews.PartNumberView> partNumbers() {
        return partNumberRepository.findAllByOrderByIdAsc().stream().map(MasterViews.PartNumberView::of).toList();
    }

    @GetMapping("/part-groups")
    @Transactional(readOnly = true)
    public List<MasterViews.PartGroupView> partGroups() {
        return partGroupRepository.findAllByOrderByIdAsc().stream().map(MasterViews.PartGroupView::of).toList();
    }

    @GetMapping("/part-kinds")
    @Transactional(readOnly = true)
    public List<PartKindView> partKinds() {
        Map<Long, Long> counts = partRepository.findAll().stream().filter(Part::isActive)
                .collect(Collectors.groupingBy(p -> p.getPartKind().getId(), Collectors.counting()));
        return partKindRepository.findAllByOrderByIdAsc().stream()
                .map(k -> new PartKindView(k.getId(), k.getName(), k.getPartGroup(), counts.getOrDefault(k.getId(), 0L)))
                .toList();
    }

    @GetMapping("/parts")
    @Transactional(readOnly = true)
    public List<PartView> parts(@RequestParam(required = false) Long kindId) {
        return partRepository.findAllWithRelations().stream()
                .filter(p -> kindId == null || p.getPartKind().getId().equals(kindId))
                .sorted(Comparator.comparing(Part::getCode))
                .map(PartView::of).toList();
    }

    @GetMapping("/synonyms")
    @Transactional(readOnly = true)
    public List<SynonymView> synonyms() {
        return synonymRepository.findAll(Sort.by("sortOrder")).stream()
                .map(s -> new SynonymView(s.getId(), s.getSortOrder(), s.getFromText(), s.getToText(), s.getNote()))
                .toList();
    }
}
