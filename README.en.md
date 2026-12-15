<p align="center">
  <img src="build/appicon.png" width="128" alt="Malongo the cat">
</p>

<h1 align="center">MalongoBot</h1>

<p align="center">
  The episode timer for recording long plays with friends.<br>
  <a href="README.md">Português</a>
</p>

---

You record 6 hours of gameplay and want to cut it into several 20-minute videos. MalongoBot puts everyone on **the same timer**: when an episode ends, **everyone hears the same sound** and **your channel's logo pops up in the corner of the screen**, on top of the game. Wrap up the scene and start the next episode.

It works **without a server**: the PCs connect directly to each other (peer-to-peer). And you can make it your channel's own, with your own audio clips and logo.

## Features

- **Rooms with invite codes.** Create a room, send the code (`K7QF-9XMB-2HTD`) to your friends on Discord, done.
- **Synced timer.** Anyone in the room can start, pause or restart, and everyone sees who did what. The episode ends at the same moment on every PC, even if their Windows clocks disagree.
- **Custom sounds.** Drag audio files into the app or record with the microphone. Each person picks which of their sounds go into the **room pool**:
  - **Shuffle:** every sound plays once before any of them repeats.
  - **In order:** you set the sequence.
- **Alert on top of the game.** The logo slides into the bottom-left corner with a "The video is over!" bubble. It doesn't steal focus from the game and goes away on its own.
- **Channel logo.** PNG, JPG or WebP get the app's animation, and animated GIFs play as they are. Whoever changes the logo changes it for the whole room.
- **Session log.** Start, pause and end times of each episode, exportable as TXT or CSV to help with editing.
- **OBS source.** Browser Source links that show the timer and the alert in your recording or stream.
- In **English and Portuguese**.

## Download

