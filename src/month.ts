import { dayRange, type CalendarEvent, type DayRange } from "./calendar";
import type { DaySchedule } from "./schedule-store";

/** 月表示に並べる日。日曜始まりで、月をまたぐ週は前後の月の日も含めて日〜土をそろえる */
export function monthDays(month: Date): DayRange[] {
    const year = month.getFullYear();
    const index = month.getMonth();
    const leading = new Date(year, index, 1).getDay();
    const length = new Date(year, index + 1, 0).getDate();
    const count = Math.ceil((leading + length) / 7) * 7;
    return Array.from({ length: count }, (_, offset) => dayRange(new Date(year, index, 1 - leading + offset)));
}

export interface EventBar {
    event: CalendarEvent;
    /** 週の中での開始位置（0 が日曜）と、またがる日数 */
    column: number;
    span: number;
    /** 上から何段目か */
    lane: number;
}

export interface WeekLayout {
    bars: EventBar[];
    /** 段が足りず、表示していない予定の数（日ごと） */
    hidden: number[];
}

/** 1 週間の予定を、重ならないように段へ割り当てる */
export function layoutWeek(week: DaySchedule[], maxLanes: number): WeekLayout {
    const spans = new Map<string, Omit<EventBar, "lane">>();
    week.forEach(({ events }, column) => {
        for (const event of events) {
            const key = `${event.calendar.id}/${event.id}`;
            const bar = spans.get(key);
            if (bar) bar.span = column - bar.column + 1;
            else spans.set(key, { event, column, span: 1 });
        }
    });
    const allDayFirst = (bar: Omit<EventBar, "lane">) => (bar.event.time.allDay ? 0 : 1);
    const ordered = [...spans.values()].sort(
        (a, b) => a.column - b.column || b.span - a.span || allDayFirst(a) - allDayFirst(b),
    );

    const bars: EventBar[] = [];
    const hidden = week.map(() => 0);
    /** 段ごとの、次に空いている位置 */
    const nextFree = Array.from({ length: maxLanes }, () => 0);
    for (const bar of ordered) {
        const lane = nextFree.findIndex((column) => column <= bar.column);
        if (lane === -1) {
            for (let column = bar.column; column < bar.column + bar.span; column++) hidden[column]! += 1;
            continue;
        }
        nextFree[lane] = bar.column + bar.span;
        bars.push({ ...bar, lane });
    }
    return { bars, hidden };
}
