package app.topend.api.nutrition.adapter.out.fdc;

import java.nio.charset.StandardCharsets;
import java.util.List;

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

	private final MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();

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

	private void expectSearch(String query, ExpectedCount count) throws Exception {
		String json = new String(new ClassPathResource("fdc/search-response-full.json").getInputStream().readAllBytes(),
				StandardCharsets.UTF_8);
		server.expect(count, requestTo(org.hamcrest.Matchers.startsWith("https://api.nal.usda.gov/fdc/v1/foods/search")))
			.andExpect(queryParam("query", query.replace(" ", "%20")))
			.andRespond(withSuccess(json, MediaType.APPLICATION_JSON));
	}

}
