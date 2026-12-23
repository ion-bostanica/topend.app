package app.topend.api.nutrition.application;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.UUID;
import java.util.concurrent.TimeoutException;

import app.topend.api.nutrition.application.port.in.ConsumptionUseCase;
import app.topend.api.nutrition.application.port.out.MealStore;
import app.topend.api.nutrition.application.port.out.PhotoStore;
import app.topend.api.nutrition.application.port.out.ProposalStore;
import app.topend.api.nutrition.application.port.out.VisionExtractionPort;
import app.topend.api.nutrition.domain.AiError;
import app.topend.api.nutrition.domain.ConsumptionProposal;
import app.topend.api.nutrition.domain.Meal;
import app.topend.api.nutrition.domain.MealProposal;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import reactor.core.publisher.Mono;

/**
 * Proposals are stored apart from meals; a meal exists only once the owner confirms (R13,
 * R14). The meal takes its proposal's id, so one proposal can only ever give one meal, and a
 * proposal is marked confirmed only after its meal is stored. The service times every AI call and fails it past {@link #CEILING} (R17, R70).
 */
@Service
public class ConsumptionService implements ConsumptionUseCase {

	public static final Duration CEILING = Duration.ofSeconds(60);

	private final VisionExtractionPort extractionPort;

	private final ProposalStore proposals;

	private final MealStore meals;

	private final PhotoStore photos;

	private final Duration ceiling;

	private final Clock clock;

	@Autowired
	public ConsumptionService(VisionExtractionPort extractionPort, ProposalStore proposals, MealStore meals,
			PhotoStore photos) {
		this(extractionPort, proposals, meals, photos, CEILING, Clock.systemUTC());
	}

	public ConsumptionService(VisionExtractionPort extractionPort, ProposalStore proposals, MealStore meals,
			PhotoStore photos, Duration ceiling, Clock clock) {
		this.extractionPort = extractionPort;
		this.proposals = proposals;
		this.meals = meals;
		this.photos = photos;
		this.ceiling = ceiling;
		this.clock = clock;
	}

	@Override
	public Mono<MealProposal> proposeFromPhoto(byte[] photo, String mimeType, Instant takenAt, String author) {
		return timed(this.extractionPort.extract(photo, mimeType))
			.flatMap(timed -> this.photos.save(photo)
				.flatMap(photoId -> this.proposals
					.save(proposal(MealProposal.Source.photo, timed, photoId, null, takenAt, author))));
	}

	@Override
	public Mono<MealProposal> proposeFromText(String text, String author) {
		return timed(this.extractionPort.extractFromText(text)).flatMap(
				timed -> this.proposals.save(proposal(MealProposal.Source.typed, timed, null, text, null, author)));
	}

	@Override
	public Mono<Void> reject(String proposalId) {
		return unconfirmed(proposalId)
			.flatMap(proposal -> this.meals.findById(proposal.id())
				.flatMap(meal -> alreadyConfirmed(proposal))
				.switchIfEmpty(Mono.defer(() -> this.proposals.save(proposal.withStatus(MealProposal.Status.rejected)))))
			.then();
	}

	@Override
	public Mono<byte[]> photo(String photoId) {
		return this.photos.find(photoId).switchIfEmpty(Mono.error(() -> new NotFound("photo " + photoId)));
	}

	@Override
	public Mono<Meal> confirm(String proposalId, Instant eatenAt, List<ConsumptionProposal.Item> items,
			String author) {
		return unconfirmed(proposalId).flatMap(proposal -> {
			Instant now = this.clock.instant();
			Meal meal = Meal.confirm(proposal.id(), proposal, eatenAt != null ? eatenAt : now, items,
					author, now);
			return this.meals.save(meal)
				.flatMap(saved -> markConfirmed(proposal).thenReturn(saved))
				.switchIfEmpty(Mono.defer(() -> alreadyConfirmed(proposal).then(Mono.empty())));
		});
	}

	private Mono<MealProposal> markConfirmed(MealProposal proposal) {
		return this.proposals.save(proposal.withStatus(MealProposal.Status.confirmed));
	}

	private Mono<MealProposal> alreadyConfirmed(MealProposal proposal) {
		return markConfirmed(proposal)
			.then(Mono.error(() -> new Conflict("proposal " + proposal.id() + " is already a meal")));
	}

