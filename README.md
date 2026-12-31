# FuseBox

Play it on the playtest site at `/play/fusebox`. This repo is published by GitHub Pages at https://sinbad-studios.github.io/ss-fusebox/ and runs inside the playtest site's frame; opened directly, it redirects there.

Pushing to `main` publishes the game (GitHub Pages, a minute or two).

The playtest shim (`<script src=".../playtest/shim.js" data-game="fusebox">`) must stay in `<head>`: it reports level progress with `window.Playtest?.progress(level, label)` and tells the playtest site when the player is active.

New players start in a guided tutorial (`tutorial.js`): six lessons on their own practice boards, with the clock, heat and stress paused. It can be replayed from the main menu or Settings, and `tutorialCompleted` in the local save remembers it. Music credits (Kevin MacLeod, CC BY 4.0) are under Settings → Music credits.
