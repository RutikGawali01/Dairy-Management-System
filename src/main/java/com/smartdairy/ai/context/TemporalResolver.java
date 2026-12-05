package com.smartdairy.ai.context;

import com.smartdairy.ai.context.ConversationContext.SelectedPeriod;
import com.smartdairy.ai.context.ConversationContext.TemporalSemantics;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;

import java.time.Clock;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.TemporalAdjusters;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Deterministic temporal resolver converting natural-language date expressions
 * into explicit validated date boundaries in the dairy's business timezone.
 */
@Component
public class TemporalResolver {

    private static final Pattern ISO_DATE_PATTERN = Pattern.compile("\\b(\\d{4}-\\d{2}-\\d{2})\\b");

    private final ZoneId businessZone;
    private final Clock clock;

    @Autowired
    public TemporalResolver(@Value("${smartdairy.execution.business-timezone:Asia/Kolkata}") String timezone) {
        this(ZoneId.of(StringUtils.hasText(timezone) ? timezone.trim() : "Asia/Kolkata"), Clock.systemDefaultZone());
    }

    public TemporalResolver(ZoneId businessZone, Clock clock) {
        this.businessZone = businessZone;
        this.clock = clock;
    }

    public ZoneId getBusinessZone() {
        return businessZone;
    }

    public SelectedPeriod resolveExplicitPeriod(String message, TemporalSemantics requestedSemantics) {
        if (!StringUtils.hasText(message)) {
            return null;
        }
        String lower = message.toLowerCase(Locale.ROOT);
        LocalDate today = LocalDate.now(clock.withZone(businessZone));
        String tz = businessZone.getId();
        TemporalSemantics semantics = requestedSemantics != null ? requestedSemantics : TemporalSemantics.ACTIVITY_PERIOD;

        List<String> isoDates = new ArrayList<>();
        Matcher matcher = ISO_DATE_PATTERN.matcher(message);
        while (matcher.find()) {
            isoDates.add(matcher.group(1));
        }
        if (isoDates.size() >= 2) {
            LocalDate d1 = LocalDate.parse(isoDates.get(0));
            LocalDate d2 = LocalDate.parse(isoDates.get(1));
            LocalDate start = d1.isBefore(d2) ? d1 : d2;
            LocalDate end = d1.isBefore(d2) ? d2 : d1;
            return new SelectedPeriod(start.toString(), end.toString(), end.toString(), "CUSTOM_RANGE", tz, semantics);
        }
        if (isoDates.size() == 1 && (lower.contains("as of") || lower.contains("until") || lower.contains("till"))) {
            String date = isoDates.get(0);
            return new SelectedPeriod(date, date, date, "AS_OF_DATE", tz, TemporalSemantics.POINT_IN_TIME_BALANCE);
        }
        if (isoDates.size() == 1) {
            String date = isoDates.get(0);
            return new SelectedPeriod(date, date, date, "CUSTOM_DATE", tz, semantics);
        }

        if (lower.contains("yesterday") || message.contains("काल") || message.contains("कल")) {
            LocalDate y = today.minusDays(1);
            return new SelectedPeriod(y.toString(), y.toString(), y.toString(), "YESTERDAY", tz, semantics);
        }
        if (lower.contains("today") || message.contains("आज") || message.contains("आजचे") || message.contains("आजचा")) {
            return new SelectedPeriod(today.toString(), today.toString(), today.toString(), "TODAY", tz, semantics);
        }
        if (lower.contains("last week") || message.contains("मागील आठवडा") || message.contains("पिछले हफ्ते")) {
            LocalDate thisMonday = today.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
            LocalDate lastMonday = thisMonday.minusWeeks(1);
            LocalDate lastSunday = thisMonday.minusDays(1);
            return new SelectedPeriod(lastMonday.toString(), lastSunday.toString(), lastSunday.toString(), "LAST_WEEK", tz, semantics);
        }
        if (lower.contains("this week") || message.contains("हा आठवडा") || message.contains("इस हफ्ते")) {
            LocalDate monday = today.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
            return new SelectedPeriod(monday.toString(), today.toString(), today.toString(), "THIS_WEEK", tz, semantics);
        }
        if (lower.contains("last month") || message.contains("मागील महिना") || message.contains("मागील महिन्या") || message.contains("पिछले महीने")) {
            LocalDate first = today.minusMonths(1).withDayOfMonth(1);
            LocalDate last = first.withDayOfMonth(first.lengthOfMonth());
            TemporalSemantics monthSem = semantics == TemporalSemantics.CURRENT_BALANCE
                    ? TemporalSemantics.POINT_IN_TIME_BALANCE
                    : semantics;
            return new SelectedPeriod(first.toString(), last.toString(), last.toString(), "LAST_MONTH", tz, monthSem);
        }
        if (lower.contains("this month") || message.contains("हा महिना") || message.contains("या महिन्या") || message.contains("इस महीने")) {
            LocalDate first = today.withDayOfMonth(1);
            return new SelectedPeriod(first.toString(), today.toString(), today.toString(), "THIS_MONTH", tz, semantics);
        }
        return null;
    }
}

