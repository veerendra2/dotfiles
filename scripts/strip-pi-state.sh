#!/bin/sh
# Git clean filter: drops machine-local state that pi rewrites at runtime.
jq 'del(.extensionChangelogVersions, .deviceId)'
