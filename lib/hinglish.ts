/**
 * Hindi / Hinglish support for the copilot.
 * Voice input in Hindi (hi-IN) comes back in Devanagari ("बिटकॉइन लॉन्ग करूं?"), so we map it to the
 * Latin words the copilot understands ("bitcoin long karu?"). Output language is chosen per message.
 */
export type Lang = "auto" | "en" | "hi";

const DEVANAGARI = /[ऀ-ॿ]/;
export const hasDevanagari = (s: string) => DEVANAGARI.test(s);

// most useful trading words first (longest first so multi-word phrases win)
const DICT: [string, string][] = [
  ["चार घंटे", "4h"], ["4 घंटे", "4h"], ["एक घंटे", "1h"], ["1 घंटे", "1h"], ["घंटे", "1h"], ["पंद्रह मिनट", "15m"], ["15 मिनट", "15m"], ["पांच मिनट", "5m"], ["5 मिनट", "5m"],
  ["डेली", "daily"], ["दैनिक", "daily"], ["स्विंग", "swing"], ["स्कैल्पिंग", "scalp"], ["स्कैल्प", "scalp"], ["इंट्राडे", "intraday"],
  ["बिटकॉइन", "BTC"], ["बिटकोइन", "BTC"], ["बीटीसी", "BTC"], ["इथेरियम", "ETH"], ["एथेरियम", "ETH"], ["ईथर", "ETH"], ["ईटीएच", "ETH"], ["सोलाना", "SOL"], ["सोल", "SOL"],
  ["एक्सआरपी", "XRP"], ["रिपल", "XRP"], ["डोजकॉइन", "DOGE"], ["डॉजकॉइन", "DOGE"], ["डोज", "DOGE"], ["डॉज", "DOGE"], ["कार्डानो", "ADA"], ["बीएनबी", "BNB"], ["बाइनेंस कॉइन", "BNB"],
  ["एवलांच", "AVAX"], ["अवैक्स", "AVAX"], ["चेनलिंक", "LINK"], ["लिंक", "LINK"], ["पोल्काडॉट", "DOT"], ["शिबा", "SHIB"], ["पेपे", "PEPE"], ["ट्रॉन", "TRX"], ["टोन", "TON"], ["लाइटकॉइन", "LTC"], ["सुई", "SUI"],
  ["लॉन्ग", "long"], ["लोंग", "long"], ["शॉर्ट", "short"], ["शार्ट", "short"], ["खरीदना", "kharidna"], ["खरीदूं", "kharidu"], ["खरीदूँ", "kharidu"], ["खरीद", "buy"], ["बेचना", "sell"], ["बेचूं", "sell"], ["बेच", "sell"],
  ["सेटअप", "setup"], ["ट्रेड", "trade"], ["एंट्री", "entry"], ["स्टॉप लॉस", "stop loss"], ["टारगेट", "target"], ["न्यूज़", "news"], ["न्यूज", "news"], ["खबर", "khabar"], ["मार्केट", "market"], ["बाजार", "bazaar"],
  ["सबसे अच्छा", "best"], ["सबसे अच्छे", "best"], ["बेस्ट", "best"], ["टॉप", "top"], ["कौन सा", "kaunsa"], ["कौनसा", "kaunsa"], ["कौन", "kaun"], ["क्यों", "kyu"], ["क्यूं", "kyu"], ["कैसा", "kaisa"], ["कैसे", "kaise"],
  ["क्या", "kya"], ["है", "hai"], ["हैं", "hain"], ["करूं", "karu"], ["करूँ", "karu"], ["करना", "karna"], ["चाहिए", "chahiye"], ["लेना", "lena"], ["लूं", "lu"], ["भाई", "bhai"], ["बताओ", "batao"], ["बता", "bata"],
  ["अभी", "abhi"], ["आज", "aaj"], ["मुझे", "mujhe"], ["मेरा", "mera"], ["और", "aur"], ["नहीं", "nahi"], ["पे", "pe"], ["पर", "pe"], ["में", "me"], ["का", "ka"], ["की", "ki"], ["को", "ko"],
  ["डॉलर", "usdt"], ["यूएसडीटी", "usdt"], ["रुपये", "rs"], ["रुपए", "rs"], ["पोजीशन", "position"], ["साइज़", "size"], ["साइज", "size"], ["कितना", "kitna"],
  ["आरएसआई", "rsi"], ["मैकडी", "macd"], ["ऑर्डर ब्लॉक", "order block"], ["सपोर्ट", "support"], ["रेजिस्टेंस", "resistance"], ["समझाओ", "samjhao"], ["मतलब", "matlab"],
];
DICT.sort((a, b) => b[0].length - a[0].length);

const VOW: Record<string, string> = { "अ": "a", "आ": "aa", "इ": "i", "ई": "i", "उ": "u", "ऊ": "u", "ए": "e", "ऐ": "ai", "ओ": "o", "औ": "au", "ऑ": "o" };
const MAT: Record<string, string> = { "ा": "a", "ि": "i", "ी": "i", "ु": "u", "ू": "u", "े": "e", "ै": "ai", "ो": "o", "ौ": "au", "ॉ": "o", "ं": "n", "ँ": "n", "ः": "h", "्": "" };
const CON: Record<string, string> = { "क": "k", "ख": "kh", "ग": "g", "घ": "gh", "च": "ch", "छ": "chh", "ज": "j", "झ": "jh", "ट": "t", "ठ": "th", "ड": "d", "ढ": "dh", "ण": "n", "त": "t", "थ": "th", "द": "d", "ध": "dh", "न": "n", "प": "p", "फ": "ph", "ब": "b", "भ": "bh", "म": "m", "य": "y", "र": "r", "ल": "l", "व": "v", "श": "sh", "ष": "sh", "स": "s", "ह": "h", "ज़": "z", "फ़": "f", "ड़": "d", "क़": "k" };
const DIG: Record<string, string> = { "०": "0", "१": "1", "२": "2", "३": "3", "४": "4", "५": "5", "६": "6", "७": "7", "८": "8", "९": "9" };

function translit(w: string) {
  let out = "";
  const ch = [...w];
  for (let i = 0; i < ch.length; i++) {
    const c = ch[i];
    if (DIG[c]) out += DIG[c];
    else if (VOW[c]) out += VOW[c];
    else if (CON[c]) { out += CON[c]; const nx = ch[i + 1]; if (!nx || !(nx in MAT)) out += i < ch.length - 1 ? "a" : ""; }
    else if (c in MAT) out += MAT[c];
    else if (c === "़") continue;
    else out += c;
  }
  return out;
}

/** Devanagari → the Hinglish/Latin words the copilot parser understands */
export function normalizeHindi(s: string): string {
  if (!hasDevanagari(s)) return s;
  let t = s;
  for (const [hi, en] of DICT) t = t.split(hi).join(` ${en} `);
  t = t.replace(/[ऀ-ॿ]+/g, (w) => translit(w));
  return t.replace(/[।]/g, ".").replace(/\s+/g, " ").trim();
}

const HINGLISH = /\b(kya|hai|hain|karu|karun|karna|chahiye|lena|lu|bhai|batao|bata|kaisa|kaise|kab|abhi|mera|mujhe|aur|nahi|kyu|kyon|wala|pe|mein|kharid\w*|bech\w*|samjhao|matlab|kitna|kaunsa|konsa|aaj|bazaar)\b/i;
export const looksHindi = (raw: string) => hasDevanagari(raw) || HINGLISH.test(raw);
export const wantHindi = (lang: Lang, raw: string) => lang === "hi" || (lang === "auto" && looksHindi(raw));
