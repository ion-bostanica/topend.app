package app.topend.api.wearable.domain;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import static org.assertj.core.api.Assertions.assertThat;

class WatchKeyTest {

	@Test
	void spacesAroundItAreTrimmed() {
		WatchKey key = new WatchKey("  abc-123 \n");

		assertThat(key.value()).isEqualTo("abc-123");
		assertThat(key.wellFormed()).isTrue();
		assertThat(key).isEqualTo(new WatchKey("abc-123")).isNotEqualTo(new WatchKey("abc-124"));
	}

	@ParameterizedTest
	@ValueSource(strings = { "", "   ", "abc\n123", "abc\r\nX-Other: 1", "abc 123", "schlüssel", "abc\u0000" })
	void whatCannotBeAKeyIsNotWellFormed(String entered) {
		assertThat(new WatchKey(entered).wellFormed()).isFalse();
	}

	@Test
	void itNeverPrintsItself() {
		assertThat("" + new WatchKey("abc-123")).isEqualTo("[key]");
	}

}
