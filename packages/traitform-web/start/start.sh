#!/bin/sh
# Start Traitform and open it in the browser: sh start.sh [--photos <name>=<folder>]... [--outputs <folder>] [--no-browser]
set -eu
unset CDPATH
here=$(cd "$(dirname "$0")" && pwd)
compose="$here/compose.yaml"
tab=$(printf '\t')
nl='
'

usage() {
  echo "start.sh takes --photos <name>=<folder>, as often as there are folders, --outputs <folder> and --no-browser" >&2
  exit 1
}

plain() {
  case $2 in
    *[[:cntrl:]]*)
      echo "$1 has a line break or another control character in it, which start.sh cannot hand to Docker; rename the folder, then start again." >&2
      exit 1
      ;;
  esac
}

json() {
  printf '"%s"' "$(printf '%s' "$1" | sed 's/\\/\\\\/g; s/"/\\"/g')"
}

browser=yes
given=""
named=""
volumes=""
outside=""
outputs=""
while [ $# -gt 0 ]; do
  case $1 in
    --photos)
      [ $# -ge 2 ] || usage
      case $2 in *=*) ;; *) usage ;; esac
      name=${2%%=*}
      folder=${2#*=}
      shift 2
      plain "The photograph folder '$name'" "$name=$folder"
      case "$given$nl" in
        *"$nl$name$nl"*)
          echo "The name '$name' is given to two photograph folders; give each folder its own name." >&2
          exit 1
          ;;
      esac
      given="$given$nl$name"
      outside="$outside${outside:+,}$(json "$name"):$(json "/data/$name")"
      if [ -d "$folder" ]; then
        found=$(cd "$folder" && pwd -P)
        named="$named
the photograph folder '$name'$tab$found"
        volumes="$volumes${volumes:+,}{\"type\":\"bind\",\"source\":$(json "$found"),\"target\":$(json "/data/$name"),\"read_only\":true}"
      else
        echo "The photograph folder '$name', $folder, is not there. Traitform starts and shows it as not connected."
      fi
      ;;
    --outputs)
      [ $# -ge 2 ] || usage
      folder=$2
      shift 2
      plain "The outputs' folder" "$folder"
      if [ -d "$folder" ]; then
        outputs=$(cd "$folder" && pwd -P)
        named="$named
the outputs' folder$tab$outputs"
        volumes="$volumes${volumes:+,}{\"type\":\"bind\",\"source\":$(json "$outputs"),\"target\":\"/outputs\"}"
      else
        echo "The outputs' folder, $folder, is not there, so no backup can be made until Traitform starts with it."
      fi
      ;;
    --no-browser)
      browser=no
      shift
      ;;
    *)
      usage
      ;;
  esac
done

while IFS="$tab" read -r one a; do
  [ -n "$one" ] || continue
  while IFS="$tab" read -r other b; do
    [ -n "$other" ] && [ "$one" != "$other" ] || continue
    case "$b/" in
      "$a/"*)
        first=$(printf '%s' "$one" | cut -c1 | tr '[:lower:]' '[:upper:]')$(printf '%s' "$one" | cut -c2-)
        echo "$first, $a, and $other, $b, are not apart: neither may be or hold the other." >&2
        exit 1
        ;;
    esac
  done <<EOF
$named
EOF
done <<EOF
$named
EOF

image_of() {
  TRAITFORM_BUILD=$1 docker compose --file "$compose" config --images
}

export TRAITFORM_BUILD=cpu
gpus=""
if docker run --rm --gpus all --pull never --entrypoint python "$(image_of cu132)" \
  -c 'import sys, torch; sys.exit(not torch.cuda.is_available())' >/dev/null 2>&1; then
  TRAITFORM_BUILD=cu132
  gpus=',"gpus":"all"'
fi
echo "Starting Traitform's $TRAITFORM_BUILD build."

environment="\"TRAITFORM_OUTSIDE_FOLDERS\":$(json "{$outside}")"
[ -z "$outputs" ] || environment="$environment,\"TRAITFORM_OUTPUTS\":\"/outputs\""
override="{\"services\":{\"traitform\":{\"environment\":{$environment},\"volumes\":[$volumes]$gpus}}}"

# Compose reads $ in a file as the start of a variable and $$ as one $, so each $ is doubled.
since=$(docker info --format '{{.SystemTime}}')
if ! said=$(printf '%s' "$override" | sed 's/\$/$$/g' |
  docker compose --file "$compose" --file - up --detach --wait 2>&1); then
  echo "Traitform did not start. What it said:" >&2
  printf '%s\n' "$said" >&2
  docker compose --file "$compose" logs --since "$since" traitform >&2
  exit 1
fi

address=$(docker compose --file "$compose" exec -T --user root traitform \
  python -m traitform_web.container way-in)
if [ "$browser" = no ]; then
  echo "Open this address in a browser now. It opens Traitform once: $address"
elif [ "$(uname)" = Darwin ]; then
  open "$address"
elif command -v xdg-open >/dev/null 2>&1 && xdg-open "$address" >/dev/null 2>&1; then
  :
else
  echo "Open this address in a browser now. It opens Traitform once: $address"
fi
