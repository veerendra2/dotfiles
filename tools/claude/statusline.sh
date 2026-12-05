#!/usr/bin/env bash
# Claude Code status line. Reads the session JSON on stdin, prints two lines:
#   model | context | tokens in/out/total
#   git root : branch
input=$(cat)

j() { jq -r "$1 // empty" <<<"$input"; }
human() { awk -v n="${1:-0}" 'BEGIN { if (n >= 1000000) printf "%.1fM", n/1e6; else if (n >= 1000) printf "%.1fk", n/1e3; else printf "%d", n }'; }

c() { printf '\033[%sm%s\033[0m' "$1" "$2"; }
sep=$(c 90 ' | ')

model=$(j '.model.display_name')
dir=$(j '.workspace.current_dir')
[ -z "$dir" ] && dir=$(j '.cwd')
pct=$(j '.context_window.used_percentage')
size=$(j '.context_window.context_window_size')
tin=$(j '.context_window.total_input_tokens')
tout=$(j '.context_window.total_output_tokens')
effort=$(j '.effort.level')

line1=$(c 36 "${model:-?}")
if [ -n "$pct" ]; then
  pct=${pct%.*}
  color=32
  [ "$pct" -ge 50 ] && color=33
  [ "$pct" -ge 80 ] && color=31
  ctx="ctx ${pct}%"
  [ -n "$size" ] && ctx="$ctx of $(human "$size")"
  line1+="$sep$(c "$color" "$ctx")"
fi
if [ -n "$tin$tout" ]; then
  line1+="$sep$(c 90 "in $(human "$tin") out $(human "$tout") total $(human $((${tin:-0} + ${tout:-0})))")"
fi
[ -n "$effort" ] && line1+="$sep$(c 35 "effort $effort")"
printf '%s\n' "$line1"

if [ -n "$dir" ] && root=$(git -C "$dir" rev-parse --show-toplevel 2>/dev/null); then
  branch=$(git -C "$dir" branch --show-current 2>/dev/null)
  [ -z "$branch" ] && branch=$(git -C "$dir" rev-parse --short HEAD 2>/dev/null)
  printf '%s%s%s\n' "$(c 34 "${root##*/}")" "$sep" "$(c 31 " $branch")"
elif [ -n "$dir" ]; then
  printf '%s\n' "$(c 34 "${dir/#$HOME/~}")"
fi
