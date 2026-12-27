#!/bin/sh
# Run only from the extracted offline directory on the intended MU300.
set -eu
umask 077
cd "$(dirname "$0")"
here=$(pwd)
b=/etc/f50-center
fail() { echo "STOP: $*" >&2; exit 1; }
pkg() { apk --no-network --repositories-file /dev/null --repository "file://$here/base/packages.adb" --repository "file://$here/packages/packages.adb" "$@"; }
has() { apk info -e "$1" >/dev/null 2>&1; }
test -e /etc/openwrt_release && . /etc/openwrt_release || fail OpenWrt
[ "$DISTRIB_RELEASE:$DISTRIB_ARCH" = "$(cat target)" ] || fail 'OS or CPU mismatch'
[ -x /usr/libexec/rpcd/mu300dash ] && [ -x /usr/libexec/f50-hotspot ] || fail 'missing MU300 or previous hotspot guard'
[ -n "${SSH_CONNECTION:-}" ] || fail 'SSH required'
peer=${SSH_CONNECTION%% *}
usb() { /usr/libexec/f50-hotspot status "$peer" |jsonfilter -e '@.usb'|grep -qx true; }
# Include a reply over the same USB path before consulting the live bridge FDB.
echo "Target: $DISTRIB_RELEASE $DISTRIB_ARCH"
usb || fail 'USB management link not confirmed'
[ ! -e /tmp/f50-hotspot/plan ] && [ ! -e /tmp/f50-station/active ] || fail 'resume hotspot first'
[ -z "$(uci changes)" ] || fail 'uncommitted configuration'
pkgs='adguardhome nlbwmon tailscale wpa-cli'
rollback() {
    set +e
    errors=0
    echo 'Restoring DNS and previous guard'
    if [ -f "$b/dns-changed" ]; then
        if [ -s "$b/dhcp" ]; then
            cp -p "$b/dhcp" /etc/config/dhcp || errors=1
            uci -q revert dhcp
            /etc/init.d/dnsmasq restart || errors=1
        else
            errors=1
        fi
    fi
    for i in f50-station f50-seed tailscale nlbwmon adguardhome; do
        if [ -x /etc/init.d/$i ]; then
            /etc/init.d/$i disable >/dev/null 2>&1
            case "$i" in tailscale|nlbwmon|adguardhome) /etc/init.d/$i stop;; esac
        fi
    done
    rm -f /etc/f50-hotspot.conf
    if [ -s "$b/old-guard" ]; then
        cp -p "$b/old-guard" /usr/libexec/f50-hotspot.restore && mv /usr/libexec/f50-hotspot.restore /usr/libexec/f50-hotspot || errors=1
        /etc/init.d/f50-hotspot restart || errors=1
    fi
    rm -f /www/cgi-bin/f50-center /etc/init.d/f50-station /usr/libexec/f50-station /etc/init.d/f50-seed "$b/next"
    for name in $pkgs; do
        if has "$name" && ! grep -qx "$name" "$b/previous"; then pkg del "$name" || errors=1; fi
    done
    if [ -d /etc/adguardhome ]; then mv /etc/adguardhome "$b/after-adguard"; fi
    echo 'Backup retained in /etc/f50-center. Check output before retrying.'
    [ "$errors" = 0 ] || fail "rollback incomplete"
}
exec 5>/tmp/f50-center.install.lock
flock -n 5 || fail 'another import in progress'
if [ "$1" = rollback ]; then
    [ -f "$b/installed" ] && [ -s "$b/old-guard" ] || fail 'no installed snapshot'
    sha256sum -c "$b/after.sha256" || fail 'DNS settings changed since install; review before rollback'
    rollback
    mv "$b/installed" "$b/rolled-back"
    exit
fi
[ "$1" = check ] || [ "$1" = install ] || fail mode
[ ! -e "$b" ] || fail 'snapshot already exists; refusing overwrite'
for f in /etc/adguardhome /etc/adguardhome.yaml /etc/config/adguardhome /etc/config/tailscale /etc/tailscale /etc/config/nlbwmon /etc/init.d/f50-station /etc/init.d/f50-seed /www/cgi-bin/f50-center /usr/libexec/f50-station /etc/f50-hotspot.conf; do
    [ ! -e "$f" ] || fail "existing $f"
