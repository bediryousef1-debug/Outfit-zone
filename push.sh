#!/bin/bash
set -e
cd /tmp/oz
TOKEN="$(cat /home/sandbox/.vault/github-write-token-2-9cdd70/password)"
git push "https://x-access-token:${TOKEN}@github.com/bediryousef1-debug/Outfit-Zone.git" HEAD:main 2>&1 | tail -5
