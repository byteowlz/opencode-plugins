#!/usr/bin/env bash
# Syncs opencode plugins from ~/.config/opencode/plugin to this repo

set -euo pipefail

SOURCE_DIR="$HOME/.config/opencode/plugin"
TARGET_DIR="$(dirname "$(realpath "$0")")/plugin"

if [[ ! -d "$SOURCE_DIR" ]]; then
    echo "Error: Source directory not found: $SOURCE_DIR"
    exit 1
fi

mkdir -p "$TARGET_DIR"

echo "Syncing plugins from $SOURCE_DIR to $TARGET_DIR"
cp -v "$SOURCE_DIR"/* "$TARGET_DIR"/

echo "Done."
