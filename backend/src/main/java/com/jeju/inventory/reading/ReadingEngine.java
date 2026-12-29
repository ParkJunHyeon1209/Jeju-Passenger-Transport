package com.jeju.inventory.reading;

import com.jeju.inventory.document.Direction;
import java.util.List;

/**
 * 판독기. 설정 reading.mode로 AI 또는 시뮬레이션을 고른다.
 * 호출은 트랜잭션 밖에서 한다(AI 응답이 길게는 90초 걸릴 수 있어 DB 연결을 잡고 있지 않게).
 */
public interface ReadingEngine {

    ReadMode mode();

    /** 사진을 읽는다. 실패하면 예외를 던지고, 호출한 쪽이 재시도 횟수만큼 다시 부른다. */
    ReadResult read(Direction direction, byte[] image, String contentType);

    /**
     * 찍은 그대로의 원본도 함께 받아 읽는다. 입고는 작은 글자가 많아 원본에서 칸만 잘라 다시 읽는다(CellReading, 2026-12-29).
     *
     * @param original 원본 사진. 원본을 보관하기 전에 올린 서류면 null
     */
    default ReadResult read(Direction direction, byte[] image, String contentType, byte[] original) {
        return read(direction, image, contentType);
    }

    /**
     * 원문 품명에 맞는 부품종류를 최대 3개 고른다. 목록에 없는 이름은 호출한 쪽에서 버린다.
     *
     * @return 추천 부품종류 이름과 원문 응답
     */
    Recommendation recommend(String rawName, List<String> kindNames);

    record Recommendation(List<String> kindNames, String raw) {
    }
}
