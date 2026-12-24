package app.topend.api.data;

import java.time.Instant;

import app.topend.api.data.adapter.in.web.BackupCopyController;
import app.topend.api.data.application.port.in.BackupCopyUseCase;
import app.topend.api.data.domain.BackupCopy;
import app.topend.api.security.ApiPathPrefix;
import app.topend.api.security.SecurityConfig;
import org.junit.jupiter.api.Test;
import org.mockito.BDDMockito;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webflux.test.autoconfigure.WebFluxTest;
import org.springframework.context.annotation.Import;
import org.springframework.security.test.web.reactive.server.SecurityMockServerConfigurers;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.reactive.server.WebTestClient;
import reactor.core.publisher.Mono;

@WebFluxTest(BackupCopyController.class)
@Import({ SecurityConfig.class, ApiPathPrefix.class })
class BackupCopyControllerTest {

	static final String OWNER_SUB = "100000000000000000001";

	@Autowired
	WebTestClient client;

	@MockitoBean
	BackupCopyUseCase copies;

	private WebTestClient.BodyContentSpec ownerReads(BackupCopy copy) {
		BDDMockito.given(this.copies.backupCopy()).willReturn(Mono.just(copy));
		return this.client
			.mutateWith(SecurityMockServerConfigurers.mockOidcLogin().idToken(token -> token.subject(OWNER_SUB)))
			.get()
			.uri("/api/data/backup-copy")
			.exchange()
			.expectStatus()
			.isOk()
			.expectBody();
	}

	@Test
	void theOwnerReadsTheTimeAndThatItIsLate() {
		ownerReads(new BackupCopy(Instant.parse("2026-12-20T03:10:00Z"), true)).jsonPath("$.lastCopy")
			.isEqualTo("2026-12-20T03:10:00Z")
			.jsonPath("$.late")
			.isEqualTo(true);
	}

	@Test
	void withoutACopyThereIsNoTime() {
		ownerReads(BackupCopy.noneYet()).jsonPath("$.lastCopy")
			.isEmpty()
			.jsonPath("$.late")
			.isEqualTo(true);
	}

	@Test
	void signedOutAndAnotherAccountAreRefused() {
		this.client.get().uri("/api/data/backup-copy").exchange().expectStatus().isUnauthorized();
		this.client
			.mutateWith(SecurityMockServerConfigurers.mockOidcLogin()
				.idToken(token -> token.subject("200000000000000000002")))
			.get()
			.uri("/api/data/backup-copy")
			.exchange()
			.expectStatus()
			.isUnauthorized();
		BDDMockito.then(this.copies).shouldHaveNoInteractions();
	}

}
