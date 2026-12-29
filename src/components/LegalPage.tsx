interface LegalPageProps {
  mode: 'terms' | 'privacy';
}

export function LegalPage({ mode }: LegalPageProps) {
  const isTerms = mode === 'terms';
  return (
    <div className="bg-[#f6f8f7] py-14">
      <div className="max-w-3xl mx-auto px-5 space-y-8">
        <div>
          <p className="text-[14px] font-semibold text-[#0d7a5f] m-0">
            {isTerms ? 'শর্তাবলি' : 'গোপনীয়তা নীতি'}
          </p>
          <h1 className="text-[clamp(2rem,3.4vw,2.6rem)] font-bold tracking-tight text-[#0f1f1b] mt-1 mb-2">
            {isTerms ? 'ব্যবহারের শর্তাবলি' : 'গোপনীয়তা ও ফাইল সুরক্ষা নীতি'}
          </h1>
          <p className="text-[15px] text-[#4b5b56] m-0">
            {isTerms
              ? 'ওজিল প্রিন্টিং (Ozzyl Printing) ব্যবহার করলে আপনি নিচের শর্তগুলোতে সম্মত হচ্ছেন।'
              : 'গ্রাহকের NID, সার্টিফিকেট ও সংবেদনশীল ডকুমেন্ট সুরক্ষাই আমাদের সর্বোচ্চ অগ্রাধিকার।'}
          </p>
        </div>

        <div className="bg-white border border-[#111318]/15 rounded-2xl p-7 sm:p-9 space-y-6 text-[15px] leading-[1.7] text-[#111318]/80">
          {isTerms ? (
            <>
              <section>
                <h2 className="text-[19px] font-bold text-[#111318] mb-2 mt-0">১. সেবাটি কী</h2>
                <p className="m-0">
                  ওজিল প্রিন্টিং প্রিন্ট ও ফটোকপি দোকানের জন্য একটি সফটওয়্যার সেবা। গ্রাহক দোকানের QR কোড দিয়ে ফাইল পাঠায় ও পেমেন্ট করে, আর দোকানের কম্পিউটারে চলা প্রিন্ট এজেন্ট ফাইলটি সঠিক প্রিন্টারে ছাপে।
                </p>
              </section>
              <section>
                <h2 className="text-[19px] font-bold text-[#111318] mb-2 mt-0">২. সাবস্ক্রিপশন ও ফি</h2>
                <ul className="list-disc pl-5 space-y-1.5 m-0">
                  <li>নতুন দোকান প্রথম ১৪ দিন সম্পূর্ণ ফ্রি ব্যবহার করতে পারে।</li>
                  <li>এরপর প্রতিটি চালু ডিভাইসের জন্য মাসে ৳৩০০ অগ্রিম পরিশোধ করতে হয়।</li>
                  <li>একসাথে ৩ মাসে ৫%, ৬ মাসে ১০% ও ১২ মাসে ১৫% ছাড় পাওয়া যায়।</li>
                  <li>রেফারেল বোনাস একটি পেমেন্টের সর্বোচ্চ ৫০% পর্যন্ত ছাড় হিসেবে ব্যবহার করা যায়।</li>
                </ul>
              </section>
              <section>
                <h2 className="text-[19px] font-bold text-[#111318] mb-2 mt-0">৩. গ্রাহকের পেমেন্ট ও ফাইল</h2>
                <p className="m-0">
                  বিকাশে দেওয়া টাকা সরাসরি দোকানের নিজের মার্চেন্ট অ্যাকাউন্টে যায়। কোনো ফাইল ২৪ ঘণ্টার মধ্যে প্রিন্ট না হলে অর্ডারটি স্বয়ংক্রিয়ভাবে বাতিল হয়ে যায় এবং ফাইল মুছে ফেলা হয়।
                </p>
              </section>
            </>
          ) : (
            <>
              <section>
                <h2 className="text-[19px] font-bold text-[#111318] mb-2 mt-0">প্রিন্টের পরপরই স্বয়ংক্রিয় ফাইল মুছে ফেলা</h2>
                <p className="m-0">
                  গ্রাহক যখন NID, সার্টিফিকেট বা ব্যাংক স্টেটমেন্ট আপলোড করেন, সেটি কেবল অস্থায়ীভাবে প্রিন্ট হওয়ার আগ পর্যন্ত সংরক্ষিত থাকে। প্রিন্ট সম্পন্ন হওয়ামাত্র ফাইলটি সার্ভার ও এজেন্ট থেকে স্থায়ীভাবে মুছে ফেলা হয়।
                </p>
              </section>
              <section>
                <h2 className="text-[19px] font-bold text-[#111318] mb-2 mt-0">২৪ ঘণ্টা সর্বোচ্চ সময়সীমা</h2>
                <p className="m-0">
                  কোনো অর্ডার ২৪ ঘণ্টার মধ্যে অনুমোদন বা প্রিন্ট না হলে সিস্টেম স্বয়ংক্রিয়ভাবে সেটি বাতিল করে এবং সংযুক্ত ফাইল মুছে দেয়।
                </p>
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
