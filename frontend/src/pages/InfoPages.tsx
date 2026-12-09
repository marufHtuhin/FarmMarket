// Public information pages: Contact, FAQ, Privacy, Terms, Refund.
// Copy is written inline (bn/en) — real, plain-language content about how
// FarmMarket actually works; no lorem, no invented policies or payment claims.
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Mail } from "lucide-react";
import { useLang } from "../i18n/LanguageContext";
import { Card, PageHeader } from "../components/ui/core";
import { Button, LinkButton } from "../components/ui/core";

const SUPPORT_EMAIL = "hasanmaru095@gmail.com";

type L = "bn" | "en";

function InfoShell({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="mx-auto max-w-3xl py-4">
      <PageHeader title={title} />
      <Card className="space-y-4 p-6 text-[15px] leading-[1.9] text-[#4c5f52] dark:text-nightmuted sm:p-8">{children}</Card>
    </div>
  );
}

export function ContactPage() {
  const { lang } = useLang();
  const l = lang as L;
  const copy = {
    bn: {
      title: "যোগাযোগ",
      intro: "FarmMarket সম্পর্কে কোনো প্রশ্ন, সমস্যা বা পরামর্শ থাকলে আমাদের ইমেইল করুন। আমরা যত দ্রুত সম্ভব উত্তর দেওয়ার চেষ্টা করি।",
      phoneNote: "ফোনে সহায়তা এখনো চালু হয়নি — নম্বরটি শীঘ্রই এখানে যোগ করা হবে।",
      location: "ঢাকা, বাংলাদেশ",
    },
    en: {
      title: "Contact",
      intro:
        "Questions, problems or suggestions about FarmMarket — email us. We try to reply as soon as we can.",
      phoneNote: "Phone support is not available yet — the number will be added here soon.",
      location: "Dhaka, Bangladesh",
    },
  }[l];
  return (
    <InfoShell title={copy.title}>
      <p>{copy.intro}</p>
      <p>
        <a href={`mailto:${SUPPORT_EMAIL}`} className="inline-flex items-center gap-2 font-bold text-ghorange hover:underline">
          <Mail className="h-5 w-5" /> {SUPPORT_EMAIL}
        </a>
      </p>
      <p>{copy.phoneNote}</p>
      <p>{copy.location}</p>
    </InfoShell>
  );
}

const FAQ_ITEMS: Array<{ q: { bn: string; en: string }; a: { bn: string; en: string } }> = [
  {
    q: { bn: "কীভাবে কিনব?", en: "How do I buy?" },
    a: {
      bn: "বাজারে গিয়ে পণ্য খুঁজুন, পছন্দ হলে অর্ডার করুন অথবা দাম নিয়ে অফার দিন। কৃষক অর্ডারটি নিশ্চিত করলে ডেলিভারির ব্যবস্থা হয়।",
      en: "Browse the marketplace, find a product, then place an order or make an offer on the price. Once the farmer confirms the order, delivery is arranged.",
    },
  },
  {
    q: { bn: "দাম কীভাবে নির্ধারণ হয়?", en: "How are prices set?" },
    a: {
      bn: "প্রতিটি পণ্যের দাম কৃষক নিজে ঠিক করেন। পণ্যের পাতায় বাজারদরের তুলনা দেখানো হয়, যাতে আপনি যাচাই করে কিনতে পারেন। বাজারদর লাইভ উৎস থেকে আসে — ঢাকার দাম BazarDor ফিড থেকে, অন্য বিভাগের দাম DAM দৈনিক প্রতিবেদন থেকে (Dordekha হয়ে); উৎস ও তারিখ বাজারদর পাতায় দেখানো হয়।",
      en: "Each farmer sets the price of their own products. The product page shows a market-price comparison so you can check before buying. Market prices come from live sources — Dhaka from the BazarDor feed, other divisions from the DAM daily report via Dordekha; the source and date are shown on the prices page.",
    },
  },
  {
    q: { bn: "কৃষক হিসেবে পণ্য বিক্রি করব কীভাবে?", en: "How do I sell as a farmer?" },
    a: {
      bn: "কৃষক হিসেবে নিবন্ধন করুন, তারপর ড্যাশবোর্ড থেকে নতুন পণ্য যোগ করুন — নাম, পরিমাণ, দাম ও জেলা লিখে প্রকাশ করুন। ক্রেতার অর্ডার ও অফার আপনার ড্যাশবোর্ডে আসবে।",
      en: "Register as a farmer, then add a new product from your dashboard — name, quantity, price and district — and publish it. Buyers' orders and offers will appear on your dashboard.",
    },
  },
  {
    q: { bn: "ডেলিভারি কীভাবে হয়?", en: "How does delivery work?" },
    a: {
      bn: "অর্ডার নিশ্চিত হওয়ার পর পরিবহনকারী ডেলিভারির দায়িত্ব নেন। ডেলিভারির অবস্থা আপনি আপনার অর্ডারের পাতায় দেখতে পারবেন।",
      en: "Once an order is confirmed, a transporter takes care of delivery. You can follow the delivery status on your order page.",
    },
  },
  {
    q: { bn: "অর্ডারে সমস্যা হলে কী করব?", en: "What if there is a problem with my order?" },
    a: {
      bn: "প্রথমে মেসেজের মাধ্যমে অন্য পক্ষের সঙ্গে কথা বলুন। সমাধান না হলে আমাদের ইমেইল করুন — আমরা দুই পক্ষকে যোগাযোগে সাহায্য করি।",
      en: "First talk to the other party through messages. If that does not resolve it, email us — we will help both sides get in touch.",
    },
  },
];

