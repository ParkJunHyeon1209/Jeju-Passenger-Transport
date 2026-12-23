package com.jeju.inventory.master;

import com.jeju.inventory.common.Texts;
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

@Entity
@Table(name = "vehicles")
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class Vehicle {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    private String plateNo;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "vehicle_type_id")
    private VehicleType vehicleType;

    private int modelYear;

    private boolean active;

    public Vehicle(String plateNo, VehicleType vehicleType, int modelYear) {
        this.plateNo = withoutSpaces(plateNo);
        this.vehicleType = vehicleType;
        this.modelYear = modelYear;
        this.active = true;
    }

    /** 차종·연식을 바꿔도 확정 문서의 코드는 그대로다(7장 바). 검토 대기 문서만 "코드 다시 정하기"로 반영. */
    public void change(String plateNo, VehicleType vehicleType, int modelYear) {
        this.plateNo = withoutSpaces(plateNo);
        this.vehicleType = vehicleType;
        this.modelYear = modelYear;
    }

    /** 차량번호는 공백을 지우고 저장한다(PRD 9장 다 vehicles) */
    private static String withoutSpaces(String plateNo) {
        return plateNo.replaceAll("\\s+", "");
    }

    public void changeActive(boolean active) {
        this.active = active;
    }

    public String normalizedPlate() {
        return Texts.normalize(plateNo);
    }
}
