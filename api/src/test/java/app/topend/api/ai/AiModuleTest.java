package app.topend.api.ai;

import com.tngtech.archunit.core.domain.JavaClasses;
import com.tngtech.archunit.core.importer.ClassFileImporter;
import com.tngtech.archunit.core.importer.ImportOption;
import org.junit.jupiter.api.Test;

import static com.tngtech.archunit.core.domain.JavaClass.Predicates.resideInAPackage;
import static com.tngtech.archunit.core.domain.JavaClass.Predicates.resideOutsideOfPackage;
import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;

/** The AI helpers serve every feature and know none. */
class AiModuleTest {

	private final JavaClasses app = new ClassFileImporter().withImportOption(new ImportOption.DoNotIncludeTests())
		.importPackages("app.topend.api");

	@Test
	void theHelpersKnowNoFeature() {
		noClasses().that()
			.resideInAPackage("app.topend.api.ai..")
			.should()
			.dependOnClassesThat(
					resideInAPackage("app.topend.api..").and(resideOutsideOfPackage("app.topend.api.ai..")))
			.check(this.app);
	}

}
