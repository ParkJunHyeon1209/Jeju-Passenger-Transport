package com.jeju.inventory.setting;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

@Entity
@Table(name = "settings")
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class Setting {

    @Id
    @Column(name = "key")
    private String key;

    private String value;

    private String description;

    private Long updatedBy;

    private Instant updatedAt;

    public Setting(String key, String value, String description, Instant now) {
        this.key = key;
        this.value = value;
        this.description = description;
        this.updatedAt = now;
    }

    public void change(String value, Long userId, Instant now) {
        this.value = value;
        this.updatedBy = userId;
        this.updatedAt = now;
    }
}
