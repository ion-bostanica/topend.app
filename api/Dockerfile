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
RUN ./mvnw -q -B -Dmaven.test.skip=true -Dbuild.commit="${GIT_SHA}" package \
    && cp target/*.jar app.jar && java -Djarmode=tools -jar app.jar extract --destination /extracted

FROM docker.io/library/eclipse-temurin:26-jre
WORKDIR /app
COPY --from=build /extracted/lib lib
COPY --from=build /extracted/app.jar app.jar
# The training run writes the JVM's cache of loaded and linked classes, on the JVM that uses it. It
# stops before the service listens or calls anything: no database, and invented values, not secrets.
RUN GOOGLE_CLIENT_ID=training GOOGLE_CLIENT_SECRET=training TOPEND_OWNER_SUB=training \
    java -XX:AOTCacheOutput=app.aot -Dspring.context.exit=onRefresh -jar app.jar
USER nobody
EXPOSE 8080
# A cache the JVM cannot use is ignored: the service then starts as without it.
ENTRYPOINT ["java", "-XX:AOTCache=app.aot", "-jar", "app.jar"]
