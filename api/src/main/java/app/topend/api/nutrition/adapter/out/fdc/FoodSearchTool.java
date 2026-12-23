package app.topend.api.nutrition.adapter.out.fdc;

import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;

import org.springframework.ai.tool.annotation.Tool;
import org.springframework.ai.tool.annotation.ToolParam;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;
import reactor.core.scheduler.Scheduler;
import reactor.core.scheduler.Schedulers;

/**
 * The food-search tool the model calls during one extraction. Spring AI turns this
 * into an Anthropic tool / OpenAI function definition — same code, both providers.
 * One instance per extraction: it keeps every candidate it returned, keyed by fdcId,
 * so the service computes nutrient totals without a second FDC call. The searches of one call
 * run at the same time on virtual threads; one that fails or passes the limit gives no candidates.
 */
public class FoodSearchTool {

	static final int CANDIDATES_PER_QUERY = 3;

	static final int CONCURRENT_SEARCHES = 10;

	static final Duration SEARCH_LIMIT = Duration.ofSeconds(3);

	private static final Scheduler SEARCHES = Schedulers
		.fromExecutorService(Executors.newVirtualThreadPerTaskExecutor(), "food-search");

	private final FdcClient fdcClient;

	private final Duration limit;

	private final Map<Long, FoodCandidate> returned = new ConcurrentHashMap<>();

	private final AtomicInteger searches = new AtomicInteger();

	private final AtomicLong searchNanos = new AtomicLong();

	public FoodSearchTool(FdcClient fdcClient) {
		this(fdcClient, SEARCH_LIMIT);
	}

	FoodSearchTool(FdcClient fdcClient, Duration limit) {
		this.fdcClient = fdcClient;
		this.limit = limit;
	}

	@Tool(description = "Search USDA FoodData Central for every food on the plate in one call. Returns, per query, "
			+ "up to 3 candidate foods with their fdcId, description and per-100 g/ml nutrient values.")
	public List<FoodMatches> searchFoods(@ToolParam(
			description = "Plain food names, one per food, e.g. ['red apple', 'grilled chicken breast']") List<String> queries) {
		long start = System.nanoTime();
		try {
			return Flux.fromIterable(queries).flatMapSequential(this::search, CONCURRENT_SEARCHES).collectList().block();
		}
		finally {
			this.searches.addAndGet(queries.size());
			this.searchNanos.addAndGet(System.nanoTime() - start);
		}
	}

	/** How many foods were searched during the extraction. */
	public int searches() {
		return this.searches.get();
	}

	/** How long the extraction waited for its searches. */
	public Duration searchTime() {
		return Duration.ofNanos(this.searchNanos.get());
	}

	private Mono<FoodMatches> search(String query) {
		return Mono.fromCallable(() -> results(query))
			.subscribeOn(SEARCHES)
			.timeout(limit, Mono.just(List.of()))
			.map(results -> matches(query, results));
	}

	private List<FdcClient.FoodSearchResult> results(String query) {
		try {
			List<FdcClient.FoodSearchResult> results = fdcClient.search(query);
			return results == null ? List.of() : results;
		}
		catch (RuntimeException failed) {
			return List.of();
		}
	}

	private FoodMatches matches(String query, List<FdcClient.FoodSearchResult> results) {
		List<FoodCandidate> candidates = results.stream()
			.limit(CANDIDATES_PER_QUERY)
			.map(FoodCandidate::from)
			.toList();
		candidates.forEach(candidate -> returned.put(candidate.fdcId(), candidate));
		return new FoodMatches(query, candidates);
	}

	/** A candidate this tool returned during the extraction; empty for an id the model did not get from it. */
	public Optional<FoodCandidate> candidate(Long fdcId) {
		return fdcId == null ? Optional.empty() : Optional.ofNullable(returned.get(fdcId));
	}

	public record FoodMatches(String query, List<FoodCandidate> candidates) {
	}

}
