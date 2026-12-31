package app.topend.api.dependency.adapter.in.web;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

import app.topend.api.dependency.application.port.in.DependencyUseCase.Counted;
import app.topend.api.dependency.application.port.in.DependencyUseCase.Tracks;
import app.topend.api.dependency.domain.Periods;
import app.topend.api.dependency.domain.Periods.Period;
import app.topend.api.dependency.domain.Runs;
import app.topend.api.dependency.domain.Runs.Run;
import app.topend.api.dependency.domain.TrackVersion;
import app.topend.api.dependency.domain.TrackVersion.Kind;
import app.topend.api.dependency.domain.TrackVersion.Per;

/** The tracks with their results; a track has the fields of its kind's result beside its own. */
final class TrackAnswers {

	private TrackAnswers() {
	}

	record TracksAnswer(LocalDate today, String zone, List<TrackAnswer> tracks) {

		static TracksAnswer of(Tracks tracks) {
			return new TracksAnswer(tracks.today(), tracks.zone(),
					tracks.tracks().stream().map(TracksAnswer::answer).toList());
		}

		private static TrackAnswer answer(Counted counted) {
			return counted.runs() != null ? StopAnswer.of(counted) : CutAnswer.of(counted);
		}

	}

	sealed interface TrackAnswer {
	}

	/** @param since where the running time starts; the open screen counts on from it */
	record StopAnswer(String id, String versionId, Kind kind, String name, String unit, Instant from,
			List<Integer> own, Double max, Per per, Instant ended, Instant since, boolean first, List<Run> earlier,
			long longest, Integer next, List<Integer> passed, long span, long clear) implements TrackAnswer {

		private static StopAnswer of(Counted counted) {
			TrackVersion track = counted.track().latest();
			Runs runs = counted.runs();
			return new StopAnswer(track.trackId(), track.id(), track.kind(), track.name(), track.unit(), track.from(),
					track.own(), track.max(), track.per(), counted.track().ended(), runs.since(), runs.first(),
					runs.earlier(), runs.longest(), runs.next(), runs.passed(), runs.span(), runs.clear());
		}

	}

	record CutAnswer(String id, String versionId, Kind kind, String name, String unit, Instant from,
			List<Integer> own, Double max, Per per, Instant ended, Running now, List<Period> past, Double late,
			Double early) implements TrackAnswer {

		private static CutAnswer of(Counted counted) {
			TrackVersion track = counted.track().latest();
			Periods periods = counted.periods();
			return new CutAnswer(track.trackId(), track.id(), track.kind(), track.name(), track.unit(), track.from(),
					track.own(), track.max(), track.per(), counted.track().ended(),
					new Running(periods.now().from(), periods.now().to(), periods.now().sum()), periods.past(),
					periods.late(), periods.early());
		}

	}

	/** Its maximum is the track's. */
	record Running(LocalDate from, LocalDate to, double sum) {
	}

}
