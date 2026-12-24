#!/bin/sh
# Run once on the Pi, from the folder the apps were copied to:  sh pi/setup.sh
# It starts the server now and at every start of the Pi, then lets your own Tailscale devices reach it over https.
set -e
FOLDER=$(cd "$(dirname "$0")/.." && pwd)
chmod 600 "$FOLDER/server/.env"
sed -e "s#USER#$(id -un)#" -e "s#FOLDER#$FOLDER#g" "$FOLDER/pi/lake.service" | sudo tee /etc/systemd/system/lake.service > /dev/null
sudo systemctl daemon-reload
sudo systemctl enable lake
sudo systemctl restart lake
sleep 2
systemctl is-active lake
sudo tailscale serve --bg 8770
tailscale serve status
