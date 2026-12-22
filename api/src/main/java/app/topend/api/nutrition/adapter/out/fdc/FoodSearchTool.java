package app.topend.api.nutrition.adapter.out.fdc;

import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;

import org.springframework.ai.tool.annotation.Tool;
import org.springframework.ai.tool.annotation.ToolParam;
import org.springframework.web.client.RestClientException;

/**
 * The food-search tool the model calls during one extraction. Spring AI turns this
 * into an Anthropic tool / OpenAI function definition — same code, both providers.
 * One instance per extraction: it keeps every candidate it returned, keyed by fdcId,
 * so the service computes nutrient totals without a second FDC call.
 */
public class FoodSearchTool {

	static final int CANDIDATES_PER_QUERY = 3;

	private final FdcClient fdcClient;

	private final Map<Long, FoodCandidate> returned = new ConcurrentHashMap<>();

	public FoodSearchTool(FdcClient fdcClient) {
		this.fdcClient = fdcClient;
	}

	@Tool(description = "Search USDA FoodData Central for every food on the plate in one call. Returns, per query, "
			+ "up to 3 candidate foods with their fdcId, description and per-100 g/ml nutrient values.")
	public List<FoodMatches> searchFoods(@ToolParam(
			description = "Plain food names, one per food, e.g. ['red apple', 'grilled chicken breast']") List<String> queries) {
		return queries.stream().map(this::search).toList();
	}

	private FoodMatches search(String query) {
		List<FdcClient.FoodSearchResult> results;
		try {
			results = fdcClient.search(query);
		}
		catch (RestClientException ex) {
			results = List.of();
		}
		List<FoodCandidate> candidates = (results == null ? List.<FdcClient.FoodSearchResult>of() : results).stream()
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