export function FaqPage() {
  const { lang } = useLang();
  const l = lang as L;
  const title = l === "bn" ? "জিজ্ঞাসা" : "Frequently asked questions";
  return (
    <InfoShell title={title}>
      {FAQ_ITEMS.map((item, i) => (
        <div key={i} className="border-b border-line pb-4 last:border-0 last:pb-0 dark:border-nightline">
          <h2 className="font-display text-base font-extrabold text-forest dark:text-[#EDEBE3]">{item.q[l]}</h2>
          <p className="mt-1">{item.a[l]}</p>
        </div>
      ))}
      <p className="text-sm">
        {l === "bn" ? "আরও প্রশ্ন থাকলে " : "Still have a question? "}
        <Link to="/contact" className="font-bold text-ghorange hover:underline">
          {l === "bn" ? "আমাদের সঙ্গে যোগাযোগ করুন" : "contact us"}
        </Link>
        ।
      </p>
    </InfoShell>
  );
}

export function PrivacyPage() {
  const { lang } = useLang();
  const l = lang as L;
  const title = l === "bn" ? "গোপনীয়তা নীতি" : "Privacy policy";
  const paras =
    l === "bn"
      ? [
          "FarmMarket ব্যবহার করতে আপনার নাম, ইমেইল ঠিকানা ও জেলা সংরক্ষণ করা হয়। কৃষকদের ক্ষেত্রে খামার, পণ্য ও অর্ডারের তথ্যও সংরক্ষণ করা হয় — এগুলো ছাড়া বাজার চালানো সম্ভব নয়।",
          "আপনার তথ্য শুধু FarmMarket চালানোর কাজে ব্যবহার করা হয় — অর্ডার, মেসেজ, ডেলিভারি ও বাজারদর দেখাতে। আপনার তথ্য অন্য কোনো কোম্পানির কাছে বিক্রি করা হয় না।",
          "আপনার অ্যাকাউন্ট মুছে ফেলতে চাইলে আমাদের ইমেইল করুন। অ্যাকাউন্ট মুছে গেলে আপনার ব্যক্তিগত তথ্য মুছে ফেলা হয়; আইনগত প্রয়োজনে অর্ডারের রেকর্ড কিছুদিন রাখা হতে পারে।",
        ]
      : [
          "To use FarmMarket we store your name, email address and district. For farmers we also store farm, product and order information — the marketplace cannot work without these.",
          "Your information is used only to run FarmMarket — for orders, messages, delivery and market prices. We do not sell your information to any other company.",
          "To delete your account, email us. Once your account is deleted, your personal information is removed; order records may be kept for a short time if the law requires it.",
        ];
  return (
    <InfoShell title={title}>
      {paras.map((p, i) => (
        <p key={i}>{p}</p>
      ))}
    </InfoShell>
  );
}

