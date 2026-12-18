# Ciel interface design

## Design references

The [AwesomeUI collection](https://github.com/ArcaDone/AwesomeUI) provides
additional interaction references. Its FeatureCarousel and DoubleCarousel
demonstrate card navigation, snapping and synchronized gestures. Ciel adapts
these patterns to its React shelves, keeping artwork and labels readable and
supporting keyboard and reduced-motion preferences. The reference is pinned
to revision `5bef7e731bf817d962384f92a6b48094b5b762b4`.

AwesomeUI is licensed under Apache 2.0. These interactions are implemented in
Ciel’s own components. Preserve the upstream license and applicable notices if
upstream code is incorporated later.

## Layout and hierarchy

Use the shared page gutter and page header for primary screens. Keep related
controls together and separate sections with a clear vertical rhythm. Prefer
the 4, 8, 12, 16, 24, 32 and 40 px spacing scale. Use the existing artwork
and navigation radii from `app/src/styles/tokens.css`.

Use the system font stack and the existing type utilities. Page titles lead,
section titles group content, and secondary text provides context. Allow
labels to wrap at narrow widths. Keep controls reachable when the sidebar
collapses or the player expands.

## Materials and interaction

Keep the supplied live background available and respect its toggle. Place
readable surfaces behind text over moving artwork. Check light and dark
themes, increased contrast and reduced motion. Use native focus-visible
behavior, clear accessible names and visible keyboard focus.

Every interactive control should have distinct hover, focus, pressed and
disabled states where applicable. Provide useful loading, empty and error
states, with a retry action when recovery is possible. Preserve playback and
Ciel Connect behavior while changing presentation.

## Review checklist

- Review onboarding, Home, Explore, Radio, Library, Search and Settings.
- Review the sidebar, mini-player, expanded player and dialogs.
- Check desktop and narrow layouts, light and dark themes, and keyboard use.
- Verify contrast against changing backgrounds and check reduced-motion behavior.
- Run the workspace type checks and tests, then inspect representative screens.
- Record any native-platform or account-dependent checks that could not run.

## Visual audit fixtures

Run `pnpm --filter @ciel/app dev` and open `/visual-audit.html` on the
Vite server. Add `?page=explore&theme=light` or choose `home`, `radio`,
`library`, `library/albums`, `library/songs`, `search`, `settings`,
`settings/appearance` or `settings/audio-lab`. The `mode` parameter accepts
`welcome`, `player`, `queue`, `lyrics` and `dialog`. For side-by-side 390 px
previews, open `/visual-audit-frame.html?page=explore` or
`/visual-audit-frame.html?mode=player`.

These development-only fixtures use generated artwork and a simulated account
and bridge. They exercise layout and navigation without playing audio or
connecting a real account. The narrow previews use browser frames and check
responsive CSS at 390 px. Native window chrome, hardware audio, screen-reader
announcements and real device sync still need platform testing.

## Verification record

The Windows development environment was used to inspect desktop and 390 px
light and dark layouts for the main screens, onboarding, Library navigation,
Settings, dialogs, and the expanded player and queue. A Windows Electron build
was also opened to check Library navigation and expanded artwork. The review
corrected player artwork sizing and album grids at narrow widths, aligned
Explore cards with the shared shelves, improved settings grouping and menu
readability, and made queue actions keyboard reachable. Workspace type checks,
tests and production builds are run with `pnpm typecheck`, `pnpm test` and
`pnpm build`. The Windows desktop build also uses
`pnpm --filter @ciel/desktop build:app`.

The Windows build environment lacked MSVC, the Windows SDK and node-gyp
headers, so its native WASAPI module was skipped. macOS and Linux native
windows, hardware output and live Connect sessions were not verified here.
