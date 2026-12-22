package app.topend.api.nutrition.application;

import java.io.IOException;
import java.io.OutputStream;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

import app.topend.api.nutrition.application.port.in.NutritionDataUseCase;
import app.topend.api.nutrition.application.port.out.BackupEraser;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

/**
 * Every store that keeps owner records is a {@link Records}, so export and erasure reach each
 * of them (R68). An erase is logged by part and count only, never by content (R9).
 */
@Service
public class NutritionDataService implements NutritionDataUseCase {

	private static final Logger log = LoggerFactory.getLogger(NutritionDataService.class);

	private static final int BATCH = 16;

	private final List<Records> stores;

	private final BackupEraser backups;

	private final JsonMapper json;

	public NutritionDataService(List<Records> stores, BackupEraser backups, JsonMapper json) {
		this.stores = stores;
		this.backups = backups;
		this.json = json;
	}

	@Override
	public void export(OutputStream out) throws IOException {
		ZipOutputStream zip = new ZipOutputStream(out);
		for (Kind kind : kinds(Part.all)) {
			if (kind.photos()) {
				for (Object photo : kind.all().toIterable(1)) {
					zip.putNextEntry(new ZipEntry("photos/" + ((Photo) photo).id() + ".jpg"));
					zip.write(((Photo) photo).jpeg());
					zip.closeEntry();
				}
			}
			else {
				writeJson(zip, kind);
			}
		}
		zip.close();
	}

	private void writeJson(ZipOutputStream zip, Kind kind) throws IOException {
		zip.putNextEntry(new ZipEntry(kind.name() + ".json"));
		String separator = "[";
		for (Object each : kind.all().toIterable(BATCH)) {
			ObjectNode node = this.json.valueToTree(each);
			if (!node.has("source")) {
				node.put("source", "typed");
			}
			zip.write(separator.getBytes());
			zip.write(this.json.writeValueAsBytes(node));
			separator = ",\n";
		}
		zip.write((separator.equals("[") ? "[]" : "]").getBytes());
		zip.closeEntry();
	}

	@Override
	public Mono<Erased> erase(Part part) {
		Mono<Erased> whole = this.backups.check()
			.onErrorMap(BackupsNotReplaced::new)
			.then(Flux.fromIterable(kinds(part))
				.concatMap(kind -> kind.erase().map(count -> Map.entry(kind.name(), count)))
				.collectList())
			.flatMap(counts -> {
				Map<String, Long> erased = new LinkedHashMap<>();
				counts.forEach(count -> erased.put(count.getKey(), count.getValue()));
				log.info("Erased part={} records={}", part, erased.values().stream().mapToLong(Long::longValue).sum());
				return this.backups.replaceBackups()
					.onErrorMap(BackupsNotReplaced::new)
					.thenReturn(new Erased(erased));
			});
		// A closed browser cancels the request: the erase must still reach the backups.
		return Mono.fromFuture(whole::toFuture, true);
	}

	private List<Kind> kinds(Part part) {
		return this.stores.stream()
			.filter(store -> part.covers(store.part()))
			.flatMap(store -> store.kinds().stream())
			.toList();
	}

	/** A store of owner records, as export and erasure see it. */
	public interface Records {

		/** {@link Part#meals} or {@link Part#targets}. */
		Part part();

		List<Kind> kinds();

	}

	/**
	 * One kind of record: {@code name} is its file in the zip and its key in the erase count. A
	 * kind with {@code photos} set emits {@link Photo}s.
	 */
	public record Kind(String name, Flux<?> all, Mono<Long> erase, boolean photos) {

		public Kind(String name, Flux<?> all, Mono<Long> erase) {
			this(name, all, erase, false);
		}

	}

	public record Photo(String id, byte[] jpeg) {
	}

}
