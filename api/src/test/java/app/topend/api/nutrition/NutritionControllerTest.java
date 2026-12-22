package app.topend.api.nutrition;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;

import app.topend.api.nutrition.adapter.in.web.NutritionController;
import app.topend.api.nutrition.application.port.in.ConsumptionUseCase;
import app.topend.api.nutrition.domain.AiError;
import app.topend.api.nutrition.domain.ConsumptionProposal;
import app.topend.api.nutrition.domain.Meal;
import app.topend.api.nutrition.domain.MealProposal;
import app.topend.api.security.ApiPathPrefix;
import app.topend.api.security.SecurityConfig;
import org.junit.jupiter.api.Test;
import org.mockito.BDDMockito;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webflux.test.autoconfigure.WebFluxTest;
import org.springframework.context.annotation.Import;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.http.client.MultipartBodyBuilder;
import org.springframework.security.test.web.reactive.server.SecurityMockServerConfigurers;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.reactive.server.WebTestClient;
import org.springframework.web.reactive.function.BodyInserters;
import reactor.core.publisher.Mono;

@WebFluxTest(NutritionController.class)
@Import({ SecurityConfig.class, ApiPathPrefix.class })
class NutritionControllerTest {

	static final String OWNER_SUB = "100000000000000000001";

	static final Instant LUNCH = Instant.parse("2026-12-22T12:00:00Z");

	static final String ITEM_JSON = """
			{"name":"apple","fdcId":1750340,"quantity":182,"unit":"g","liquid":false,
			 "kcal":107,"macros":{"fat":{"totalG":0.3,"saturatedG":0,"monoG":0,"polyG":0},
			 "carbs":{"totalG":27,"sugarsG":21,"fiberG":4.8,"starchG":0},"proteinG":0.4},
			 "micros":[{"nutrientKey":"iron","amount":0.04,"unit":"MG"}],"confidence":0.95}""";

	@Autowired
	WebTestClient client;

	@MockitoBean
	ConsumptionUseCase consumptions;

	private WebTestClient owner() {
		return this.client
			.mutateWith(SecurityMockServerConfigurers.mockOidcLogin().idToken(token -> token.subject(OWNER_SUB)))
			.mutateWith(SecurityMockServerConfigurers.csrf());
	}

	private static ConsumptionProposal.Item appleItem() {
		return new ConsumptionProposal.Item("apple", 1750340L, 182, "g", false, 107,
				new ConsumptionProposal.Macros(new ConsumptionProposal.Fat(0.3, 0, 0, 0),
						new ConsumptionProposal.Carbs(27, 21, 4.8, 0), 0.4),
				List.of(new ConsumptionProposal.Micro("iron", 0.04, "MG")), 0.95);
	}

	private static MealProposal proposal(MealProposal.Source source, String photoId, List<ConsumptionProposal.Item> items) {
		return new MealProposal("p-1", source, "anthropic", "claude-haiku-4-5", 4321, 12000,
				MealProposal.Status.unconfirmed, items, Meal.Totals.of(items), 0.9, photoId,
				source == MealProposal.Source.typed ? "an apple" : null, OWNER_SUB, null, LUNCH);
	}

	private static Meal meal(int version) {
		List<ConsumptionProposal.Item> items = List.of(appleItem());
		return new Meal("m-1", "p-1", MealProposal.Source.photo, OWNER_SUB, LUNCH, version, items,
				Meal.Totals.of(items), new AiError(-180, 0, 0, 0), LUNCH, version > 1 ? LUNCH.plusSeconds(60) : null,
				false);
	}

	private static MultipartBodyBuilder photoBody(int size) {
		MultipartBodyBuilder body = new MultipartBodyBuilder();
		body.part("photo", new ByteArrayResource(new byte[size]) {
			@Override
			public String getFilename() {
				return "meal.jpg";
			}
		}).contentType(MediaType.IMAGE_JPEG);
		return body;
	}

