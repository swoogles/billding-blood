# Holds files already built on this Mac (./build.sh, then ./linux.sh): Blood isn't in the image.
# BASE needs x86_64 glibc 2.34 or newer and the usual CA certificates. ffmpeg makes the dancers' videos (dance_making),
# and curl moves them to and from the bucket without holding them in memory.
ARG BASE=debian:trixie-slim
FROM ${BASE}
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg curl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY out/billding-linux-x86_64 /app/billding
COPY out/migrate-linux-x86_64 /app/migrate
COPY migrations /app/migrations
COPY web/dist /app/web
ENV PORT=8080 WEB_DIR=/app/web FFMPEG=/usr/bin/ffmpeg
EXPOSE 8080
USER 65532
CMD ["/app/billding"]
