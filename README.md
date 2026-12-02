# Wavedeck

A fast, keyboard-first desktop client for listening on SoundCloud.

Wavedeck replaces the browser tab with a native window. You get your feed without ads, your library always in the
sidebar, and a player built around SoundCloud's waveform and timed comments. It's made for people who live in long DJ
mixes, edits and underground uploads, and who'd rather press a key than hunt for a button.

> **Unofficial.** Wavedeck isn't made, endorsed or supported by SoundCloud. It talks to the same private API the
> soundcloud.com website uses, not SoundCloud's official developer API, which goes against SoundCloud's API terms.
> It can stop working whenever SoundCloud changes their site. Use it with your own account, at your own risk.

## Install (Windows 10 and 11)

No setup or developer tools needed.

1. Go to the [latest release](https://github.com/4messiah/wavedeck/releases/latest) and download
   **`Wavedeck_x.y.z_x64-setup.exe`** from the *Assets* list.
2. Double-click it. Wavedeck installs for your Windows account only, so there's no admin prompt. It adds a Start
   menu entry and opens when it's done.
3. Click **Sign in with SoundCloud** and sign in on SoundCloud's page with your email and password. That's it.

**"Windows protected your PC"?** The installer isn't code-signed (a signing certificate costs money every year), so
Windows SmartScreen may warn about it the first few times it's downloaded. Click **More info**, then **Run anyway**.
Each release lists the installer's SHA-256 checksum. To check that your download matches, run this in PowerShell:

```powershell
Get-FileHash .\Wavedeck_0.1.0_x64-setup.exe
```

**WebView2:** Wavedeck draws its window with Microsoft's WebView2, which comes with Windows 10 and 11. On the rare
PC without it, the installer downloads and installs it for you.

**Uninstall:** go to *Settings › Apps › Installed apps*, find Wavedeck, then click **⋯ › Uninstall**. To also remove
your saved sign-in and local history, delete `%LOCALAPPDATA%\dev.wavedeck.app` and `%APPDATA%\dev.wavedeck.app`.

**Updating:** download the newer installer and run it. It replaces the old version and keeps your sign-in, history
and queue.

**Switching accounts:** click *Sign out* at the bottom of the sidebar, then sign in with the other account. Your
local history and queue stay on this computer.

macOS and Linux builds aren't offered yet. You can build them from source (see below), but they haven't been tested.

## Who it's for

- **Listeners who keep SoundCloud open all day** and want something lighter and quicker than a browser tab.
- **Mix and set listeners.** The waveform is always visible, you can seek by keyboard in 5- and 30-second steps or
  jump to 10% marks, and the "IDs & times" filter pulls out every comment that asks for or names a track.
- **Keyboard people.** Almost everything has a key, and Ctrl+K searches everything.
- **Anyone tired of upsells.** No upgrade banners, no artist-tool ads, and promoted tracks are removed from your feed.

## Features

**Library and browsing**
- **Feed:** what the people you follow posted and reposted, with promoted tracks removed. There's a *Hide reposts*
  toggle, and more loads as you scroll.
- **Discover:** the mixes and stations SoundCloud picks for you, shown as shelves.
- **Search:** all of SoundCloud, plus instant results from your own library in the command palette.
- **Likes:** your full list of liked tracks, not just the first page.
- **Playlists:** yours and the ones you've liked, always in the sidebar.
- **History:** kept on your computer and not capped at 25 like SoundCloud's own. Up to 1,000 tracks.

**Player**
- **Waveform:** a large, clickable waveform in the player bar. Hovering shows the exact time.
- **Timed comments:** dots under the waveform show where people commented, brighter where it's busy. A caption shows
  each comment as playback reaches it. The Comments tab follows playback, and clicking a timestamp jumps there.
- **Queue:** *Up next* holds the tracks you add, separate from the list you're playing from, so queuing never
  scrambles a playlist.
- **Resume:** picks up where you left off, at the same track and position, with your queue and volume.
- **System media controls:** media keys and the Windows media overlay work.
- **Go+ tracks:** clearly marked when only a 30-second preview can play.
- **Track info:** the full description (where producers put tracklists and credits), stats, and copy a link, or a link
  at the current time.

## Performance

Wavedeck is built to stay out of your way when it's open all day.

- **Small native shell.** Built on [Tauri](https://tauri.app) with the system's own WebView2 instead of a bundled copy
  of Chromium. That means a much smaller download and much less memory than an Electron app or a browser tab.
- **Virtualised lists.** Only the rows on screen exist in the page. A library of thousands of likes scrolls as
  smoothly as ten tracks.
- **Waveform drawn on a canvas, only when needed.** It's redrawn only when the playhead moves a visible amount, you
  hover it, or the window resizes. Playback doesn't cause interface re-renders.
- **Streams fetched only when a track plays.** Nothing is pre-fetched or played on hover, so there are no wasted
  requests.
- **Right-sized artwork.** Lists ask for 200 px covers and the info panel asks for 500 px, instead of upscaling
  SoundCloud's blurry 100 px default. Images load lazily and decode off the main thread.
- **Fast first page.** Likes and the feed show their first page right away and load the rest in the background.

## Keyboard

| Key | Action |
|---|---|
| `Space` | Play or pause |
| `←` `→` | Seek 5 s; with `Shift`, 30 s |
| `0`–`9` | Jump to 0–90% of the track |
| `[` `]` | Previous or next track |
| `M` | Mute |
| `Ctrl+K` or `/` | Search and commands (type `>` for commands) |
| `G` then `F` / `D` / `S` / `L` / `H` | Go to Feed, Discover, Search, Likes or History |
| `↑` `↓`, `Enter` | Move through a list, play the selected track |
| `Q` / `Shift+Q` | Add the selected track to the queue, or play it next |

In the command palette, `Enter` plays the result, `Shift+Enter` adds it to the queue, `Tab` plays it next, and
`Ctrl+Enter` opens full search results.

## How it works

- **Sign-in:** happens on SoundCloud's own page, in a separate window. Wavedeck never sees or stores your password.
  Once you're signed in, it reads the session from that window, and the window closes. Google sign-in is often blocked
  inside apps, so use email and password.
- **Requests:** all go from the app's Rust side to `api-v2.soundcloud.com`. The session is never sent anywhere else,
  and the app refuses any other host.
- **Playback:** uses SoundCloud's unencrypted AAC streams through [hls.js](https://github.com/video-dev/hls.js).
  Encrypted (DRM) streams are skipped, never worked around.
- **No downloads, no offline copies.** Audio is never saved to disk.
- **Untrusted text:** comments and descriptions are always shown as plain text. The window runs under a strict
  content security policy.
- **The app doesn't change your account.** It doesn't like tracks, post comments or follow anyone.
- **Log:** the app keeps a log of what it asked SoundCloud for, visible in the app under *Log* and saved to
  `%APPDATA%\dev.wavedeck.app\wavedeck.log`. It never contains your session or stream addresses.

## Build from source

Only needed if you want to change the code. To just use Wavedeck, see [Install](#install-windows-10-and-11).

You need:

- [Node.js](https://nodejs.org) 20 or newer
- [Rust](https://rustup.rs) (stable, MSVC toolchain on Windows)
- On Windows: Visual Studio Build Tools with the C++ workload. WebView2 ships with Windows 10 and 11.

```powershell
npm install
npm run icon         # generates the app icons
npm run tauri dev    # run in development
```

To build the installer, run `.\scripts\release.ps1`. It writes `Wavedeck_<version>_x64-setup.exe` to
`src-tauri\target\release\bundle\nsis\` and prints its SHA-256 checksum.

The first Rust build takes a few minutes, and a release build takes longer. After that, rebuilds take seconds.

If you open `http://localhost:1420` in a normal browser while the dev server runs, the interface uses made-up preview
data. That's useful for working on the interface without touching SoundCloud.

## Project layout

```
src/                 Interface (SolidJS + TypeScript)
  api.ts             The one bridge to the Rust side, with preview data outside the app
  player.ts          Playback engine: audio element, HLS, queue, media controls
  data.ts            Loaders for feed, playlists, search, Discover and comments
  store.ts           App state, likes, local history
  components/        Sidebar, track list, player bar, side panel, command palette, views
src-tauri/src/
  lib.rs             Window and commands: sign-in window, session, read-only API access
  sc.rs              SoundCloud client: host check, stream selection, waveforms, log
```

## Not built yet

- Liking tracks and posting comments
- A mini-player window
- Zooming into the waveform and saving your own cue points in long mixes
- A local database for instant search across everything you've seen

## Disclaimer

SoundCloud is a trademark of SoundCloud Global Limited & Co. KG. This project is not affiliated with SoundCloud.
All music, artwork and comments shown in the app belong to their creators and are streamed from SoundCloud, not
stored or redistributed.
