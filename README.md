# MMM-Pieria

A [MagicMirror²](https://magicmirror.builders/) module that turns your mirror into a rotating museum
wall. It shows the current artwork and its museum placard (title, artist, date, medium and a short
description) from your own [Pieria](https://github.com/pieria-art/Pieria) server.

![MMM-Pieria in the fullscreen_below position, with the default clock module on top](screenshot.jpg)

Pieria is a self-hosted art display: it curates public-domain museum art and writes the placards. This
module is a thin client for it. Your Pieria server decides what to show and for how long, and the
module asks it for the next artwork when the time is up.

- **No API key, no cloud account.** The module only talks to your Pieria server on your network.
- **Needs a Pieria server.** Install one first: a Raspberry Pi, any Docker host or the
  [Home Assistant add-on](https://github.com/pieria-art/pieria-homeassistant-addon) all work.
  See the [Pieria README](https://github.com/pieria-art/Pieria#readme).
- Status: stable, maintained alongside Pieria.

## Install

From your MagicMirror² folder:

```bash
cd ~/MagicMirror/modules
git clone https://github.com/pieria-art/MMM-Pieria.git
```

There is nothing to `npm install`: the module has no dependencies. It needs Node 22 or newer, which
current MagicMirror² releases require anyway.

## Update

```bash
cd ~/MagicMirror/modules/MMM-Pieria
git pull
```

Then restart MagicMirror².

## Configure

Add a block to the `modules` array in `~/MagicMirror/config/config.js`:

```js
{
	module: "MMM-Pieria",
	position: "fullscreen_below", // art fills the screen, placard in the corner
	config: {
		serverUrl: "http://192.168.1.50:8000" // your Pieria server
	}
}
```

Use your Pieria server's IP address. `localhost` only works if Pieria runs on the same machine as
MagicMirror² and you view the mirror on that machine.

For a framed card instead of a full-screen backdrop, use a normal region such as
`position: "top_left"` and set `imageMaxHeight`, for example `"40vh"`.

## Options

| Option | Default | Description |
| --- | --- | --- |
| `serverUrl` | `"http://localhost:8000"` | Address of your Pieria server. |
| `playlist` | `""` | Name of the Pieria playlist to show. Blank = the first playlist that has artworks in it. |
| `displayId` | `"magicmirror"` | How Pieria tells this mirror apart from your other displays. Give each mirror its own. |
| `updateInterval` | `0` | Milliseconds between artworks. `0` uses the display time set on the server. |
| `minRefresh` | `15000` | Shortest time (ms) between artworks, whatever the server says. |
| `retryDelay` | `20000` | How long (ms) to wait before trying again when the server can't be reached. |
| `showImage` | `true` | Show the artwork. |
| `showPlacard` | `true` | Show the placard. |
| `showDescription` | `true` | Include the description on the placard. |
| `maxDescriptionChars` | `0` | Shorten the description to this many characters (`0` = no limit). |
| `crossfade` | `true` | Fade between artworks. |
| `imageMaxHeight` | `null` | Cap the image height, e.g. `"70vh"` or `"600px"`. |
| `imageSize` | `"full"` | `"full"` loads the server's full display image. `"preview"` loads a copy fitted inside 1920×1080, which is easier on a Pi 3 or Pi Zero 2 W but softer on a 4K or portrait screen. |

## How it works

The module's `node_helper.js` asks the Pieria server for the next artwork (`GET /next-image`) from
MagicMirror²'s Node side, so browser cross-origin rules never get in the way. The browser only loads
the image itself, straight from your Pieria server.

Each request moves this `displayId` on to its next artwork, so the module asks once per artwork and
never polls. Two mirrors on the same server keep their own place as long as their `displayId`s differ.

If the server is briefly unreachable, the module keeps showing the last artwork and tries again.

## Troubleshooting

- **"Can't show art from Pieria at …"**: MagicMirror² can't reach that address. Open
  `<serverUrl>/playlists` in a browser on the mirror; it should show a list of playlists.
- **"no playlists with artworks in them yet"**: the server is still downloading its first art pack,
  or every playlist is empty. Wait a few minutes or add artworks in Pieria's admin page.
- **Text shows but no image**: the browser showing the mirror can't reach `serverUrl`. This happens
  when `serverUrl` is `localhost` and you view the mirror from another device.

## Development

```bash
npm test
```

The tests use Node's built-in test runner and need no install.

## License

[Apache-2.0](LICENSE). Pieria itself is AGPL-3.0; this module is a separate client and is licensed on
its own terms.
