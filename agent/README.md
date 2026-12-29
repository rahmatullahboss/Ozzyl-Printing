# মুদ্রণ (Mudron) Windows Print Agent v1.4.0

এই সফটওয়্যারটি **যে কেউ বিনামূল্যে ডাউনলোড ও ইনস্টল করতে পারবেন**। তবে সফটওয়্যারটি চালু করে দোকানের প্রিন্টার যুক্ত করা ও অর্ডার প্রিন্ট করতে **সক্রিয় সাবস্ক্রিপশন এবং ড্যাশবোর্ডের ৬ অক্ষরের পেয়ারিং কোড আবশ্যক**।

## ইনস্টল করার নিয়ম (Windows 10/11 64-bit)
1. `.zip` ফাইলটি Extract করুন।
2. **`Install-MudronAgent.bat`**-এ ডাবল ক্লিক করুন। এটি স্বয়ংক্রিয়ভাবে `%APPDATA%\MudronAgent\`-এ সফটওয়্যারটি বসিয়ে Desktop ও Startup শর্টকাট তৈরি করবে।
3. ড্যাশবোর্ডে লগইন করে সক্রিয় সাবস্ক্রিপশন নিশ্চিত করুন।
4. **ডিভাইস** পেজ থেকে **৬ অক্ষরের পেয়ারিং কোড** নিয়ে এজেন্টে বসিয়ে **যুক্ত করুন** চাপুন।
   - সাবস্ক্রিপশন নিষ্ক্রিয় বা মেয়াদোত্তীর্ণ থাকলে সার্ভার পেয়ারিং, হার্টবিট ও প্রিন্ট জব পোলিং বন্ধ রাখবে (`HTTP 402`)।

## অন্তর্ভুক্ত ফাইলসমূহ
1. **`Install-MudronAgent.bat`** — এক ক্লিকে ইনস্টলার।
2. **`mudron-agent.ps1`** — নেটিভ Windows PowerShell 5.1/7 GUI এজেন্ট (SumatraPDF সাইলেন্ট প্রিন্টিং ও জিরো-ফিল ডিলিট)।
3. **`mudron-agent.mjs`** — ক্রস-প্ল্যাটফর্ম Node.js 22+ এজেন্ট:
   ```bash
   node mudron-agent.mjs --server __SERVER_URL__ --code <PAIRING_CODE>
   ```

## `.exe` বানানোর নিয়ম (ঐচ্ছিক)
Windows PowerShell (Administrator)-এ:
```powershell
Install-Module ps2exe -Scope CurrentUser
Invoke-ps2exe .\mudron-agent.ps1 .\Mudron-v1.4.0.exe -noConsole -title "Mudron Agent" -version "1.4.0.0"
```
