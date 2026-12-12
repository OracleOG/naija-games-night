# 🇳🇬 Naija Games Night

**▶ Play: https://oracleog.github.io/naija-games-night/**

A family games-night app. The **TV shows the game** and **everyone plays on their phone**, or on **paper with no phone at all** (see below).

| Game | How it works |
|---|---|
| ❓ **Quiz** | Multiple choice from 13 topics (plus your own). |
| 🐝 **Spelling Bee** | The TV reads the word aloud with its meaning and a sentence. Players spell it on a game keyboard on their phone (no autocorrect). One try only. |
| 🕵🏾 **Guess the Name** | Clues and letters appear one by one. Players type guesses (3 tries, small typos allowed). Guess early for more points. |
| 🌍 **Capital Clash** | Geography, turn by turn. Name a country's capital, then its states or regions. Miss, and the other side steals. |

Play individually or as **Team A vs Team B**. Team score is the average per player, so uneven teams are fair. Scores carry over from round to round, so you can mix games all night.

## Running a game night

1. **On the TV:** open the site in the TV's browser, or on a laptop connected by HDMI or casting. Press **📺 Host on this screen**, then **⛶ Fullscreen**.
2. **On the phones:** scan the QR code, or open the site and type the 4-letter room code. Choose a name and an emoji.
3. **Optional:** one person ticks **"I'm the quizmaster"** when joining. Their phone then becomes the remote control: start rounds, reveal, next, end. It also shows the answer, which helps in Spelling Bee if the TV has no sound. The quizmaster isn't scored.
4. Turn on **Teams** in the lobby if you want them. Tap ⇄ on a player to move them to the other team, and **Rename** to name the teams.
5. Press **Choose a game**, pick the topics, number of questions and timer, then **Start**.

### Next question, pause, and the TV remote

