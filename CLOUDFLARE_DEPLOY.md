# Ozzyl Printing — Cloudflare Workers + D1 + R2 ডিপ্লয়মেন্ট ও মেইনটেন্যান্স গাইড

এই প্রজেক্টটি **Cloudflare Workers (`worker/index.ts`)**, **Cloudflare D1 (SQLite)** এবং **Cloudflare R2 (`ozzyl-print-files`)**-এ লাইভ চলছে। আলাদা কোনো Node.js সার্ভার বা VPS ছাড়াই GitHub `main` ব্রাঞ্চ থেকে অটোমেটিক ডিপ্লয় হয়।

## বর্তমান লাইভ কনফিগারেশন

| রিসোর্স | মান / কনফিগ |
| --- | --- |
| Live URL | `https://ozzyl-printing.rahmatullahzisan.workers.dev` |
| Worker Name | `ozzyl-printing` (`wrangler.toml`) |
| GitHub Repo | `rahmatullahboss/Ozzyl-Printing` (`GITHUB_REPO`) |
| Agent Release Tag | `agent-latest` (`GITHUB_RELEASE_TAG`) |
| D1 Database Name | `print` (ID: `283e407d-f613-4329-824b-6659cd097aee`, binding: `DB`) |
| R2 Bucket | `ozzyl-print-files` (binding: `PRINT_FILES`, `jobs/` প্রিফিক্সে ২ দিনের লাইফসাইকেল রুল `expire-jobs-2d`) |
| Cron Trigger | `0 * * * *` (প্রতি ঘণ্টায় মেয়াদোত্তীর্ণ ফাইল, পুরনো সেশন ও পেয়ারিং কোড ক্লিনআপ) |
| Observability | Workers Logs ও Traces চালু (`[observability]` + `[observability.traces]`) |

## ডিপ্লয়মেন্ট ওয়ার্কফ্লো (Single Source of Truth)

### ১. GitHub → Cloudflare Auto-Deploy
- **সঠিক নিয়ম:** `main` ব্রাঞ্চে merge বা push করলে Cloudflare Workers Builds স্বয়ংক্রিয়ভাবে `npm run build` ও `npx wrangler deploy` চালিয়ে লাইভ আপডেট করে।
- **গুরুত্বপূর্ণ সতর্কতা:** [wrangler.toml](./wrangler.toml) ফাইলটিই ডিপ্লয়মেন্টের মূল সোর্স। লোকালি সরাসরি `wrangler deploy` করে কনফিগ বদলালে সেটি অবশ্যই GitHub `main`-এ commit ও push করুন — নাহলে পরবর্তী auto-deploy পুরনো কনফিগ দিয়ে লাইভ সেটিংস ওভাররাইট করে দেবে।
- বড় পরিবর্তন বা ফিচারের ক্ষেত্রে আলাদা ব্রাঞ্চে কাজ করে টেস্ট শেষে `main`-এ merge করুন।

### ২. Windows Print Agent Build (GitHub Actions)
- [`.github/workflows/build-windows-agent.yml`](./.github/workflows/build-windows-agent.yml) শুধু তখনই চলে যখন `agent/**` বা ওই workflow ফাইলে পরিবর্তন push করা হয়।
- এটি `Ozzyl-Print-Agent-v1.0.0.exe` ও `Ozzyl-Windows-Agent-v1.0.0.zip` তৈরি করে GitHub Release (`agent-latest`)-এ আপলোড করে।
- `/api/agent/download/exe` সরাসরি `GITHUB_REPO` + `GITHUB_RELEASE_TAG` অনুযায়ী ওই Release `.exe`-এ রিডাইরেক্ট করে।

## লোকাল সেটআপ

এই রিপোতে `bun.lock` ব্যবহার করা হয়েছে। `npm` ব্যবহার করলে `vite@8` এবং `esbuild@0.25`-এর optional peer dependency conflict এড়াতে `--legacy-peer-deps` দিন:

```bash
npm install --legacy-peer-deps
npm run build
node --test worker/worker.test.ts
npx tsc --noEmit
```

*(নোট: `npm install` করলে `package-lock.json` তৈরি হতে পারে; `bun.lock` চালু রাখতে সেটি commit না করাই ভালো।)*

## D1 ডাটাবেস ও মাইগ্রেশন (গুরুত্বপূর্ণ)

Cloudflare auto-deploy **স্বয়ংক্রিয়ভাবে D1 মাইগ্রেশন চালায় না**। নতুন কোনো `.sql` ফাইল `migrations/` ফোল্ডারে যোগ করলে কোড push করার আগে/সাথে সাথে রিমোট মাইগ্রেশন চালান:

```bash
# কোন মাইগ্রেশন বাকি আছে তা দেখুন
npx wrangler d1 migrations list print --remote

# নতুন মাইগ্রেশন প্রয়োগ করুন
npx wrangler d1 migrations apply print --remote

# অথবা নির্দিষ্ট স্ক্রিপ্ট চালান (package.json)
npm run db:migrate:remote
npm run db:seed:remote   # শুধু ডেমো দোকান (demo-print) দরকার হলে
```

