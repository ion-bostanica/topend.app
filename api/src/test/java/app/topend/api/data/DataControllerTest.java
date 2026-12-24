package app.topend.api.data;

import java.io.OutputStream;
import java.util.Map;

import app.topend.api.data.adapter.in.web.DataController;
import app.topend.api.data.application.port.in.DataUseCase;
import app.topend.api.data.application.port.in.DataUseCase.Part;
import app.topend.api.security.ApiPathPrefix;
import app.topend.api.security.SecurityConfig;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.BDDMockito;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webflux.test.autoconfigure.WebFluxTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.security.test.web.reactive.server.SecurityMockServerConfigurers;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.reactive.server.WebTestClient;
import reactor.core.publisher.Mono;

@WebFluxTest(DataController.class)
@Import({ SecurityConfig.class, ApiPathPrefix.class })
class DataControllerTest {

	static final String OWNER_SUB = "100000000000000000001";

	@Autowired
	WebTestClient client;

	@MockitoBean
	DataUseCase data;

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
	@ValueSource(strings = { "meals", "meals?confirm=", "meals?confirm=all", "all?confirm=meals", "sleep?confirm=sleep" })
	void withoutTheSamePartInConfirmNothingIsErased(String call) {
		owner().delete().uri("/api/nutrition/data/" + call).exchange().expectStatus().isBadRequest();

		BDDMockito.then(this.data).shouldHaveNoInteractions();
	}

	@Test
	void aConfirmedEraseAnswersWhatWasErased() {
		BDDMockito.given(this.data.erase(Part.meals))
			.willReturn(Mono.just(new DataUseCase.Erased(Map.of("meals", 2L, "photos", 1L))));

		owner().delete()
			.uri("/api/nutrition/data/meals?confirm=meals")
			.exchange()
			.expectStatus()
			.isOk()
			.expectBody()
			.jsonPath("$.erased.meals")
			.isEqualTo(2)
			.jsonPath("$.erased.photos")
			.isEqualTo(1);
	}

	@Test
	void careIsAPartThatCanBeErased() {
		BDDMockito.given(this.data.erase(Part.care)).willReturn(Mono.just(new DataUseCase.Erased(Map.of())));

		owner().delete()
			.uri("/api/nutrition/data/care?confirm=care")
			.exchange()
			.expectStatus()
			.isOk()
			.expectBody()
			.json("{\"erased\": {}}");
	}

	@Test
	void backupsThatCannotBeReplacedAreUnavailable() {
		BDDMockito.given(this.data.erase(Part.all))
			.willReturn(Mono.error(new DataUseCase.BackupsNotReplaced(new IllegalStateException())));

		owner().delete().uri("/api/nutrition/data/all?confirm=all").exchange().expectStatus().isEqualTo(503);
	}

	@Test
	void signedOutIsRefused() {
		this.client.get().uri("/api/nutrition/export").exchange().expectStatus().isUnauthorized();
		this.client.mutateWith(SecurityMockServerConfigurers.csrf())
			.delete()
			.uri("/api/nutrition/data/all?confirm=all")
			.exchange()
			.expectStatus()
			.isUnauthorized();
		BDDMockito.then(this.data).shouldHaveNoInteractions();
	}

}
