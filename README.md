# 🇳🇬 Naija Games Night

**▶ Play: https://oracleog.github.io/naija-games-night/**

A family games-night app. The **TV shows the game** and **everyone plays on their phone**.

| Game | How it works |
|---|---|
| ❓ **Quiz** | Multiple choice from 13 topics (plus your own). |
| 🐝 **Spelling Bee** | The TV reads the word aloud with its meaning and a sentence. Players spell it on a game keyboard on their phone (no autocorrect). One try only. |
| 🕵🏾 **Guess the Name** | Clues and letters appear one by one. Players type guesses (3 tries, small typos allowed). Guess early for more points. |

Play individually or as **Team A vs Team B**. Team score is the average per player, so uneven teams are fair. Scores carry over from round to round, so you can mix games all night.

## Running a game night

1. **On the TV:** open the site in the TV's browser, or on a laptop connected by HDMI or casting. Press **📺 Host on this screen**, then **⛶ Fullscreen**.
2. **On the phones:** scan the QR code, or open the site and type the 4-letter room code. Choose a name and an emoji.
3. **Optional:** one person ticks **"I'm the quizmaster"** when joining. Their phone then becomes the remote control: start rounds, reveal, next, end. It also shows the answer, which helps in Spelling Bee if the TV has no sound. The quizmaster isn't scored.
4. Turn on **Teams** in the lobby if you want them. Tap ⇄ on a player to move them to the other team, and **Rename** to name the teams.
5. Press **Choose a game**, pick the topics, number of questions and timer, then **Start**.

Keyboard on the TV or laptop: **N** or **→** moves to the next screen.

**If something drops:** phones reconnect automatically, even after a refresh. If the TV page is refreshed, press **↩︎ Resume room** and everyone comes back with their scores.

## Scoring rules (you decide)

On the **Choose a game** screen, pick a preset and change any of the numbers:

- **⚡ Faster = more points:** a correct answer scores between the slowest and fastest values (default 500–1000), depending on speed.
- **🥇 1st, 2nd, 3rd…:** points by the order people got it right (default 1000, 800, 600, 500, 400, then 300 for everyone else who's right). The TV records the moment each answer arrives.
- **👑 Only the fastest scores:** first correct answer takes it all.
- **🟰 Same points for everyone** who gets it right.
- Extras: a **penalty for wrong answers** (stops wild guessing), a **streak bonus** (e.g. +100 after 3 in a row), and **double points on the last question**.

## Adding your own questions

On the TV, open **📚 Questions** (from the lobby or the game setup).

**➕ Add your own:** paste rows from a spreadsheet such as Google Sheets or Excel. Use these columns:

| topic | question | correct answer | wrong 1 | wrong 2 | wrong 3 | fun fact |
|---|---|---|---|---|---|---|
| Our Family | Which year did Mummy and Daddy wed? | 1998 | 1995 | 2001 | 1999 | The reception was in Surulere! |

Use an existing topic name (e.g. `Bible Facts`) to add to it, or a new name to create a new topic. You can also paste JSON, or load a `.json`/`.csv` file. The **Example** buttons show both formats, including Spelling Bee words and Guess the Name puzzles.

**✨ Generate with AI:** type a topic (e.g. "Nollywood classics", "Book of Acts", "Lagos"), choose the game, difficulty and how many, then add any special wishes. Claude writes questions in the same style as the built-in ones and avoids ones you already have. You review the list, untick anything that looks wrong, and add the rest.
- It needs a Claude API key: <https://console.anthropic.com> → API keys. Add a little credit and set a monthly spend limit.
- The key is saved **only in that browser**. Don't use it on a computer you share with people outside the family.
- Each batch costs a few US cents. Claude Opus 5.5 gives the best quality; Haiku is much cheaper.

**⭐ My questions:** see, delete or **download** what you added. Added questions live in the TV browser only. Download a backup, or send the file to whoever maintains the game so the questions can be added to `js/content.js` for everyone.

Questions already played are saved and kept for last, so game nights don't repeat. Use **↺ Forget played questions** to reset this.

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

## Hosting

Any static host works. Upload this folder as it is:

- **GitHub Pages:** needs a **public** repo, or GitHub Pro for a private one. Settings → Pages → Deploy from branch → pick the branch and folder.
- **Netlify Drop:** drag this folder onto <https://app.netlify.com/drop>. You get a link in seconds.
- **Locally:** `python3 -m http.server 8080` inside this folder. Phones need the laptop's IP address, e.g. `http://192.168.1.20:8080`.

## Testing locally without internet

Run your own PeerJS signalling server (`npx peerjs --port 9000`) and add `?peer=localhost:9000` to the TV's URL. The QR code passes it on to the phones.
