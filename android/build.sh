#!/bin/bash
# Build do My Lexico Conceito (paralelo, local). Não toca o app principal.
set -e
export JAVA_HOME=$HOME/workspace/.toolchain/jdk
export PATH=$JAVA_HOME/bin:$PATH
SDK=$HOME/workspace/.toolchain/sdk
BT=$SDK/build-tools/34.0.0
AJAR=$SDK/platforms/android-34/android.jar
ROOT=$HOME/workspace/lexico-conceito
cd $ROOT/android
rm -rf assets build && mkdir -p assets build/gen build/classes build/dex
# Todos os assets web do conceito que existirem na raiz (html/css/js/svg/png/
# webmanifest/json — inclui privacy.html, sw.js, boot.js, core.js, anki.js,
# drive-config.js, data.json, parity.js etc. quando presentes).
for f in "$ROOT"/*.html "$ROOT"/*.css "$ROOT"/*.js "$ROOT"/*.svg \
         "$ROOT"/*.png "$ROOT"/*.webmanifest "$ROOT"/*.json; do
  [ -f "$f" ] && cp "$f" assets/
done
for required in index.html style.css app.js; do
  if [ ! -f "assets/$required" ]; then
    echo "ERRO: asset obrigatorio ausente: $required" >&2; exit 1
  fi
done
echo "Assets incluidos:"; ls -1 assets/
$BT/aapt2 compile --dir res -o build/res.zip
$BT/aapt2 link -o build/unsigned.apk -I $AJAR --manifest AndroidManifest.xml -A assets --java build/gen build/res.zip
javac -encoding UTF-8 -source 8 -target 8 -classpath $AJAR -d build/classes $(find src build/gen -name '*.java')
$BT/d8 --lib $AJAR --output build/dex $(find build/classes -name '*.class')
python3 -c "import zipfile; z=zipfile.ZipFile('build/unsigned.apk','a'); z.write('build/dex/classes.dex','classes.dex'); z.close()"
$BT/zipalign -f 4 build/unsigned.apk build/aligned.apk
KEYSTORE=${MY_LEXICO_KEYSTORE:-$HOME/workspace/lexico-android/keystore.jks}
if [ ! -f "$KEYSTORE" ]; then
  echo "ERRO: keystore existente nao encontrado. Build interrompido para nao gerar chave nova." >&2
  exit 1
fi
if [ -z "$MY_LEXICO_KEYSTORE_PASSWORD" ] && [ -f "$HOME/workspace/.secrets/my-lexico-keystore.env" ]; then
  set -a; . "$HOME/workspace/.secrets/my-lexico-keystore.env"; set +a
fi
if [ -z "$MY_LEXICO_KEYSTORE_PASSWORD" ] || [ -z "$MY_LEXICO_KEYSTORE_STORE_PASSWORD" ]; then
  echo "ERRO: defina MY_LEXICO_KEYSTORE_PASSWORD e MY_LEXICO_KEYSTORE_STORE_PASSWORD fora do repositório." >&2; exit 1
fi
OUT_APK=${OUT_APK:-$HOME/workspace/your_files/my-lexico-conceito.apk}
mkdir -p "$(dirname "$OUT_APK")"
$BT/apksigner sign --ks "$KEYSTORE" --ks-pass "pass:$MY_LEXICO_KEYSTORE_STORE_PASSWORD" --key-pass "pass:$MY_LEXICO_KEYSTORE_PASSWORD" \
  --out "$OUT_APK" build/aligned.apk
$BT/apksigner verify --verbose --print-certs "$OUT_APK"
sha256sum "$OUT_APK"
ls -l "$OUT_APK"
$BT/aapt2 dump badging "$OUT_APK" | head -n 5 || true
python3 -c "import zipfile,sys; z=zipfile.ZipFile(sys.argv[1]); print('\n'.join(sorted(n for n in z.namelist() if n.startswith('assets/'))))" "$OUT_APK"
echo "BUILD_OK $OUT_APK"
