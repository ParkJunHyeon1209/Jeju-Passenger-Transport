package com.jeju.inventory.document;

import com.jeju.inventory.common.Texts;
import com.jeju.inventory.master.Vehicle;
import com.jeju.inventory.master.VehicleRepository;
import com.jeju.inventory.master.Vendor;
import com.jeju.inventory.master.VendorAlias;
import com.jeju.inventory.master.VendorAliasRepository;
import com.jeju.inventory.master.VendorRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

/**
 * 판독한 거래처·차량번호 글자를 기준 정보에 연결한다. 공백·대소문자를 무시하고 같은지만 본다.
 * 못 찾으면 null이며, 원문은 문서에 그대로 남아 관리팀이 보고 고를 수 있다.
 */
@Component
@RequiredArgsConstructor
public class HeaderMatcher {

    private final VendorRepository vendorRepository;
    private final VendorAliasRepository vendorAliasRepository;
    private final VehicleRepository vehicleRepository;

    /** 거래처명 또는 거래처별칭((주)한라부품상사 → 한라부품상사)과 같으면 그 거래처. */
    public Vendor matchVendor(String raw) {
        String key = Texts.normalize(raw);
        if (key.isEmpty()) {
            return null;
        }
        for (Vendor v : vendorRepository.findAll()) {
            if (v.isActive() && Texts.normalize(v.getName()).equals(key)) {
                return v;
            }
        }
        for (VendorAlias a : vendorAliasRepository.findAll()) {
            if (Texts.normalize(a.getAlias()).equals(key) && a.getVendor().isActive()) {
                return a.getVendor();
            }
        }
        return null;
    }

    /** 차량번호(공백 없이 저장)와 같으면 그 차량. 사용 중지 차량은 연결하지 않는다. */
    public Vehicle matchVehicle(String raw) {
        String key = Texts.normalize(raw);
        if (key.isEmpty()) {
            return null;
        }
        return vehicleRepository.findAll().stream()
                .filter(v -> v.isActive() && v.normalizedPlate().equals(key))
                .findFirst().orElse(null);
    }
}
