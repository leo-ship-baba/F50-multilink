#!/bin/sh
# Inventory only. Do not mount, repartition or modify anything.
set -eu
echo "Kernel: $(uname -srm)"
for disk in /sys/block/mmcblk[0-9]; do
  [ -r "$disk/device/type" ] || continue
  printf '%s type=%s model=%s sectors=%s ro=%s\n' "${disk##*/}" "$(cat "$disk/device/type")" "$(cat "$disk/device/name")" "$(cat "$disk/size")" "$(cat "$disk/ro")"
  for part in "$disk"/mmcblk*p*; do
    [ ! -r "$part/size" ] || printf '  %s sectors=%s\n' "${part##*/}" "$(cat "$part/size")"
  done
done
awk '$1~/^\/dev\/mmcblk/ || $2=="/" || $2=="/overlay" {print $1,$2,$3,$4}' /proc/mounts
df -k | grep -E 'mmcblk|overlay| /tmp$' || :
[ -x /sbin/sysupgrade ] && echo "backup tool present"
[ -r /etc/ssl/certs/ca-certificates.crt ] && echo "HTTPS CA bundle present"
exit 0