1. Go to [**Releases**](https://github.com/Guglevers/MalongoBot/releases). Versions marked **Pre-release** are test betas.
2. Download one of:
   - `MalongoBot-x.y.z-setup.exe`: installer, adds a Start menu shortcut.
   - `MalongoBot-x.y.z-portable.exe`: just run it, no install.
3. The app isn't code-signed yet, so Windows may show **"Windows protected your PC"**. Click **More info → Run anyway**.

Requires Windows 10 or 11. The UI is drawn with WebView2, which ships with Windows.

The app tells you when a new version is out (you can turn this off in **Settings**).

**Verify the download (optional):** every release has a `SHA256SUMS.txt` with each file's fingerprint. In PowerShell, run `Get-FileHash .\MalongoBot-x.y.z-setup.exe` and compare the result with that file's line. If it matches, the file is exactly what GitHub Actions built from this code.

## How to use

1. **First launch:** pick the nickname others will see.
2. **Create a room:** give it a name and pick the episode length (20 min by default). The room code shows at the top: click it to copy and send it to your friends.
3. **Join a room:** paste the code on the home screen and click **Join**. Rooms you've used stay on the list so you can rejoin with one click.
4. **Timer:** click **Start episode**. When it ends, the sound plays, the logo shows up and the timer waits at 00:00 until someone clicks **Next episode**.
5. **Sounds:** in **Add sounds** (or the music note icon inside a room), drag MP3, WAV, OGG, M4A or WebM files (up to 10 MB), or record with the microphone (up to 30 s). Checked sounds go into the rooms' pool. In the room's **Sounds** tab you choose shuffle or in order, see which one is next and draw another.
6. **Logo:** in the **Logo** tab, add your channel's image and click it to use it in the room. **Test alert** shows how it will look.
7. **Log:** the **Log** tab lists the session's episodes. Export it as TXT or CSV when you finish recording.

The app can stay minimized while you play: the alert and the sound still come through.

### Using it with OBS

The links are in **Settings → OBS source**. In OBS, add a **Browser** source with:

| Link | Shows |
| --- | --- |
| `http://localhost:7417/obs/timer` | the timer, on a transparent background |
| `http://localhost:7417/obs/alert` | the logo alert in the bottom-left corner (size it like the scene, e.g. 1920×1080) |
| `http://localhost:7417/obs/alert?sound=1` | the alert with its sound (check "Control audio via OBS") |

Extra options at the end of the link: for the timer, `&size=120` (font size in px), `&color=ffffff` and `&label=0` (hides "Episode N"). For the alert, `&scale=1.5`, `&seconds=8` and `&test=1` (repeats a test alert every 8 s, for positioning).

If port 7417 is busy (for example, with two instances of the app open), the app uses the next free one and shows the right links in **Settings**.

## Privacy and connections

MalongoBot has no server of its own, no accounts, no ads and no telemetry. It only connects to:

| Who | When | What goes there |
| --- | --- | --- |
| **Public Nostr relays** | When you join a room | Only the handshake that lets the PCs find each other, encrypted with the room code. Your nickname and files never go through them. |
| **The other participants** | While you're in the room | Directly between the PCs, over encrypted WebRTC: your nickname, the names of the sounds you put in the pool, the timer state and, when needed, the room's sound files and logo. As with any P2P connection, participants learn your IP address. |
| **Your TURN server** | Only if you set one up | Relays the connection to the other participants, still encrypted. |
| **GitHub** (`api.github.com`) | When the app opens | Asks for the newest version. You can turn this off in **Settings**. |

- The room code is also the password that encrypts the handshake. Without the code, nobody can find the room.
- Like any internet service, the relays, the TURN server and GitHub see the IP address of whoever connects to them.
- The OBS sources run only on your PC (`localhost`) and don't accept outside connections.
- Your files live in `%APPDATA%\MalongoBot`.

## Restricted networks (TURN)

Direct connections work on most home networks. Some networks block them: office and campus networks, some mobile carriers and ISPs with CGNAT. When that happens, the room shows **"Couldn't connect to someone in the room"**. The fix is a **TURN** server, which relays the connection. Services with a free tier are plenty for MalongoBot, which exchanges very little data (only the sound files and logo weigh anything).

1. Create a free account with a TURN service. Two options:
   - [**ExpressTURN**](https://www.expressturn.com/): free plan with 1000 GB a month, port 3478 (UDP and TCP).
   - [**Metered Open Relay**](https://www.metered.ca/tools/openrelay/): free plan with 20 GB a month, ports 80 and 443 (including `turns:`, which gets through most firewalls).
2. In the service's dashboard, copy the server **address** (starts with `turn:` or `turns:`), the **username** and the **password**.
3. In MalongoBot, open **Settings → TURN server** and paste all three. If the service gives several addresses, paste them all in the same field, separated by spaces.
4. Click **Test**. "It works" means you're set. Otherwise the app tells you whether the username and password or the address is the problem.
5. If you're already in a room, click **Reconnect now**.

Whoever sets up TURN can then connect to everyone in the room. If more than one person is on a restricted network, each of them needs to set it up (they can share one account). On office or campus networks that block almost everything, prefer a `turns:` address on port 443.

## Troubleshooting

**Can't connect to a friend.** See [Restricted networks (TURN)](#restricted-networks-turn).

**The logo doesn't show on top of the game.** Games in **exclusive fullscreen** don't let any window show on top. Use **borderless window** (windowed fullscreen) mode, which most current games have. The sound and the OBS sources work in any mode. The alert shows on the monitor of the window in focus.

**I can't hear the sound.** Check the volume in **Settings** and use **Test sound**.

## Development

Built with [Wails v2](https://wails.io) (Go) and React + TypeScript + Vite, with Tailwind and shadcn/ui. P2P uses [Trystero](https://github.com/dmotz/trystero).

Requirements: Go 1.25+, Node 22+ and the Wails CLI (`go install github.com/wailsapp/wails/v2/cmd/wails@v2.13.0`).

```sh
wails dev     # development with hot reload
wails build   # builds build/bin/malongoBot.exe
```

To try a room on your own, run two instances with separate profiles (each profile has its own data folder):

```powershell
$env:MALONGOBOT_PROFILE="a"; .\build\bin\malongoBot.exe
$env:MALONGOBOT_PROFILE="b"; .\build\bin\malongoBot.exe   # in another terminal
```

The full specification (in Portuguese) is in [docs/SPEC.md](docs/SPEC.md).

**Releasing:** create and push a `vX.Y.Z` tag (`git tag v0.2.0 && git push origin v0.2.0`). GitHub Actions builds and publishes the installer, the portable executable and `SHA256SUMS.txt` on Releases. Tags with a suffix (`v0.2.0-beta.1`) come out as a **Pre-release** and don't trigger the in-app update notice. Code signing is described in [docs/SIGNING.md](docs/SIGNING.md) (in Portuguese).

## License

[MIT](LICENSE): use, modify and distribute it freely, keeping the copyright notice.
