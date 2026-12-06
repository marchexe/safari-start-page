# Custom Start Page for Safari

A local-first Safari Web Extension for macOS. Arrange bookmarks freely, leave space for a wallpaper, and save layouts for later. The page starts empty. Use **Edit** in the bottom-right corner to add bookmarks or import Safari Favorites.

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

### Load the extension folder directly

Clone the repository or extract its ZIP from GitHub. Load the `extension` folder inside it.

1. In Safari, open **Safari → Settings → Advanced** and enable **Show features for web developers**.
2. In **Settings → Developer**, click **Add Temporary Extension…** and select the repository’s [extension](./extension/) folder, which contains `manifest.json`. Authenticate if Safari prompts you.
3. In **Settings → Extensions**, enable **Custom Start Page** for the Safari profile you use. Accept the new-tab override if Safari prompts you.
4. In **Settings → General**, select **Custom Start Page** under **New tabs open with**. You can also select it under **New windows open with**.
5. Open a regular Safari window in the enabled profile and press **⌘T**. A muted background and **Edit** button should appear. If the built-in page still opens, confirm the extension is enabled for that profile and check whether another extension controls new tabs.

Safari removes temporary extensions after 24 hours or when you quit. Export settings before removing or reinstalling the extension so you can restore them if Safari assigns a fresh extension storage area. [Apple’s local installation instructions](https://developer.apple.com/documentation/safariservices/running-your-safari-web-extension)

### Keep a local app installed between Safari launches

Install and open the full Xcode app once. From this repository, generate a macOS app and extension with Apple’s packager:

```sh
xcrun safari-web-extension-packager "$PWD/extension" \
  --macos-only --swift --app-name "Custom Start Page" \
  --bundle-identifier local.customstartpage \
  --project-location "$PWD/build"
```

If `xcrun` cannot find the packager, select the full Xcode installation under **Xcode → Settings → Locations → Command Line Tools** and retry. In the generated project, use **Sign to Run Locally** with **Team** set to **None** for both targets. Run the containing macOS app, then enable **Allow unsigned extensions** under **Safari → Settings → Developer** and enable the extension in Safari. For an unsigned local build Safari resets the allowance at quit. The containing app can stay installed, and Safari requires you to allow unsigned extensions again the next time it launches. This route uses local signing and does not require App Store submission. [Apple’s packager documentation](https://developer.apple.com/documentation/safariservices/packaging-a-web-extension-for-safari) · [Apple’s local signing example](https://developer.apple.com/documentation/safariservices/building-and-testing-a-safari-web-extension)

For ongoing use without the temporary-extension timer or the unsigned allowance, Apple documents distributing the containing macOS app outside the App Store with **Developer ID** signing and notarization. This requires full Xcode and access to a paid Apple Developer Program team with a Developer ID Application certificate. Archive the macOS app in Xcode, use the Developer ID distribution option to sign and notarize it, then install and launch the app locally. Enable its extension in Safari and select it in General. Export settings from the temporary extension first and import them into the packaged build. [Apple’s outside-App-Store distribution instructions](https://developer.apple.com/documentation/safariservices/distributing-your-safari-web-extension)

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

Bookmarks, wallpaper, uploaded icons, and saved layouts stay in the extension’s local IndexedDB storage. The extension uses no account, backend, telemetry, browser permissions, or host permissions. Automatic favicons are loaded directly from the bookmarked site. A failed icon lookup shows the bookmark’s initial.

JSON backups include bookmarks and uploaded images. Keep personal backups, archives, and images outside the repository or in the ignored `local-data/` folder.

## Tests

```sh
npm test
python3 tests/safari.py
```

The Python runner opens the shipped page in installed Safari on a temporary loopback origin. It checks placement, snapping, resizing, IndexedDB persistence through reload, uploads, edits, deletion, and backup restore. The fixture dispatches pointer events to exercise drag logic. Use the installed extension to verify Safari’s override prompt, **⌘T**, and physical pointer capture.