	@Test
	void photoProposalIsCreatedWithItsCostAndPhotoUrl() {
		BDDMockito
			.given(this.consumptions.proposeFromPhoto(BDDMockito.any(), BDDMockito.eq("image/jpeg"),
					BDDMockito.eq(Instant.parse("2026-12-22T11:58:00Z")), BDDMockito.eq(OWNER_SUB)))
			.willReturn(Mono.just(proposal(MealProposal.Source.photo, "ph-1", List.of(appleItem()))));
		MultipartBodyBuilder body = photoBody(3);
		body.part("takenAt", "2026-12-22T11:58:00Z");

		owner().post()
			.uri("/api/nutrition/proposals")
			.contentType(MediaType.MULTIPART_FORM_DATA)
			.body(BodyInserters.fromMultipartData(body.build()))
			.exchange()
			.expectStatus()
			.isCreated()
			.expectBody()
			.jsonPath("$.id").isEqualTo("p-1")
			.jsonPath("$.source").isEqualTo("photo")
			.jsonPath("$.provider").isEqualTo("anthropic")
			.jsonPath("$.model").isEqualTo("claude-haiku-4-5")
			.jsonPath("$.durationMs").isEqualTo(4321)
			.jsonPath("$.tokens").isEqualTo(12000)
			.jsonPath("$.status").isEqualTo("unconfirmed")
			.jsonPath("$.photo").isEqualTo("/api/nutrition/photos/ph-1")
			.jsonPath("$.items[0].fdcId").isEqualTo(1750340)
			.jsonPath("$.totals.kcal").isEqualTo(107.0);
	}

	@Test
	void typedProposalHasTheSameShape() {
		BDDMockito.given(this.consumptions.proposeFromText("an apple", OWNER_SUB))
			.willReturn(Mono.just(proposal(MealProposal.Source.typed, null, List.of(appleItem()))));

		owner().post()
			.uri("/api/nutrition/proposals")
			.contentType(MediaType.APPLICATION_JSON)
			.bodyValue("{\"text\":\" an apple \"}")
			.exchange()
			.expectStatus()
			.isCreated()
			.expectBody()
			.jsonPath("$.source").isEqualTo("typed")
			.jsonPath("$.photo").doesNotExist()
			.jsonPath("$.items[0].name").isEqualTo("apple");
	}

	@Test
	void noFoodFoundIsCreatedWithoutItems() {
		BDDMockito.given(this.consumptions.proposeFromText("a chair", OWNER_SUB))
			.willReturn(Mono.just(proposal(MealProposal.Source.typed, null, List.of())));

		owner().post()
			.uri("/api/nutrition/proposals")
			.contentType(MediaType.APPLICATION_JSON)
			.bodyValue("{\"text\":\"a chair\"}")
			.exchange()
			.expectStatus()
			.isCreated()
			.expectBody()
			.jsonPath("$.items").isEmpty();
	}

	@Test
	void blankTextIsBadRequest() {
		owner().post()
			.uri("/api/nutrition/proposals")
			.contentType(MediaType.APPLICATION_JSON)
			.bodyValue("{\"text\":\"  \"}")
			.exchange()
			.expectStatus()
			.isBadRequest();
	}

	@Test
	void proposalPastTheCeilingIsGatewayTimeout() {
		BDDMockito.given(this.consumptions.proposeFromText("slow", OWNER_SUB))
			.willReturn(Mono.error(new ConsumptionUseCase.ProposalTimedOut()));

		owner().post()
			.uri("/api/nutrition/proposals")
			.contentType(MediaType.APPLICATION_JSON)
			.bodyValue("{\"text\":\"slow\"}")
			.exchange()
			.expectStatus()
			.isEqualTo(504);
	}

	@Test
	void photoPartMissingIsBadRequest() {
		MultipartBodyBuilder body = new MultipartBodyBuilder();
		body.part("other", "not a photo");

		owner().post()
			.uri("/api/nutrition/proposals")
			.contentType(MediaType.MULTIPART_FORM_DATA)
			.body(BodyInserters.fromMultipartData(body.build()))
			.exchange()
			.expectStatus()
			.isBadRequest();
	}

	@Test
	void oversizedPhotoIsPayloadTooLarge() {
		owner().post()
			.uri("/api/nutrition/proposals")
			.contentType(MediaType.MULTIPART_FORM_DATA)
			.body(BodyInserters.fromMultipartData(photoBody(11 * 1024 * 1024).build()))
			.exchange()
			.expectStatus()
			.isEqualTo(413);
	}