- After each answer is shown, the **next question loads by itself** (Auto 5s / 8s / 12s, or **Manual** on the Choose-a-game screen). A countdown shows at the bottom.
- **⏸ Pause** (on the TV, or on the quizmaster's phone) freezes the timer and the auto-next, and phones show "Paused". Press **▶ Resume** to carry on.
- **Remote or keyboard:** the **arrow keys** move between buttons and **OK/Enter** presses them. **N** (or ⏭ / Page Down) goes to the next question; **P** (or ⏯) pauses. Works with most smart-TV remotes and wireless presenter clickers.

### Playing without phones (📝 paper / scorekeeper mode)

Not everyone has a phone, or you'd rather write answers down? The app can just **keep score**.

1. In the lobby, type each person's name under **📝 No phone?** and press **Enter** (in team mode, press **+ Team A** / **+ Team B**). Paper players and phone players can play together.
2. Play any game as normal. The TV shows the question, word or clues and runs the timer. Everyone writes their answer.
3. When the answer is revealed, **tap the names of the people who got it right, in the order they answered** (1st, 2nd, …). Tap again for ✗ wrong (matters only if you use a wrong-answer penalty), and once more to clear. Scores update straight away using your scoring rules. With paper players there's no auto-next, so you have time to mark. The quizmaster's phone can do the marking too.
4. **📝 Scores** (in the lobby and on the results screen) shows everyone's points **per round** as a table. Type points for anyone, e.g. totals from a pen-and-paper round, a bonus, or a penalty with a minus. Use **−100 / +100**, name the column, and press **Add to scores**. **Undo last column** takes it back.

Everything, including the history, is saved on the TV, so a refresh doesn't lose it.

**If something drops:** phones reconnect automatically, even after a refresh. If the TV page is refreshed, press **↩︎ Resume room** and everyone comes back with their scores.

## 🌍 Capital Clash (geography)

Every continent → every country (all 193 UN members) → states or regions for 134 countries, including **every country in Africa, Europe and North America**. It is played turn by turn, so it works best as **Team A vs Team B**.

**How a turn goes**

1. **Capital:** the TV shows a country (for example *Ghana*). The team on turn has **2 tries** to type the capital before the clock runs out. Correct = **+200**.
2. **Steal the capital:** if they miss, the other team gets **one try** (on a shorter clock). Correct = **+100**.
3. **States board:** "Name 5 regions of Ghana". The team on turn fills the slots. Each one is **+100**. **3 wrong guesses** (✖✖✖) or time up ends their turn. Repeating a name already on the board, or a guess that matches more than one, costs no strike.
4. **Steal the empty slots:** the other team gets one shorter go at the slots that are still empty, at +100 each.
5. **Clean sweep:** fill every slot yourselves with no help, and you get **+200 bonus**.
6. **Learn:** the TV then shows the **full list** of states or regions. Green ones were named. Then it's the other team's country.

The capital is always shown at the end too, with notes where it's tricky. For example, South Africa has 3 capitals and any of them is accepted, and Lagos was Nigeria's capital until 1991.

**Extras**

- **Individual play:** players take turns. Steals are **open to everyone** else, and the first right answer wins.
- **Typos and short forms:** "lagoss", "Lagos State", "FCT", "DRC", "Ivory Coast" and "USA" are all accepted. Short names must be spelled exactly. A guess that could mean two places asks you to be more specific.
- **No phone? No problem:** type an answer on the TV (or on the quizmaster's phone) on a player's behalf. **✗ Wrong** marks a spoken wrong answer, and **⏭ Time's up / Pass** ends the stage.
- **Countries without a states list:** the second stage becomes "Name 5 other countries in Africa" (or that country's continent).
- **You choose:** continents (or whole world), **Well-known** or **All** countries, countries per team, slots (3/5/8), timers, and every point value. Pause, the TV remote and auto-next work as in the other games.

**The data** is in `js/geo.js`. It is generated by `tools/build-geo.js` from the MIT-licensed [countries-list](https://github.com/annexare/Countries) package. The states lists, capitals, aliases and "well-known" list are written by hand in the tool. To add a country's states, add a line to `DIV` in `tools/build-geo.js` and run:

```
npm install countries-list@3.4.1
node tools/build-geo.js node_modules/countries-list
```

Where a country has many small units, the game uses a bigger, better-known level: for example the 5 historical lands of Latvia, the 4 regions of Uganda, the islands of Cabo Verde, Malta and the Bahamas, and the 12 statistical regions of Slovenia. Recent changes are included: Burkina Faso's 17 renamed regions (2025, old names also count), Burundi's 5 provinces (2025), Angola's 21 provinces (2024), Norway's 15 counties (2024) and Mali's 19 regions. Russia's list is the 83 regions the UN recognises.

Israel is left out because its capital is disputed. Russia counts as Europe, and Turkey, Egypt and others are also accepted for their second continent in the "other countries" stage.

## Scoring rules (you decide)

Press **ℹ️ Rules** (top of the TV screen) or **ℹ️ Explain the rules** on the Choose-a-game screen for a full explanation, written from your current settings with worked examples. Opening it during a question pauses the game until you close it.

On the **Choose a game** screen, pick a preset and change any of the numbers:

- **⚡ Faster = more points:** a correct answer scores between the slowest and fastest values (default 500–1000), depending on speed.
- **🥇 1st, 2nd, 3rd…:** points by the order people got it right (default 1000, 800, 600, 500, 400, then 300 for everyone else who's right). The TV records the moment each answer arrives.
- **👑 Only the fastest scores:** first correct answer takes it all.
- **🟰 Same points for everyone** who gets it right.
- Extras: a **penalty for wrong answers** (stops wild guessing), a **streak bonus**, and **double points on the last question**.
- **Streak bonus:** by default it's for being **1st** (the quickest right answer) several questions in a row, e.g. +100 once you've been 1st 3 times running. Being right but 2nd or later resets the streak. Switch it to **"getting it right (any place)"** if you'd rather reward everyone who keeps getting answers right.

## Adding your own questions

On the TV, open **📚 Questions** (from the lobby or the game setup).

**➕ Add your own:** paste rows from a spreadsheet such as Google Sheets or Excel. Use these columns:

| topic | question | correct answer | wrong 1 | wrong 2 | wrong 3 | fun fact |
|---|---|---|---|---|---|---|
| Our Family | Which year did Mummy and Daddy wed? | 1998 | 1995 | 2001 | 1999 | The reception was in Surulere! |

Use an existing topic name (e.g. `Bible Facts`) to add to it, or a new name to create a new topic. You can also paste JSON, or load a `.json`/`.csv` file. The **Example** buttons show both formats, including Spelling Bee words and Guess the Name puzzles.

**📋 Prompt for any AI (free):** choose the game, then fill in the topic, how many, difficulty and who's playing. Leave a box empty and it stays as a **[PLACEHOLDER]** you can edit. Press **Copy prompt** and paste it into any AI chat (ChatGPT, Claude, Gemini, Meta AI…). The prompt asks for variety across eras, regions, men and women, and less-obvious facts, and lists what you already have so the AI doesn't repeat it. Then paste the AI's **whole reply** back into the box (code fences and chatter are fine) and press **Check the reply**. Review the list, untick anything wrong, and add the rest. The ready-made prompts are also in [PROMPTS.md](PROMPTS.md).

**✨ Generate with AI:** type a topic (e.g. "Nollywood classics", "Book of Acts", "Lagos"), choose the game, difficulty and how many, then add any special wishes. Claude writes questions in the same style as the built-in ones and avoids ones you already have. You review the list, untick anything that looks wrong, and add the rest.
- It needs a Claude API key: <https://console.anthropic.com> → API keys. Add a little credit and set a monthly spend limit.
- The key is saved **only in that browser**. Don't use it on a computer you share with people outside the family.
- Each batch costs a few US cents. Claude Opus 5.5 gives the best quality; Haiku is much cheaper.

**⭐ My questions → 💾 Save permanently:** new questions first live only in the TV's browser. **Save permanently** writes them into [`questions/family.js`](questions/family.js) in this GitHub repo, so every device gets them for good. GitHub Pages takes a minute or two to update.
- **One-time setup:** make a GitHub token. On github.com: your photo → Settings → Developer settings → Personal access tokens → **Fine-grained tokens** → Generate new token.
  - Repository access: **Only select repositories** → `naija-games-night`.
  - Permissions → Repository → **Contents: Read and write**.
  - Choose an expiry, then paste the token into the TV.

  It's kept only on that TV and can only change this one repo. From then on, **new questions are saved permanently by themselves** the moment you add them.
- **No token?** Press **⬇️ Download family.js**, then on github.com open the repo → `questions` folder → **Add file → Upload files** → drop the file → **Commit changes**.
- If two devices save, both sets are kept: the game reads the latest file before saving. To remove a saved question, press ✕ next to it, then **Save permanently**.
- A ⚠️ on **📚 Questions** means something is only on this TV and not saved yet.

**Less repetition:** each round picks questions nobody has played yet first, in random order, spread across topics and categories. Once everything has been played, the ones played longest ago come back first. Use **↺ Forget played questions** to start fresh.

To add questions permanently for everyone, edit `js/content.js` (the format is explained at the top). Please re-check the **Current Affairs** topic before each game night, because those facts go out of date.

## Sound and music

All the music and sound effects are generated live in the browser: talking drum, agogo bell, shekere and highlife guitar. It plays a groove in the lobby, tense shaker music during questions, and a party groove for results. There's a drum call when a question starts, talking-drum ticks for the last 5 seconds, a bell-and-drum flourish when people get it right, and a falling "ehn-ehn" drum when nobody does. Phones play their own right/wrong sounds too.

- 🔊 mutes and unmutes, and the slider sets the music volume.
- **🎵 My song** plays any song file saved on the TV or laptop (e.g. your favourite Afrobeats or gospel track) instead of the built-in groove. It's played quietly during questions.
- Music pauses during Spelling Bee so everyone can hear the word.

## How it works (no server needed)

- It's a plain static website: HTML, CSS and JavaScript, with no build step.
- The **TV browser is the game server**. It holds the questions, timer and scores.
- Phones connect straight to the TV over **WebRTC** using [PeerJS](https://peerjs.com). The free PeerJS cloud server only introduces the devices to each other; game data then goes device to device.
- Everyone needs internet, which is used to find each other. Being on the same Wi-Fi works best.

### Fast, reliable connections

- Taps register the moment a finger touches the screen, and "who was first" uses each phone's own reaction time, so a slow network doesn't cost anyone 1st place.
- Phones send a heartbeat every 2 seconds. A dropped link is noticed within about 6 seconds and reconnects by itself, and an answer sent during a blip is re-sent automatically. A red **Reconnecting…** bar shows on the phone while this happens.
- The lobby shows each phone's delay (green = good, yellow = ok, red = slow).
- **Tips:** keep everyone on the **same Wi-Fi** (not mobile data). If the TV's browser is slow, **mute the music** (🔊), because it's generated live. Use a laptop over HDMI if the smart-TV browser struggles.
- **Very strict networks** (some offices or hotels) may block device-to-device links. You can add your own TURN relay server to the TV's address: `?turn=turn:your.server:3478&tu=username&tp=password`. The QR code passes it on to the phones.

## Hosting

Any static host works. Upload this folder as it is:

- **GitHub Pages:** needs a **public** repo, or GitHub Pro for a private one. Settings → Pages → Deploy from branch → pick the branch and folder.
- **Netlify Drop:** drag this folder onto <https://app.netlify.com/drop>. You get a link in seconds.
- **Locally:** `python3 -m http.server 8080` inside this folder. Phones need the laptop's IP address, e.g. `http://192.168.1.20:8080`.

## Testing locally without internet

Run your own PeerJS signalling server (`npx peerjs --port 9000`) and add `?peer=localhost:9000` to the TV's URL. The QR code passes it on to the phones.

Automated tests (Playwright, with a local PeerJS server on port 9000 and this folder served on 8081): `node tests/e2e-phones.js shots`, `node tests/e2e-paper.js shots`, `node tests/e2e-ai.js shots`, `node tests/e2e-rules-save.js shots` (fakes the GitHub API), `node tests/e2e-geo.js shots`.
