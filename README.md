# ജൂട്ട് കളി 🎴

അഞ്ച് കൂട്ടുകാർക്ക് ഓൺലൈനായി ഒരുമിച്ച് കളിക്കാവുന്ന കേരള കാർഡ് കളി.
A real-time 5-player card game with a Kerala look, Malayalam interface, chat and voice chat.

**Created by Chumi**

## കളി (How it plays)
1. Each player enters a name and the same room code, then clicks **കളിയിൽ ചേരുക**. The first person into a new code becomes the host.
2. The host picks the card names: flowers, chocolates, fruits, Kerala dishes, animals, or their own five names with emoji and colour.
3. Once 5 players are in, the host starts dealing. The dealer shuffles, and the other four each pick 4 face-down cards. The dealer gets the remaining 5 (20 cards + 1 joker).
4. Everyone presses **തയ്യാർ**, then the host starts the round.
5. The player holding 5 cards passes one to the next player, who then holds 5 and passes one on, round the table.
6. The first player with **4 cards of the same name** presses **ജൂട്ട്!** and wins.
7. The joker can't be passed on the same turn it arrives (🔒). Without this rule the joker would just circle the table forever.

## Fairness and privacy
- The server shuffles (with `crypto.randomInt`), deals, passes and checks every win.
- Each browser receives **only its own cards**. Other players appear only as card counts.
- A passed card gets a new id, so the passer can't track it.
- Everyone's cards are revealed only after a round ends.

## Features
- Malayalam UI and message templates; text chat; emoji reactions
- Voice chat (WebRTC, audio only, mute button, speaking indicator)
- Turn timer (host can set it to off, 15, 20, 30, 45 or 60 seconds). When time runs out, a card is passed automatically.
- Scoreboard across rounds; the dealer rotates each round
- Rejoin after a refresh keeps your seat; the host can remove players
- WhatsApp invite link; works on phones

## Run it locally
```bash
npm install
npm start        # http://localhost:3000
npm test         # plays full rounds with 5 simulated players
```

## Putting it online
It needs a Node server with WebSockets, so Netlify or Vercel static hosting won't work.
- **Render** (free): push this folder to GitHub → Render → New → Blueprint → choose the repo (`render.yaml` is included).
- Railway, Fly.io or any VPS also work: `npm install && npm start`. The port comes from `PORT`.

Voice chat needs **https** (Render gives it automatically). It connects players directly using public STUN servers. On some strict mobile or office networks it may not connect, and then a TURN server would be needed. Text chat and the game itself always work.
