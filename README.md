# 🇳🇬 Naija Games Night

**▶ Play: https://oracleog.github.io/naija-games-night/**

A family games-night app. The **TV shows the game** and **everyone plays on their phone**.

| Game | How it works |
|---|---|
| ❓ **Quiz** | Multiple choice from 11 topics. Faster correct answers score more (500–1000 pts, +100 for 3 in a row). |
| 🐝 **Spelling Bee** | The TV reads the word aloud with its meaning and a sentence. Players type the spelling. One try only. |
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

## How it works (no server needed)

- It's a plain static website: HTML, CSS and JavaScript, with no build step.
- The **TV browser is the game server**. It holds the questions, timer and scores.
- Phones connect straight to the TV over **WebRTC** using [PeerJS](https://peerjs.com). The free PeerJS cloud server only introduces the devices to each other; game data then goes device to device.
- Everyone needs internet, which is used to find each other. Being on the same Wi-Fi works best.

## Adding your own questions

Edit `js/content.js`. The format is explained at the top of the file. For quiz questions, put the **correct answer first**; the game shuffles the options. Please re-check the **Current Affairs** topic before each game night, because those facts go out of date.

## Hosting

Any static host works. Upload this folder as it is:

- **GitHub Pages:** needs a **public** repo, or GitHub Pro for a private one. Settings → Pages → Deploy from branch → pick the branch and folder.
- **Netlify Drop:** drag this folder onto <https://app.netlify.com/drop>. You get a link in seconds.
- **Locally:** `python3 -m http.server 8080` inside this folder. Phones need the laptop's IP address, e.g. `http://192.168.1.20:8080`.

## Testing locally without internet

Run your own PeerJS signalling server (`npx peerjs --port 9000`) and add `?peer=localhost:9000` to the TV's URL. The QR code passes it on to the phones.
