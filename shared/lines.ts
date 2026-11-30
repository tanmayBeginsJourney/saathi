// Chip labels in seven languages, and the hi/en reply lines used by the demo brain,
// the number guard and tool errors. With a key, Claude writes replies itself.
import type { Card, Chip, Lang } from './types.js';
import { formatDay } from './dates.js';

type L7 = Record<Lang, string>;

export const CHIP_LABELS = {
  new_order: { hi: 'नया ऑर्डर', en: 'New order', mr: 'नवीन ऑर्डर', gu: 'નવો ઓર્ડર', pa: 'ਨਵਾਂ ਆਰਡਰ', ta: 'புதிய ஆர்டர்', te: 'కొత్త ఆర్డర్' },
  work_price: { hi: 'दाम निकालो', en: 'Work out a price', mr: 'भाव काढा', gu: 'ભાવ કાઢો', pa: 'ਰੇਟ ਕੱਢੋ', ta: 'விலை கணக்கிடு', te: 'ధర లెక్కించు' },
  raise_price: { hi: 'दाम बढ़ाओ', en: 'Raise price', mr: 'भाव वाढवा', gu: 'ભાવ વધારો', pa: 'ਰੇਟ ਵਧਾਓ', ta: 'விலையை ஏற்று', te: 'ధర పెంచు' },
  lower_price: { hi: 'दाम घटाओ', en: 'Lower price', mr: 'भाव कमी करा', gu: 'ભાવ ઘટાડો', pa: 'ਰੇਟ ਘਟਾਓ', ta: 'விலையை குறை', te: 'ధర తగ్గించు' },
  make_poster: { hi: 'पोस्टर बनाओ', en: 'Make poster', mr: 'पोस्टर बनवा', gu: 'પોસ્ટર બનાવો', pa: 'ਪੋਸਟਰ ਬਣਾਓ', ta: 'போஸ்டர் செய்', te: 'పోస్టర్ చేయి' },
  rate_card: { hi: 'रेट कार्ड बनाओ', en: 'Rate card poster', mr: 'रेट कार्ड बनवा', gu: 'રેટ કાર્ડ બનાવો', pa: 'ਰੇਟ ਕਾਰਡ ਬਣਾਓ', ta: 'ரேட் கார்டு செய்', te: 'రేట్ కార్డ్ చేయి' },
  payment_received: { hi: 'पैसे मिले', en: 'Payment received', mr: 'पैसे मिळाले', gu: 'પૈસા મળ્યા', pa: 'ਪੈਸੇ ਮਿਲੇ', ta: 'பணம் வந்தது', te: 'డబ్బు వచ్చింది' },
  reminder: { hi: 'याद दिलाओ', en: 'Send reminder', mr: 'आठवण करा', gu: 'યાદ કરાવો', pa: 'ਯਾਦ ਕਰਾਓ', ta: 'நினைவூட்டு', te: 'గుర్తు చేయి' },
  month_account: { hi: 'इस महीने का हिसाब', en: "This month's account", mr: 'या महिन्याचा हिशोब', gu: 'આ મહિનાનો હિસાબ', pa: 'ਇਸ ਮਹੀਨੇ ਦਾ ਹਿਸਾਬ', ta: 'இந்த மாத கணக்கு', te: 'ఈ నెల లెక్క' },
  who_owes: { hi: 'किसका बाकी है', en: 'Who owes me', mr: 'कोणाची बाकी आहे', gu: 'કોના બાકી છે', pa: 'ਕਿਸਦਾ ਬਾਕੀ ਹੈ', ta: 'யார் பாக்கி', te: 'ఎవరి బాకీ ఉంది' },
  today: { hi: 'आज का काम', en: "Today's work", mr: 'आजचं काम', gu: 'આજનું કામ', pa: 'ਅੱਜ ਦਾ ਕੰਮ', ta: 'இன்றைய வேலை', te: 'ఈ రోజు పని' },
  price_list: { hi: 'दाम सूची', en: 'Price list', mr: 'भाव यादी', gu: 'ભાવ યાદી', pa: 'ਰੇਟ ਲਿਸਟ', ta: 'விலை பட்டியல்', te: 'ధరల పట్టిక' },
  yes: { hi: 'हाँ', en: 'Yes', mr: 'हो', gu: 'હા', pa: 'ਹਾਂ', ta: 'ஆம்', te: 'అవును' },
  no: { hi: 'नहीं', en: 'No', mr: 'नाही', gu: 'ના', pa: 'ਨਹੀਂ', ta: 'இல்லை', te: 'కాదు' },
} satisfies Record<string, L7>;

export type ChipKey = keyof typeof CHIP_LABELS;

