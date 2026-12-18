<div align="center">
  <picture>
    <source media="(prefers-color-scheme: light)" srcset="docs/assets/ciel-mark-black.svg">
    <img src="docs/assets/ciel-mark-white.svg" width="144" height="144" alt="Ciel wave mark">
  </picture>

  <h1>Ciel</h1>

  <p>Ciel is a music player for Windows, macOS, Linux, and the web, with local playback, audio effects, and device sync.</p>

  <p>
    <a href="https://github.com/diimhaze/Ciel-Desktop/releases"><img src="https://img.shields.io/github/downloads/diimhaze/Ciel-Desktop/total?style=for-the-badge&amp;label=Downloads" alt="Desktop downloads"></a>
    <a href="https://listen.ciel.party/api/stats/live"><img src="https://listen.ciel.party/api/stats/live/badge.svg" alt="Listening now"></a>
    <a href="https://github.com/diimhaze/Ciel-Desktop/stargazers"><img src="https://img.shields.io/github/stars/diimhaze/Ciel-Desktop?style=for-the-badge&amp;label=Stars" alt="GitHub stars"></a>
  </p>

  <p>
    <a href="https://github.com/diimhaze/Ciel-Desktop/releases">Releases</a> ·
    <a href="https://ciel.party">Website</a> ·
    <a href="#build-from-source">Build from source</a>
  </p>
</div>

## Explore Ciel

- Discover music through Home, Explore, Radio, Search, and Library.
- Tailor recommendations to one or more countries.
- Play local music and manage downloads, playlists, albums, and artists.
- Adjust sound with the equalizer, 8D, reverb, and spatial controls.
- Listen together, share Ciel links, and connect supported devices.
- Customize the appearance, sidebar, and player background.

## Get Ciel

Download Ciel Desktop from [GitHub Releases](https://github.com/diimhaze/Ciel-Desktop/releases). Choose the Windows installer, macOS DMG, or Linux AppImage or Debian package for your architecture. Release downloads include SHA-256 checksums.

Use [Ciel Web](https://web.ciel.party) in your browser. The companion extension supplies browser playback and connected features where required.

## Build from source

Install Node.js 22 or later and pnpm 12.11.2, then run

```sh
git clone https://github.com/diimhaze/Ciel-Desktop.git
cd Ciel-Desktop
pnpm install --frozen-lockfile
pnpm dev
```

To build the desktop installer for your platform

```sh
pnpm --filter @ciel/desktop dist
```

To build the Chromium and Firefox extensions and run tests

```sh
pnpm --filter @ciel/extension build
pnpm test
```

For hosted builds, configure the options in `app/.env.example`. Set `CIEL_SITE_ORIGINS` when packaging the extension for a hosted player. Windows exclusive audio requires the native build toolchain described in `desktop/scripts/build-native.mjs`.

## Project links

- [Ciel for Android and Android TV](https://github.com/diimhaze/Ciel) provides the mobile and TV apps.
- [Ciel Website](https://github.com/diimhaze/Ciel-Website) hosts the website and its Cloudflare Worker.
- [Ciel Backend](https://github.com/diimhaze/Ciel-Backend) supports Listen Together and connected features.

## License

Ciel uses [GNU GPL version 3](LICENSE). AutoMix components retain their [AGPLv3 license](app/src/playback/automix/LICENSE) and [attribution notices](app/src/playback/automix/NOTICE.md).
