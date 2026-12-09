#!/usr/bin/env bash
# Installs the Swift 6.4.3 toolchain for Ubuntu 22.04/24.04 in ~/.cache/gi-toolchains without root (Apache-2.0, free).
# Verifies the release signature (Swift 6.x Release Signing Key, fingerprint 52BB7E3DE28A71BE22EC05FFEF80A866B47A981F).
# When the C development packages are missing and sudo is not available, builds a sysroot from the distribution's
# own .deb packages (apt-get download + dpkg -x) and prints the -sdk path to pass to swiftc (GI_SWIFT_SDK).
set -euo pipefail
V=6.4.3
FPR=52BB7E3DE28A71BE22EC05FFEF80A866B47A981F
D="$HOME/.cache/gi-toolchains"; mkdir -p "$D" && cd "$D"
. /etc/os-release
OS="ubuntu${VERSION_ID}"            # ubuntu22.04 | ubuntu24.04
F="swift-$V-RELEASE-$OS.tar.gz"
B="https://download.swift.org/swift-$V-release/${OS//./}/swift-$V-RELEASE"
[ -f "$F" ] || curl -fsSL -o "$F" "$B/$F"
curl -fsSL -o "$F.sig" "$B/$F.sig"
export GNUPGHOME=$(mktemp -d)
gpg -q --keyserver hkps://keyserver.ubuntu.com --recv-keys "$FPR"
gpg --status-fd 1 --verify "$F.sig" "$F" 2>/dev/null | grep -q "VALIDSIG $FPR" || { echo "signature check FAILED"; exit 1; }
echo "signature OK ($FPR)"
[ -d "swift-$V-RELEASE-$OS" ] || tar xzf "$F"
T="$D/swift-$V-RELEASE-$OS/usr"
echo "SWIFTC=$T/bin/swiftc"
if [ -f /usr/include/semaphore.h ] && ls /usr/lib/gcc/x86_64-linux-gnu/*/libgcc.a >/dev/null 2>&1; then echo "system C runtime present; no sysroot needed"; exit 0; fi
R="$D/sysroot-jammy"; W=$(mktemp -d); mkdir -p "$R"; cd "$W"
apt-get download libc6 libc6-dev libgcc-s1 libgcc-11-dev libstdc++6 libstdc++-11-dev linux-libc-dev libcrypt-dev >/dev/null
for d in *.deb; do dpkg -x "$d" "$R"; done
ln -sfn "$T/lib/swift" "$R/usr/lib/swift"
echo "GI_SWIFT_SDK=$R"