/** A chip in her language. With `arg` (an item or a customer) the tap sends "label: arg". */
export function chip(key: ChipKey, lang: Lang, arg?: string): Chip {
  const label = CHIP_LABELS[key][lang] ?? CHIP_LABELS[key].en;
  return arg ? { label, say: `${label}: ${arg}` } : { label };
}

const fold = (s: string) => s.trim().replace(/[।.!?]+$/u, '').replace(/\s+/g, ' ').toLocaleLowerCase();

/** Recognises a tapped chip in any of the seven languages: "दाम बढ़ाओ" or "दाम बढ़ाओ: आम का अचार". */
export function chipKeyOf(text: string): { key: ChipKey; arg?: string } | null {
  const idx = text.indexOf(':');
  const head = fold(idx >= 0 ? text.slice(0, idx) : text);
  const arg = idx >= 0 ? text.slice(idx + 1).trim() : '';
  for (const key of Object.keys(CHIP_LABELS) as ChipKey[]) {
    for (const label of Object.values(CHIP_LABELS[key])) {
      if (fold(label) === head) return arg ? { key, arg } : { key };
    }
  }
  return null;
}

/** Fallback reply lines exist in Hindi and English only; other languages use the closer one. */
export function replyLang(lang: Lang): 'hi' | 'en' {
  return lang === 'hi' || lang === 'mr' || lang === 'gu' || lang === 'pa' ? 'hi' : 'en';
}

