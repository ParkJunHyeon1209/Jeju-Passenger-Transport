package com.jeju.inventory.master;

import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/** 부품종류. 별칭은 표준코드가 아니라 부품종류를 가리킨다(PRD 7장 라 1, R-04). */
@Entity
@Table(name = "part_kinds")
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class PartKind {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    private String name;

    private String partGroup;

    public PartKind(String name, String partGroup) {
        this.name = name;
        this.partGroup = partGroup;
    }

    public void change(String name, String partGroup) {
        this.name = name;
        this.partGroup = partGroup;
    }
}
