#!/bin/bash
# 3.0 bước 4: chạy selftest-32 hai lượt (mỗi lượt MỘT Electron, userData khác nhau, repo giả trên máy).
#   test/run-32.sh [thư mục ảnh]
set -u
APPDIR=$(cd "$(dirname "$0")/.." && pwd)
ELX=${ELX:-$HOME/workspace/tools/elx.sh}
W=$(mktemp -d "${TMPDIR:-/tmp}/mt32-XXXXXX")
SHOTS=${1:-$W/shots}
common=(METATOOLS_GIT_TEST=1 METATOOLS_NO_TRAY=1 METATOOLS_LOCK_UNIT_MS=1000 METATOOLS_GMAIL_FEED='http://127.0.0.1:9/feed/{gmail}' METATOOLS_GMAIL_POLL_MS=3600000 METATOOLS_SHOTS="$SHOTS")
env "${common[@]}" METATOOLS_USERDATA="$W/udA" METATOOLS_32_SELFTEST="$W/A" METATOOLS_32_PHASE=backup timeout 900 "$ELX" "$APPDIR" 2>&1 | grep -E '\[32/|SELFTEST32|vault\]' 
env "${common[@]}" METATOOLS_USERDATA="$W/udB" METATOOLS_32_SELFTEST="$W/B" METATOOLS_32_PHASE=restore METATOOLS_32_FROM="$W/A" timeout 900 "$ELX" "$APPDIR" 2>&1 | grep -E '\[32/|SELFTEST32|vault\]'
node -e "const a=require('$W/A/result-backup.json'),b=require('$W/B/result-restore.json');const all=[...a,...b];const ok=all.filter(r=>r.ok).length;console.log('selftest-32 TOTAL',ok,'/',all.length);process.exit(ok===all.length?0:1)"
rc=$?
rm -rf "$W/udA" "$W/udB" "$W/A/repo"
exit $rc
