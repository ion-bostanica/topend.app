package app.topend.api.nutrition.application.port.out;

import app.topend.api.nutrition.domain.ConsumptionProposal;
import reactor.core.publisher.Mono;

public interface VisionExtractionPort {

	String EXTRACTION_PROMPT = """
			You are a nutrition extraction agent. Read the meal from the photo, or from the owner's own words when \
			there is no photo, and:
			1. Identify every distinct food and drink in it, estimating consumed quantity (g for solids, ml for liquids).
			2. Call the searchFoods tool ONCE with the names of all the foods together. It returns up to 3 \
			USDA FoodData Central candidates per name. Pick the best-matching candidate for each food and use its fdcId; \
			if none matches, leave fdcId null. Search again only for foods that got no good candidate.
			3. Do not compute nutrients: the service computes them from the fdcId and the quantity.
			4. Set a 0..1 confidence per item and overall.
			5. If there is no food or drink, return no items.""";

	Mono<Extraction> extract(byte[] image, String mimeType);

	Mono<Extraction> extractFromText(String text);

	String provider();

	/** The proposal, the model that answered and the tokens summed over every round of the loop (R17). */
	record Extraction(ConsumptionProposal proposal, String model, long tokens) {

	}

}
