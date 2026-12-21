#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"
rm -rf build
mkdir -p build/classes

# Target Java 8 so the jar also runs on older Windows JREs
javac --release 8 -cp pdfbox-app-2.0.13.jar -d build/classes $(find src -name '*.java')
cp src/bingo/print/*.ttf build/classes/bingo/print/

# Bundle PDFBox so the jar runs standalone.
(cd build/classes && jar xf ../../pdfbox-app-2.0.13.jar && rm -rf META-INF)
jar cfe Tombola.jar bingocreator.BingoCreator -C build/classes .

rm -rf build
echo "Built Tombola.jar"
