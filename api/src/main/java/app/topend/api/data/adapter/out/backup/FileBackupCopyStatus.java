package app.topend.api.data.adapter.out.backup;

import java.nio.file.Files;
import java.nio.file.NoSuchFileException;
import java.nio.file.Path;
import java.time.Instant;

import app.topend.api.data.application.port.out.BackupCopyStatus;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Mono;
import reactor.core.scheduler.Schedulers;

/**
 * Reads the time of {@code last-copy}, which the copy script on the host writes after a copy
 * arrived, in a folder mounted read-only. With no folder configured (a local run) no copies
 * are made.
 */
@Component
public class FileBackupCopyStatus implements BackupCopyStatus {

	static final String LAST_COPY = "last-copy";

	private final Path folder;

	public FileBackupCopyStatus(@Value("${topend.backup.status-dir:}") String folder) {
		this.folder = folder.isBlank() ? null : Path.of(folder);
	}

	@Override
	public boolean copiesAreMade() {
		return this.folder != null;
	}

	@Override
	public Mono<Instant> lastCopy() {
		return Mono.fromCallable(() -> Files.getLastModifiedTime(this.folder.resolve(LAST_COPY)).toInstant())
			.onErrorComplete(NoSuchFileException.class)
			.subscribeOn(Schedulers.boundedElastic());
	}

}
