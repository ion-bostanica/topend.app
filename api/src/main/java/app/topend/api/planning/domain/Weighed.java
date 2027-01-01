package app.topend.api.planning.domain;

import java.time.LocalDate;

/** The body weight of a date. */
public record Weighed(LocalDate date, double kg) {
}
