# ജൂട്ട് കളി · Jootu Kali 🎴

A real-time Kerala card game for **3 to 10 friends**, in **Malayalam or English**, with chat and voice chat.

**Created by Chumi**

Play: https://jootu-kali.onrender.com

## How it plays
1. Everyone enters a name and the same room code, then clicks **Join game**. The first person into a new code is the host.
2. The host sets the **number of players (3–10)**. The room accepts exactly that many.
3. The host picks the card names: flowers, chocolates, fruits, Kerala dishes, animals, or custom names. There is one name per player.
4. Each name has exactly 4 cards (players × 4; for 4 players that's 16 cards). The dealer shuffles, everyone else picks 4 face-down cards, and the dealer gets the last 4.
5. Everyone presses **Ready**, then the host starts the round.
6. The dealer passes one card to the next player first; whoever receives a card passes one on, around the table.
7. The first player with **4 cards of the same name** presses **Jootu!** and wins.

## Language
Each player chooses **മലയാളം** or **English** at the top of any screen. Every screen, chat message, template and card name follows that player's own choice, so friends can play in different languages in the same room.

## Fairness and privacy
- The server shuffles (with `crypto.randomInt`), deals, passes and checks every win.
- Each browser receives **only its own cards**. Other players appear only as card counts.
- A passed card gets a new id, so the passer can't track it.
- Everyone's cards are revealed only after a round ends.

## Features
- Text chat with ready-made messages, emoji reactions, and voice chat (WebRTC, mute button, speaking indicator)
- Turn timer (off, 15, 20, 30, 45 or 60 seconds). When time runs out, a card is passed automatically.
- Scoreboard across rounds; the dealer rotates each round
- Rejoin after a refresh keeps your seat; the host can remove players
- Copy-link and WhatsApp invites; designed for phones first

## Run it locally
```bash
npm install
npm start        # http://localhost:3000
npm test         # plays full rounds with 3, 5 and 10 simulated players
```

## Deploying
It needs a Node server with WebSockets (not static hosting). `render.yaml` is included for Render. Voice chat needs https and uses public STUN servers; on some strict networks it may not connect, but the game and text chat always work.
