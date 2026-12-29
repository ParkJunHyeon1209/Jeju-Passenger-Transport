package com.jeju.inventory.master;

import com.jeju.inventory.auth.LoginUser;
import com.jeju.inventory.master.MasterViews.AliasView;
import com.jeju.inventory.master.MasterViews.PartView;
import com.jeju.inventory.master.MasterViews.VehicleView;
import com.jeju.inventory.master.MasterViews.VendorView;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** 기준 정보 관리 API(관리팀): 별칭(A-13), 부품·차량·거래처(A-14). */
@RestController
@RequestMapping("/api/master")
@RequiredArgsConstructor
public class MasterAdminController {

    private final MasterAdminService service;

    public record ActiveRequest(boolean active, String reason) {
    }

    // 별칭

    @GetMapping("/aliases")
    public List<AliasView> aliases() {
        return service.aliases();
    }

    public record AliasRequest(String aliasText, Long partKindId, Long fixedPartId, Long fixedVendorId) {
    }

    @PostMapping("/aliases")
    public AliasView createAlias(@AuthenticationPrincipal LoginUser me, @RequestBody AliasRequest body) {
        return service.createAlias(me, body.aliasText(), body.partKindId(), body.fixedPartId(), body.fixedVendorId());
    }

    @PutMapping("/aliases/{id}")
    public AliasView updateAlias(@AuthenticationPrincipal LoginUser me, @PathVariable Long id,
                                 @RequestBody AliasRequest body) {
        return service.updateAlias(me, id, body.partKindId(), body.fixedPartId());
    }

    @PutMapping("/aliases/{id}/active")
    public AliasView setAliasActive(@AuthenticationPrincipal LoginUser me, @PathVariable Long id,
                                    @RequestBody ActiveRequest body) {
        return service.setAliasActive(me, id, body.active(), body.reason());
    }

    // 부품

    @GetMapping("/parts/next-code")
    public Map<String, String> nextCode(@RequestParam String prefix) {
        return Map.of("code", service.nextCode(prefix));
    }

    @PostMapping("/parts")
    public PartView createPart(@AuthenticationPrincipal LoginUser me, @RequestBody MasterAdminService.PartInput body) {
        return service.createPart(me, body);
    }

    @PutMapping("/parts/{id}")
    public PartView updatePart(@AuthenticationPrincipal LoginUser me, @PathVariable Long id,
                               @RequestBody MasterAdminService.PartInput body) {
        return service.updatePart(me, id, body);
    }

    @PutMapping("/parts/{id}/active")
    public PartView setPartActive(@AuthenticationPrincipal LoginUser me, @PathVariable Long id,
                                  @RequestBody ActiveRequest body) {
        return service.setPartActive(me, id, body.active());
    }

    // 차량

    public record VehicleRequest(String plateNo, Long vehicleTypeId, Integer modelYear) {
    }

    @PostMapping("/vehicles")
    public VehicleView createVehicle(@AuthenticationPrincipal LoginUser me, @RequestBody VehicleRequest body) {
        return service.createVehicle(me, body.plateNo(), body.vehicleTypeId(), body.modelYear());
    }

    @PutMapping("/vehicles/{id}")
    public VehicleView updateVehicle(@AuthenticationPrincipal LoginUser me, @PathVariable Long id,
                                     @RequestBody VehicleRequest body) {
        return service.updateVehicle(me, id, body.plateNo(), body.vehicleTypeId(), body.modelYear());
    }

    @PutMapping("/vehicles/{id}/active")
    public VehicleView setVehicleActive(@AuthenticationPrincipal LoginUser me, @PathVariable Long id,
                                        @RequestBody ActiveRequest body) {
        return service.setVehicleActive(me, id, body.active());
    }

    // 거래처

    public record VendorRequest(String name, String alias) {
    }

    @PostMapping("/vendors")
    public VendorView createVendor(@AuthenticationPrincipal LoginUser me, @RequestBody VendorRequest body) {
        return service.createVendor(me, body.name());
    }

    @PostMapping("/vendors/{id}/aliases")
    public VendorView addVendorAlias(@AuthenticationPrincipal LoginUser me, @PathVariable Long id,
                                     @RequestBody VendorRequest body) {
        return service.addVendorAlias(me, id, body.alias());
    }

    @PutMapping("/vendors/{id}/active")
    public VendorView setVendorActive(@AuthenticationPrincipal LoginUser me, @PathVariable Long id,
                                      @RequestBody ActiveRequest body) {
        return service.setVendorActive(me, id, body.active());
    }

    /** 부가세 포함 여부. vatIncluded: true 포함 · false 공급가액 · null 모름 */
    public record VatIncludedRequest(Boolean vatIncluded) {
    }

