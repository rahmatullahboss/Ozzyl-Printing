# Ozzyl Printing — Cloudflare Workers + D1 ডিপ্লয়মেন্ট গাইড

এই প্রজেক্টে এখন **নেটিভ Cloudflare Workers ব্যাকএন্ড (`worker/index.ts`)** এবং **Cloudflare D1 (SQLite)** ডাটাবেস স্কিমা (`migrations/`) প্রস্তুত আছে। তাই আলাদা কোনো Node.js সার্ভার বা VPS ছাড়াই সরাসরি Cloudflare-এ চালানো যাবে।

## ধাপ ১: GitHub-এ কোড সিঙ্ক করুন
এই রিপোজিটরিটি আপনার GitHub অ্যাকাউন্টে পুশ করুন। এতে GitHub Actions নিজে থেকেই `Ozzyl-Print-Agent-v1.4.0.exe` ও `.zip` বানিয়ে **GitHub Releases (`agent-latest`)**-এ সেভ করবে।

## ধাপ ২: Cloudflare D1 ডাটাবেস তৈরি করুন
আপনার কম্পিউটারে টার্মিনালে (অথবা Cloudflare Dashboard → **Storage & Databases → D1 SQL database**) চালান:

```bash
npm install
npx wrangler login
npx wrangler d1 create ozzyl-printing-db
```

যে `database_id` পাবেন, সেটি `wrangler.toml` ফাইলের `database_id = "REPLACE_WITH_YOUR_D1_DATABASE_ID"`-এর জায়গায় বসিয়ে দিন।

## ধাপ ৩: D1 টেবিল (Migration) ও ডেমো ডেটা চালান
```bash
# টেবিল তৈরি করুন
npx wrangler d1 execute ozzyl-printing-db --remote --file=./migrations/0001_initial_schema.sql

# (ঐচ্ছিক) ডেমো দোকান যোগ করুন (demo-print)
npx wrangler d1 execute ozzyl-printing-db --remote --file=./migrations/0002_seed_demo.sql
```

## ধাপ ৪: Cloudflare-এ ডিপ্লয় করুন
- **পদ্ধতি ক (GitHub Auto-Deploy — প্রস্তাবিত):**
  1. Cloudflare Dashboard → **Workers & Pages → Create → Workers → Connect to Git**.
  2. আপনার GitHub রিপো বেছে নিন।
  3. Build command: `npm run build`
  4. Deploy command: `npx wrangler deploy`
  5. Variables & Secrets-এ গিয়ে `GITHUB_REPO` = `your-username/your-repo` যোগ করুন (`GITHUB_RELEASE_TAG` আগে থেকেই `agent-latest` সেট করা আছে)।
- **পদ্ধতি খ (CLI দিয়ে সরাসরি):**
  ```bash
  npm run build
  npx wrangler deploy
  ```

## ধাপ ৫: বড় PDF-এর জন্য ঐচ্ছিক R2 স্টোরেজ
R2 ছাড়াও সিস্টেমটি D1 ডাটাবেসে ৭ MB পর্যন্ত PDF নিরাপদে রেখে প্রিন্ট শেষে মুছে দেয়। ৭ MB-এর বড় PDF সাপোর্টের জন্য:
```bash
npx wrangler r2 bucket create ozzyl-print-files
```
এরপর `wrangler.toml`-এ `[[r2_buckets]]` অংশটি আনকমেন্ট করে পুনরায় ডিপ্লয় করুন।

## ধাপ ৬: আসল bKash Merchant API সিক্রেট (যখন লাইভে যাবেন)
সিক্রেট কখনো `wrangler.toml` বা GitHub-এ রাখবেন না। Cloudflare Dashboard বা CLI দিয়ে দিন:
```bash
npx wrangler secret put BKASH_APP_KEY
npx wrangler secret put BKASH_APP_SECRET
npx wrangler secret put BKASH_USERNAME
npx wrangler secret put BKASH_PASSWORD
```

## যাচাই করবেন কীভাবে
ডিপ্লয়ের পর আপনার সাইটের `/api/health` লিংক ওপেন করলে দেখতে পাবেন:
```json
{
  "ok": true,
  "runtime": "cloudflare-workers",
  "database": "d1",
  "fileStorage": "d1-fallback"
}
```
এবং `wrangler.toml`-এর `[triggers]` ক্রন জব প্রতি ঘণ্টায় মেয়াদোত্তীর্ণ কাস্টমার ফাইল ও পুরনো সেশন স্বয়ংক্রিয়ভাবে মুছে দেবে।