	@Test
	void rejectIsNoContentAndAnUnknownProposalIsNotFound() {
		BDDMockito.given(this.consumptions.reject("p-1")).willReturn(Mono.empty());
		BDDMockito.given(this.consumptions.reject("nope"))
			.willReturn(Mono.error(new ConsumptionUseCase.NotFound("proposal nope")));

		owner().post().uri("/api/nutrition/proposals/p-1/reject").exchange().expectStatus().isNoContent();
		owner().post().uri("/api/nutrition/proposals/nope/reject").exchange().expectStatus().isNotFound();
	}

	@Test
	void photoIsServedAsJpeg() {
		BDDMockito.given(this.consumptions.photo("ph-1")).willReturn(Mono.just(new byte[] { 9, 8, 7 }));

		owner().get()
			.uri("/api/nutrition/photos/ph-1")
			.exchange()
			.expectStatus()
			.isOk()
			.expectHeader()
			.contentType(MediaType.IMAGE_JPEG)
			.expectBody(byte[].class)
			.isEqualTo(new byte[] { 9, 8, 7 });
	}

	@Test
	void confirmTakesTheAuthorFromTheSessionNotTheBody() {
		BDDMockito
			.given(this.consumptions.confirm(BDDMockito.eq("p-1"), BDDMockito.eq(LUNCH), BDDMockito.anyList(),
					BDDMockito.eq(OWNER_SUB)))
			.willReturn(Mono.just(meal(1)));

		owner().post()
			.uri("/api/nutrition/meals")
			.contentType(MediaType.APPLICATION_JSON)
			.bodyValue("{\"proposalId\":\"p-1\",\"eatenAt\":\"2026-12-22T12:00:00Z\",\"author\":\"mallory\","
					+ "\"items\":[" + ITEM_JSON + "]}")
			.exchange()
			.expectStatus()
			.isCreated()
			.expectBody()
			.jsonPath("$.id").isEqualTo("m-1")
			.jsonPath("$.proposalId").isEqualTo("p-1")
			.jsonPath("$.author").isEqualTo(OWNER_SUB)
			.jsonPath("$.version").isEqualTo(1)
			.jsonPath("$.aiError.kcal").isEqualTo(-180.0)
			.jsonPath("$.changedAt").doesNotExist();
		BDDMockito.then(this.consumptions)
			.should()
			.confirm(BDDMockito.eq("p-1"), BDDMockito.eq(LUNCH), BDDMockito.anyList(), BDDMockito.eq(OWNER_SUB));
	}

	@Test
	void confirmWithoutItemsOrProposalIsBadRequestAndAConfirmedProposalIsConflict() {
		owner().post()
			.uri("/api/nutrition/meals")
			.contentType(MediaType.APPLICATION_JSON)
			.bodyValue("{\"proposalId\":\"p-1\",\"items\":[]}")
			.exchange()
			.expectStatus()
			.isBadRequest();
		owner().post()
			.uri("/api/nutrition/meals")
			.contentType(MediaType.APPLICATION_JSON)
			.bodyValue("{\"items\":[" + ITEM_JSON + "]}")
			.exchange()
			.expectStatus()
			.isBadRequest();

		BDDMockito.given(this.consumptions.confirm(BDDMockito.eq("p-2"), BDDMockito.any(), BDDMockito.anyList(),
				BDDMockito.any()))
			.willReturn(Mono.error(new ConsumptionUseCase.Conflict("proposal p-2 is confirmed")));
		owner().post()
			.uri("/api/nutrition/meals")
			.contentType(MediaType.APPLICATION_JSON)
			.bodyValue("{\"proposalId\":\"p-2\",\"items\":[" + ITEM_JSON + "]}")
			.exchange()
			.expectStatus()
			.isEqualTo(409);
	}

