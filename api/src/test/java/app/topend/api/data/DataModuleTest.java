package app.topend.api.data;

import com.tngtech.archunit.core.domain.JavaClasses;
import com.tngtech.archunit.core.importer.ClassFileImporter;
import com.tngtech.archunit.core.importer.ImportOption;
import org.junit.jupiter.api.Test;

import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;

/** Features hand their records to the data module, never the other way round (ADR 0018). */
class DataModuleTest {

	private final JavaClasses app = new ClassFileImporter().withImportOption(new ImportOption.DoNotIncludeTests())
		.importPackages("app.topend.api");

	@Test
	void dataKnowsNoFeature() {
		noClasses().that()
			.resideInAPackage("app.topend.api.data..")
			.should()
			.dependOnClassesThat()
			.resideInAPackage("app.topend.api.nutrition..")
			.check(this.app);
	}

	@Test
	void nutritionWritesNeitherTheZipNorTheBackupMarker() {
		noClasses().that()
			.resideInAPackage("app.topend.api.nutrition..")
			.should()
			.dependOnClassesThat()
			.resideInAnyPackage("java.util.zip..", "java.nio.file..")
			.orShould()
			.dependOnClassesThat()
			.haveSimpleNameEndingWith("BackupEraser")
			.check(this.app);
	}

}
