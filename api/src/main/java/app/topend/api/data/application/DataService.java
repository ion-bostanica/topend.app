package app.topend.api.data.application;

import java.io.IOException;
import java.io.OutputStream;
import java.util.List;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

import app.topend.api.data.application.port.in.DataUseCase;
import app.topend.api.data.application.port.out.Records;
import app.topend.api.data.application.port.out.Records.Kind;
import app.topend.api.data.application.port.out.Records.Photo;
import org.springframework.stereotype.Service;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

/**
 * Every store that keeps owner records is a {@link Records}, so the export reaches each of them
 * (R68). Erased records are in no store, so they are not in the export (R105).
 */
@Service
public class DataService implements DataUseCase {

	private static final int BATCH = 16;

	private final List<Records> stores;

	private final JsonMapper json;

	public DataService(List<Records> stores, JsonMapper json) {
		this.stores = stores;
		this.json = json;
	}

	@Override
	public void export(OutputStream out) throws IOException {
		ZipOutputStream zip = new ZipOutputStream(out);
		for (Kind kind : this.stores.stream().flatMap(store -> store.kinds().stream()).toList()) {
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

}
