package com.mimamori.agent.dto;

import com.mimamori.conversation.entity.DailyCheckIn;
import java.time.LocalDate;
import java.util.List;
import java.util.Set;
import java.util.function.Function;

/** Each evidence date corresponds to one submitted daily check-in. */
public record WeeklyCheckins(LocalDate fromDate, LocalDate toDate, int daysReported, List<Topic> topics) {
    public record Topic(String field, List<LocalDate> dates) {}

    public static WeeklyCheckins summarize(LocalDate end, List<DailyCheckIn> reports) {
        var topics = List.of(
                topic("sleep", reports, DailyCheckIn::getSleepQuality, Set.of("POOR", "INSOMNIA", "Chập chờn", "Mất ngủ")),
                topic("appetite", reports, DailyCheckIn::getAppetite, Set.of("POOR", "Ăn ít", "Chán ăn")),
                topic("mood", reports, DailyCheckIn::getMood, Set.of("POOR", "Buồn bã"))
        ).stream().filter(topic -> topic.dates().size() >= 2).toList();
        return new WeeklyCheckins(end.minusDays(6), end, reports.size(), topics);
    }

    private static Topic topic(String field, List<DailyCheckIn> reports, Function<DailyCheckIn,String> value,
                               Set<String> included) {
        return new Topic(field, reports.stream().filter(r -> value.apply(r) != null && included.contains(value.apply(r)))
                .map(DailyCheckIn::getCheckinDate).distinct().sorted().toList());
    }
}
