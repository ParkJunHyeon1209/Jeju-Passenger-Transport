package com.jeju.inventory.master;

import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/** 부품군. code는 표준코드의 앞 세 글자(예: BRK)라 만든 뒤 바꾸지 않는다. */
@Entity
@Table(name = "part_groups")
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class PartGroup {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    private String code;

    private String name;

    public PartGroup(String code, String name) {
        this.code = code;
        this.name = name;
    }
}
