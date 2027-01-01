package app.topend.api.data;

import java.io.OutputStream;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;

import app.topend.api.data.adapter.in.web.DataController;
import app.topend.api.data.adapter.in.web.EraseController;
import app.topend.api.data.application.port.in.DataUseCase;
import app.topend.api.data.application.port.in.DataUseCase.Part;
import app.topend.api.data.application.port.in.EraseUseCase;
import app.topend.api.data.application.port.in.EraseUseCase.Erased;
import app.topend.api.data.application.port.in.EraseUseCase.Open;
import app.topend.api.data.application.port.in.EraseUseCase.Progress;
import app.topend.api.data.application.port.out.EraseLedger.Erase;
import app.topend.api.data.application.port.out.EraseLedger.State;
import app.topend.api.data.application.port.out.Records.Live;
import app.topend.api.security.ApiPathPrefix;
import app.topend.api.security.SecurityConfig;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.EnumSource;
import org.junit.jupiter.params.provider.MethodSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.BDDMockito;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webflux.test.autoconfigure.WebFluxTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.security.test.web.reactive.server.SecurityMockServerConfigurers;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.json.JsonCompareMode;
import org.springframework.test.web.reactive.server.WebTestClient;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

@WebFluxTest({ DataController.class, EraseController.class })
@Import({ SecurityConfig.class, ApiPathPrefix.class })
class DataControllerTest {

	static final String OWNER_SUB = "100000000000000000001";

	static final Instant ERASED_AT = Instant.parse("2026-12-22T12:00:00Z");

	@Autowired
	WebTestClient client;

	@MockitoBean
	DataUseCase data;

	@MockitoBean
	EraseUseCase erases;

	private WebTestClient owner() {
		return this.client
			.mutateWith(SecurityMockServerConfigurers.mockOidcLogin().idToken(token -> token.subject(OWNER_SUB)))
			.mutateWith(SecurityMockServerConfigurers.csrf());
	}

	@Test
	void exportIsAZipDownload() throws Exception {
		BDDMockito.willAnswer(call -> {
			OutputStream out = call.getArgument(0);
			out.write(new byte[] { 'P', 'K', 3, 4 });
			out.close();
			return null;
		}).given(this.data).export(BDDMockito.any());

		owner().get()
			.uri("/api/nutrition/export")
			.exchange()
			.expectStatus()
			.isOk()
			.expectHeader()
			.contentType("application/zip")
			.expectHeader()
			.valueEquals(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"topend-export.zip\"")
			.expectBody(byte[].class)
			.isEqualTo(new byte[] { 'P', 'K', 3, 4 });
	}

	@ParameterizedTest
	@ValueSource(strings = { "meals", "meals?confirm=", "meals?confirm=all", "all?confirm=meals", "sleep", "sleep?confirm=all",
			"heart?confirm=heart" })
	void withoutTheSamePartInConfirmNothingIsErased(String call) {
		owner().delete().uri("/api/nutrition/data/" + call).exchange().expectStatus().isBadRequest();

		BDDMockito.then(this.erases).shouldHaveNoInteractions();
	}

	private static Erased erased(Part part, Map<String, Long> counts, Progress progress) {
		return new Erased(new Erase("erase-1", part, ERASED_AT, ERASED_AT.plusSeconds(604_800), State.waiting, ERASED_AT,
				OWNER_SUB), counts, progress);
	}

	@Test
	void aConfirmedEraseAnswersWhatWasErasedAndUntilWhenItCanBeUndone() {
		BDDMockito.given(this.erases.erase(Part.meals, OWNER_SUB))
			.willReturn(Mono.just(erased(Part.meals, Map.of("meals", 2L, "photos", 1L), Progress.done)));

		owner().delete()
			.uri("/api/nutrition/data/meals?confirm=meals")
			.exchange()
			.expectStatus()
			.isOk()
			.expectBody()
			.json("""
					{"id": "erase-1", "part": "meals", "erasedAt": "2026-12-22T12:00:00Z",
					 "deleteAt": "2026-12-29T12:00:00Z", "erased": {"meals": 2, "photos": 1}}""",
					JsonCompareMode.STRICT);
	}

	@ParameterizedTest
	@EnumSource(names = { "care", "sleep", "dependency" })
	void aPartWithoutRecordsIsErasedToo(Part part) {
		BDDMockito.given(this.erases.erase(part, OWNER_SUB))
			.willReturn(Mono.just(erased(part, Map.of(), Progress.done)));

		owner().delete()
			.uri("/api/nutrition/data/" + part + "?confirm=" + part)
			.exchange()
			.expectStatus()
			.isOk()
			.expectBody()
			.json("{\"part\": \"" + part + "\", \"erased\": {}}");
	}