**বর্তমান অবস্থা:** `0001_initial_schema.sql` ও `0002_seed_demo.sql` ইতিমধ্যেই রিমোট `print` ডাটাবেসে প্রয়োগ ও `d1_migrations`-এ রেকর্ড করা আছে।

### নতুন মাইগ্রেশন তৈরির নিয়ম
1. `migrations/` ফোল্ডারে ক্রমিক নাম দিন (যেমন `0003_add_feature.sql`)।
2. পুরনো `0001` / `0002` ফাইল এডিট না করে সবসময় নতুন ফাইল যোগ করুন।
3. প্রথমে `--local` দিয়ে টেস্ট করে তারপর `--remote`-এ প্রয়োগ করুন।

## R2 স্টোরেজ ও লাইফসাইকেল

- কাস্টমারের আপলোড করা PDF সরাসরি `ozzyl-print-files` R2 বাকেটে (`jobs/<orderId>`) সংরক্ষিত হয়।
- প্রিন্ট সম্পন্ন বা ক্যান্সেল হলে সাথে সাথে ফাইল মুছে যায়, এবং প্রতি ঘণ্টার ক্রন জব মেয়াদোত্তীর্ণ ফাইল মুছে দেয়।
- অতিরিক্ত সুরক্ষার জন্য `jobs/` প্রিফিক্সে ২ দিনের লাইফসাইকেল রুল (`expire-jobs-2d`) সেট করা আছে।

লাইফসাইকেল চেক করতে:
```bash
npx wrangler r2 bucket lifecycle list ozzyl-print-files
```

## সিক্রেট ম্যানেজমেন্ট (bKash ইত্যাদি)

সিক্রেট কখনো `wrangler.toml` বা GitHub-এ commit করবেন না। Cloudflare Dashboard অথবা Wrangler CLI দিয়ে সেট করুন:

```bash
npx wrangler secret put BKASH_APP_KEY
npx wrangler secret put BKASH_APP_SECRET
npx wrangler secret put BKASH_USERNAME
npx wrangler secret put BKASH_PASSWORD
```

## যাচাই ও ডিবাগিং

### Health Check
ডিপ্লয়ের পর [https://ozzyl-printing.rahmatullahzisan.workers.dev/api/health](https://ozzyl-printing.rahmatullahzisan.workers.dev/api/health) ওপেন করলে প্রত্যাশিত আউটপুট:
```json
{
  "ok": true,
  "runtime": "cloudflare-workers",
  "database": "d1",
  "fileStorage": "r2",
  "bkashConfigured": false
}
```
*(bKash সিক্রেট সেট করলে `bkashConfigured: true` দেখাবে।)*

### লাইভ লগ ও ট্রাবলশুটিং
```bash
# লাইভ Worker রিকোয়েস্ট ও এরর লগ দেখতে
npx wrangler tail

# ডিপ্লয় করার আগে লোকাল dry-run যাচাই
npm run build
npx wrangler deploy --dry-run
```

## প্রোডাকশন লঞ্চের আগে করণীয় (Checklist)

এখন অ্যাকাউন্ট তৈরি, ১৪ দিনের ট্রায়াল, সাবস্ক্রিপশন টেস্ট, অর্ডার কিউ, R2 ফাইল আপলোড, এবং Windows এজেন্ট `.exe`/`.zip` ডাউনলোড কাজ করছে। আসল গ্রাহকদের জন্য লাইভ করার আগে নিচের কাজগুলো সম্পন্ন করুন:

- [ ] **আসল bKash Tokenized Checkout API ইন্টিগ্রেশন:** বর্তমানে `/api/shop/:shopId/billing/pay` এবং কাস্টমার অর্ডারের bKash পেমেন্ট কোনো রিয়েল গেটওয়ে কল ছাড়াই `paid` মার্ক করে।
- [ ] **bKash Merchant Credentials এনক্রিপশন:** `shops` টেবিলে পার-শপ bKash ক্রেডেনশিয়াল প্লেইনটেক্সটে সংরক্ষণ না করে এনক্রিপ্টেড অবস্থায় রাখুন।
- [ ] **টেস্ট এন্ডপয়েন্ট সুরক্ষা:** প্রোডাকশনে `POST /api/shop/:shopId/billing/simulate-expiry` এন্ডপয়েন্টটি বন্ধ বা অ্যাডমিন-রিস্ট্রিক্টেড করুন।
- [ ] **bKash সিক্রেট সেটআপ:** `wrangler secret put` দিয়ে প্রোডাকশন ক্রেডেনশিয়াল যোগ করুন।
- [ ] **ভবিষ্যতে কাস্টম ডোমেইন যুক্ত করলে:** `wrangler.toml`-এ `APP_URL` সেট করে push করুন যাতে জেনারেটেড এজেন্ট স্ক্রিপ্টগুলো সঠিক ডোমেইন ব্যবহার করে।
