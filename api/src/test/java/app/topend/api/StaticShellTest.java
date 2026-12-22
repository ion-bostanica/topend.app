package app.topend.api;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webtestclient.autoconfigure.AutoConfigureWebTestClient;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseCookie;
import org.springframework.security.test.web.reactive.server.SecurityMockServerConfigurers.OidcLoginMutator;
import org.springframework.test.web.reactive.server.EntityExchangeResult;
import org.springframework.test.web.reactive.server.WebTestClient;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.reactive.server.SecurityMockServerConfigurers.mockOidcLogin;

/**
 * The packaged app and the API from one application context: the web app's files are served
 * from the jar's {@code static} folder beside {@code /api}.
 */
@SpringBootTest(properties = "management.health.mongodb.enabled=false")
@AutoConfigureWebTestClient
class StaticShellTest {

	static final String OWNER_SUB = "100000000000000000001";

	@Autowired
	WebTestClient client;

	@Test
	void rootWithoutASessionServesTheAppPage() {
		String page = this.client.get()
			.uri("/")
			.accept(MediaType.TEXT_HTML)
			.exchange()
			.expectStatus()
			.isOk()
			.expectHeader()
			.contentTypeCompatibleWith(MediaType.TEXT_HTML)
			.expectBody(String.class)
			.returnResult()
			.getResponseBody();
		assertThat(page).contains("manifest.webmanifest").contains("<html");
	}

	@Test
	void privacyPageIsServedWithoutASession() {
		String page = this.client.get()
			.uri("/privacy")
			.exchange()
			.expectStatus()
			.isOk()
			.expectHeader()
			.contentTypeCompatibleWith(MediaType.TEXT_HTML)
			.expectBody(String.class)
			.returnResult()
			.getResponseBody();
		assertThat(page).contains("single-owner").contains("backed up daily");
	}

	@Test
	void serviceWorkerAndManifestAreServedWithTheBuildCommit() {
		String worker = this.client.get()
			.uri("/sw.js")
			.exchange()
			.expectStatus()
			.isOk()
			.expectBody(String.class)
			.returnResult()
			.getResponseBody();
		assertThat(worker).contains("const CACHE = 'topend-").doesNotContain("@build.commit@");

		this.client.get().uri("/manifest.webmanifest").exchange().expectStatus().isOk();
	}

	@Test
	void webTestsAndNodeFilesAreNotPackaged() {
		this.client.get().uri("/package.json").exchange().expectStatus().value(status -> assertThat(status).isNotEqualTo(200));
		this.client.get().uri("/playwright.config.js").exchange().expectStatus().value(status -> assertThat(status).isNotEqualTo(200));
		this.client.get().uri("/tests/signin.spec.js").exchange().expectStatus().value(status -> assertThat(status).isNotEqualTo(200));
	}

	@Test
	void meWithoutASessionIsUnauthorized() {
		this.client.get().uri("/api/me").exchange().expectStatus().isUnauthorized();
	}

	@Test
	void healthAnswersWithoutASession() {
		this.client.get().uri("/actuator/health").exchange().expectStatus().isOk();
	}

	@Test
	void logoutNeedsTheCsrfTokenTheServiceSet() {
		EntityExchangeResult<byte[]> me = this.client.mutateWith(owner())
			.get()
			.uri("/api/me")
			.exchange()
			.expectStatus()
			.isOk()
			.expectBody()
			.returnResult();
		ResponseCookie xsrf = me.getResponseCookies().getFirst("XSRF-TOKEN");
		assertThat(xsrf).isNotNull();
		assertThat(xsrf.isHttpOnly()).isFalse();

		this.client.mutateWith(owner())
			.post()
			.uri("/logout")
			.cookie("XSRF-TOKEN", xsrf.getValue())
			.exchange()
			.expectStatus()
			.isForbidden();

		this.client.mutateWith(owner())
			.post()
			.uri("/logout")
			.cookie("XSRF-TOKEN", xsrf.getValue())
			.header("X-XSRF-TOKEN", xsrf.getValue())
			.exchange()
			.expectStatus()
			.isNoContent()
			.expectHeader()
			.doesNotExist(HttpHeaders.LOCATION);
	}

	private static OidcLoginMutator owner() {
		return mockOidcLogin().idToken(token -> token.subject(OWNER_SUB).claim("email", "owner@example.com"));
	}

}
