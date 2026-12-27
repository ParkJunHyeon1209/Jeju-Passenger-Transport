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

/** 품번. 표준코드와 1대 다. vendor가 있으면 그 거래처 명세서에서만 연결하는 거래처 고유 품번(R-05). */
@Entity
@Table(name = "part_numbers")
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class PartNumber {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "part_id")
    private Part part;

    private String partNo;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "vendor_id")
    private Vendor vendor;

    public PartNumber(Part part, String partNo, Vendor vendor) {
        this.part = part;
        this.partNo = partNo;
        this.vendor = vendor;
    }

    public void change(Part part, String partNo, Vendor vendor) {
        this.part = part;
        this.partNo = partNo;
        this.vendor = vendor;
    }
}
