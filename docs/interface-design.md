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
