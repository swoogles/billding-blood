#!/usr/bin/env bash
# Builds the server and migration runner for Linux: ./linux.sh [x86_64|aarch64]
# Fly runs x86_64, the default. Everything compiles on this Mac. x86_64 links here too, with Rust's
# ld.lld, against the C library in an x86_64 image that Docker already has. aarch64 links in a container.
# Blood calls this script back, with ARCH set, as its linker.
set -euo pipefail
root="$(cd "$(dirname "$0")" && pwd)"
if [ -z "${LINKING:-}" ]; then
  arch="${1:-x86_64}"
  case "$arch" in x86_64|aarch64) ;; *) echo "usage: $0 [x86_64|aarch64]" >&2; exit 2 ;; esac
  cd "$root"
  mkdir -p out/glibc
  if [ "$arch" = x86_64 ]; then
    for lib in libc.so.6 libm.so.6; do
      [ -s "out/glibc/$lib" ] || docker run --rm --network none --platform linux/amd64 --entrypoint cat \
        "${GLIBC_IMAGE:-billding-software:latest}" "/lib/x86_64-linux-gnu/$lib" > "out/glibc/$lib"
    done
    /usr/bin/clang --target=x86_64-unknown-linux-gnu -O2 -fPIC -fno-stack-protector -c linux/start.c -o out/glibc/start.o
  fi
  me="$root/linux.sh"
  LINKING="$arch" BLOOD_DEV_CC="$me" BLOOD_RELEASE_CC="$me" BLOOD_CC="$me" "${BLOOD:-$HOME/.blood/bin/blood}" \
    build server --dev --opt s --target "$arch-unknown-linux-gnu" -o "out/billding-linux-$arch"
  LINKING="$arch" BLOOD_DEV_CC="$me" BLOOD_RELEASE_CC="$me" BLOOD_CC="$me" "${BLOOD:-$HOME/.blood/bin/blood}" \
    build runner.main --dev --opt s --target "$arch-unknown-linux-gnu" -o "out/migrate-linux-$arch"
  exit
fi
case " $* " in *" -c "*|*" -S "*|*" --version "*|*" -v "*) exec /usr/bin/clang "$@" ;; esac
if [ "$LINKING" = x86_64 ]; then
  args=()
  # The image's libc.so.6 (glibc 2.34 and later) holds libm, libdl and libpthread too.
  for a in "$@"; do case "$a" in -lm|-ldl|-lpthread|-lrt|-fuse-ld=*|-B*) ;; *) args+=("$a") ;; esac; done
  lld="$(ls "$HOME"/.rustup/toolchains/*/lib/rustlib/*/bin/gcc-ld/ld.lld | head -1)"
  exec /usr/bin/clang "${args[@]}" -fuse-ld="$lld" -pie -nostdlib "$root/out/glibc/start.o" \
    "$root/out/glibc/libc.so.6" "$root/out/glibc/libm.so.6" -Wl,--dynamic-linker=/lib64/ld-linux-x86-64.so.2
fi
args=()
for a in "$@"; do
  case "$a" in --target=*|-target|aarch64-unknown-linux-gnu|-fuse-ld=*|-B*) ;; *) args+=("$a") ;; esac
done
exec docker run --rm --network none -v "$root:$root" -w "$PWD" "${LINK_IMAGE:-catthehacker/ubuntu:act-20.04}" \
  gcc "${args[@]}" -lpthread -ldl -lm -lrt