    @PutMapping("/vendors/{id}/vat-included")
    public VendorView setVendorVatIncluded(@AuthenticationPrincipal LoginUser me, @PathVariable Long id,
                                           @RequestBody VatIncludedRequest body) {
        return service.setVendorVatIncluded(me, id, body.vatIncluded());
    }

    @PutMapping("/vendors/{id}")
    public VendorView renameVendor(@AuthenticationPrincipal LoginUser me, @PathVariable Long id,
                                   @RequestBody VendorRequest body) {
        return service.renameVendor(me, id, body.name());
    }

    @DeleteMapping("/vendors/aliases/{aliasId}")
    public VendorView removeVendorAlias(@AuthenticationPrincipal LoginUser me, @PathVariable Long aliasId) {
        return service.removeVendorAlias(me, aliasId);
    }

    // 차종

    public record VehicleTypeRequest(String code, String name, Powertrain powertrain, String maker, String segment) {
    }

    @PostMapping("/vehicle-types")
    public MasterViews.VehicleTypeView createVehicleType(@AuthenticationPrincipal LoginUser me,
                                                         @RequestBody VehicleTypeRequest body) {
        return service.createVehicleType(me, body.code(), body.name(), body.powertrain(), body.maker(),
                body.segment());
    }

    @PutMapping("/vehicle-types/{id}")
    public MasterViews.VehicleTypeView updateVehicleType(@AuthenticationPrincipal LoginUser me, @PathVariable Long id,
                                                         @RequestBody VehicleTypeRequest body) {
        return service.updateVehicleType(me, id, body.name(), body.maker(), body.segment());
    }

    @PutMapping("/vehicle-types/{id}/active")
    public MasterViews.VehicleTypeView setVehicleTypeActive(@AuthenticationPrincipal LoginUser me,
                                                            @PathVariable Long id, @RequestBody ActiveRequest body) {
        return service.setVehicleTypeActive(me, id, body.active());
    }

    // 부품군

    public record PartGroupRequest(String code, String name) {
    }

    @PostMapping("/part-groups")
    public MasterViews.PartGroupView createPartGroup(@AuthenticationPrincipal LoginUser me,
                                                     @RequestBody PartGroupRequest body) {
        return service.createPartGroup(me, body.code(), body.name());
    }

    // 부품종류

    public record PartKindRequest(String name, String partGroup) {
    }

    @PostMapping("/part-kinds")
    public MasterViews.PartKindView createPartKind(@AuthenticationPrincipal LoginUser me,
                                                   @RequestBody PartKindRequest body) {
        return service.createPartKind(me, body.name(), body.partGroup());
    }

    @PutMapping("/part-kinds/{id}")
    public MasterViews.PartKindView updatePartKind(@AuthenticationPrincipal LoginUser me, @PathVariable Long id,
                                                   @RequestBody PartKindRequest body) {
        return service.updatePartKind(me, id, body.name(), body.partGroup());
    }

    // 품번

    public record PartNumberRequest(Long partId, String partNo, Long vendorId) {
    }

    @PostMapping("/part-numbers")
    public MasterViews.PartNumberView addPartNumber(@AuthenticationPrincipal LoginUser me,
                                                    @RequestBody PartNumberRequest body) {
        return service.addPartNumber(me, body.partId(), body.partNo(), body.vendorId());
    }

    @PutMapping("/part-numbers/{id}")
    public MasterViews.PartNumberView updatePartNumber(@AuthenticationPrincipal LoginUser me, @PathVariable Long id,
                                                       @RequestBody PartNumberRequest body) {
        return service.updatePartNumber(me, id, body.partId(), body.partNo(), body.vendorId());
    }

    @DeleteMapping("/part-numbers/{id}")
    public void removePartNumber(@AuthenticationPrincipal LoginUser me, @PathVariable Long id) {
        service.removePartNumber(me, id);
    }

    // 줄임말

    @PostMapping("/synonyms")
    public MasterViews.SynonymView createSynonym(@AuthenticationPrincipal LoginUser me,
                                                 @RequestBody MasterAdminService.SynonymInput body) {
        return service.createSynonym(me, body);
    }

    @PutMapping("/synonyms/{id}")
    public MasterViews.SynonymView updateSynonym(@AuthenticationPrincipal LoginUser me, @PathVariable Long id,
                                                 @RequestBody MasterAdminService.SynonymInput body) {
        return service.updateSynonym(me, id, body);
    }

    @DeleteMapping("/synonyms/{id}")
    public void removeSynonym(@AuthenticationPrincipal LoginUser me, @PathVariable Long id) {
        service.removeSynonym(me, id);
    }
}
