<h1 align="center">
  <img src="docs/images/loop.svg" width="180" alt="Loop">
</h1>

<p align="center"><strong>A click-wheel music player for the web.</strong><br>
Pick a song, start a room, and let your friends choose what plays next.</p>

![Loop on a laptop with a diagonal split between the Green and Black themes](docs/images/loop-desktop.jpg)

![Three mobile views showing the Green main menu, Black listening rooms and Pink Spotify import](docs/images/loop-mobile.jpg)

## Listen together

1. Open **Together → Create a Room** and share the four-character code.
2. On another device, open the same Loop site and choose **Together → Join with Code**.
3. Find a song in **Search**. Choose **Play now** to start it for everyone or **Add to queue** to keep the current track playing.

Everyone shares the queue and playback position. Pause, seek or skip on one device and the other players follow. Volume stays local to each listener. Rooms expire after 72 hours of inactivity.

## Bring your Spotify playlists

| In Playlists | What happens |
| --- | --- |
| **Import playlist from Spotify** | Paste a public playlist link or Spotify playlist URI. No sign-in required. Spotify’s public preview may include only part of the playlist. |
| **Sync with Spotify** | Connect your account to import the playlists Spotify lets Loop read, including eligible private and collaborative playlists. Run sync again to refresh local copies. |

Sync is read-only. Changes in Loop stay in Loop. Spotify supplies playlist details, and Loop looks for matching tracks on JioSaavn. Some tracks may be unavailable or match a different recording.

Imported playlists live in IndexedDB on this site. Anyone using the same browser profile can see them. Clearing site data removes them.

## Make it yours

Open **Settings → Theme** to cycle through Classic, Black, Pink, Blue and Green. Turn off **Dark Mode** to see the shell colors.

Drag around the wheel to browse, press the center to select, or tap an item directly. Press **MENU** to go back or hold it to return home.

| Action | Keyboard |
| --- | --- |
| Browse and select | ↑ / ↓ and Enter |
| Go back | Escape or Backspace |
| Play or pause | Space |
| Previous or next track | ← / → |

## Run locally

Use Node.js 24 and npm. From the project directory, run

```sh
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). To try a shared queue, join the same room from a second browser. In development, rooms can run in memory on a single server when PostgreSQL is unavailable. Restarting that server clears temporary rooms.

### PostgreSQL

Production rooms require PostgreSQL. For a fresh development database, add your connection string to `.env` and apply the Prisma schema.

```dotenv
DATABASE_URL="postgresql://user:password@localhost:5432/loop"
```

```sh
npx prisma db push
```

Restart the server after configuration changes. Favorites, listening history and download records currently use a shared local user. Keep that in mind before hosting Loop for others.

### Optional Spotify account sync

1. Register `http://127.0.0.1:3000/api/spotify/callback` as a redirect URI in the [Spotify developer dashboard](https://developer.spotify.com/dashboard).
2. Add `SPOTIFY_CLIENT_ID=your_client_id` to `.env.local` and restart Loop.
3. Return to [localhost:3000](http://localhost:3000), allow pop-ups and choose **Playlists → Sync with Spotify**.

For a deployment, register your HTTPS origin with the same callback path. Loop uses OAuth with PKCE and needs only the client ID.

## Development

Loop uses Next.js 16, React 19, TypeScript and Tailwind CSS. Zustand manages player state, TanStack Query handles requests, and server-sent events carry room updates. Prisma connects to PostgreSQL.

```sh
node --test tests/*.test.mjs
npm run lint
npm run build
```

## Contributing

Contributions are welcome. See the [contributor guide](CONTRIBUTING.md) for setup, checks, and pull request guidance.

---

<p align="center">Made with love ❤️</p>
