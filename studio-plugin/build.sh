#!/bin/sh
# Builds phonebench-studio.jar. Usage: ./build.sh "/path/to/Android Studio"
set -e
cd "$(dirname "$0")"
S="$1"
out=$(mktemp -d)
javac --release 21 -nowarn -d "$out" -cp "$S/lib/app.jar:$S/lib/util-8.jar:$S/lib/util.jar:$S/lib/lib.jar:$S/lib/annotations.jar:$S/plugins/gradle/lib/gradle.jar" src/local/phonebench/*.java
cp -r resources/* "$out/"
cp ../lib/phonebench.gradle "$out/"
jar cf phonebench-studio.jar -C "$out" .
echo "Built phonebench-studio.jar"
