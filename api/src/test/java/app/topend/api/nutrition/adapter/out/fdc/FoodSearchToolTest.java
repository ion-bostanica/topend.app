package app.topend.api.nutrition.adapter.out.fdc;

import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.Function;
import java.util.stream.IntStream;

import org.junit.jupiter.api.Test;
import org.springframework.ai.tool.execution.DefaultToolCallResultConverter;
import org.springframework.core.io.ClassPathResource;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.ExpectedCount;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.queryParam;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withServerError;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

class FoodSearchToolTest {

	private static final int TOOL_RESULT_BUDGET_PER_QUERY = 1_000;

	private final RestClient.Builder builder = RestClient.builder();

	private final MockRestServiceServer server = MockRestServiceServer.bindTo(builder)
		.ignoreExpectOrder(true)
		.build();

	private final FoodSearchTool tool = new FoodSearchTool(
			new FdcClient(builder, "https://api.nal.usda.gov/fdc", "test-api-key"));

	@Test
	void resolvesTheWholePlateInOneCallWithTopThreeSlimCandidates() throws Exception {
		expectSearch("apple", ExpectedCount.once());
		expectSearch("green apple", ExpectedCount.once());

		List<FoodSearchTool.FoodMatches> matches = tool.searchFoods(List.of("apple", "green apple"));

		server.verify();
		assertThat(matches).extracting(FoodSearchTool.FoodMatches::query).containsExactly("apple", "green apple");
		assertThat(matches).allSatisfy(match -> assertThat(match.candidates()).extracting(FoodCandidate::fdcId)
			.containsExactly(1750340L, 2344711L, 171688L));
		FoodCandidate foundation = matches.getFirst().candidates().getFirst();
		assertThat(foundation.description()).isEqualTo("Apples, red delicious, with skin, raw");
		assertThat(foundation.per100()).containsOnlyKeys("kcal", "protein_g", "fat_g", "carbs_g", "sugars_g",
				"fiber_g", "starch_g", "iron", "calcium", "potassium");
		assertThat(foundation.per100()).containsEntry("kcal", 64.0).containsEntry("sugars_g", 12.2);
		FoodCandidate survey = matches.getFirst().candidates().get(1);
		assertThat(survey.per100()).containsEntry("kcal", 61.0)
			.containsEntry("sugars_g", 10.4)
			.containsEntry("saturated_fat_g", 0.03)
			.containsEntry("vitamin_c", 4.6)
			.containsEntry("sodium", 1.0);
		assertThat(tool.candidate(171688L)).isPresent();
		assertThat(tool.candidate(9999001L)).isEmpty();
		assertThat(tool.candidate(null)).isEmpty();
	}

	@Test
	void serializedResultStaysUnderTheSizeBudget() throws Exception {
		expectSearch("apple", ExpectedCount.once());
		expectSearch("rice", ExpectedCount.once());

		List<FoodSearchTool.FoodMatches> matches = tool.searchFoods(List.of("apple", "rice"));
		String sentToModel = new DefaultToolCallResultConverter().convert(matches, List.class);

		assertThat(sentToModel).doesNotContain("nutrientName", "derivation", "Water", "Apple pie");
		assertThat(sentToModel.length()).isLessThan(2 * TOOL_RESULT_BUDGET_PER_QUERY);
	}

	@Test
	void aFailedSearchGivesNoCandidatesForThatFoodOnly() throws Exception {
		server.expect(requestTo(org.hamcrest.Matchers.containsString("query=kimchi")))
			.andRespond(withServerError());
		expectSearch("apple", ExpectedCount.once());

		List<FoodSearchTool.FoodMatches> matches = tool.searchFoods(List.of("kimchi", "apple"));

		assertThat(matches.getFirst().candidates()).isEmpty();
		assertThat(matches.get(1).candidates()).hasSize(3);
	}

	@Test
	void nineSearchesRunAtTheSameTimeAndAnswerInTheOrderOfTheQueries() {
		List<String> foods = foods(9);
		FoodSearchTool slow = new FoodSearchTool(stub(query -> {
			pause(200);
			return found(query);
		}));

		long start = System.nanoTime();
		List<FoodSearchTool.FoodMatches> matches = slow.searchFoods(foods);
		Duration took = Duration.ofNanos(System.nanoTime() - start);

		assertThat(took).isLessThan(Duration.ofMillis(900));
		assertThat(matches).extracting(FoodSearchTool.FoodMatches::query).containsExactlyElementsOf(foods);
		assertThat(matches).allSatisfy(match -> assertThat(match.candidates()).singleElement()
			.extracting(FoodCandidate::description)
			.isEqualTo(match.query()));
	}

	@Test
	void theSearchesOfOneCallAreBounded() {
		AtomicInteger running = new AtomicInteger();
		AtomicInteger most = new AtomicInteger();
		FoodSearchTool tool = new FoodSearchTool(stub(query -> {
			most.accumulateAndGet(running.incrementAndGet(), Math::max);
			pause(50);
			running.decrementAndGet();
			return found(query);
		}));

		assertThat(tool.searchFoods(foods(30))).hasSize(30);
		assertThat(most.get()).isBetween(2, FoodSearchTool.CONCURRENT_SEARCHES);
	}

	@Test
	void aSearchThatThrowsAndOneThatHangsLeaveTheOthers() {
		FoodSearchTool tool = new FoodSearchTool(stub(query -> switch (query) {
			case "food 2" -> throw new IllegalStateException("no body");
			case "food 5" -> {
				pause(20_000);
				yield found(query);
			}
			default -> found(query);
		}), Duration.ofMillis(300));

		long start = System.nanoTime();
		List<FoodSearchTool.FoodMatches> matches = tool.searchFoods(foods(9));

		assertThat(Duration.ofNanos(System.nanoTime() - start)).isLessThan(Duration.ofSeconds(3));
		assertThat(matches).extracting(FoodSearchTool.FoodMatches::query).containsExactlyElementsOf(foods(9));
		assertThat(matches).filteredOn(match -> match.candidates().isEmpty())
			.extracting(FoodSearchTool.FoodMatches::query)
			.containsExactly("food 2", "food 5");
	}

	private static List<String> foods(int count) {
		return IntStream.range(0, count).mapToObj(i -> "food " + i).toList();
	}

	private static List<FdcClient.FoodSearchResult> found(String query) {
		return List.of(new FdcClient.FoodSearchResult(query.hashCode(), query, "Foundation", List.of()));
	}

	private static FdcClient stub(Function<String, List<FdcClient.FoodSearchResult>> answer) {
		return new FdcClient(RestClient.builder(), "https://fdc.example.com", "test-api-key") {
			@Override
			public List<FoodSearchResult> search(String query) {
				return answer.apply(query);
			}
		};
	}

	private static void pause(long millis) {
		try {
			Thread.sleep(millis);
		}
		catch (InterruptedException stopped) {
			Thread.currentThread().interrupt();
			throw new IllegalStateException("stopped", stopped);
		}
	}

	private void expectSearch(String query, ExpectedCount count) throws Exception {
		String json = new String(new ClassPathResource("fdc/search-response-full.json").getInputStream().readAllBytes(),
				StandardCharsets.UTF_8);
		server.expect(count, requestTo(org.hamcrest.Matchers.startsWith("https://api.nal.usda.gov/fdc/v1/foods/search")))
			.andExpect(queryParam("query", query.replace(" ", "%20")))
			.andRespond(withSuccess(json, MediaType.APPLICATION_JSON));
	}

}
