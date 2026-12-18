# Noodle Riot

A chaotic physics brawler for 2–8 stick figures with springy noodle limbs. Punch, kick and throw each other around fourteen hazardous stages, grab weapons that parachute in, and be the last one standing. Play on one keyboard, with controllers, against bots, or online with friends through a server on your own PC.

Everything is drawn in code (no image or sound files) and all of it is original.

---

## Play locally (no install)

Open **`public/index.html`** in Chrome, Edge or Firefox, choose **Local brawl**, pick 2 to 8 **player slots**, and have each player press their attack key to join. Empty slots can be filled with bots (Easy / Normal / Hard), so a single player can fight the computer.

| Player | Move / jump / down | Attack | Grab / throw | Go limp |
|---|---|---|---|---|
| WASD | `W A S D` | `F` (or left mouse) | `G` (or right mouse) | `R` |
| Arrows | `↑ ← ↓ →` | `.` | `/` | `,` |
| IJKL | `I J K L` | `O` | `P` | `U` |
| Numpad | `8 4 5 6` | `7` | `9` | `0` |
| Controller | stick / d-pad, `A` / `LB` jumps | `X` / `RT` | `B` / `Y` / `RB` / `LT` | press right stick / `View` |

Every key can be changed in **Settings → Keyboard**. The WASD player can also aim with the mouse (toggle on their slot). `Esc` pauses.

### Phones and tablets
On a touch screen, player 1 starts on **on-screen controls** (or tap **+ Touch** on an empty slot). Put your left thumb down anywhere on the left half and drag to move and aim (pull down to drop through platforms); the right side has **Attack**, **Jump**, **Grab** and **Limp**, and a thumb can slide between them. The **❚❚** button pauses. Hold the device sideways for the biggest view; **Full screen** on the main menu hides the browser bars where the browser allows it.

**Settings → Touch controls** sets when they show (automatically on touch screens, always, or never), their size, and vibration on hits. Phones work online too: open the server's address in the phone's browser.

> Many keyboards cannot register lots of keys held at once ("ghosting"). If a move drops out with four people on one keyboard, use controllers or spread players across keyboards.

### Controllers
Up to four Xbox, PlayStation, Switch or generic controllers (so with the four keyboard layouts, eight people can play on one PC). Press any button once so the browser notices it; then the whole game works from the controller, menus included: the bottom button picks, the right button goes back, `Menu`/`Options` pauses (and starts the fight from the local setup). The right stick aims freely.

**Settings → Controllers** shows what each one is doing, and lets you change buttons, the stick dead zone and rumble. If a controller drops out of a local match, the game pauses.

> Some browsers (Firefox among them) hide controllers from pages loaded over plain `http` from another computer. If yours does when joining a friend, use Chrome or Edge, or open your own copy of `public/index.html` and choose **Join online**.

