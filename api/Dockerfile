# Build context: the repository root (the image packs web/ into the jar's static folder).
# Fully-qualified image names: podman on the VM has no default registry.
FROM docker.io/library/eclipse-temurin:26-jdk AS build
ARG GIT_SHA=dev
WORKDIR /src/api
COPY api/.mvn .mvn
COPY api/mvnw api/pom.xml ./
COPY api/src/main src/main
COPY web /src/web
# Tests are not run in the image build: CI runs them on every pull request.
RUN ./mvnw -q -B -Dmaven.test.skip=true -Dbuild.commit="${GIT_SHA}" package

FROM docker.io/library/eclipse-temurin:26-jre
WORKDIR /app
COPY --from=build /src/api/target/*.jar app.jar
USER nobody
EXPOSE 8080
ENTRYPOINT ["java", "-jar", "app.jar"]
