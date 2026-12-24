VNmessenger - VERCEL package, ANDROID / MOBILE edition (app v224)
1. Unzip this file. You get a folder with index.html and an api/ folder inside.
2. Deploy that FOLDER as the project root (Vercel: Add New > Project > upload / import it, Framework preset "Other", no build command, output directory ".").
3. Done. Songs: /api/saavn and /api/dl are Vercel Edge Functions in api/; vercel.json also forwards /sv/a|b|c to song hosts as a backup path.
4. Check:  https://YOUR-SITE.vercel.app/api/saavn?ping=1   (should show {"ok":true,...})
Optional (most reliable songs): set the environment variable SAAVN_UPSTREAM=https://your-api.example in Project settings > Environment Variables, then redeploy.

Android: open the deployed address in Chrome > menu > "Install app" (or "Add to Home screen"). This edition always uses the Android layout.
This repository also includes an Android WebView app under app/. Pushes that modify the Android project build an installable debug APK in the GitHub Actions workflow artifact named VNmessenger-debug.