done
for name in adguardhome nlbwmon tailscale; do if has "$name"; then fail "existing $name"; fi; done
for name in curl flock jsonfilter ucode uci brctl nslookup; do command -v "$name" >/dev/null || fail "$name"; done
has kmod-tun && has kmod-nf-conntrack-netlink || fail 'missing kernel modules'
[ "$(df -k /tmp |awk 'END{print $4}')" -gt 65000 ] || fail 'tmp space'
[ "$(df -k /overlay |awk 'END{print $4}')" -gt 180000 ] || fail space
[ "$(awk '/MemAvailable:/{print $2}' /proc/meminfo)" -gt 250000 ] || fail memory
[ "$(uci -q get passwall.@global[0].enabled || echo 0)" = 0 ] || fail 'PassWall active'
[ "$(uci -q get passwall2.@global[0].enabled || echo 0)" = 0 ] || fail 'PassWall 2 active; check DNS integration first'
[ -z "$(uci -q get dhcp.@dnsmasq[0].server || :)" ] && [ "$(uci -q get dhcp.@dnsmasq[0].noresolv || echo 0)" = 0 ] || fail 'custom DNS upstream'
[ "$(uci -q get dhcp.@dnsmasq[0].port || echo 53)" = 53 ] || fail 'nonstandard DNS port'
[ "$(uci -q show dhcp|grep -c '=dnsmasq$')" = 1 ] || fail 'multiple DNS instances'
radio=$(uci -q show wireless|sed -n 's/^wireless\.\([^=]*\)=wifi-device$/\1/p')
ap=$(uci -q show wireless|sed -n 's/^wireless\.\([^=]*\)=wifi-iface$/\1/p')
[ -n "$ap" ] && [ "$(uci -q get "wireless.$ap.device")" = "$radio" ] && [ "$(uci -q get "wireless.$ap.mode")" = ap ] || fail 'wireless layout'
bridge=$(ip route get "$peer" |awk 'NR==1{for(i=1;i<NF;i++)if($i=="dev")print $(i+1)}')
wlan=$(iw dev|awk '/Interface/{print $2;exit}')
usbif=$(ls "/sys/class/net/$bridge/brif"|grep '^usb[0-9]*$'|head -1)
for var in "$bridge" "$radio" "$ap" "$wlan" "$usbif"; do case "$var" in ''|*[!a-zA-Z0-9_-]*) fail 'unexpected network layout';; esac; done
[ -d "/sys/class/net/$bridge/brif/$wlan" ] || fail 'hotspot inactive'
for feed in base packages; do
    # OpenWrt signs the index. apk validates archive digests against it.
    apk verify "$feed/packages.adb" || fail "index signature $feed"
done
pkg add --simulate $pkgs >simulate.log 2>&1 || { cat simulate.log; fail dependencies; }
cat simulate.log
if grep -Eiq 'upgrading|downgrading|purging|removing|untrusted|bad signature' simulate.log; then fail 'unsafe solver changes'; fi
# Ensure every selected archive can be retrieved locally before package hooks run.
mkdir -p verify
pkg fetch --output "$here/verify" $pkgs || fail 'missing offline packages'
echo 'Preflight passed'
[ "$1" = install ] || exit 0
mkdir "$b"
cp -p /etc/config/dhcp "$b/dhcp"
cp -p /usr/libexec/f50-hotspot "$b/old-guard"
: > "$b/previous"
for name in $pkgs; do if has "$name"; then echo "$name" >> "$b/previous"; fi; done
for cfg in wireless network firewall passwall2; do
    if [ -s /etc/config/$cfg ]; then cp -p "/etc/config/$cfg" "$b/$cfg"; fi
