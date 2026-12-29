# Cloud recorder

Optional. Saves the player counts of your pinned and recent games every 10 minutes on Cloudflare's free plan, so the graph has no gaps while your computer is off. It keeps them for 7 days and follows up to 40 games.

## Setup

1. Create a free account at [dash.cloudflare.com/sign-up](https://dash.cloudflare.com/sign-up).
2. In this folder, run `npx wrangler deploy`. It opens your browser to sign in, may ask you to pick a `workers.dev` name, and prints the recorder's address.
3. Run `npx wrangler secret put KEY` and enter a long password of only letters and digits. Nobody can use the recorder without it.
4. In Raycast's settings, open **Steam Player Trends > Record Player Counts** and fill in **Cloud Recorder** with the address, a slash and the password: `https://steamplayertrends-recorder.yourname.workers.dev/yourpassword`
5. Run **Record Player Counts** once. It shows a message if the recorder can't be reached.

To remove it, run `npx wrangler delete` in this folder and clear the setting.