const LINES = {
  hi: {
    retry: 'आवाज़ साफ़ नहीं आई। एक बार फिर बोलिए।',
    unsure: 'यह समझ नहीं आया। दाम, ऑर्डर, पैसे या हिसाब की बात बोलिए।',
    first: 'नमस्ते। अपना नाम, शहर और काम बताइए। जैसे: मैं सुनीता, करनाल से, आम का अचार बनाती हूँ।',
    welcome: 'नमस्ते {name} जी। आपकी दुकान तैयार है।',
    ok: 'ठीक है।',
    no_change: 'ठीक है, कुछ नहीं बदला।',
    undone: 'पिछला काम वापस ले लिया।',
    ask_units: 'कुल कितने नग बने? जैसे: 40 जार।',
    ask_hours: 'बनाने में कितने घंटे लगे?',
    hint_order: 'ऑर्डर ऐसे बोलिए: शर्मा आंटी, 10 जार, शनिवार तक, 200 एडवांस।',
    hint_price: 'खर्च ऐसे बोलिए: आम 400, तेल 180, मसाला 150, जार 470, 40 जार बने, 4 घंटे लगे।',
    hint_payment: 'ऐसे बोलिए: शर्मा आंटी ने 250 दे दिए।',
    price: '{item}: एक {unit} की लागत ₹{cost}, दाम ₹{price} रखिए। हर {unit} पर ₹{profit} बचेंगे, घंटे के ₹{perHour}।',
    price_plain: '{item} का दाम ₹{price} रखा।',
    service_price: '{item} का दाम ₹{price} रखिए। {hours} घंटे का काम, ₹{rate} घंटे के हिसाब से।',
    service_assumed: ' घंटे का रेट ₹{rate} माना है, अलग हो तो बताइए।',
    order: '{customer} का ऑर्डर लिख लिया: {qty} {item}, {day}। कुल ₹{total}, मिले ₹{paid}, बाकी ₹{balance}।',
    order_delivered: '{customer} का ऑर्डर दे दिया, लिख लिया। बाकी ₹{balance}।',
    order_cancelled: '{customer} का ऑर्डर रद्द कर दिया।',
    payment: '{customer} से ₹{amount} मिले। इस ऑर्डर का बाकी ₹{balance}।',
    payment_other: ' दूसरे ऑर्डर के ₹{other} अभी बाकी हैं।',
    today: 'आज {n} काम हैं। इस महीने ₹{in} आए, ₹{pending} लेने बाकी हैं।',
    today_none: 'आज कोई काम नहीं है। इस महीने ₹{in} आए, ₹{pending} लेने बाकी हैं।',
    ledger: 'इस महीने ₹{in} आए, ₹{out} खर्च हुए, ₹{saved} बचे। ₹{pending} अभी लेने बाकी हैं।',
    ledger_minus: 'इस महीने ₹{in} आए और ₹{out} खर्च हुए। ₹{pending} अभी लेने बाकी हैं।',
    catalog: 'आपकी दाम सूची में {n} चीज़ें हैं।',
    catalog_none: 'दाम सूची अभी खाली है।',
    customers: '{name} के ₹{balance} बाकी हैं। कुल ₹{total} लेने हैं।',
    customers_none: 'किसी का पैसा बाकी नहीं है।',
    poster: 'पोस्टर तैयार है। व्हाट्सऐप पर भेज दीजिए।',
    message: '{to} के लिए संदेश तैयार है।',
    links: '{query} के वीडियो और फ़ोटो ये रहे।',
    poster_line1: 'घर का बना, ताज़ा और शुद्ध',
    poster_line2: 'ऑर्डर के लिए संदेश भेजिए',
    msg_payment_reminder: 'नमस्ते {to} जी, आपके ऑर्डर के ₹{balance} बाकी हैं। जब सुविधा हो, भेज दीजिए। धन्यवाद। {me}',
    msg_order_ready: 'नमस्ते {to} जी, आपका ऑर्डर तैयार है। जब चाहें ले जाइए। {me}',
    msg_thanks: 'नमस्ते {to} जी, ऑर्डर के लिए धन्यवाद। फिर सेवा का मौका दीजिए। {me}',
    err_need_name: 'पहले अपना नाम बताइए।',
    err_bad_input: 'यह अधूरा रह गया। एक बार फिर पूरा बोलिए।',
    err_no_item: '{item} दाम सूची में नहीं है।',
    err_no_item_price: '{item} का दाम अभी तय नहीं है। एक का दाम या पूरे ऑर्डर की रकम बताइए।',
    err_at_limit: '{item} का दाम इससे आगे नहीं बदल सकता।',
    err_bad_day: 'दिन समझ नहीं आया। आज, कल या वार का नाम बोलिए।',
    err_bad_time: 'समय समझ नहीं आया। जैसे: दोपहर 2 बजे।',
    err_clash: 'उस दिन {time} पर {customer} का काम पहले से है। दूसरा समय बताइए।',
    err_advance_over: 'एडवांस ₹{advance} कुल ₹{total} से ज़्यादा है।',
    err_no_customer: 'यह नाम नहीं मिला। बाकी वाले ग्राहक: {names}।',
    err_no_customer_none: 'यह नाम किसी ऑर्डर में नहीं मिला।',
    err_no_balance: '{customer} का कोई पैसा बाकी नहीं है।',
    err_over_balance: '{customer} के सिर्फ़ ₹{balance} बाकी हैं।',
    err_need_amount: '{customer} ने कितने पैसे दिए?',
    err_no_payment: '{customer} का कोई पिछला भुगतान नहीं मिला।',
    err_no_order: 'यह ऑर्डर नहीं मिला।',
    err_no_undo: 'वापस लेने के लिए कुछ नहीं है।',
  },
  en: {
    retry: 'That did not come through clearly. Please say it once more.',
    unsure: 'I did not follow that. Tell me about a price, an order, a payment or your account.',
    first: 'Namaste. Tell me your name, town and work. For example: I am Sunita from Karnal, I make mango pickle.',
    welcome: 'Namaste {name} ji. Your shop is set up.',
    ok: 'All right.',
    no_change: 'All right, nothing changed.',
    undone: 'The last change has been taken back.',
    ask_units: 'How many pieces did the batch make? For example: 40 jars.',
    ask_hours: 'How many hours did it take?',
    hint_order: 'Say an order like this: Sharma aunty, 10 jars by Saturday, 200 advance.',
    hint_price: 'Say your costs like this: mango 400, oil 180, spices 150, jars 470, made 40 jars, took 4 hours.',
    hint_payment: 'Say it like this: Sharma aunty paid 250.',
    price: '{item}: one {unit} costs ₹{cost}. Sell at ₹{price}. You keep ₹{profit} per {unit}, ₹{perHour} an hour.',
    price_plain: '{item} is now priced at ₹{price}.',
    service_price: 'Charge ₹{price} for {item}. {hours} hours of work at ₹{rate} an hour.',
    service_assumed: ' I assumed ₹{rate} an hour. Tell me if your rate is different.',
    order: 'Order written for {customer}: {qty} {item}, {day}. Total ₹{total}, received ₹{paid}, balance ₹{balance}.',
    order_delivered: "{customer}'s order is marked delivered. Balance ₹{balance}.",
    order_cancelled: "{customer}'s order is cancelled.",
    payment: 'Received ₹{amount} from {customer}. Balance on this order ₹{balance}.',
    payment_other: ' ₹{other} is still due on another order.',
    today: 'You have {n} jobs today. This month ₹{in} came in and ₹{pending} is still owed.',
    today_none: 'Nothing is due today. This month ₹{in} came in and ₹{pending} is still owed.',
    ledger: 'This month ₹{in} came in, ₹{out} was spent, ₹{saved} saved. ₹{pending} is still owed to you.',
    ledger_minus: 'This month ₹{in} came in and ₹{out} was spent. ₹{pending} is still owed to you.',
    catalog: 'Your price list has {n} items.',
    catalog_none: 'Your price list is empty.',
    customers: '{name} owes ₹{balance}. ₹{total} is owed to you in all.',
    customers_none: 'Nobody owes you money.',
    poster: 'The poster is ready. Send it on WhatsApp.',
    message: 'The message for {to} is ready.',
    links: 'Here are videos and photos for {query}.',
    poster_line1: 'Home-made, fresh and pure',
    poster_line2: 'Message to order',
    msg_payment_reminder: 'Namaste {to} ji, ₹{balance} is pending on your order. Please send it when convenient. Thank you. {me}',
    msg_order_ready: 'Namaste {to} ji, your order is ready. Please collect it when convenient. {me}',
    msg_thanks: 'Namaste {to} ji, thank you for your order. {me}',
    err_need_name: 'Please tell me your name first.',
    err_bad_input: 'Something was missing. Please say it once more in full.',
    err_no_item: '{item} is not in your price list.',
    err_no_item_price: '{item} has no price yet. Tell me the price of one, or the total for this order.',
    err_at_limit: 'The price of {item} cannot move further that way.',
    err_bad_day: 'I did not catch the day. Say today, tomorrow or a weekday.',
    err_bad_time: 'I did not catch the time. For example: 2 in the afternoon.',
    err_clash: '{customer} is already booked at {time} that day. Pick another time.',
    err_advance_over: 'The advance ₹{advance} is more than the total ₹{total}.',
    err_no_customer: 'I could not find that name. Customers with a balance: {names}.',
    err_no_customer_none: 'I could not find that name in any order.',
    err_no_balance: '{customer} does not owe anything.',
    err_over_balance: '{customer} owes only ₹{balance}.',
    err_need_amount: 'How much did {customer} pay?',
    err_no_payment: 'I found no earlier payment from {customer}.',
    err_no_order: 'I could not find that order.',
    err_no_undo: 'There is nothing to take back.',
  },
} as const;

