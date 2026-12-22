package app.topend.api.nutrition.adapter.out.fdc;

import java.util.Arrays;
import java.util.List;

/**
 * The FDC nutrients a {@code ConsumptionProposal} fills, keyed by FDC nutrient id.
 * Energy falls back to the Atwater values Foundation foods carry instead of 1008.
 */
public enum FdcNutrient {

	KCAL("kcal", "KCAL", 1008, 2047, 2048),
	PROTEIN("protein_g", "G", 1003),
	FAT("fat_g", "G", 1004),
	SATURATED_FAT("saturated_fat_g", "G", 1258),
	MONO_FAT("mono_fat_g", "G", 1292),
	POLY_FAT("poly_fat_g", "G", 1293),
	CARBS("carbs_g", "G", 1005),
	SUGARS("sugars_g", "G", 2000, 1063),
	FIBER("fiber_g", "G", 1079),
	STARCH("starch_g", "G", 1009),
	IRON("iron", "MG", 1089),
	CALCIUM("calcium", "MG", 1087),
	POTASSIUM("potassium", "MG", 1092),
	SODIUM("sodium", "MG", 1093),
	VITAMIN_C("vitamin_c", "MG", 1162);

	public static final List<FdcNutrient> MICROS = List.of(IRON, CALCIUM, POTASSIUM, SODIUM, VITAMIN_C);

	private final String key;

	private final String unit;

	private final List<Long> fdcIds;

	FdcNutrient(String key, String unit, long... fdcIds) {
		this.key = key;
		this.unit = unit;
		this.fdcIds = Arrays.stream(fdcIds).boxed().toList();
	}

	public String key() {
		return key;
	}

	public String unit() {
		return unit;
	}

	List<Long> fdcIds() {
		return fdcIds;
	}

}
