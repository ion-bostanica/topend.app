package app.topend.api.nutrition.adapter.out.backup;

import java.nio.file.Files;
import java.nio.file.NotDirectoryException;
import java.nio.file.Path;
import java.util.UUID;

import app.topend.api.nutrition.application.port.out.BackupEraser;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Mono;
import reactor.core.scheduler.Schedulers;

/**
 * Leaves an empty {@code *.marker} file in the folder shared with the host, where
 * {@code topend-erase.path} starts the dump that replaces the older archives. Each request has
 * its own file, so one made while a dump runs gets a dump of its own. With no folder
 * configured (a local run) there are no backups to replace.
 */
@Component
public class MarkerBackupEraser implements BackupEraser {

	private static final Logger log = LoggerFactory.getLogger(MarkerBackupEraser.class);

	private final Path folder;

	public MarkerBackupEraser(@Value("${topend.erase.marker-dir:}") String folder) {
		this.folder = folder.isBlank() ? null : Path.of(folder);
	}

	@Override
	public Mono<Void> check() {
		return blocking(() -> {
			if (this.folder != null && !(Files.isDirectory(this.folder) && Files.isWritable(this.folder))) {
				throw new NotDirectoryException(this.folder + " is not a writable folder");
			}
		});
	}

	@Override
	public Mono<Void> replaceBackups() {
		return blocking(() -> {
			if (this.folder == null) {
				log.warn("No erase marker folder configured: no backups to replace");
				return;
			}
			Files.createFile(this.folder.resolve(UUID.randomUUID() + ".marker"));
		});
	}

	private static Mono<Void> blocking(FileWork work) {
		return Mono.<Void>fromCallable(() -> {
			work.run();
			return null;
		}).subscribeOn(Schedulers.boundedElastic());
	}

	private interface FileWork {

		void run() throws Exception;

	}

}
