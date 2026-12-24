#!/bin/sh
# Run on the Pi:  sh pi/public.sh
# Restarts the apps locked down, checks them, and only then opens them to the internet through Tailscale Funnel.
# To close them to everyone but your own devices again:  sudo tailscale serve --bg 8770
set -e
FOLDER=$(cd "$(dirname "$0")/.." && pwd)
chmod 600 "$FOLDER/server/.env" "$FOLDER/server/data.db"
[ ! -f /etc/systemd/system/lake.service ] || sudo cp /etc/systemd/system/lake.service /etc/systemd/system/lake.service.before
sed -e "s#USER#$(id -un)#" -e "s#FOLDER#$FOLDER#g" "$FOLDER/pi/lake.service" | sudo tee /etc/systemd/system/lake.service > /dev/null
sudo systemctl daemon-reload
sudo systemctl restart lake
sleep 3
answer() { curl -s -o /dev/null -w '%{http_code}' -H 'X-Forwarded-For: 203.0.113.1' "http://127.0.0.1:8770$1"; }
for check in '200 /scripture/' '200 /api/me' '401 /api/state' '401 /api/usage' '403 /api/messages' '404 /server/.env' '404 /server/data.db'; do
  got=$(answer "${check#* }" || true)
  if [ "$got" != "${check%% *}" ]; then
    echo "Not opened: ${check#* } answered $got. The apps are back as they were."
    sudo cp /etc/systemd/system/lake.service.before /etc/systemd/system/lake.service
    sudo systemctl daemon-reload
    sudo systemctl restart lake
    exit 1
  fi
done
sudo tailscale funnel --bg 8770
echo 'Open. Anyone with the address can see the sign-in page; only people with the friends link can join.'
