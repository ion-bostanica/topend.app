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
# One start that stops before the service listens or calls anything: no database, and invented values,
# not secrets. A version that cannot start fails the build, and the running one stays up. Keep
# its other options the same as in ENTRYPOINT.
RUN GOOGLE_CLIENT_ID=check GOOGLE_CLIENT_SECRET=check TOPEND_OWNER_SUB=check \
    java -Dspring.context.exit=onRefresh -jar app.jar
EXPOSE 8080
ENTRYPOINT ["java", "-jar", "app.jar"]