	@Test
	void correctionAnswersTheNewVersionAndDeleteIsNoContent() {
		BDDMockito
			.given(this.consumptions.correct(BDDMockito.eq("m-1"), BDDMockito.isNull(), BDDMockito.anyList(),
					BDDMockito.eq(OWNER_SUB)))
			.willReturn(Mono.just(meal(2)));
		BDDMockito.given(this.consumptions.delete("m-1", OWNER_SUB)).willReturn(Mono.empty());

		owner().put()
			.uri("/api/nutrition/meals/m-1")
			.contentType(MediaType.APPLICATION_JSON)
			.bodyValue("{\"items\":[" + ITEM_JSON + "]}")
			.exchange()
			.expectStatus()
			.isOk()
			.expectBody()
			.jsonPath("$.version").isEqualTo(2)
			.jsonPath("$.changedAt").isEqualTo("2026-12-22T12:01:00Z");
		owner().delete().uri("/api/nutrition/meals/m-1").exchange().expectStatus().isNoContent();
	}

	@Test
	void daysAnswerTotalsAndMealsPerDate() {
		Meal meal = meal(1);
		BDDMockito
			.given(this.consumptions.days(LocalDate.of(2026, 12, 22), LocalDate.of(2026, 12, 22),
					ZoneId.of("Europe/Bucharest")))
			.willReturn(Mono.just(List.of(new ConsumptionUseCase.Day(LocalDate.of(2026, 12, 22), meal.totals(),
					List.of(meal)))));

		owner().get()
			.uri("/api/nutrition/days?from=2026-12-22&to=2026-12-22&zone=Europe/Bucharest")
			.exchange()
			.expectStatus()
			.isOk()
			.expectBody()
			.jsonPath("$[0].date").isEqualTo("2026-12-22")
			.jsonPath("$[0].totals.kcal").isEqualTo(107.0)
			.jsonPath("$[0].meals[0].id").isEqualTo("m-1");
	}

	@Test
	void daysRejectAnUnknownZoneOrAReversedRange() {
		owner().get()
			.uri("/api/nutrition/days?from=2026-12-22&to=2026-12-22&zone=Mars/Base")
			.exchange()
			.expectStatus()
			.isBadRequest();
		owner().get()
			.uri("/api/nutrition/days?from=2026-12-22&to=2026-12-21&zone=UTC")
			.exchange()
			.expectStatus()
			.isBadRequest();
	}

	@Test
	void aiErrorSplitsPhotoAndTypedWithCounts() {
		BDDMockito.given(this.consumptions.aiError())
			.willReturn(Mono.just(new AiError.Averages(new AiError.Average(1, -180, 180),
					new AiError.Average(2, 25, 40))));

		owner().get()
			.uri("/api/nutrition/ai-error")
			.exchange()
			.expectStatus()
			.isOk()
			.expectBody()
			.jsonPath("$.photo.count").isEqualTo(1)
			.jsonPath("$.photo.meanKcal").isEqualTo(-180.0)
			.jsonPath("$.typed.count").isEqualTo(2)
			.jsonPath("$.typed.meanAbsKcal").isEqualTo(40.0);
	}

	@Test
	void everyEndpointNeedsTheOwnersSession() {
		record Call(HttpMethod method, String uri) {
		}
		List<Call> calls = List.of(new Call(HttpMethod.POST, "/api/nutrition/proposals"),
				new Call(HttpMethod.POST, "/api/nutrition/proposals/p-1/reject"),
				new Call(HttpMethod.GET, "/api/nutrition/photos/ph-1"),
				new Call(HttpMethod.POST, "/api/nutrition/meals"), new Call(HttpMethod.PUT, "/api/nutrition/meals/m-1"),
				new Call(HttpMethod.DELETE, "/api/nutrition/meals/m-1"),
				new Call(HttpMethod.GET, "/api/nutrition/days?from=2026-12-22&to=2026-12-22"),
				new Call(HttpMethod.GET, "/api/nutrition/ai-error"));
		WebTestClient anonymous = this.client.mutateWith(SecurityMockServerConfigurers.csrf());
		for (Call call : calls) {
			anonymous.method(call.method())
				.uri(call.uri())
				.contentType(MediaType.APPLICATION_JSON)
				.bodyValue("{}")
				.exchange()
				.expectStatus()
				.isUnauthorized();
		}
		BDDMockito.verifyNoInteractions(this.consumptions);
	}

}