export function TermsPage() {
  const { lang } = useLang();
  const l = lang as L;
  const title = l === "bn" ? "শর্তাবলী" : "Terms of service";
  const paras =
    l === "bn"
      ? [
          "FarmMarket একটি বাজার — কৃষক ও ক্রেতার মধ্যে সরাসরি কেনাবেচার জায়গা। FarmMarket নিজে পণ্য বিক্রি করে না; প্রতিটি অর্ডার ক্রেতা ও কৃষকের মধ্যে একটি চুক্তি।",
          "কৃষক নিজের পণ্যের দাম, পরিমাণ ও মানের তথ্য সঠিকভাবে দেওয়ার দায়িত্বে থাকেন। ভুল বা বিভ্রান্তিকর তথ্য দিলে অ্যাকাউন্ট সাময়িকভাবে বন্ধ করা হতে পারে।",
          "ক্রেতা অর্ডার করার আগে পণ্যের বিবরণ, দাম ও বাজারদরের তুলনা দেখে নেবেন। অর্ডার নিশ্চিত হওয়ার পর বাতিল করতে চাইলে সরাসরি অন্য পক্ষের সঙ্গে যোগাযোগ করুন।",
          "এই শর্তাবলী সময়ের সঙ্গে পরিবর্তিত হতে পারে; বড় কোনো পরিবর্তন হলে সেটি এখানে জানানো হবে।",
        ]
      : [
          "FarmMarket is a marketplace — a place for farmers and buyers to trade directly. FarmMarket does not sell products itself; every order is an agreement between the buyer and the farmer.",
          "Farmers are responsible for giving accurate information about their products' price, quantity and quality. Accounts that give false or misleading information may be suspended.",
          "Buyers should check the product description, price and market-price comparison before ordering. To cancel a confirmed order, contact the other party directly.",
          "These terms may change over time; any major change will be announced here.",
        ];
  return (
    <InfoShell title={title}>
      {paras.map((p, i) => (
        <p key={i}>{p}</p>
      ))}
    </InfoShell>
  );
}

export function RefundPage() {
  const { lang } = useLang();
  const l = lang as L;
  const title = l === "bn" ? "ফেরত নীতি" : "Refund policy";
  const paras =
    l === "bn"
      ? [
          "পণ্য বিবরণ অনুযায়ী না হলে বা ডেলিভারি না হলে প্রথমে মেসেজের মাধ্যমে ক্রেতা ও কৃষক পরস্পরের সঙ্গে কথা বলবেন। বেশিরভাগ সমস্যা এভাবেই মিটে যায় — যেমন পণ্য বদলে দেওয়া বা অর্ডার বাতিল করা।",
          "সমঝোতা না হলে আমাদের ইমেইল করুন। আমরা দুই পক্ষের সঙ্গে কথা বলে সমাধানে সাহায্য করি। ফেরত বা ক্ষতিপূরণ প্রতিটি ক্ষেত্রে আলাদাভাবে বিবেচনা করা হয় — এর কোনো স্বয়ংক্রিয় নিয়ম নেই।",
          "অর্ডার নিশ্চিত হওয়ার আগে যেকোনো সময় বাতিল করা যায়।",
        ]
      : [
          "If a product is not as described or is not delivered, the buyer and the farmer should first talk to each other through messages. Most problems are settled this way — for example by replacing the product or cancelling the order.",
          "If you cannot reach an agreement, email us. We will talk to both sides and help find a solution. Refunds or compensation are considered case by case — there is no automatic rule.",
          "An order can be cancelled at any time before it is confirmed.",
        ];
  return (
    <InfoShell title={title}>
      {paras.map((p, i) => (
        <p key={i}>{p}</p>
      ))}
      <p>
        <LinkButton to="/contact" variant="secondary" size="sm">
          {l === "bn" ? "যোগাযোগ করুন" : "Contact us"}
        </LinkButton>
      </p>
    </InfoShell>
  );
}
