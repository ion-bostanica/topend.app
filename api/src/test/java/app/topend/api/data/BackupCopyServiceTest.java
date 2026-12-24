package app.topend.api.data;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.FileTime;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;

import app.topend.api.data.adapter.out.backup.FileBackupCopyStatus;
import app.topend.api.data.application.BackupCopyService;
import app.topend.api.data.domain.BackupCopy;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import static org.assertj.core.api.Assertions.assertThat;

class BackupCopyServiceTest {

	static final Instant NOW = Instant.parse("2026-12-23T12:00:00Z");

	@TempDir
	Path folder;

	private static BackupCopy read(String folder) {
		return new BackupCopyService(new FileBackupCopyStatus(folder), Clock.fixed(NOW, ZoneOffset.UTC)).backupCopy()
			.block(Duration.ofSeconds(5));
	}

	@ParameterizedTest
	@CsvSource({ "47, false", "48, true", "49, true" })
	void aCopyIsLateAfterTwoDays(long hours, boolean late) throws IOException {
		Instant arrived = NOW.minus(Duration.ofHours(hours));
		Path file = Files.createFile(this.folder.resolve("last-copy"));
		Files.setLastModifiedTime(file, FileTime.from(arrived));

		assertThat(read(this.folder.toString())).isEqualTo(new BackupCopy(arrived, late));
	}

	@Test
	void aFolderWithoutTheFileIsLateWithNoTime() {
		assertThat(read(this.folder.toString())).isEqualTo(new BackupCopy(null, true));
	}

	@Test
	void withoutAConfiguredFolderItIsNeverLate() {
		assertThat(read("")).isEqualTo(new BackupCopy(null, false));
	}

}
