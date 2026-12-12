package com.jeju.inventory.master;

import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/** 서류에 적히는 거래처 이름의 다른 표기((주)한라부품상사 → 한라부품상사). */
@Entity
@Table(name = "vendor_aliases")
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class VendorAlias {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "vendor_id")
    private Vendor vendor;

    private String alias;

    public VendorAlias(Vendor vendor, String alias) {
        this.vendor = vendor;
        this.alias = alias;
    }
}
