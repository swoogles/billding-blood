#!/usr/bin/env bash
# Builds the server for Linux (arm64) to out/billding-linux: compiles here, links in a container.
# Run without arguments. Blood calls this script back, with arguments, as its linker.
# x86_64, which Fly's machines use, hasn't been tried; it needs an x86_64 image with gcc.
set -euo pipefail
root="$(cd "$(dirname "$0")" && pwd)"
if [ $# -eq 0 ]; then
  cd "$root"
  mkdir -p out
  me="$root/linux.sh"
  BLOOD_DEV_CC="$me" BLOOD_RELEASE_CC="$me" BLOOD_CC="$me" "${BLOOD:-$HOME/.blood/bin/blood}" \
    build server --dev --opt s --target aarch64-unknown-linux-gnu -o out/billding-linux
  exit
fi
case " $* " in *" -c "*|*" -S "*|*" --version "*|*" -v "*) exec /usr/bin/clang "$@" ;; esac
args=()
for a in "$@"; do
  case "$a" in --target=*|-target|aarch64-unknown-linux-gnu|-fuse-ld=*|-B*) ;; *) args+=("$a") ;; esac
done
exec docker run --rm --network none -v "$root:$root" -w "$PWD" "${LINK_IMAGE:-catthehacker/ubuntu:act-20.04}" \
  gcc "${args[@]}" -lpthread -ldl -lm -lrt
