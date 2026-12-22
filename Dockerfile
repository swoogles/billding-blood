# Holds files already built on this Mac (./build.sh, then ./linux.sh): Blood isn't in the image.
# BASE needs x86_64 glibc 2.34 or newer and the usual CA certificates.
ARG BASE=gcr.io/distroless/base-debian13:nonroot
FROM ${BASE}
WORKDIR /app
COPY out/billding-linux-x86_64 /app/billding
COPY web/dist /app/web
ENV PORT=8080 WEB_DIR=/app/web
EXPOSE 8080
USER 65532
ENTRYPOINT ["/app/billding"]
