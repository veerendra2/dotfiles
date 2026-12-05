#!/bin/sh
# Git clean filter: drops Aikido-injected blocks so they never reach the repo.
perl -0pe '
  s/^# aikido-endpoint-[^\n]*-start\n.*?^# aikido-endpoint-[^\n]*-end\n?//msg;
  s/\[http\]\n\s*sslCAInfo = [^\n]*AikidoSecurity[^\n]*\n?//g;
'
