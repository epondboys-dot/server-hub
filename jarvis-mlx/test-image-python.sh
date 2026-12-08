#!/bin/bash
# Exercise only interpreter selection with stub interpreters, without sudo or downloads.
set -eu
selection=$(sed -n '/^python=""$/,/^fi$/p' "$(dirname "$0")/setup-images.sh")
[[ -n "$selection" ]]
function python3.12 { return 1; }
function python3.13 { return 0; }
function python3.11 { return 1; }
function python3 { return 1; }
selection=${selection//\/opt\/homebrew\/opt\/python@3.12\/bin\/python3.12/python3.12}
eval "$selection"
[[ "$python" == python3.13 ]]
function python3.13 { return 1; }
if output=$(eval "$selection" 2>&1); then exit 1; fi
[[ "$output" == *"brew install python@3.12"* ]]
