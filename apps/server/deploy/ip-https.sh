#!/usr/bin/env bash
# 서울 EC2의 Session Manager 셸에 이 파일 전체를 붙여 넣거나 EC2에서 bash로 실행한다.
sudo bash <<'CUBESPACE_IP_HTTPS'
set -eu
read -r -p 'CloudFormation 출력 PublicIPv4: ' ip </dev/tty
if ! /usr/bin/node-22 -e 'process.exit(require("node:net").isIPv4(process.argv[1]) ? 0 : 1)' "$ip"; then
  echo 'PublicIPv4에는 IPv4 주소를 입력하세요.' >&2
  exit 1
fi
test "$(uname -m)" = aarch64
systemctl is-active --quiet cubespace
curl -fsS --max-time 5 http://127.0.0.1:8787/library >/dev/null

base=/opt/cubespace/ip-https
unit=/etc/systemd/system/cubespace-https.service
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
cd "$tmp"
cat > Caddyfile <<CONFIG
{
    default_sni $ip
    admin off
}
https://$ip {
    tls {
        issuer acme https://acme-v02.api.letsencrypt.org/directory {
            profile shortlived
            disable_tlsalpn_challenge
        }
    }
    reverse_proxy 127.0.0.1:8787
}
CONFIG
cat > cubespace-https.service <<'UNIT'
[Unit]
Description=CubeSpace public IP HTTPS proxy
After=network-online.target cubespace.service
Wants=network-online.target

[Service]
DynamicUser=yes
StateDirectory=cubespace-https
Environment=XDG_DATA_HOME=/var/lib/cubespace-https
Environment=XDG_CONFIG_HOME=/var/lib/cubespace-https
ExecStart=/opt/cubespace/ip-https/caddy run --config /opt/cubespace/ip-https/Caddyfile --adapter caddyfile
AmbientCapabilities=CAP_NET_BIND_SERVICE
CapabilityBoundingSet=CAP_NET_BIND_SERVICE
NoNewPrivileges=true
Restart=on-failure
RestartSec=5

[Install]
WantedBy=multi-user.target
UNIT
for pair in "Caddyfile:$base/Caddyfile" "cubespace-https.service:$unit"; do
  if test -e "${pair#*:}" && ! cmp -s "${pair%%:*}" "${pair#*:}"; then
    echo "기존 파일 확인 필요: ${pair#*:}" >&2
    exit 1
  fi
done
if ! systemctl is-active --quiet cubespace-https; then
  if test -n "$(ss -H -ltn '( sport = :80 or sport = :443 )')"; then
    echo '80 또는 443 포트를 사용하는 서비스가 있습니다. 기존 설정을 확인하세요.' >&2
    exit 1
  fi
fi
pkg=caddy_2.11.9_linux_arm64.tar.gz
curl --fail --silent --show-error --location "https://github.com/caddyserver/caddy/releases/download/v2.11.9/$pkg" -o "$pkg"
printf '%s  %s\n' 5e377cff994fc9362a6fcf695c53f226cfca3a3ef85bd3a3687cf252d6310165 "$pkg" | sha256sum -c -
tar -xzf "$pkg" caddy
./caddy validate --config Caddyfile --adapter caddyfile
install -d -m 0755 "$base"
if test -e "$base/caddy"; then
  cmp -s caddy "$base/caddy" || { echo '기존 Caddy 바이너리를 확인하세요.' >&2; exit 1; }
else
  install -m 0755 caddy "$base/caddy"
fi
install -m 0644 Caddyfile "$base/Caddyfile"
install -m 0644 cubespace-https.service "$unit"
systemctl daemon-reload
systemctl enable --now cubespace-https
# EC2 안에서 EIP로 되돌아가는 경로에 의존하지 않고 공인 인증서와 응답을 확인한다.
for attempt in {1..30}; do
  if curl -fsS --max-time 3 --connect-to "$ip:443:127.0.0.1:443" "https://$ip/library" -o library.json; then
    /usr/bin/node-22 -e 'const d = require("./library.json"); if (!d.version || !Array.isArray(d.frames) || !Array.isArray(d.skills)) process.exit(1); console.log("HTTPS OK", d.version)'
    exit 0
  fi
  sleep 3
done
echo '인증서 발급 상태 확인: sudo journalctl -u cubespace-https -n 30 --no-pager' >&2
exit 1
CUBESPACE_IP_HTTPS