done
trap 'trap - EXIT HUP TERM INT; rollback; exit 1' EXIT HUP TERM INT
ports=$(awk 'FNR>1{split($2,a,":");print a[2]}' /proc/net/tcp* /proc/net/udp*)
nextport() {
    while echo "$ports"|grep -qx "$(printf %04X "$1")"; do set -- $(($1+1)); done
    echo "$1"
}
web=$(nextport 31600)
dns=$(nextport $((web+1)))
echo "$web" > "$b/http-port"
echo "$dns" > "$b/dns-port"
resolv=$(uci -q get dhcp.@dnsmasq[0].resolvfile || :)
{ if [ -r "$resolv" ]; then awk '$1=="nameserver"{print $2}' "$resolv"; fi; cat defaults; } |
awk -F. 'NF==4 && /^[0-9.]+$/ && $1!=0 && $1!=127 && !seen[$0]++ {print}' > "$b/resolvers"
one=$(sed -n '1p' "$b/resolvers"); two=$(sed -n '2p' "$b/resolvers")
[ -n "$two" ] || fail resolvers
mkdir -p /etc/adguardhome
sed -e "s/__HTTP__/$web/g;s/__DNS__/$dns/g;s/__UPSTREAM1__/$one/g;s/__UPSTREAM2__/$two/g" adguard.yaml >/etc/adguardhome/adguardhome.yaml
cp filters.txt /etc/adguardhome/f50-filter.txt
if ! has ca-bundle; then pkg add ca-bundle; fi
pkg add --no-scripts tailscale
pkg add $pkgs
/etc/init.d/tailscale disable || :
/etc/init.d/tailscale stop || :
if /etc/init.d/tailscale enabled || pidof tailscaled >/dev/null; then fail 'Tailscale unexpectedly enabled'; fi
uci set adguardhome.config.maxprocs=2
uci set adguardhome.config.memlimit=100663296
uci set adguardhome.config.work_dir=/var/lib/adguardhome
uci commit adguardhome
printf 'RADIO=%s\nAP_SEC=%s\nWLAN_IF=%s\nUSB_IF=%s\nBRIDGE_IF=%s\n' "$radio" "$ap" "$wlan" "$usbif" "$bridge" >/etc/f50-hotspot.conf
place() { cp "$1" "$2.new"; chmod 755 "$2.new"; mv "$2.new" "$2"; }
place seed.init /etc/init.d/f50-seed
/etc/init.d/f50-seed enable
/etc/init.d/f50-seed start
/etc/init.d/adguardhome enable
/etc/init.d/adguardhome restart
/etc/init.d/nlbwmon enable
/etc/init.d/nlbwmon restart
testad() { curl -fsS --max-time 3 --noproxy '*' "http://127.0.0.1:$web/control/$1"; }
i=0
until testad 'filtering/check_host?name=doubleclick.net' 2>/dev/null|grep -q FilteredBlackList; do
    i=$((i+1)); [ "$i" -lt 30 ] || fail 'filter failed to load'; sleep 1
done
nlbw -c json -g mac | jsonfilter -e '@.columns' >/dev/null || fail accounting
echo 'Pre-DNS USB check'
usb || fail usb
touch "$b/dns-changed"
uci set dhcp.@dnsmasq[0].noresolv=1
uci add_list "dhcp.@dnsmasq[0].server=127.0.0.1#$dns"
uci commit dhcp
/etc/init.d/dnsmasq restart
sleep 2
pidof dnsmasq >/dev/null || fail dnsmasq
# Verify the DNS path with a local blocked name, never depend on live mobile data.
before=$(testad stats|jsonfilter -e '@.num_blocked_filtering')
nslookup doubleclick.net 127.0.0.1 >/dev/null 2>&1 || :
sleep 2
after=$(testad stats|jsonfilter -e '@.num_blocked_filtering')
[ "$after" -gt "$before" ] || fail 'DNS filter path unverified'
place station /usr/libexec/f50-station
place station.init /etc/init.d/f50-station
place guard /usr/libexec/f50-hotspot
/etc/init.d/f50-hotspot restart
sleep 3
echo 'Final USB check'
usb || fail 'hotspot guard'
place center.cgi /www/cgi-bin/f50-center
sha256sum /etc/config/dhcp > "$b/after.sha256"
touch "$b/installed"
trap - EXIT HUP TERM INT
echo 'Installed. Tailscale is off. No reboot needed.'