	@Override
	public Mono<Meal> correct(String mealId, Instant eatenAt, List<ConsumptionProposal.Item> items, String author) {
		return live(mealId).flatMap(meal -> this.proposals.findById(meal.proposalId())
			.map(MealProposal::totals)
			.defaultIfEmpty(Meal.Totals.ZERO)
			.flatMap(proposed -> next(meal.correct(eatenAt != null ? eatenAt : meal.eatenAt(), items, proposed,
					author, this.clock.instant()))));
	}

	@Override
	public Mono<Void> delete(String mealId, String author) {
		return stored(mealId).flatMap(meal -> meal.deleted() ? this.meals.completeHistory(meal)
				: next(meal.delete(author, this.clock.instant())).then());
	}

	private Mono<Meal> next(Meal version) {
		return this.meals.save(version)
			.switchIfEmpty(Mono.error(() -> new Conflict("meal " + version.id() + " was changed meanwhile")));
	}

	@Override
	public Mono<List<Day>> days(LocalDate from, LocalDate to, ZoneId zone) {
		if (to.isBefore(from)) {
			return Mono.error(new IllegalArgumentException("to is before from"));
		}
		return this.meals.findLive(from.atStartOfDay(zone).toInstant(), to.plusDays(1).atStartOfDay(zone).toInstant())
			.collectList()
			.map(found -> {
				Map<LocalDate, List<Meal>> byDate = new TreeMap<>();
				for (LocalDate date = from; !date.isAfter(to); date = date.plusDays(1)) {
					byDate.put(date, new ArrayList<>());
				}
				found.forEach(meal -> byDate.get(meal.eatenAt().atZone(zone).toLocalDate()).add(meal));
				return byDate.entrySet().stream().map(entry -> {
					Meal.Totals totals = entry.getValue()
						.stream()
						.map(Meal::totals)
						.reduce(Meal.Totals.ZERO, Meal.Totals::plus);
					return new Day(entry.getKey(), totals, List.copyOf(entry.getValue()));
				}).toList();
			});
	}

	@Override
	public Mono<AiError.Averages> aiError() {
		return this.meals.findAllLive()
			.collectList()
			.map(all -> new AiError.Averages(average(all, MealProposal.Source.photo),
					average(all, MealProposal.Source.typed)));
	}

	private static AiError.Average average(List<Meal> all, MealProposal.Source source) {
		return AiError.Average.of(all.stream()
			.filter(meal -> meal.source() == source && meal.aiError() != null)
			.map(Meal::aiError)
			.toList());
	}

	private Mono<MealProposal> unconfirmed(String proposalId) {
		return this.proposals.findById(proposalId)
			.switchIfEmpty(Mono.error(() -> new NotFound("proposal " + proposalId)))
			.flatMap(proposal -> proposal.status() == MealProposal.Status.unconfirmed ? Mono.just(proposal)
					: Mono.error(new Conflict("proposal " + proposalId + " is " + proposal.status())));
	}

	private Mono<Meal> live(String mealId) {
		return stored(mealId)
			.flatMap(meal -> meal.deleted() ? Mono.error(new Conflict("meal " + mealId + " is deleted"))
					: Mono.just(meal));
	}

	private Mono<Meal> stored(String mealId) {
		return this.meals.findById(mealId).switchIfEmpty(Mono.error(() -> new NotFound("meal " + mealId)));
	}

	private Mono<Timed> timed(Mono<VisionExtractionPort.Extraction> call) {
		return Mono.defer(() -> {
			long start = System.nanoTime();
			return call.defaultIfEmpty(new VisionExtractionPort.Extraction(null, null, 0))
				.timeout(this.ceiling)
				.map(extraction -> new Timed(extraction, Duration.ofNanos(System.nanoTime() - start).toMillis()));
		}).onErrorMap(TimeoutException.class, timeout -> new ProposalTimedOut());
	}

	private MealProposal proposal(MealProposal.Source source, Timed timed, String photoId, String text,
			Instant takenAt, String author) {
		ConsumptionProposal found = timed.extraction().proposal();
		List<ConsumptionProposal.Item> items = found == null || found.items() == null ? List.of() : found.items();
		return new MealProposal(UUID.randomUUID().toString(), source, this.extractionPort.provider(),
				timed.extraction().model(), timed.durationMs(), timed.extraction().tokens(),
				MealProposal.Status.unconfirmed, items, Meal.Totals.of(items), found == null ? 0 : found.confidence(),
				photoId, text, author, takenAt, this.clock.instant());
	}

	private record Timed(VisionExtractionPort.Extraction extraction, long durationMs) {

	}

}
