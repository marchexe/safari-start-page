# Custom Start Page for Safari

A local-first Start Page for Safari on macOS, available as a standalone localhost app or a Safari Web Extension. Arrange bookmarks freely, leave space for a wallpaper, and save layouts for later. A fresh setup starts empty. Use **Edit** in the bottom-right corner to add bookmarks or import Safari Favorites.

The extension has no build step or runtime dependencies. The installation and browser tests were verified in Safari 27.2 on macOS.

## Safari support

Safari supports the public `chrome_url_overrides.newtab` key. After you approve the override, Safari can show the extension page when opening tabs and windows. Safari’s built-in Start Page has a fixed set of customization options and no public extension API for arranging its native Favorites. The extension has its own bookmark collection and uses system typography, rounded tiles, and translucent controls in the tab’s web content. [Apple’s new-tab override demo](https://developer.apple.com/videos/play/wwdc2021/10027/) · [Safari’s native Start Page options](https://support.apple.com/en-ie/guide/safari/ibrw01514823/27.0/mac/27)

| What Safari supplies | How the extension uses it |
| --- | --- |
| Browser toolbar, tabs, profile settings, and ordinary web-link interactions | The page uses the title **Start Page**, supplies an outline-star favicon, and uses real links. Safari handles link context menus and modifier clicks, and controls which icon and preview it displays. |
| Favorites export | A user-selected HTML export supplies bookmark names, URLs, order, and any embedded supported icons. The extension places the imported links on its canvas and uses site favicons when the export has no icon. |
| Built-in wallpaper, cached Favorites icons, bookmark context menus, and the native Edit panel | These belong to Safari’s native page. Its public extension API exposes no way to retrieve or embed them. The extension can use the original wallpaper file and supplies its own controls. |
| Other enabled extensions | They follow Safari’s profile and per-site settings on ordinary websites. Safari selects one page for each new-tab or new-window setting. |

[Safari profile and website permissions](https://developer.apple.com/documentation/safariservices/troubleshooting-your-safari-web-extension) · [Apple’s export format](https://developer.apple.com/documentation/SafariServices/importing-data-exported-from-safari)

## Install on macOS

### Install the standalone localhost app

The standalone mode serves the same Start Page interface in Safari and stores settings in a private folder on your Mac. It uses Node.js 22 or later, with no npm dependencies or Safari extension to enable.

```sh
node local-app/install.mjs 17382
```

For a first install, pass a settings export as the second argument to restore it. Subsequent installs keep the existing settings. The port is configurable. If it is occupied by another service, pick a different port and use it in the Safari homepage URL.

```sh
node local-app/install.mjs 17382 "/path/to/start-page-settings.json"
```

The installer starts the service immediately and registers `~/Library/LaunchAgents/local.customstartpage.web.plist` to start it automatically at login. The service listens only on `127.0.0.1`. In **Safari → Settings → General**, set the homepage to `http://127.0.0.1:17382/` and choose **Homepage** for both **New windows open with** and **New tabs open with**.

After login, open a new Safari tab and window to check the homepage. If Safari cannot connect, check the LaunchAgent and its log.

```sh
launchctl print "gui/$(id -u)/local.customstartpage.web"
tail -n 40 "$HOME/Library/Application Support/Custom Start Page/launch.log"
```

If you move or remove the Node.js installation used by the LaunchAgent, rerun the installer with the same port from your current Node.js installation. The existing settings stay in place. The page, wallpaper, and saved custom icons use local data. Opening a bookmarked website or looking up an automatic website icon can require internet access.

### Back up and recover the standalone app

The current settings file is `~/Library/Application Support/Custom Start Page/data/settings.json`. The app creates an initial backup, saves a copy of the previous settings before each change, and retains up to 25 snapshots in the adjacent `backups/` folder. Each JSON snapshot includes bookmarks, positions, named layouts, appearance, and uploaded images.

- **Save a portable copy.** In Safari, use **Edit → Page Settings → Export…** and store the JSON separately from the app data.
- **Restore a previous state.** Use **Edit → Page Settings → Import…**, choose a snapshot or exported JSON, and confirm **Replace**. The app backs up the current state before replacing it.
- **Recover when a damaged settings file prevents startup.** Preserve the damaged file by moving it out of the app’s `data` folder. Copy a known-good snapshot to that folder as `settings.json`, then rerun the installer on the same port. Keep the original snapshot. On a fresh installation, you can pass the snapshot path directly to the installer as shown above.

Keep personal exports and copies of app data outside the repository or under the ignored `local-data/` folder.

### Load the extension folder for development

Clone the repository or extract its ZIP from GitHub. Load the `extension` folder inside it.

1. In Safari, open **Safari → Settings → Advanced** and enable **Show features for web developers**.
2. In **Settings → Developer**, click **Add Temporary Extension…** and select the repository’s [extension](./extension/) folder, which contains `manifest.json`. Authenticate if Safari prompts you.
3. In **Settings → Extensions**, enable **Custom Start Page** for the Safari profile you use. Accept the new-tab override if Safari prompts you.
4. In **Settings → General**, select **Custom Start Page** under **New tabs open with**. You can also select it under **New windows open with**.
5. Open a regular Safari window in the enabled profile and press **⌘T**. A muted background and **Edit** button should appear. If the built-in page still opens, confirm the extension is enabled for that profile and check whether another extension controls new tabs.

Safari removes temporary extensions after 24 hours or when you quit. **Allow Unsigned Extensions** does not restore a removed temporary registration. Export settings while the temporary extension is still enabled. [Apple’s local installation instructions](https://developer.apple.com/documentation/safariservices/running-your-safari-web-extension)

### Install on your Mac with a free Xcode Personal Team

This local installation uses an Apple Development signature and keeps Safari’s unsigned-extension setting off. It requires full Xcode and a free Apple Account. Apple’s Personal Team is for development on your own devices. See the Developer ID section below for distribution. [Apple’s Personal Team instructions](https://developer.apple.com/help/account/basics/about-your-developer-account)

1. In **Xcode → Settings → Apple Accounts**, sign in and select your **Personal Team**. Under **Manage Certificates**, add an **Apple Development** certificate if Xcode hasn’t already created one. [Apple’s signing identity instructions](https://developer.apple.com/documentation/xcode/sharing-your-teams-signing-certificates)
2. From a Git checkout, run `./scripts/prepare-macos-app.sh` and open the generated project under `build/`. On both targets, open **Signing & Capabilities**, enable **Automatically manage signing**, and select the same **Personal Team**. Verify that the app bundle ID is `local.customstartpage` and the extension bundle ID is `local.customstartpage.Extension`. Correct the generated app ID in **Build Settings → Product Bundle Identifier** if Xcode used a different value.
3. Select the macOS scheme and **My Mac**, then use **Product → Build**. In the Products group, use **Show in Finder** to locate the built `Custom Start Page.app`. Copy it to `~/Applications` and open that copy once to register the extension. Leave the app in that location.
4. In **Safari → Settings → Extensions**, enable **Custom Start Page** for the Safari profile you use and accept its new-tab permission. In **General**, set **New tabs open with** and **New windows open with** to **Custom Start Page**. Keep **Allow unsigned extensions** off under **Developer**. Quit and reopen Safari. Verify that the page loads and that typing after ⌘T or ⌘N reaches Safari’s Smart Search field.

If you also installed the standalone app, you can leave its localhost URL in Safari’s **Homepage** field. Selecting **Homepage** again for tabs or windows switches back to it without reinstalling.

#### Check and renew the Apple Development certificate

The Personal Team build tested for v1.2.1 used a certificate valid for one year and contained no embedded provisioning profile. Apple’s seven-day limit applies when a Personal Team provisioning profile is required. Check the actual certificate dates and whether either of your bundles includes a profile. [Apple’s macOS provisioning notes](https://developer.apple.com/documentation/technotes/tn3125-inside-code-signing-provisioning-profiles)

```sh
app="$HOME/Applications/Custom Start Page.app"
extension="$app/Contents/PlugIns/Custom Start Page Extension.appex"
scratch=$(mktemp -d)
codesign --verify --deep --strict "$app"
for bundle in "$app" "$extension"; do
  codesign -dv --verbose=4 "$bundle" 2>&1 | grep -E '^Authority=|^TeamIdentifier='
  codesign -d --extract-certificates="$scratch/cert" "$bundle"
  openssl x509 -inform der -in "$scratch/cert0" -noout -dates
  if [ -f "$bundle/Contents/embedded.provisionprofile" ]; then
    security cms -D -i "$bundle/Contents/embedded.provisionprofile" > "$scratch/profile.plist"
    plutil -extract ExpirationDate raw -o - "$scratch/profile.plist"
  fi
done
rm -rf "$scratch"
```

Before the certificate expires, export a settings backup from **Edit → Page Settings → Export…**. In Xcode’s **Manage Certificates**, obtain a fresh **Apple Development** certificate on the same Personal Team. Rebuild both targets with the same bundle IDs and verify that the new build shows the later expiration date. Quit Safari, replace the installed app with the newly signed copy at the same path, then open the app and reopen Safari. Check that the extension remains enabled, that your settings load, and that ⌘T and ⌘N still focus Smart Search. If Safari opens with empty settings, use **Import…** to restore the export.

### Distribute a macOS app with Developer ID

Use Apple’s Developer ID distribution method to run the extension outside the App Store without the temporary timer or the unsigned-extension setting. You need full Xcode and access to an Apple Developer Program team with a **Developer ID Application** certificate and its private key in your Keychain. [Apple’s outside-App-Store distribution instructions](https://developer.apple.com/documentation/safariservices/distributing-your-safari-web-extension)

```sh
./scripts/prepare-macos-app.sh
```

1. If Xcode’s packager is unavailable, select the full Xcode installation under **Xcode → Settings → Locations → Command Line Tools**. The script packages the tracked extension source and generates an isolated Xcode project under `build/`. [Apple’s packager documentation](https://developer.apple.com/documentation/safariservices/packaging-a-web-extension-for-safari)
2. Open the generated project. Set the same developer team for the app and embedded extension targets. Select the macOS app scheme, choose **Product → Archive**, then **Distribute App → Developer ID** in Organizer. Submit for notarization and export the notarized app. [Apple’s Xcode notarization instructions](https://developer.apple.com/documentation/security/notarizing-macos-software-before-distribution)
3. Verify the exported app, then move it to **Applications** and open it once to register the embedded extension. In **Safari → Settings → Extensions**, enable **Custom Start Page** for the profile you use. Select it in **General** for new tabs and windows as desired.

```sh
# Verify before installing.
./scripts/verify-macos-app.sh "/path/to/Custom Start Page.app"

# Verify the installed copy after the first launch.
./scripts/verify-macos-app.sh "/Applications/Custom Start Page.app" --registered
```

Verification checks the app and extension signatures, matching Developer ID teams, the stapled notarization ticket, Gatekeeper acceptance, and the installed extension’s PlugInKit registration. After initial setup, quit and reopen Safari with **Allow Unsigned Extensions** off. Open a new tab and confirm the page and its data load. Repeat after reboot to verify the installation on your Mac. For subsequent releases, keep the same app and extension bundle identifiers and signing team.

### Transfer settings to the installed app

The temporary and packaged extensions can have separate storage. Before quitting Safari or removing a temporary copy, export a full JSON backup through **Edit → Page Settings → Export…** and save it outside the extension folder. In the signed extension, use **Import…** to restore the most recent full JSON backup. JSON import replaces the target extension’s settings after confirmation. The Safari bookmarks HTML export is for adding bookmarks and contains no extension layout, presets, or wallpaper.

## Use the page

- Click **Edit → Add Bookmark**. In edit mode, right-click a tile and choose **Customize Bookmark…** for its name, icon, label, size, background, opacity, or removal. Double-clicking a tile or pressing **Return** on a focused tile also opens customization. The normal browsing link menu stays available when editing is off.
- Click **Edit** before dragging tiles. **Shift-click** or **⌘-click** adds or removes a tile from the selection. **⌘A** selects all. Drag a selected tile to move the group. Guides mark nearby alignments, and holding **Option** temporarily bypasses snapping and overlap prevention. Use the arrow keys to nudge the focused selection and **Shift** for larger steps.
- Open **Layout** while editing to preview built-in layouts, including **Split** with an adjustable central gap, and apply one only when ready. Select two bookmarks to align their edges or centers, or three to distribute them with equal gaps. Save a named copy of the current positions and recall it from **Saved layout**. **⌘Z** and **⇧⌘Z** undo and redo position changes in the current tab. **Escape** exits editing after any open panel is closed.
- Adjust default icon size and opacity, global label visibility, nearby snapping, grid spacing, and overlap prevention in **Page Settings**. Upload a wallpaper and adjust **Fit**, **Scale**, and horizontal or vertical position. **Fill** covers the full page. **Fit** shows the whole image at the default scale.
- To bring over Favorites, choose **File → Export Browsing Data to File** in Safari and export **Bookmarks**. Double-click the ZIP in Finder, then choose the extracted bookmark HTML file in **Edit → Page Settings → Import…**. Select the folder Safari uses for Start Page Favorites. Links from the selection are added in file order. Nested folders are flattened and existing tile positions are kept. [Safari export steps](https://support.apple.com/guide/safari/export-browsing-data-ibrwebf10132/mac)
- Use **Export…** to save bookmarks, positions, appearance, and uploaded images in a JSON backup. **Import…** asks before replacing current settings.
- Click **Done** on the page to return to browsing mode.

Bookmark positions are stored as proportions of the space each tile can travel. Resizing keeps tiles inside the canvas without repacking them or overwriting saved positions.

To match a custom Safari wallpaper, upload the same original picture in **Page Settings**. Compatible PNG, JPEG, and WebP files within the backup image size limit are kept byte-for-byte. **Safari Window** sizes the photo to the browser window and crops the area above the page using Safari’s reported window height. The default is centered **Fill** at 100%. Use the positioning and scale sliders when you need a different crop. Safari’s bookmark export omits the wallpaper and its crop settings. [Safari Start Page background choices](https://support.apple.com/en-ie/guide/safari/ibrw01514823/27.0/mac/27)

## Data and privacy

Bookmarks, wallpaper, uploaded icons, and saved layouts stay in Safari’s local extension storage in extension mode and in the private settings file in standalone mode. The extension requests storage and unlimited storage so wallpaper and icons fit alongside settings. On first run after upgrading, it copies any settings still available in the previous IndexedDB store. If Safari no longer exposes that store, import a JSON backup. Neither mode requires an account or collects telemetry. Automatic favicons are loaded directly from the bookmarked site. A failed icon lookup shows the bookmark’s initial.

JSON backups include bookmarks and uploaded images. Keep personal backups, archives, and images outside the repository or in the ignored `local-data/` folder.

## Tests

```sh
npm test
python3 tests/safari.py
```

The Python runner opens the shipped page in installed Safari on a temporary loopback origin. It checks placement, snapping, resizing, IndexedDB persistence through reload, uploads, edits, deletion, and backup restore. The fixture dispatches pointer events to exercise drag logic. Use the installed extension to verify Safari’s override prompt, Smart Search focus after **⌘T** and **⌘N**, settings persistence after quitting Safari, and physical pointer capture.
