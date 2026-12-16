package com.jeju.inventory.support;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;

/** 시험에서 시각을 앞으로 돌리기 위한 시계(정비원 확인 기한·근무조 마감 기한 시험). */
public class MutableClock extends Clock {

    private final ZoneId zone;
    private volatile Duration offset = Duration.ZERO;

    public MutableClock(ZoneId zone) {
        this.zone = zone;
    }

    public void advance(Duration by) {
        offset = offset.plus(by);
    }

    /** 다음에 돌아오는 그 시각으로. 시험을 하루 중 언제 돌려도 같은 시각에서 시작하게 한다. */
    public void advanceTo(LocalTime time) {
        ZonedDateTime now = instant().atZone(zone);
        ZonedDateTime target = now.with(time);
        advance(Duration.between(now, target.isBefore(now) ? target.plusDays(1) : target));
    }

    public void reset() {
        offset = Duration.ZERO;
    }

    @Override
    public ZoneId getZone() {
        return zone;
    }

    @Override
    public Clock withZone(ZoneId zone) {
        throw new UnsupportedOperationException();
    }

    @Override
    public Instant instant() {
        return Instant.now().plus(offset);
    }
}
