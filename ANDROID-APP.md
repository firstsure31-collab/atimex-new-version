# ATIEARNBD Android app

This site is configured as an installable PWA and as the web origin for an Android Trusted Web Activity (TWA).

- Website: https://atiearnbd.com/
- Web manifest: https://atiearnbd.com/manifest.webmanifest
- Android application id: `com.atiearnbd.app`
- Display name: `ATIEARNBD`

## Live updates

The Android app opens the website origin directly. GitHub Pages deployments update the same website, so website HTML/CSS/JavaScript and Supabase-backed features update in the installed app on its next navigation or relaunch. The service worker deliberately does not cache HTML navigations.

Android package changes (native permissions, package id, splash configuration, etc.) still require a new APK.

## Build a signed TWA APK

After the PWA is deployed, on a machine with Node.js and Android build tools:

```bash
npm install -g @bubblewrap/cli
bubblewrap init --manifest=https://atiearnbd.com/manifest.webmanifest
bubblewrap build
```

Choose package id `com.atiearnbd.app`. Keep the generated signing keystore and passwords private and backed up; do not commit the keystore to this repository.

Publish the signing certificate SHA-256 fingerprint in `/.well-known/assetlinks.json` to verify the Android package for a full-screen Trusted Web Activity. Without a matching asset link, Android can fall back to a browser Custom Tab.

The built APK is normally `app-release-signed.apk` in the generated Android project.
