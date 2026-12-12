package com.jeju.inventory.master;

import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/** 줄임말(바꾸기 규칙). 기존 기록 정리와 시뮬레이션 추천에서 위에서부터 차례로 적용한다. */
@Entity
@Table(name = "synonyms")
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class Synonym {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    private String fromText;

    private String toText;

    private int sortOrder;

    private String note;

    public Synonym(String fromText, String toText, int sortOrder, String note) {
        this.fromText = fromText;
        this.toText = toText;
        this.sortOrder = sortOrder;
        this.note = note;
    }

    public void change(String fromText, String toText, int sortOrder, String note) {
        this.fromText = fromText;
        this.toText = toText;
        this.sortOrder = sortOrder;
        this.note = note;
    }
}
