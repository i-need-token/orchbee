#!/usr/bin/env bash
# run.sh <folder with the new version's programs> [list]; ONLY=<start of a name> runs those alone: updates published versions to that one on a disposable GitHub machine, with
# programs running in the terminals, and says what became of each program and what is left of the older version.
#   GOOD needs every program alive in its own process, every screen kept, and nothing left of another version.
set -uo pipefail
here=$(cd "$(dirname "$0")" && pwd); new=$1; list=$RUNNER_TEMP/list.txt; grep -v '^#' "${2:-$here/list.txt}" | grep "^[^ ]* [^ ]* ${ONLY:-}" > "$list"
[ "${GITHUB_ACTIONS:-}" = true ] || { echo 'only for a disposable machine'; exit 2; }
case "$RUNNER_OS" in
	Windows) system=windows platform=windows-x86_64 ending=zip ;;
	Linux) system=linux platform=linux-x86_64 ending=tar.gz ;;
	macOS) system=mac platform=macos-$([ "$(uname -m)" = arm64 ] && echo aarch64 || echo x86_64) ending=tar.gz ;;
esac
umask 077; folder="$HOME/uh"; mkdir -p "$folder"/{scripts,x,w,out,dl}; cp "$here/$system"/*.py "$here/starts.py" "$here/lines.py" "$here/kept.py" "$folder/scripts/"
export UH="$folder" UH_PLATFORM=$platform STANDIN; python=/usr/bin/python3; STANDIN=$(command -v node)
if [ $system = windows ]; then UH=$(cygpath -w "$folder"); python=$(command -v python); STANDIN=$(cygpath -w "$STANDIN"); [ -f "$STANDIN" ] || STANDIN="$STANDIN.exe"; fi
for name in $(env | sed -n 's/^\(ORCHBEE[A-Z_]*\)=.*/\1/p'); do unset "$name"; done
for v in 36 37 38; do
	archive=orchbee-0.1.0-beta.$v-$platform.$ending; mkdir -p "$folder/dl/$v" "$folder/x/beta.$v"
	for try in 1 2 3; do gh release download "v0.1.0-beta.$v" --repo "$GITHUB_REPOSITORY" --pattern "$archive" --pattern SHA256SUMS --dir "$folder/dl/$v" --clobber && break; sleep 5; done
	want=$(tr -d '\r' < "$folder/dl/$v/SHA256SUMS" | awk -v name="$archive" '{ sub(/^\*/, "", $2); if ($2 == name) print $1 }'); have=$( (sha256sum "$folder/dl/$v/$archive" 2>/dev/null || shasum -a 256 "$folder/dl/$v/$archive") | cut -d' ' -f1 | tr -d '\\')
	[ -n "$want" ] && [ "$want" = "$have" ] || { echo "beta.$v: checksum differs ($want, $have)"; exit 1; }
	if [ $ending = zip ]; then /c/Windows/System32/tar.exe -x -f "$(cygpath -w "$folder/dl/$v/$archive")" -C "$(cygpath -w "$folder/x/beta.$v")"; else tar -xzf "$folder/dl/$v/$archive" -C "$folder/x/beta.$v"; fi
done
cp -R "$new" "$folder/x/head.39"; if [ $system = windows ]; then /c/Windows/System32/icacls.exe "$(cygpath -w "$folder")" /setowner "$USERNAME" /T /C /Q > /dev/null; fi
ls "$folder/x" "$folder/x/head.39"
export folder python
one() { # <script> <scenario> <name> <arguments…>
	local script=$1 scenario=$2 name=$3; shift 3; local said="$folder/out/$name.txt" words=good; local begun=$SECONDS
	(cd "$folder/scripts" && "$python" -X utf8 "$script" "$scenario" "$name" "$@") > "$said" 2>&1 < /dev/null
	grep -a -q 'RESULT clean' "$said" || words=BAD; grep -a -q 'GONE\|LOST\|NOT WHOLE\| HOLES \|EXCEPTION\|Traceback\|NOT answered' "$said" && words=BAD
	{ echo "$words $name: $scenario $* ($((SECONDS - begun)) s), $(grep -a -c ' alive ' "$said") programs alive, $(grep -a -c GONE "$said") gone"
		grep -a 'moved to\|\*\*\*\|screen \|RESULT\|EXCEPTION\|Traceback\|NOT finished\|answers again\|every byte\|same process' "$said" | sed 's/^/    /' | cut -c1-260
		[ $words = good ] || tail -n 25 "$said" | sed 's/^/    | /' | cut -c1-400; } > "$folder/out/$name.said"
	cat "$folder/out/$name.said"
}
export -f one
# Two at a time: each has a store, a data root and folders of its own.
xargs -P "${LANES:-2}" -I{} bash -c 'one {}' < "$list"
firsts() { for said in "$folder"/out/*.said; do head -n 1 "$said"; done; }
echo; echo "=== $platform"; firsts | sort; [ "$(firsts | grep -c .)" = "$(grep -c . "$list")" ] && ! firsts | grep '^BAD' > /dev/null
