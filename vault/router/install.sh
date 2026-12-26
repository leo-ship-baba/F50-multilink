#!/bin/sh
# Run manually only after checking the mounted SD card and confirming installation.
set -eu
cd "$(dirname "$0")"
[ "$#" = 3 ] && [ "$1" = "--install" ] || { echo "usage: sh install.sh --install /mnt/SD LAN_IP"; exit 2; }
[ "$(id -u)" = 0 ] && [ "$(uname -m)" = aarch64 ] && [ -f /etc/openwrt_release ] && [ -x /etc/rc.common ] || { echo "Requires OpenWrt arm64 with procd"; exit 2; }
[ ! -e /usr/libexec/f50vault ] && [ ! -e /etc/init.d/f50vault ] && [ ! -e /etc/f50vault ] || { echo "Existing deployment, do not overwrite"; exit 2; }
sha256sum -c SHA256SUMS
case "$3" in *[!0-9.]*|"") echo "Invalid address";exit 2;; esac
ip -4 addr show | awk '$1=="inet" { split($2,a,"/"); print a[1] }' | grep -Fx "$3" >/dev/null || { echo "LAN IP not present";exit 2; }
chmod 700 ./f50vault
./f50vault check "$2"
umask 077
mkdir -p /usr/libexec
mkdir /etc/f50vault
printf '%s\n' "$2" >/etc/f50vault/mount
printf '%s\n' "$3" >/etc/f50vault/lan
cp ./f50vault /usr/libexec/f50vault
cp ./f50vault.init /etc/init.d/f50vault
chmod 700 /etc/init.d/f50vault /usr/libexec/f50vault
/etc/init.d/f50vault start
echo "Started for this boot only. Inspect logread and /etc/f50vault/access privately."
