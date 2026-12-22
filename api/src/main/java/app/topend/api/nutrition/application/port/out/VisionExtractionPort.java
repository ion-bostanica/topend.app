package app.topend.api.nutrition.application.port.out;

import app.topend.api.nutrition.domain.ConsumptionProposal;
import reactor.core.publisher.Mono;

public interface VisionExtractionPort {

	String EXTRACTION_PROMPT = """
			You are a nutrition extraction agent. Look at the meal photo and:
			1. Identify every distinct food and drink on it, estimating consumed quantity (g for solids, ml for liquids).
			2. Call the searchFoods tool ONCE with the names of all the foods together. It returns up to 3 \
			USDA FoodData Central candidates per name. Pick the best-matching candidate for each food and use its fdcId; \
			if none matches, leave fdcId null. Search again only for foods that got no good candidate.
			3. Do not compute nutrients: the service computes them from the fdcId and the quantity.
			4. Set a 0..1 confidence per item and overall.""";

	Mono<ConsumptionProposal> extract(byte[] image, String mimeType);

	String provider();

}
