# ওজিল প্রিন্টিং (Ozzyl Printing) — Windows Print Agent v1.0.0

এই সফটওয়্যারটি **যে কেউ বিনামূল্যে ডাউনলোড ও ইনস্টল করতে পারবেন**। তবে সফটওয়্যারটি চালু করে দোকানের প্রিন্টার যুক্ত করা ও অর্ডার প্রিন্ট করতে **সক্রিয় সাবস্ক্রিপশন এবং ড্যাশবোর্ডের ৬ অক্ষরের পেয়ারিং কোড আবশ্যক**।

## ইনস্টল করার নিয়ম (Windows 10/11 64-bit)
1. `.zip` ফাইলটি Extract করুন (অথবা GitHub Releases থেকে সরাসরি `Ozzyl-Print-Agent-v1.0.0.exe` ডাউনলোড করুন)।
2. **`Install-OzzylAgent.bat`**-এ ডাবল ক্লিক করুন। এটি স্বয়ংক্রিয়ভাবে `%APPDATA%\OzzylPrintAgent\`-এ সফটওয়্যার ও `SumatraPDF.exe` বসিয়ে Desktop ও Startup শর্টকাট তৈরি করবে।
3. ড্যাশবোর্ডে লগইন করে সক্রিয় সাবস্ক্রিপশন নিশ্চিত করুন।
4. **ডিভাইস** পেজ থেকে **৬ অক্ষরের পেয়ারিং কোড** নিয়ে এজেন্টে বসিয়ে **যুক্ত করুন** চাপুন।
   - সাবস্ক্রিপশন নিষ্ক্রিয় বা মেয়াদোত্তীর্ণ থাকলে সার্ভার পেয়ারিং, হার্টবিট ও প্রিন্ট জব পোলিং বন্ধ রাখবে (`HTTP 402`)।

## GitHub Actions অটো বিল্ড
এই রিপোজিটরিটি GitHub-এ পুশ করলে `.github/workflows/build-windows-agent.yml` স্বয়ংক্রিয়ভাবে Windows রানারে (`windows-latest`) `SumatraPDF.exe` ডাউনলোড করে `ps2exe`-এর মাধ্যমে **`Ozzyl-Print-Agent-v1.0.0.exe`** এবং **`Ozzyl-Windows-Agent-v1.0.0.zip`** তৈরি করে **`agent-latest`** GitHub Release-এ আপলোড করে রাখে।

- ওয়েবসাইটের `.env` ফাইলে `GITHUB_REPO="your-username/your-repo"` সেট করলে `/api/agent/download/exe` সরাসরি সেই GitHub Release ফাইলটি ডাউনলোড করিয়ে দেয়।
- ঐচ্ছিকভাবে GitHub Repository → Settings → Variables-এ `OZZYL_SERVER_URL` সেট করলে বিল্ডের সময়ই প্রোডাকশন সার্ভার URL `.exe`-এর ভেতরে যুক্ত হয়ে যাবে।

## অন্তর্ভুক্ত ফাইলসমূহ
1. **`Install-OzzylAgent.bat`** — এক ক্লিকে ইনস্টলার।
2. **`ozzyl-agent.ps1`** — নেটিভ Windows PowerShell 5.1/7 GUI এজেন্ট (SumatraPDF সাইলেন্ট প্রিন্টিং ও জিরো-ফিল ডিলিট)।
3. **`ozzyl-agent.mjs`** — ক্রস-প্ল্যাটফর্ম Node.js 22+ এজেন্ট:
   ```bash
   node ozzyl-agent.mjs --server __SERVER_URL__ --code <PAIRING_CODE>
   ```
