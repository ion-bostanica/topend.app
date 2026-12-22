package app.topend.api.nutrition.domain;

import java.time.Instant;
import java.util.List;

/**
 * An AI proposal, photo or typed, stored apart from meals (R14, ADR 0011). It stays
 * {@code unconfirmed} until the owner confirms it into a meal or rejects it; both are kept.
 */
public record MealProposal(String id, Source source, String provider, String model, long durationMs, long tokens,
		Status status, List<ConsumptionProposal.Item> items, Meal.Totals totals, double confidence, String photoId,
		String text, String author, Instant takenAt, Instant createdAt) {

	public enum Source {

		photo, typed

	}

	public enum Status {

		unconfirmed, confirmed, rejected

	}

	public MealProposal withStatus(Status next) {
		return new MealProposal(id, source, provider, model, durationMs, tokens, next, items, totals, confidence,
				photoId, text, author, takenAt, createdAt);
	}

}
