# Sessions Games

Games for [Sessions Pro](https://sessionspro.app) players, at **https://games.sessionspro.app/**.

Quick, competitive games for session players, starting with 7-a-side street football. Anyone can play: create a player, earn XP, level up your card. Sessions Pro players can link their account to play with their real session-mates and real cards.

- **Basketball, Penalties, Padel, Badminton:** one-minute mini games against a rival (a real session-mate when linked); your card stats change how you play.
- **Football (7-a-side):** 90-second matches, winner stays on and the next team comes in, just like a real session night.
- Basketball 3x3, padel and badminton are coming, one at a time, on the same pattern.

## Build

```
cd src
npm i phaser@3 @supabase/supabase-js esbuild @fontsource/lilita-one @fontsource/nunito
python3 build.py        # writes ../index.html (app) and ../game.js (the match, loaded in the background)
node sim5.mjs           # balance check for the match engine
```

Operated by JIKAM NIG LTD, Abuja. Formerly Street Ball.
