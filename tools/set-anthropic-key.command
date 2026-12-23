#!/bin/zsh -f
# Double-click in Finder, or run from Terminal. No key in shell history, argv or a file.
set -eu
export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.fly/bin:$PATH"
if ! command -v fly >/dev/null; then
  print -u2 "Install the Fly CLI and run fly auth login first."
  exit 1
fi
print 'Enable Claude suggestions on billding-blood. Fly will restart the app.'
read -rs 'token?Paste the Anthropic API key (hidden), then press Return: '
print
if [[ $token != sk-ant-?* || $token == *[[:space:]]* ]]; then
  print -u2 'Expected an Anthropic API key beginning with sk-ant-. Nothing changed.'
  exit 1
fi
print -rn -- "$token" | fly secrets set -a billding-blood ANTHROPIC_API_KEY=-
unset token
print 'Secret saved. Reopen Lists and tap Move to see Suggest with Claude.'
