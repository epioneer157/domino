#!/usr/bin/env bash
set -euo pipefail
: "${KEY_ID:?Configure ASC_KEY_ID}" "${ISSUER:?Configure ASC_ISSUER_ID}"
: "${KEY_P8:?Configure ASC_PRIVATE_KEY}" "${TEAM:?Configure APPLE_TEAM_ID}"

umask 077
signing=$(mktemp -d "$RUNNER_TEMP/domino-words-signing.XXXXXXXX")
key="$signing/AuthKey_$KEY_ID.p8"
keychain="$signing/distribution.keychain-db"
installed_profile=
cleanup() {
  if [[ -n "$installed_profile" ]]; then rm -f "$installed_profile"; fi
  if [[ -f "$keychain" ]]; then security delete-keychain "$keychain" || true; fi
  rm -rf "$signing"
}
trap cleanup EXIT
printf '%s\n' "$KEY_P8" > "$key"
auth=(-allowProvisioningUpdates -authenticationKeyPath "$key" -authenticationKeyID "$KEY_ID" -authenticationKeyIssuerID "$ISSUER")
# Reserve a monotonic range above previously uploaded manual build numbers.
# The attempt suffix also distinguishes reruns that reach App Store Connect.
build_number=$((1000 + GITHUB_RUN_NUMBER * 10 + GITHUB_RUN_ATTEMPT))
archive="$RUNNER_TEMP/DominoWords.xcarchive"
options="$signing/export.plist"
plutil -create xml1 "$options"
plutil -insert method -string app-store-connect "$options"
plutil -insert destination -string upload "$options"
plutil -insert teamID -string "$TEAM" "$options"
archive_signing=(DOMINO_WORDS_SIGN_STYLE=Automatic)

if [[ -n "$DIST_P12" || -n "$APP_PROFILE" ]]; then
  : "${DIST_P12:?Missing distribution certificate}" "${APP_PROFILE:?Missing app provisioning profile}"
  printf '%s' "$DIST_P12" | base64 -D > "$signing/id.p12"
  printf '%s' "$APP_PROFILE" | base64 -D > "$signing/profile.mobileprovision"
  password=$(openssl rand -hex 24)
  security create-keychain -p "$password" "$keychain"
  security unlock-keychain -p "$password" "$keychain"
  security import "$signing/id.p12" -k "$keychain" -P "$DIST_PASSWORD" -T /usr/bin/codesign
  security set-key-partition-list -S apple-tool:,apple: -s -k "$password" "$keychain" >/dev/null
  security list-keychains -d user -s "$keychain" "$HOME/Library/Keychains/login.keychain-db"
  security cms -D -i "$signing/profile.mobileprovision" > "$signing/profile.plist"
  uuid=$(plutil -extract UUID raw "$signing/profile.plist")
  profile_dir="$HOME/Library/Developer/Xcode/UserData/Provisioning Profiles"
  mkdir -p "$profile_dir"
  installed_profile="$profile_dir/$uuid.mobileprovision"
  cp "$signing/profile.mobileprovision" "$installed_profile"
  fingerprint=$(python3 -c 'import hashlib, plistlib, sys; print(hashlib.sha1(plistlib.loads(open(sys.argv[1], "rb").read())["DeveloperCertificates"][0]).hexdigest().upper())' "$signing/profile.plist")
  archive_signing=(DOMINO_WORDS_SIGN_STYLE=Manual "DOMINO_WORDS_CERTIFICATE=$fingerprint" "DOMINO_WORDS_PROFILE=$uuid")
  plutil -insert signingStyle -string manual "$options"
  plutil -insert signingCertificate -string "$fingerprint" "$options"
  /usr/libexec/PlistBuddy -c 'Add :provisioningProfiles dict' "$options"
  /usr/libexec/PlistBuddy -c "Add :provisioningProfiles:com.epioneer.dominowords string $uuid" "$options"
fi

xcodebuild -workspace ios/DominoWords.xcworkspace -scheme DominoWords \
  -configuration Release -destination 'generic/platform=iOS' -archivePath "$archive" \
  DEVELOPMENT_TEAM="$TEAM" CURRENT_PROJECT_VERSION="$build_number" \
  "${archive_signing[@]}" "${auth[@]}" archive
xcodebuild -exportArchive -archivePath "$archive" -exportOptionsPlist "$options" \
  -exportPath "$RUNNER_TEMP/domino-words-export" "${auth[@]}"
