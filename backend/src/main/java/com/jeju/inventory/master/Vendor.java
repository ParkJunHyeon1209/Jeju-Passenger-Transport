package com.jeju.inventory.master;

import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

@Entity
@Table(name = "vendors")
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class Vendor {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    private String name;

    private boolean active;

    /**
     * 이 거래처 서류의 단가·금액에 부가세가 들어 있는지(DB v4.2 "단가 입력 방식"). true=부가세 포함, false=공급가액,
     * null=모름. true면 거래명세서도 부가세 포함으로 계산한다. 아니면 서류 이름(영수증)으로 판단한다(DocumentChecks.vatIncluded)
     */
    private Boolean vatIncluded;

    public Vendor(String name) {
        this.name = name;
        this.active = true;
    }

    public void changeName(String name) {
        this.name = name;
    }

    public void changeVatIncluded(Boolean vatIncluded) {
        this.vatIncluded = vatIncluded;
    }

    public void changeActive(boolean active) {
        this.active = active;
    }
}