export type LineKey = keyof (typeof LINES)['hi'];
type Vars = Record<string, string | number | undefined>;

export function line(key: LineKey, lang: Lang, vars: Vars = {}): string {
  const tpl: string = LINES[replyLang(lang)][key] ?? LINES.en[key];
  return tpl.replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? '')).replace(/\s+/g, ' ').trim();
}

/** True when `text` is exactly this line in Hindi or English (used to recognise the brain's own questions). */
export function isLine(key: LineKey, text: string): boolean {
  const t = text.trim();
  return t === LINES.hi[key] || t === LINES.en[key];
}

/** The one-sentence reply for a card, used by the demo brain and when the guard rejects a reply. */
export function fallbackLine(card: Card, lang: Lang, extra: { today?: string; otherBalance?: number } = {}): string {
  switch (card.kind) {
    case 'price': {
      const it = card.item;
      if (!it.sheet || it.sheet.lines.length === 0 || it.unitCost === undefined) {
        return line('price_plain', lang, { item: it.name, price: it.price });
      }
      return line('price', lang, {
        item: it.name,
        unit: it.unit,
        cost: it.unitCost,
        price: it.price,
        profit: card.profitPerUnit,
        perHour: card.perHour,
      });
    }
    case 'service_price':
      return (
        line('service_price', lang, { item: card.item.name, price: card.item.price, hours: card.hours, rate: card.hourlyRate }) +
        (card.assumedRate ? ' ' + line('service_assumed', lang, { rate: card.hourlyRate }) : '')
      );
    case 'order': {
      const o = card.order;
      if (o.status === 'cancelled') return line('order_cancelled', lang, { customer: o.customer });
      if (o.status === 'delivered') return line('order_delivered', lang, { customer: o.customer, balance: card.balance });
      return line('order', lang, {
        customer: o.customer,
        qty: o.qty,
        item: o.item,
        day: formatDay(o.due, lang, extra.today),
        total: o.total,
        paid: o.paid,
        balance: card.balance,
      });
    }
    case 'payment':
      return (
        line('payment', lang, { customer: card.customer, amount: card.amount, balance: card.balance }) +
        (extra.otherBalance ? ' ' + line('payment_other', lang, { other: extra.otherBalance }) : '')
      );
    case 'today':
      return line(card.due.length ? 'today' : 'today_none', lang, { n: card.due.length, in: card.month.in, pending: card.month.pending });
    case 'ledger':
      return line(card.saved >= 0 ? 'ledger' : 'ledger_minus', lang, { in: card.in, out: card.out, saved: card.saved, pending: card.pending });
    case 'catalog':
      return line(card.items.length ? 'catalog' : 'catalog_none', lang, { n: card.items.length });
    case 'customers': {
      const owing = card.rows.filter((r) => r.balance > 0);
      if (!owing.length) return line('customers_none', lang);
      return line('customers', lang, { name: owing[0].name, balance: owing[0].balance, total: owing.reduce((s, r) => s + r.balance, 0) });
    }
    case 'poster':
      return line('poster', lang);
    case 'message':
      return line('message', lang, { to: card.to });
    case 'links':
      return line('links', lang, { query: card.query });
  }
}
