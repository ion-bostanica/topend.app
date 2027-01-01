package app.topend.api.planning;

import java.util.List;

import com.tngtech.archunit.core.domain.JavaClasses;
import com.tngtech.archunit.core.importer.ClassFileImporter;
import com.tngtech.archunit.core.importer.ImportOption;
import org.junit.jupiter.api.Test;

import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;

/** Planning never reads care or dependency tracking, and nothing knows it (ADR 0025). */
class PlanningModuleTest {

	private static final String MODULE = "app.topend.api.planning..";

	private static final JavaClasses APP = new ClassFileImporter().withImportOption(new ImportOption.DoNotIncludeTests())
		.importPackages("app.topend.api");

	@Test
	void itUsesNeitherCareNorDependencyTracking() {
		noClasses().that()
			.resideInAPackage(MODULE)
			.should()
			.dependOnClassesThat()
			.resideInAnyPackage("app.topend.api.care..", "app.topend.api.dependency..")
			.check(APP);
	}

	@Test
	void noOtherModuleKnowsIt() {
		noClasses().that()
			.resideOutsideOfPackage(MODULE)
			.should()
			.dependOnClassesThat()
			.resideInAPackage(MODULE)
			.check(APP);
	}

	@Test
	void onlyItsAdaptersKnowOtherFeaturesAndTheDataModule() {
		noClasses().that()
			.resideInAPackage(MODULE)
			.and()
			.resideOutsideOfPackage("app.topend.api.planning.adapter..")
			.should()
			.dependOnClassesThat()
			.resideInAnyPackage("app.topend.api.nutrition..", "app.topend.api.goals..", "app.topend.api.wearable..",
					"app.topend.api.data..", "org.springframework.data..", "com.mongodb..")
			.check(APP);
	}

	@Test
	void eachOtherFeatureIsReadInOneAdapterThroughItsUseCases() {
		for (String feature : List.of("goals", "nutrition", "wearable")) {
			noClasses().that()
				.resideInAPackage(MODULE)
				.and()
				.resideOutsideOfPackages("app.topend.api.planning.adapter.out." + feature + "..",
						"app.topend.api.planning.adapter.out.profile..", "app.topend.api.planning.adapter.in.nutrition..")
				.should()
				.dependOnClassesThat()
				.resideInAPackage("app.topend.api." + feature + "..")
				.check(APP);
			noClasses().that()
				.resideInAPackage("app.topend.api.planning.adapter.out..")
				.should()
				.dependOnClassesThat()
				.resideInAnyPackage("app.topend.api." + feature + ".application",
						"app.topend.api." + feature + ".application.port.out..", "app.topend.api." + feature + ".adapter..")
				.check(APP);
		}
	}

	@Test
	void theDayTypesComeFromTheStoresAlone() {
		noClasses().that()
			.resideInAPackage("app.topend.api.planning.adapter.in.nutrition..")
			.should()
			.dependOnClassesThat()
			.resideInAnyPackage("app.topend.api.planning.application", "app.topend.api.planning.application.port.in..",
					"app.topend.api.nutrition.application.port.in..")
			.check(APP);
	}

}
