package app.topend.api.data.application;

import java.time.Clock;

import app.topend.api.data.application.port.in.BackupCopyUseCase;
import app.topend.api.data.application.port.out.BackupCopyStatus;
import app.topend.api.data.domain.BackupCopy;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import reactor.core.publisher.Mono;

@Service
public class BackupCopyService implements BackupCopyUseCase {

	private final BackupCopyStatus status;

	private final Clock clock;

	@Autowired
	public BackupCopyService(BackupCopyStatus status) {
		this(status, Clock.systemUTC());
	}

	public BackupCopyService(BackupCopyStatus status, Clock clock) {
		this.status = status;
		this.clock = clock;
	}

	@Override
	public Mono<BackupCopy> backupCopy() {
		if (!this.status.copiesAreMade()) {
			return Mono.just(BackupCopy.notMade());
		}
		return this.status.lastCopy()
			.map(lastCopy -> BackupCopy.arrived(lastCopy, this.clock.instant()))
			.defaultIfEmpty(BackupCopy.noneYet());
	}

}
