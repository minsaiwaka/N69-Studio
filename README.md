# N69 Studio

[Open the editor](https://minsaiwaka.github.io/N69-Studio/) · [Upload to a band](#installation) · [Run locally](#development)

Make a watch face from your photos or video and send it to a **Redmi Smart Band 3** over Bluetooth. The editor starts with an empty screen. No account or app server is required.

| Target | Supported configuration |
| --- | --- |
| Device | Redmi Smart Band 3 · M2434B1 · N69 CN |
| Firmware | 1.3.150 |
| Display | 172 × 320 px, with a 172 × 205 px artwork area |
| Animation | 8 frames at 624 ms each, looping every 4.992 s |
| Upload | Web Bluetooth in a compatible browser, plus your own band auth key |

**Experimental.** The browser transfer has been tested with a simulated band. Physical installation of a Studio-generated face is unverified. An incompatible native face can cause a reboot loop. Keep your original face and pairing information available.

## Design a watch face

1. Select **Add artwork** on the watch or drop a file into the editor. Use PNG, JPEG, WebP, GIF, a browser-decodable MP4 or WebM clip, or up to eight still images in filename order.
2. Drag the image to position it. Adjust scale and offsets. Select a timeline frame to replace it individually. A single photo stays still. Animation uses eight samples across the clip or GIF.
3. Set the clock style, text color, blinking colon, date, battery bars and bottom label. For your own digits, save the transparent strip, edit it at 278 × 40 px, then import it. Ten 26 px cells contain 0–9 and the last 18 px contain the colon.
4. Select the time below the preview to simulate a date, time or battery level. The device reads these values from its system. The bottom label is fixed text and does not change the time zone.
5. **Save project** downloads an editable JSON file with your images. **Export** produces a watch face BIN, current-frame PNG or eight-frame PNG strip.

## Installation

Use the [HTTPS editor](https://minsaiwaka.github.io/N69-Studio/) with Web Bluetooth enabled. Try Chrome or Edge on a Bluetooth-equipped computer. Disconnect the phone from the band while keeping the existing pairing.

1. Select **Upload to band**. Enter your band's 32-hex-character auth key or select your own local JSON file with an `auth_key` field. Never share the file or paste your key into an issue.
2. Select **Connect band** and choose your device. Studio authenticates the connection and reads the model, firmware and installed watch faces.
3. Review slot 65. If occupied, replacing it requires explicit confirmation and deletes its previous contents. Back up the previous BIN first. Studio verifies that built-in face 101 or 102 is active before replacement.
4. Select **Upload to band** in the dialog. Keep the device nearby and the tab open. **Installed and active** requires the device's completion reply and a fresh list confirming activation.
5. Disconnect, then reconnect the phone. To revert, use **Switch to a built-in face** while connected. This leaves the custom face on the band.

If the transfer stops, check the watch face list before retrying. If the band remains responsive, switch to a built-in face on the device or in Studio. If it repeatedly restarts and cannot connect, stop uploading and contact device support.

## Local processing

The site has no image gallery, analytics or upload server. Your media and pairing key stay in the browser. The compiled watch face goes to the selected device over Bluetooth. A saved project contains your images and any custom digit strip, so treat that file as private.

For native output, Studio downloads a [pinned neutral base](https://github.com/bernardmotoni/n69face-editor/blob/1720913737c6fe488df0bed163c85ed69ef1cf6c/bases/dial65_seventy-six.bin) or accepts the same file from disk. The SHA-256 check precedes layout changes. The repository does not distribute the base, compiled faces, fonts, or user media.

## Development

The static site is in `docs/`. Serve it locally with Python 3.

```sh
python -m http.server 8080 --bind 127.0.0.1 --directory docs
```

Open [localhost](http://127.0.0.1:8080/). Editing needs no build step. Use Node.js 22 or newer to run `npm test`. Set `N69_BASE` to the local neutral file to include the binary build test. To reproduce the bundled browser dependencies, use `npm ci` then `npm run vendor`.

- `docs/dial.js` draws the clock and data layers for the canvas and the native build.
- `docs/layout.js` contains the fixed ID 65 layout edits and pixel slots. `docs/native.js` clears the pixel region, validates the layout, writes the indexed images and recalculates the two module checksums. It only accepts the specified neutral base.
- `docs/band.js` handles pairing, transfer, response matching and activation. `docs/upload.js` manages the device dialog. The uploader takes the current editor build only.
- `tests/` covers synthetic pairing vectors, upload ordering, error handling, slot protection, palette bounds and checksums.

## Credits and license

N69 Studio is distributed under [AGPL-3.0](LICENSE). Its browser transport and CDAB handling adapt work from [Roxy-DD/LeopardLink](https://github.com/Roxy-DD/LeopardLink). The image format and neutral base workflow draw on [bernardmotoni/n69face-editor](https://github.com/bernardmotoni/n69face-editor) ([MIT](licenses/N69-Editor.txt)). The separately obtained base contains vendor layout code for interoperability and retains its original ownership.

The browser bundle uses [SJCL](licenses/SJCL.txt) for the protocol's CCM operation and [@noble/hashes](licenses/Noble.txt) for its required transfer checksum. The [Web Bluetooth API](https://developer.chrome.com/docs/capabilities/bluetooth) requires a compatible platform and device permission.

Independent community software. Xiaomi and Redmi are trademarks of their respective owners.
