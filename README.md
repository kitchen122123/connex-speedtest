# Internet Speed by ConneX — Website (Production Ready)

- **Live Website:** https://kitchen122123.github.io/connex-speedtest/
- **Privacy Policy URL (Play Console / AdSense):** https://kitchen122123.github.io/connex-speedtest/privacy-policy.html
- **Terms of Service URL:** https://kitchen122123.github.io/connex-speedtest/terms.html
- **Google Play App:** https://play.google.com/store/apps/details?id=com.connex.internetSpeed

A complete, responsive, Ookla Speedtest-style website for **Internet Speed by ConneX** (`com.connex.internetSpeed`), built for fast speed testing, Google AdSense monetization, and Google Play Console compliance.

## Included Files

- `index.html` — Complete speed test website (Hero Speed Test, Results History, AdSense slots, Bandwidth Guide, Server Directory, Official Google Play App section, FAQ, Post-Result App Download Popup, Cookie Consent banner, and Footer).
- `privacy-policy.html` — Dedicated Google Play & Google AdSense compliant Privacy Policy page (`https://yourdomain.com/privacy-policy.html`).
- `terms.html` — Dedicated Terms of Service page (`https://yourdomain.com/terms.html`).
- `ads.txt` — Ready-to-edit Google AdSense verification file for the root of your domain (`https://yourdomain.com/ads.txt`).
- `styles.css` — Full Dark/Light design system styled after the ConneX logo.
- `app.js` — Live HTTPS speed test engine (+ Demo fallback), radial SVG speedometer gauge, sparklines, ISP detection, server picker, PNG Share Card generator, post-result Google Play popup, AdSense config, and Cookie Consent.
- `assets/connex-logo.png` — Official ConneX app logo.

## Domain Setup Checklist (Before Publishing)

1. **Replace Domain & Email placeholders** in `privacy-policy.html`, `terms.html`, and `app.js` (`support@yourdomain.com` and `https://yourdomain.com`).
2. **Google Play Link (Already Configured):**
   - `https://play.google.com/store/apps/details?id=com.connex.internetSpeed`
3. **Enable Google AdSense Ads (When Approved):**
   - Uncomment the AdSense `<script>` inside `<head>` of `index.html` and paste your `ca-pub-...` Publisher ID.
   - Open `app.js` and update `ADS_CONFIG`: set `enabled: true`, `client: 'ca-pub-...'`, and your real ad slot IDs.
   - Uncomment and paste your Publisher ID inside `ads.txt`, then upload the whole folder to your domain root.
4. **Google Play Console Privacy Policy URL:**
   - Once hosted on your domain, paste `https://yourdomain.com/privacy-policy.html` inside Google Play Console → App content → Privacy policy.

## Local Testing

```bash
python3 -m http.server 8080
```

Then open `http://localhost:8080`.
