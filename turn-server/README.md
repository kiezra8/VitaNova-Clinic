# VitaNova relay server (TURN)

VitaNova's video and voice calls go directly between the two devices (WebRTC).
Some networks, especially mobile data, block that direct link. When that happens,
the call is passed through this relay server instead. It's the same approach
WhatsApp uses, and the server is yours: no third-party video service is involved.

The relay is [coturn](https://github.com/coturn/coturn), a free, open-source TURN server.

## What you need

- A small Linux server with a public IP address, running **Ubuntu 22.04/24.04** or **Debian 12**.
  1 CPU and 1 GB RAM is plenty for a clinic.
- Pick a data centre close to your users. For Uganda, **Johannesburg** or **Nairobi** keeps calls fast.

## Setup (about 10 minutes)

1. **Create the server** with your hosting provider, choosing Ubuntu 24.04.
2. **Open these ports** in the provider's firewall or security-group panel, if it has one:
   | Port | Protocol | Purpose |
   |---|---|---|
   | 3478 | UDP and TCP | Relay connections |
   | 49152–49999 | UDP | Call media |
3. **Log in to the server** (SSH) and run:
   ```bash
   curl -fsSL https://raw.githubusercontent.com/kiezra8/VitaNova-Clinic/main/turn-server/setup.sh | sudo bash
   ```
   At the end it prints two values:
   ```
   TURN_HOST=203.0.113.10
   TURN_SECRET=...64 characters...
   ```
4. **Add both values to each site that hosts the app.** On Cloudflare Pages: Workers & Pages →
   your project → Settings → Variables and Secrets (make `TURN_SECRET` a Secret), then redeploy.
   On Vercel: Settings → Environment Variables, ticked for Production,
   Preview and Development. Then **redeploy**. For local development, add them to `.env`.

That's it. The app's `/api/turn` endpoint now signs a short-lived relay pass for each call
(valid 12 hours), and calls use only your server. The secret never reaches the browser.

## Checking it works

- In a browser, open `https://<your-site>/api/turn`. It should list `turn:<TURN_HOST>:3478` addresses.
- On the server: `systemctl status coturn` should say **active (running)**.
- After a test call, each call's connection summary is saved in Supabase (`call_signals`,
  `signal_type = CALL_DIAG`). A `localCandidateTypes` list containing `relay` means the relay works.

## Maintenance

- Re-running `setup.sh` is safe: it keeps the same secret.
- To change the secret, delete `/etc/vitanova-turn-secret`, re-run `setup.sh`, then update
  `TURN_SECRET` in Vercel and redeploy.
- Logs: `/var/log/turnserver.log`.
- Usage: a relayed video call uses roughly 0.5–1.5 GB per hour (both directions). Most calls
  connect directly and use none.
