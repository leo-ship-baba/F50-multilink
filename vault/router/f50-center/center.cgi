#!/bin/sh
# Local authenticated facade. No user-supplied commands, hostnames or file paths.
PATH=/usr/sbin:/usr/bin:/sbin:/bin
umask 077
printf 'Content-Type: application/json\r\nCache-Control: no-store\r\n\r\n'
fail() { printf '{"ok":false,"error":"%s"}\n' "$1"; exit 0; }
ok() { echo '{"ok":true}'; exit 0; }
[ "$REQUEST_METHOD" = POST ] || fail auth
case "$CONTENT_TYPE" in application/json*) ;; *) fail auth;; esac
case "$CONTENT_LENGTH" in ''|*[!0-9]*) fail auth;; esac
[ "$CONTENT_LENGTH" -le 2048 ] || fail invalid
body=$(head -c "$CONTENT_LENGTH")
field() { printf '%s' "$body" | jsonfilter -e "$1" 2>/dev/null; }
sid=$(field '@.sid')
case "$sid" in *[!0-9a-f]*|00000000000000000000000000000000) fail auth;; esac
[ "${#sid}" -eq 32 ] || fail auth
allowed=$(ubus -t 2 call session access "{\"ubus_rpc_session\":\"$sid\",\"scope\":\"ubus\",\"object\":\"uci\",\"function\":\"commit\"}" | jsonfilter -e '@.access')
[ "$allowed" = true ] || fail auth
exec 8>/tmp/f50-center.lock
flock -w 2 8 || fail busy
op=$(field '@.op')
usb() { /usr/libexec/f50-hotspot status "$REMOTE_ADDR" | jsonfilter -e '@.usb' |grep -qx true; }
bool() { if "$@" >/dev/null 2>&1; then echo true; else echo false; fi; }
agh() { curl -fsS --noproxy '*' --max-time 3 -H 'Content-Type: application/json' "http://127.0.0.1:$(cat /etc/f50-center/http-port)/control/$1" --data-binary "$2"; }
get() { curl -fsS --noproxy '*' --max-time 3 "http://127.0.0.1:$(cat /etc/f50-center/http-port)/control/$1"; }
case "$op" in
 summary)
  printf '{"ok":true,"guard":%s,"vault":%s,"ad":%s,"remote":%s,"usage":%s,"usb":%s,"cell":%s}\n' \
   "$(bool /etc/init.d/f50-hotspot running)" "$(bool pidof f50vault)" "$(bool get status)" "$(bool pidof tailscaled)" "$(bool pidof nlbwmon)" "$(bool usb)" "$(ip -4 route show default|awk '/dev sipa/{ok=1} END{print ok?"true":"false"}')";;
 usage)
  data=$(nlbw -c json -g mac) || fail offline
  printf '{"ok":true,"usage":%s}\n' "$data";;
 ad)
  status=$(get status|jsonfilter -e '@.protection_enabled')
  case "$status" in true|false) ;; *) fail offline;; esac
  stats=$(get stats) || fail offline
  total=$(printf '%s' "$stats"|jsonfilter -e '@.num_dns_queries')
  count=$(printf '%s' "$stats"|jsonfilter -e '@.num_blocked_filtering')
  allow=$(get filtering/status |jsonfilter -e '@.user_rules[*]' | sed -n 's/^@@||\([a-z0-9.-]*\)\^$/\1/p' |awk '{printf "%s\"%s\"",NR>1?",":"",$0}')
  printf '{"ok":true,"status":{"protection_enabled":%s},"stats":{"num_dns_queries":%d,"num_blocked_filtering":%d},"allow":[%s]}\n' "$status" "$total" "$count" "$allow";;
 adOn|adOff)
  enabled=false; [ "$op" = adOn ] && enabled=true
  agh protection "{\"enabled\":$enabled}" >/dev/null || fail offline
  ok;;
 allow|denyRemove)
  domain=$(field '@.value.domain' |tr 'A-Z' 'a-z')
  case "$domain" in ''|*[!a-z0-9.-]*|.*|*.|*..*|-*|*-|*.-*|*-.*) fail invalid;; *.*) ;; *) fail invalid;; esac
  [ "${#domain}" -le 253 ] || fail invalid
  raw=$(get filtering/status) || fail offline
  # Keep unrelated custom rules intact, including their order.
  export domain op
  printf '%s' "$raw" | ucode -e '
    import * as fs from "fs";
    let data=json(fs.readfile("/dev/stdin")), r="@@||"+getenv("domain")+"^";
    if(type(data.user_rules)!="array") exit(1);
    let rules=filter(data.user_rules, x=>x!=r);
    if (getenv("op")=="allow") push(rules,r);
    printf("%J",{rules});' > /tmp/f50-center.rules || fail failed
  [ -s /tmp/f50-center.rules ] || fail failed
  agh filtering/set_rules '@/tmp/f50-center.rules' >/dev/null || fail failed
  rm -f /tmp/f50-center.rules
  ok;;
 remote)
  if ! pidof tailscaled >/dev/null; then echo '{"ok":true,"running":false}'; exit; fi
  data=$(tailscale status --json 2>/dev/null)
  state=$(printf '%s' "$data"|jsonfilter -e '@.BackendState')
  ip=$(printf '%s' "$data"|jsonfilter -e '@.TailscaleIPs[0]'|tr -cd '0-9.:a-f')
  url=$(printf '%s' "$data"|jsonfilter -e '@.AuthURL'|grep -E '^https://login\.tailscale\.com/[a-zA-Z0-9_/-]+$')
  printf '{"ok":true,"running":true,"online":%s,"ip":"%s","url":"%s"}\n' "$(bool test "$state" = Running)" "$ip" "$url";;
 tsOn)
  /etc/init.d/tailscale start || fail failed
  sleep 2
  pidof tailscaled >/dev/null || fail offline
  setsid tailscale up --accept-dns=false --accept-routes=false --timeout=60s </dev/null >/dev/null 2>&1 8>&- &
  sleep 2; ok;;
 tsOff) /etc/init.d/tailscale stop || fail failed; ok;;
 wifi)
  isusb=$(bool usb)
  . /usr/share/libubox/jshn.sh
  json_init
  json_add_boolean ok 1
  for attr in usb ready pending station; do
    case "$attr" in
      usb) test "$isusb" = true;;
      ready) /usr/libexec/f50-station check;;
      pending) test -f /etc/f50-center/next;;
      station) test -e /tmp/f50-station/active;;
    esac && json_add_boolean "$attr" 1 || json_add_boolean "$attr" 0
  done
  json_add_string ssid "$(cat /tmp/f50-station/ssid 2>/dev/null)"
  json_dump;;
 join)
  usb || fail usb
  /usr/libexec/f50-station check || fail unsafe
  ssid=$(field '@.value.ssid'); psk=$(field '@.value.psk')
  case "$ssid$psk" in *[[:cntrl:]]*) fail invalid;; esac
  [ -n "$ssid" ] && [ "${#ssid}" -le 32 ] && [ "${#psk}" -ge 8 ] && [ "${#psk}" -le 63 ] || fail invalid
  usb || fail usb
  printf '%s\n%s\n' "$ssid" "$psk" >/etc/f50-center/next.tmp && mv /etc/f50-center/next.tmp /etc/f50-center/next || fail failed
  /etc/init.d/f50-station enable || { rm -f /etc/f50-center/next; fail failed; }
  ok;;
 cancelJoin) rm -f /etc/f50-center/next; /etc/init.d/f50-station disable; ok;;
 leave) /usr/libexec/f50-station restore || fail failed; ok;;
 *) fail invalid;;
esac