	@Test
	void workThatGoesOnByItselfIsAccepted() {
		BDDMockito.given(this.erases.erase(Part.all, OWNER_SUB))
			.willReturn(Mono.just(erased(Part.all, Map.of("meals", 1L), Progress.goesOnByItself)));
		BDDMockito.given(this.erases.undo("erase-1")).willReturn(Mono.just(Progress.goesOnByItself));
		BDDMockito.given(this.erases.deleteNow("erase-1")).willReturn(Mono.just(Progress.goesOnByItself));

		owner().delete()
			.uri("/api/nutrition/data/all?confirm=all")
			.exchange()
			.expectStatus()
			.isAccepted()
			.expectBody()
			.jsonPath("$.id")
			.isEqualTo("erase-1");
		owner().post().uri("/api/data/erases/erase-1/undo").exchange().expectStatus().isAccepted();
		owner().delete().uri("/api/data/erases/erase-1?confirm=erase-1").exchange().expectStatus().isAccepted();
	}

	@Test
	void theOpenErasesAreAListWithWhatWasAddedSince() {
		BDDMockito.given(this.erases.open())
			.willReturn(Flux.just(new Open("erase-1", Part.meals, ERASED_AT, ERASED_AT.plusSeconds(604_800),
					State.waiting, Live.ofMeals(2))));

		owner().get()
			.uri("/api/data/erases")
			.exchange()
			.expectStatus()
			.isOk()
			.expectBody()
			.json("""
					[{"id": "erase-1", "part": "meals", "erasedAt": "2026-12-22T12:00:00Z",
					  "deleteAt": "2026-12-29T12:00:00Z", "state": "waiting",
					  "added": {"plans": [], "bodyData": false, "meals": 2, "days": 0, "goals": [], "habits": [],
					            "privateEntries": 0, "rulesAndPlans": 0}}]""",
					JsonCompareMode.STRICT);
	}

	static Stream<Arguments> refusals() {
		return Stream.of(Arguments.of(new EraseUseCase.UnknownErase(), 404),
				Arguments.of(new EraseUseCase.AlreadyDeleted(), 410),
				Arguments.of(new EraseUseCase.GoesTheOtherWay(State.undoing), 409),
				Arguments.of(new EraseUseCase.StillErasing(), 503),
				Arguments.of(new EraseUseCase.BackupsNotReplaced(new IllegalStateException()), 503));
	}

	@ParameterizedTest
	@MethodSource("refusals")
	void aRefusalHasItsOwnStatus(RuntimeException refusal, int status) {
		BDDMockito.given(this.erases.undo("erase-1")).willReturn(Mono.error(refusal));
		BDDMockito.given(this.erases.deleteNow("erase-1")).willReturn(Mono.error(refusal));

		owner().post().uri("/api/data/erases/erase-1/undo").exchange().expectStatus().isEqualTo(status);
		owner().delete()
			.uri("/api/data/erases/erase-1?confirm=erase-1")
			.exchange()
			.expectStatus()
			.isEqualTo(status);
	}

	@Test
	void undoAndDeleteNowAnswerOkWhenDone() {
		BDDMockito.given(this.erases.undo("erase-1")).willReturn(Mono.just(Progress.done));
		BDDMockito.given(this.erases.deleteNow("erase-1")).willReturn(Mono.just(Progress.done));

		owner().post().uri("/api/data/erases/erase-1/undo").exchange().expectStatus().isOk();
		owner().delete().uri("/api/data/erases/erase-1?confirm=erase-1").exchange().expectStatus().isOk();
	}

	@Test
	void deleteNowNeedsTheIdInConfirm() {
		owner().delete().uri("/api/data/erases/erase-1").exchange().expectStatus().isBadRequest();
		owner().delete().uri("/api/data/erases/erase-1?confirm=erase-2").exchange().expectStatus().isBadRequest();

		BDDMockito.then(this.erases).shouldHaveNoInteractions();
	}

	static final List<String> CHANGES = List.of("DELETE /api/nutrition/data/all?confirm=all",
			"POST /api/data/erases/erase-1/undo", "DELETE /api/data/erases/erase-1?confirm=erase-1");

	private static void expect(WebTestClient client, String call, HttpStatus status) {
		String[] parts = call.split(" ");
		client.method(HttpMethod.valueOf(parts[0])).uri(parts[1]).exchange().expectStatus().isEqualTo(status);
	}

	@Test
	void signedOutIsRefused() {
		WebTestClient signedOut = this.client.mutateWith(SecurityMockServerConfigurers.csrf());
		expect(signedOut, "GET /api/nutrition/export", HttpStatus.UNAUTHORIZED);
		expect(signedOut, "GET /api/data/erases", HttpStatus.UNAUTHORIZED);
		CHANGES.forEach(call -> expect(signedOut, call, HttpStatus.UNAUTHORIZED));

		BDDMockito.then(this.data).shouldHaveNoInteractions();
		BDDMockito.then(this.erases).shouldHaveNoInteractions();
	}

	@Test
	void withoutTheCsrfTokenNothingChanges() {
		WebTestClient withoutToken = this.client
			.mutateWith(SecurityMockServerConfigurers.mockOidcLogin().idToken(token -> token.subject(OWNER_SUB)));
		CHANGES.forEach(call -> expect(withoutToken, call, HttpStatus.FORBIDDEN));

		BDDMockito.then(this.erases).shouldHaveNoInteractions();
	}

}
