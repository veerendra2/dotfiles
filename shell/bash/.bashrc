#!/usr/bin/env bash

# If not running interactively, don't do anything
case $- in
	*i*) ;;
	*) return;;
esac

# check the window size after each command and, if necessary,
# update the values of LINES and COLUMNS.
shopt -s checkwinsize

# Case-insensitive globbing (used in pathname expansion)
shopt -s nocaseglob

# Append to the Bash history file, rather than overwriting it
shopt -s histappend

# Autocorrect typos in path names when using `cd`
shopt -s cdspell

# Enable some Bash 4 features when possible:
# * `autocd`, e.g. `**/qux` will enter `./foo/bar/baz/qux`
# * Recursive globbing, e.g. `echo **/*.txt`
for option in autocd globstar; do
	shopt -s "$option" 2> /dev/null
done

# enable programmable completion features (you don't need to enable
# this, if it's already enabled in /etc/bash.bashrc and /etc/profile
# sources /etc/bash.bashrc).
if ! shopt -oq posix; then
	if [[ -f /usr/share/bash-completion/bash_completion ]]; then
		. /usr/share/bash-completion/bash_completion
	elif [[ -f /etc/bash_completion ]]; then
		. /etc/bash_completion
	elif [[ -f /usr/local/etc/bash_completion ]]; then
		. /usr/local/etc/bash_completion
	fi
fi
if [[ -d /etc/bash_completion.d/ ]]; then
	for file in /etc/bash_completion.d/* ; do
		source "$file"
	done
fi

# We do this before the following so that all the paths work.
for file in ~/.{aliases,functions,extra,exports}; do
	if [[ -r "$file" ]] && [[ -f "$file" ]]; then
		source "$file"
	fi
done
unset file

set_win_title(){
	echo -ne "\033]0; ${PWD} \007"
}

_opencode_yargs_completions(){
	local cur_word args type_list

	cur_word="${COMP_WORDS[COMP_CWORD]}"
	args=("${COMP_WORDS[@]}")

	# ask yargs to generate completions.
	# see https://stackoverflow.com/a/40944195/7080036 for the spaces-handling awk
	mapfile -t type_list < <(opencode --get-yargs-completions "${args[@]}")
	mapfile -t COMPREPLY < <(compgen -W "$( printf '%q ' "${type_list[@]}" )" -- "${cur_word}" |
			awk '/ / { print "\""$0"\"" } /^[^ ]+$/ { print $0 }')

	# if no match was found, fall back to filename completion
	if [ ${#COMPREPLY[@]} -eq 0 ]; then
		COMPREPLY=()
	fi

	return 0
}
complete -o bashdefault -o default -F _opencode_yargs_completions opencode

# Add tab completion for SSH hostnames based on ~/.ssh/config
# ignoring wildcards
[[ -e "$HOME/.ssh/config" ]] && complete -o "default" \
	-o "nospace" \
	-W "$(grep "^Host" ~/.ssh/config | \
	grep -v "[?*]" | cut -d " " -f2 | \
	tr ' ' '\n')" scp sftp ssh

# starship prompt
if hash starship 2>/dev/null; then
	starship_precmd_user_func="set_win_title"
	eval "$(starship init bash)"
fi

# kubectl completion
if hash kubectl 2>/dev/null; then
	source <(kubectl completion bash)
fi

# omp completion
if hash omp 2>/dev/null; then
	eval "$(omp completions bash)"
fi

if hash thefuck 2>/dev/null; then
  eval $(thefuck --alias)
fi

# thefuck alternative
if hash pay-respects 2>/dev/null; then
  eval "$(pay-respects bash)"
fi

# direnv completion
if hash direnv 2>/dev/null; then
  eval "$(direnv hook bash)"
fi

# navi shell widget - https://github.com/denisidoro/navi
if hash navi 2>/dev/null; then
  eval "$(navi widget bash)"
fi

# Set up fzf key bindings and fuzzy completion
if hash fzf 2>/dev/null; then
  eval "$(fzf --bash)"
fi

# gardenctl cli (Temporary)
if command -v gardenctl >/dev/null 2>&1; then
  source <(gardenctl rc bash)
fi
export KUBECONFIG="$(for f in "${HOME}"/.kube/gardener/* "${HOME}"/.kube/config; do [[ -f "$f" ]] && printf '%s:' "$f"; done)";
