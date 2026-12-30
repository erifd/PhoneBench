#!/bin/sh
# Xcode runs this after building with the "Phonebench" scheme. It asks Phonebench to install and open the app.
# Phonebench writes this file, so changes here are lost.
here=$(cd "$(dirname "$0")" && pwd)
# Do the work in the background, so Xcode doesn't wait. Not with nohup: macOS refuses it inside another nohup.
if [ "$1" != go ]; then
  (trap '' HUP; exec "$0" go) </dev/null >/dev/null 2>&1 &
  exit 0
fi

clean() { printf '%s' "$1" | sed 's/[\\"]/\\&/g'; }
field() { sed -n "s/.*\"$1\":\"\{0,1\}\([0-9a-z]*\).*/\1/p" "$here/session.json" 2>/dev/null; }
ask() {
  port=$(field port)
  [ -n "$port" ] || return 1
  path=$1
  shift
  # The token goes in through a pipe, so other programs can't see it in the command.
  printf 'x-phonebench-token: %s\n' "$(field token)" | curl -sf --noproxy 127.0.0.1 -H @- "$@" "http://127.0.0.1:$port/$path"
}

if ! ask ping -m 3 >/dev/null; then
  __COMMAND__ </dev/null >/dev/null 2>&1 &
  tries=0
  until ask ping -m 3 >/dev/null; do
    tries=$((tries + 1))
    [ $tries -lt 60 ] || exit 1
    sleep 1
  done
fi
ask xcode --data-binary "{\"app\":\"$(clean "$TARGET_BUILD_DIR/$FULL_PRODUCT_NAME")\",\"appId\":\"$(clean "$PRODUCT_BUNDLE_IDENTIFIER")\",\"exe\":\"$(clean "$EXECUTABLE_NAME")\",\"platform\":\"$(clean "$PLATFORM_NAME")\"}"
