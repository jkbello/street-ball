# Street Ball

A street football game for Sessions Pro players. Play it at **https://jkbello.github.io/street-ball/**

- **Dribble Run**: run with the ball down a Nigerian street. Dodge okadas, kekes and market stalls, flick over gutters, nutmeg your real session-mates, build combos, grab power-ups and beat the keeper at goal chances.
- **3-a-side**: two-minute cage matches with keepers. Your real session-mates are your teammates and opponents, rated from their real goals and assists. Climb a 10-level ladder.

Sign in with your Sessions Pro account to get your session-mates, kits earned from your real goals, and your session's leaderboards. Data lives in the shared Jikam Supabase project (`street_ball` schema, called through `public.sb_*` functions). No money, just bragging rights.

## Develop
```
cd src
npm install
npm run build   # writes ../index.html
npm run sim     # balance checks with simulated players
```
