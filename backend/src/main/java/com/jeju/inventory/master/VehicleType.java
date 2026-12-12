package com.jeju.inventory.master;

import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

@Entity
@Table(name = "vehicle_types")
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class VehicleType {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    private String code;

    private String name;

    @Enumerated(EnumType.STRING)
    private Powertrain powertrain;

    private String maker;

    private String segment;

    private boolean active;

    public VehicleType(String code, String name, Powertrain powertrain, String maker, String segment) {
        this.code = code;
        this.name = name;
        this.powertrain = powertrain;
        this.maker = maker;
        this.segment = segment;
        this.active = true;
    }

    public void change(String name, String maker, String segment) {
        this.name = name;
        this.maker = maker;
        this.segment = segment;
    }

    public void changeActive(boolean active) {
        this.active = active;
    }
}