### Skins
**Skins** in the main menu (or **Skin** on a player's card) sets body and second colour, headgear, eyes and outfit, for each of the eight local players. If you never picked one, you get your slot's look, in another colour if someone already wears it. Player 1's is also worn online: the server keeps everyone's skin and sends it to all players, so everyone sees the same thing. You can change it in the lobby with **Change skin**; it applies from the next match. Skins are saved in your browser.

### Themes
**Settings → Theme** has six themes, and any colour can be changed to make your own. Themes recolour menus, health bars and the mood of the arenas, only on your own screen.

### How a match works
- **Rounds**: last fighter standing takes the round; first to N round wins takes the match. Each round can be on a different stage (**Shuffle**).
- **Lives**: one long round; everyone has N lives and respawns briefly invulnerable.
- Long rounds go to **Overtime**: everyone slowly loses health.
- The less health you have, the further you fly. Off the edge is out.

### Moves
- **Jump** (hold for higher), **wall jump**, **down** to drop through thin platforms or fall faster.
- **Second jump**: jump again in mid-air, not as high as the first. You get it back when you land.
- **Perfect jump**: make the second jump just before someone hits you (within about 0.15 s). You still take the damage, but you are only nudged: no knockdown, and you keep your weapon. It works against people, not hazards.
- **Go limp**: flop on purpose; hold to stay down. You keep what you are holding.
- **Attack**: three-punch combo (the third hits hard), or swing/fire your weapon. An empty gun is thrown.
- **Grab**: pick up a weapon; while holding one, throw it (**down + grab** drops it). Empty-handed with nothing nearby, grab is a **kick** that knocks people flat.
- Swing a melee weapon at a bullet, disc or rocket to **bat it back**.

### Weapons
Melee: Bat, Cleaver, Skewer (long thrust), Mallet (slow, huge knockback), Noodle Whip (long reach, pulls people towards you), Frying Pan (shots bounce off it when it is pointed at them), Storm Fan (blows people away). Guns: Pepperbox, Scattergun, Rattler (automatic), Lid Flinger (bouncing discs), Kettle Cannon (rockets), Sugar Torch (short-range flames), Mochi Mortar (sticks to people and walls, then pops), Chopstick Bow (goes through people). Throwable: Dumpling Bomb (can be caught and thrown back) and Steel Balls. Melee weapons wear out; guns have limited ammo.

**Tung Tung Tung Sahur.** Glowing bat pieces parachute in every 10–20 seconds; run into one to collect it (the HUD shows how many you have). Three turn you into Tung Tung Tung Sahur for 15 seconds: a wooden log with a huge bat that hits very hard, who takes half the damage and knockback and cannot drop the bat. Get knocked out and your pieces fly off for anyone to take.

**Steel Balls** (a nod to Gyro Zeppeli) are the rarest drop. You carry two. A thrown ball ricochets off walls, drills into whoever it hits, whirls them off their feet and spins back to your hand, so they never run out. **Grab** calls a ball back early. With both away you fight with your fists. Each time a hit knocks you over you drop one of them; grab it to have two again. If you are knocked out or drop them, they fall to the floor for anyone to take.

### Stages
| Stage | Hazard |
|---|---|
| Topple Yard | A wrecking ball sweeps the middle; gap between rooftops |
| Slag Works | Molten floor that periodically surges; moving lifts |
| Rip Cut | Conveyor belts feeding into saw blades; a saw on an overhead track |
| Thin Ice | Slippery floor, platforms that crack and fall, icicles from the ceiling |
| Dead Orbit | Low gravity; laser grid that warns, then fires |
| Night Market | Bouncy awnings (hold down to land softly); plenty of barrels |
| Last Train | A train runs through the lower level; signals flash and a horn sounds first |
| Steam Springs | Geysers in the floor and the gaps; they bubble, then throw you up |
| Gale Deck | An airship in gusts of wind, left and right in turn; the flags warn you |
| Tick Tock Tower | Platforms turning like a wheel, with a pendulum through the middle |
| Last Period | A bell rings, the lights go out, and a giant ruler flattens the row that stays lit |
| Noodle Bowl | Scalding broth, eggs that roll over, and chopsticks that go for whoever stands still |
| Elevator Panic | A new floor about every 13 seconds: low gravity, a flood to swim in, raining weapons, or ice |
| Tug of War | Damage tips the deck toward the side that took it, and everyone slides. Weapons land at the low end |

Crates can be knocked into people; red barrels explode.

---

## Play online (from your own PC)

One PC runs a small Node.js server that serves the game page and runs every match. Everyone else just needs a browser. **Anyone who connects can open a lobby and be its host**; the lobbies and matches still all run on that one PC.

### Start the server
1. Install **Node.js 18 or newer** from <https://nodejs.org>.
2. In this folder, double-click **`start-host.bat`** (Windows) or run **`./start-host.sh`** (macOS/Linux).
   It installs what it needs the first time, builds the obfuscated copy of the game (see below), starts the server and opens the game.
   Or, by hand:
   ```
   npm install
   npm start               # build, then serve the obfuscated copy on port 3000
   node dist/server.js 4000   # after a build: another port
   npm run dev             # the readable source as it is, for working on the game
   ```
3. If Windows asks whether Node.js may use the network, allow it on **private networks**.
4. Open <http://localhost:3000>. **Host online** lists the address friends should use, e.g. `192.168.1.20:3000`. The server window prints it too.

Leave the server window open while anyone plays. The person at that PC does not have to play or be in a lobby.

### On a Linux server
The same steps work on Linux (any distro with **Node.js 18 or newer**; `node --version` to check):
```
git clone https://github.com/29edelacruz/NoodleRiot.git && cd NoodleRiot
./start-host.sh            # installs, builds the obfuscated copy, serves on port 3000
./start-host.sh 8080       # or another port (PORT=8080 works too)
```
Logging in with Formbar needs nothing extra: Formbar sends each player's browser back to the address they opened the game at. Put your settings in `.env` before starting (`cp .env.example .env`; see the table under *Formbar login* below).

To keep it running after you log out and start it with the machine, use a systemd service, e.g. `/etc/systemd/system/noodle-riot.service` (change the user and folder):
```ini
[Unit]
Description=Noodle Riot
After=network-online.target

[Service]
User=noodle
WorkingDirectory=/home/noodle/NoodleRiot
ExecStartPre=/usr/bin/node build.js
ExecStart=/usr/bin/node dist/server.js 3000
Restart=on-failure

[Install]
WantedBy=multi-user.target
```
Then `npm install` once in that folder, and `sudo systemctl enable --now noodle-riot`. Logs: `journalctl -u noodle-riot -f`.

**Behind nginx (for https and a normal address).** Players then reach the game at e.g. `https://riot.example.com`. The proxy **must** say who each player is: without it, every player looks like the server's own PC, which plays free and can close lobbies. The server reads `X-Real-IP`, `X-Forwarded-For` or `Forwarded`:
```nginx
location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;       # the game's WebSocket (/play)
    proxy_set_header Connection "upgrade";
    proxy_set_header Host $host;                  # so Formbar sends players back to the right address
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;   # https: the login cookie is then sent over https only
}
```
Caddy (`reverse_proxy 127.0.0.1:3000`) sends these by itself. Open the firewall for 80/443 (or the game's port if there is no proxy), e.g. `sudo ufw allow 3000/tcp`.

### Friends: connect
- **Same Wi-Fi / LAN**: open `http://192.168.1.20:3000` (the server PC's address) in a browser, or choose **Join online** and type it over the public server's address, which is filled in (`NR.PUBLIC_SERVER` in `public/client/net.js`).
- **Over the internet**: the owner of the server PC forwards **TCP port 3000** on their router to it (look for "port forwarding" in the router's settings; the PC's LAN address is the one the game shows) and shares their **public IP** (search "what is my IP" on that PC). Friends join `PUBLIC-IP:3000`.
  - No access to the router? Any TCP tunnel works, e.g. `ngrok http 3000` or `cloudflared tunnel --url http://localhost:3000`. Friends open the tunnel's https address, or paste it into Join online.

### Lobbies: join one or host your own
After connecting you see all open lobbies. **Join** one, or choose **Open a lobby**, give it a name and 2 to 8 slots, and you are its host.

The host picks the number of slots, stage and rules, adds bots, starts and ends matches, and can remove people. **Make host** on someone's card hands the lobby over to them. Slots can be changed between matches, but not to fewer than the people in them. If the host leaves, whoever has been there longest takes over; an empty lobby closes by itself.

Whoever plays on the server PC itself (through `localhost`) can also **Close** any lobby from the list.

**Leaving by mistake.** Whoever leaves a lobby, closes or reloads the page, or loses their connection keeps their place for **30 seconds**. Their fighter waits for them, shown as *Away* on the lobby screen. Coming back in time (reloading the page, the game reconnecting by itself, or **Go back** in the lobby list) gives them the same fighter, mid-match included. After 30 seconds a bot finishes their fight and the slot frees up. Nobody is kept waiting for when the host removed them, the owner disconnected them, or they were banned.

### Obfuscated code
What the host serves is an obfuscated copy of the game, made by `build.js` into `dist/` (not in git): every script, the server's, the page's and the Matter.js physics library alike, is run through [javascript-obfuscator](https://github.com/javascript-obfuscator/javascript-obfuscator): every name renamed, every string encoded, and the control flow scrambled (except in the physics, which runs 60 times a second and would slow down several times over). Matter.js keeps its licence line, as its MIT licence asks. The page's scripts become one file, `game.js`, so a refresh loads all of the game or none of it. The HTML and CSS lose their comments and spacing. The readable source stays in this folder; change it, then build again (`npm run build`, or just restart with `start-host`). `dist/server.js` reads `.env` and `formbar.json` and keeps `accounts.json` and `bans.json` in this folder, so nothing is lost between builds.

Obfuscation makes the code hard to read, not impossible; what makes people pay is that the server checks every payment itself (below).

### Pay to play: 10 digipogs
Playing on a server costs **10 digipogs**. Until someone has logged in with Formbar and paid, the server shows them a pay page in place of the game, will not send them the game's scripts, and will not let them connect to play. They log in, type their digipog PIN, and the digipogs go to the game's owner (a Formbar exchange, like buying coins below). Paying once lets them play for good, unless `ENTRY_HOURS` says otherwise. An admin can change the price, the hours, or make it a price **per match** in the game (**Admin → Accounts**): that is kept in `accounts.json` and wins over `ENTRY_FEE`, `ENTRY_HOURS` and `ENTRY_PER` until they press **Back to server settings**. A change is for new payments: whoever has paid keeps the hours or matches they paid for, and nobody is charged a price their page did not show.

**Per match**: Formbar needs the player's PIN for every payment and the game never keeps it, so players pay for 1, 3, 5 or 10 matches at a time, on the pay page or in the lobby (**Pay for more**). Each online match they fight in uses one up, bots or not; watching is free, and someone with none left keeps their slot and watches. A match stopped in its first 30 seconds gives it back. Local brawl is not counted: it runs in the player's own browser. Whoever plays on the server PC itself (through `localhost`) never pays. Nor do the Formbar users listed in `FREE_PLAYERS`, once they log in.

This needs `OWNER_ID` (or `POOL_ID`) set in `.env` or `formbar.json` (below); until it is, nobody but the server PC can play. A copy of the game opened from its files (`public/index.html`) is not served by anyone, so nothing can charge for it: hand out the server's address, not the files.

### Formbar login, coins and the shop
Players **log in with Formbar** to pay to play (above), and to keep coins (main menu → **Shop**).

- **Earning**: an online match played to the end, against at least one other person, pays 5 coins, plus 2 per KO, 3 per round won and 10 for winning, up to 50. Matches where you used the owner's cheats do not pay. The numbers are in `public/shared/shop.js`.
- **Buying coins with digipogs**: pick an amount, type your digipog PIN, **Buy**. The digipogs go to the game's owner on Formbar (a Formbar *exchange* in the player's name; Formbar keeps 10% of every payment as tax) and the coins arrive straight away. Completed payments cannot be refunded.
- **The shop** is empty for now. To sell something, add a row to `NR.SHOP` in `public/shared/shop.js`; the server takes the coins and remembers who bought what.

Setting it up: copy **`.env.example`** to **`.env`** next to `server.js` and change what you need (restart the server after changing it). `.env` is not in git, so each machine has its own. Anything not in `.env` comes from `formbar.json` (in git, so a fresh copy still pays the right account), then from the defaults.

| `.env` | `formbar.json` | What it is |
|---|---|---|
| `PORT` | | The port the game is served on (3000). |
| `FORMBAR_SERVER` | `server` | Which Formbar logs players in and takes payment: `formbeta` (log in at `formbeta.yorktechapps.com`, API at `formbarapi.yorktechapps.com`; the default) or `formbar` (both at `formbar.yorktechapps.com`). A Formbar user id belongs to one server, so the ids below must be ids there. |
| `FORMBAR_CLIENT_URL`, `FORMBAR_API_URL` | `clientUrl`, `apiUrl` | Only if that server's addresses change. |
| `POOL_ID` | `poolId` | A Formbar **digipog pool** to pay instead of `OWNER_ID`; not set. It wins over `OWNER_ID`. If it is mistyped, paying is off: nobody else is paid instead. |
| `OWNER_ID` | `ownerId` | **Your** Formbar user id (142): the account digipogs are paid to. Until it (or a pool) is set, paying (to play, or for coins) is switched off, and only the server PC can play. |
| `ENTRY_FEE` | `entryFee` | Digipogs to play (10). `0` makes playing free. |
| `ENTRY_HOURS` | `entryHours` | How long one entry lasts, in hours. `0` (the default): pay once, play for good. |
| `ENTRY_PER` | `entryPer` | What the fee buys: `time` (the hours above, the default) or `match` (one online match each). |
| `FREE_PLAYERS` | `freePlayers` | Formbar user ids who play free once logged in (142, 100, 130). |
| `ADMIN_PLAYERS` | `adminPlayers` | Formbar user ids who are **admin** once logged in (142), on any browser, with no owner key. They also play free. Only list people you trust with bans and coins. |
| `COINS_PER_DIGIPOG` | `coinsPerDigipog` | Coins for each digipog (10). |
| `COIN_PACKS` | `packs` | The digipog amounts on offer (10, 25, 50, 100). |

Settings in the real environment win over `.env`, e.g. `PORT=8080 ./start-host.sh`. The server prints which Formbar it uses when it starts.

How it works: **Log in** sends the browser to Formbar, which sends it back to this server's `/login` with a token. The server asks Formbar whose token it is, and gives the browser its own login cookie (only a hash of it is stored). Coins and logins are kept in `accounts.json` next to `server.js` (not in git). Formbar's token is only kept in memory, so after a restart players log in again before they can buy. The digipog PIN is passed to Formbar once and never stored; still, over plain `http` it crosses the network as typed, so players should only buy on a server they trust.

### The owner: admin panel, cheats, bans
The game has one owner, who holds a secret **owner key**. Make it once with `node admin-setup.js`: the key goes in `owner-key.txt` (ignored by git; keep it secret), and only a hash of it goes in `public/shared/owner.js`, which is committed. Every copy of the game and every server running it then recognises the owner, and nobody else. `node admin-setup.js --new` replaces a key that got out.

There are two ways to be admin:
- **Log in with Formbar** as someone in `ADMIN_PLAYERS` (Formbar user **142**). This works on any browser, and only on servers with that setting. The server goes by the login it checked with Formbar, so typing the id somewhere does nothing. On the server PC itself, log in too: from the Shop.
- **The owner key**: in the game, **Settings → Owner key** signs a browser in, on any server running this game.

An admin gets **Admin** (main menu, the lobby list, a lobby, and the pause menu):
- **Cheats**, in the owner's own matches only: God mode, Infinite ammo, Super speed, Moon jump, One-hit KOs, Rapid fire, Mega knockback. Online the server applies them, so nobody else can switch them on.
- **Tung Tung Tung Sahur**: become him for the rest of the round (or change back), turn anyone else into him, or give yourself a bat piece.
- **Everyone at once**, in a match: launch, freeze or disarm everyone but you, or put a random weapon in every empty hand.
- **In a match**: shield yourself for 10 seconds, heal yourself or everyone, a weapon rain, any weapon in your hands, win the round (in lives mode, the match) or skip it, and for anyone else: launch them into the air, freeze them for 3 seconds, bring them to you, disarm, arm or shield them, heal them or knock them out.
- **Any lobby**: the owner runs whatever lobby they are in as if they were its host (slots, bots, stage, rules, starting and ending matches, removing people), and can make themselves host. **Join** gets them into any lobby, even one they were removed from.
- **Server**: how long it has been up and how busy it is, a **message to everyone** on it, and **Lock**, which keeps anyone new out (the owner can always get in).
- **People**: everyone on the server, where they are, their Formbar account and their ping. Send one person a **message**, or **Move** them into a lobby. **Kick** removes someone from their lobby (they cannot rejoin it), **Disconnect** takes them off the server (they can come back), **Rename** gives them a name you type or pick (or a fighter's name), **Clear warning** takes back a name warning, **Ban** for an hour, a day, a week or for good. Lobby hosts cannot kick the owner, and nobody can ban them.
- **Accounts**: the **price to play**, for a number of hours or per match, and everyone who has logged in with Formbar. **Give** or **take coins**, and **let someone play free** (by Formbar user id, even before their first visit).
- **What happened lately**: who came and went, matches, and what admins did, since the server started.
- **Lobbies**: join, rename, **fill with bots**, **start** or end the match, close, or close them all. **Banned**: the ban list, with **Unban** and **Unban everyone**.

A server only knows the owner whose key hash is in *its* copy of `owner.js`. After making a new key, push `owner.js`: friends who host need that version (and a restart) before their servers recognise you. The admin panel says so when a server runs a copy with a different key.

Names are checked: an inappropriate name or lobby name is replaced (a player becomes, say, *Yuzu*) with a warning, and another one within a week is a 24-hour ban. A rename by the owner can count as that warning (a switch on the Rename screen, on unless you turn it off); renaming alone never bans anyone. Bans stick to the player's address and their browser, and are kept in `bans.json` next to `server.js`.

> Fair warning: the code is open, so anyone can change their own copy, or run a server with the check taken out. What the owner key guarantees is that nobody else is admin on a server running this game unchanged, and that the key itself is never in the repository.

### After updating the game
Restart the server, and have everyone refresh the page. Players on a different version are told so instead of joining.

### What to expect
- Up to 8 fighters per lobby; anyone beyond that watches and gets the next free slot (16 people per lobby).
- Up to 16 lobbies and 64 people on one server. Over the internet, upload speed is the likelier limit.
- If someone disconnects mid-match, a bot takes over their fighter.
- Good to roughly 150 ms ping. It is a fighting game, so lower is better; LAN is ideal.

### How the netcode works
- The **server is authoritative**: it runs the real simulation at 60 ticks per second and accepts only button presses from clients, never positions.
- It sends **30 snapshots per second**, packed as compact JSON (roughly 1–2 KB each with four fighters, more with eight).
- **Your own fighter is predicted** immediately with the same simulation code. Each snapshot says which of your inputs the server has applied; the client rewinds to the server's answer, replays the rest, and blends away any small difference.
- **Other fighters are interpolated**, shown a few ticks in the past between two known snapshots, with the delay adapting to network jitter.
- **Melee lag compensation**: the server checks your swings against where opponents were on your screen (up to 250 ms back).
- Platforms and hazards are pure functions of the tick number, so they never need to be sent at all.

---

## Project layout

```
server.js            the server: static files + WebSocket lobbies + authoritative matches
load-shared.js       loads the shared game code into Node
moderation.js        spotting inappropriate names
accounts.js          Formbar logins, coins and the shop, on the server
formbar.js           talking to Formbar: whose login a token is, and paying in digipogs
.env.example         server settings to copy to .env: port, which Formbar, owner, entry fee, free players, admins
env.js               reads .env
formbar.json         the same Formbar settings, kept in git; .env wins over it
build.js             makes the obfuscated copy in dist/, which is what the host serves
admin-setup.js       makes the owner's key
public/
  index.html         open this to play locally
  pay.html, pay.js   the pay-to-play page, served in place of the game until someone has paid
  shared/            game rules, identical in browser and server
    core.js          constants and maths helpers
    owner.js         the owner's key hash, cheats, SHA-256
    skins.js         skin options and checking (add a hat = add a line + a drawing)
    weapons.js       weapon table (add a weapon = add a row)
    stages.js        stage layouts and hazards as data
    sim.js           one round: physics, combat, items, hazards, scoring
    ai.js            bots: platform pathfinding, hazard avoidance, combat
    match.js         rounds/lives, scores, stage rotation
    codec.js         snapshot packing and interpolation
    shop.js          what the shop sells, and coins earned per match
  client/            browser only
    themes.js        menu, HUD and arena colours
    pads.js          controllers: buttons, rebinding, dead zones, rumble
    touch.js         on-screen controls for phones and tablets
    input.js         keyboards and mouse, rebinding
    rig.js           the verlet stick figure hung on each physics capsule
    art.js           every drawing: stages, weapons, fighters, logo
    render.js        camera, HUD, banners
    fx.js            particles, shake, sound cues
    audio.js         synthesised sound effects (Web Audio)
    local.js         local mode
    net.js           online mode: connection, prediction, interpolation
    ui.js, main.js   menus and the frame loop
  vendor/            Matter.js 0.20 (MIT)
  fonts/             Bowlby One, Barlow Semi Condensed (SIL OFL)
test/                headless tests: npm test
```

**Physics.** Each fighter is one Matter.js capsule, held upright while in control and released to tumble when hit hard. The arms, legs, head and headgear are a verlet rig simulated on each screen (`rig.js`), springy while in control and fully limp when knocked down. They are cosmetic, so the network only carries the capsule, and every hit is decided by shapes the server knows about. Jump-through platforms and projectiles are handled outside Matter, since it has neither one-way platforms nor swept bullets.

**Tests.** `npm test` runs headless checks: movement, jump-through platforms, every weapon, the second jump and perfect jump, going limp, steel ball flight, return and dropping, stage hazards, skin checking, ragdoll and recovery, lives and rounds, four-bot matches to completion on every stage in both modes, eight fighters on every stage, and end-to-end online play over real WebSockets: a match with simulated lag that measures prediction error against the server, skins shared between players, steel balls, several lobbies with different hosts at once, handing over a lobby, and an eight-person match. The owner's key, cheats and tricks, running other people's lobbies, kicking, disconnecting, banning, unbanning, locking the server and the name filter are tested too, and so are logging in with Formbar, buying coins with digipogs (against a stand-in for Formbar's API), coins earned in matches, and keeping a player's place for 30 seconds: getting back into a match, a bot taking over after the wait, and coming back after leaving a lobby.

## Credits and licences
- Code and drawings: original, written for this project.
- [Matter.js](https://brm.io/matter-js/) 0.20.0, MIT licence: `public/vendor/matter-LICENSE.txt`
- [ws](https://github.com/websockets/ws), MIT licence (installed by npm)
- Fonts: Bowlby One (Vernon Adams) and Barlow Semi Condensed (Jeremy Tribby), SIL Open Font License: `public/fonts/`
