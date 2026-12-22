package app.topend.api.nutrition.adapter.out.ai;

import java.nio.charset.StandardCharsets;
import java.util.List;

import app.topend.api.nutrition.adapter.out.fdc.FdcClient;
import app.topend.api.nutrition.adapter.out.fdc.FoodSearchTool;
import app.topend.api.nutrition.domain.ConsumptionProposal;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ClassPathResource;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

class ProposalAssemblerTest {

	private final RestClient.Builder builder = RestClient.builder();

	private final MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();

	private final FoodSearchTool tool = new FoodSearchTool(
			new FdcClient(builder, "https://api.nal.usda.gov/fdc", "test-api-key"));

	@BeforeEach
	void searchApple() throws Exception {
		String json = new String(new ClassPathResource("fdc/search-response-full.json").getInputStream().readAllBytes(),
				StandardCharsets.UTF_8);
		server.expect(requestTo(org.hamcrest.Matchers.startsWith("https://api.nal.usda.gov/fdc/v1/foods/search")))
			.andRespond(withSuccess(json, MediaType.APPLICATION_JSON));
		tool.searchFoods(List.of("apple"));
	}

	@Test
	void computesTotalsInJavaFromThePickedCandidate() {
		ExtractedMeal meal = new ExtractedMeal(
				List.of(new ExtractedMeal.Item("Red apple", 1750340L, 150, "g", 0.9)), 0.85);

		ConsumptionProposal proposal = ProposalAssembler.assemble(meal, tool);

		assertThat(proposal.confidence()).isEqualTo(0.85);
		ConsumptionProposal.Item apple = proposal.items().getFirst();
		assertThat(apple.name()).isEqualTo("Red apple");
		assertThat(apple.fdcId()).isEqualTo(1750340L);
		assertThat(apple.quantity()).isEqualTo(150);
		assertThat(apple.unit()).isEqualTo("g");
		assertThat(apple.confidence()).isEqualTo(0.9);
		assertThat(apple.kcal()).isEqualTo(96.0);
		assertThat(apple.macros().proteinG()).isEqualTo(0.29);
		assertThat(apple.macros().fat()).isEqualTo(new ConsumptionProposal.Fat(0.32, 0, 0, 0));
		assertThat(apple.macros().carbs()).isEqualTo(new ConsumptionProposal.Carbs(22.2, 18.3, 3.15, 0.08));
		assertThat(apple.micros()).containsExactly(new ConsumptionProposal.Micro("iron", 0.03, "MG"),
				new ConsumptionProposal.Micro("calcium", 7.5, "MG"),
				new ConsumptionProposal.Micro("potassium", 156.0, "MG"));
	}

	@Test
	void unmatchedOrUnknownFoodsKeepZeroNutrientsAndNoFdcId() {
		ExtractedMeal meal = new ExtractedMeal(List.of(new ExtractedMeal.Item("Kimchi", null, 40, "g", 0.4),
				new ExtractedMeal.Item("Guess", 123L, 40, "g", 0.4)), 0.5);

		ConsumptionProposal proposal = ProposalAssembler.assemble(meal, tool);

		assertThat(proposal.items()).allSatisfy(item -> {
			assertThat(item.fdcId()).isNull();
			assertThat(item.kcal()).isZero();
			assertThat(item.macros().proteinG()).isZero();
			assertThat(item.micros()).isEmpty();
			assertThat(item.quantity()).isEqualTo(40);
		});
	}

	@Test
	void liquidFollowsFromTheUnit() {
		ExtractedMeal meal = new ExtractedMeal(List.of(new ExtractedMeal.Item("Milk", null, 200, "ml", 0.8),
				new ExtractedMeal.Item("Bread", null, 40, "g", 0.8)), 0.8);

		assertThat(ProposalAssembler.assemble(meal, tool).items()).extracting(ConsumptionProposal.Item::liquid)
			.containsExactly(true, false);
	}

}
