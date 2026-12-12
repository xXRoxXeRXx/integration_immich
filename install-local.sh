#!/usr/bin/env bash
# Install the PR build (this clone, with built js/) over the installed
# integration_immich app. Run with sudo:  sudo bash install-local.sh
# A backup of the previous version is kept next to the app folder.
set -euo pipefail

SRC="$(cd "$(dirname "$0")" && pwd)"
DEST="/var/www/html/nextcloud/apps/integration_immich"
STAMP="$(date +%Y%m%d%H%M%S)"
BACKUP="/var/www/html/nextcloud/apps/.integration_immich-backup-${STAMP}"

if [ "$(id -u)" -ne 0 ]; then
	echo "Bitte mit sudo ausfuehren: sudo bash install-local.sh" >&2
	exit 1
fi

# The build output must exist and be fresh (npm run build in this folder).
if [ ! -d "$SRC/js" ] || [ ! -f "$SRC/lib/Service/ImmichService.php" ]; then
	echo "Build fehlt in $SRC (erst npm run build laufen lassen)." >&2
	exit 1
fi

echo "1) Backup der installierten Version 1.8.0 nach $BACKUP"
if [ -d "$DEST" ]; then
	cp -a "$DEST" "$BACKUP"
fi

echo "2) PR-Version nach $DEST kopieren (ohne .git, node_modules, src, tests)"
mkdir -p "$DEST"
for item in appinfo lib templates js css img l10n LICENSE*; do
	[ -e "$SRC/$item" ] || continue
	rm -rf "$DEST/$item"
	cp -a "$SRC/$item" "$DEST/$item"
done
# Keep any other top-level release files from the source tree, if present.
for item in "$SRC"/*; do
	name="$(basename "$item")"
	case "$name" in
		.git|node_modules|src|tests|install-local.sh|AGENTS.md|package.json|package-lock.json|webpack*.js|babel.config.js|vitest.config.*|.github) continue ;;
	esac
	[ -e "$DEST/$name" ] || cp -a "$item" "$DEST/$name"
done

echo "3) Rechte auf www-data setzen"
chown -R www-data:www-data "$DEST"

echo "4) Nextcloud: App aktualisieren (occ upgrade)"
cd /var/www/html/nextcloud
su -s /bin/bash www-data -c "php occ upgrade" || php occ upgrade
su -s /bin/bash www-data -c "php occ app:enable integration_immich" || true

echo "Fertig. Installierte Version:"
grep -m1 "<version>" "$DEST/appinfo/info.xml" || true
echo "Backup liegt unter: $BACKUP"
