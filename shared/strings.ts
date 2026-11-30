// Every word on screen, one object per language, same keys.
// {name}, {unit}, {amt}, {day}, {n} are filled in with fill().
import type { Lang, ToolName } from './types.js';

type Tools = Record<ToolName, string>;

export type Strings = {
  name: string; // the language, in its own script
  wordmark: string;
  placeholder: string;
  send: string;
  mic: string;
  listening: string;
  sending: string;
  stop: string;
  undo: string;
  undone: string;
  speaker: string;
  book: string;
  menu: string;
  close: string;
  helloLine: string;
  helloExample: string;
  seeSunita: string;
  seeRita: string;
  greeting: string;
  costPer: string;
  piece: string;
  sellPrice: string;
  savedPer: string;
  perHour: string;
  price: string;
  material: string;
  travel: string;
  labour: string;
  hours: string;
  difficulty: { simple: string; medium: string; heavy: string };
  assumedRate: string;
  dueBy: string;
  advance: string;
  balance: string;
  received: string;
  paidUp: string;
  owes: string;
  cameIn: string;
  spent: string;
  stillOwed: string;
  saved: string;
  today: string;
  upcoming: string;
  customers: string;
  priceList: string;
  monthAccount: string;
  nOrders: string;
  status: { delivered: string; cancelled: string };
  empty: string;
  emptyToday: string;
  sendWa: string;
  photo: string;
  posterWait: string;
  posterSaved: string;
  links: { youtube: string; images: string };
  did: Tools;
  doing: Tools;
  clear: { label: string; ask: string; yes: string; no: string };
  whatCan: string;
  demo: string;
  err: {
    offline: string;
    offlineField: string;
    turn: string;
    retry: string;
    micDenied: string;
    noSpeech: string;
    micFailed: string;
  };
  abilities: { name: string; example: string }[]; // price, order, payment, month, poster, reminder
};

const ORDER: ToolName[] = [
  'save_profile',
  'price_batch',
  'price_service',
  'set_price',
  'add_order',
  'record_payment',
  'update_order',
  'show',
  'make_poster',
  'draft_message',
  'find_tutorial',
  'ask',
  'undo',
];
const tools = (...labels: string[]): Tools =>
  Object.fromEntries(ORDER.map((name, i) => [name, labels[i] ?? ''])) as Tools;
const able = (...pairs: string[]): { name: string; example: string }[] =>
  Array.from({ length: pairs.length / 2 }, (_, i) => ({ name: pairs[i * 2], example: pairs[i * 2 + 1] }));

const hi: Strings = {
  name: 'हिंदी',
  wordmark: 'साथी',
  placeholder: 'बोलिए या लिखिए',
  send: 'भेजें',
  mic: 'बोलिए',
  listening: 'सुन रही हूँ',
  sending: 'भेज रही हूँ',
  stop: 'रुकें',
  undo: 'वापस लें',
  undone: 'वापस ले लिया।',
  speaker: 'जवाब पढ़कर सुनाना',
  book: 'बही',
  menu: 'मेन्यू',
  close: 'बंद करें',
  helloLine: 'नमस्ते। अपना नाम, शहर और काम बताइए।',
  helloExample: 'मैं सुनीता, करनाल से। आम का अचार बनाती हूँ।',
  seeSunita: 'सुनीता की दुकान देखें',
  seeRita: 'रीता का पार्लर देखें',
  greeting: 'नमस्ते {name} जी।',
  costPer: 'एक {unit} की लागत',
  piece: 'पीस',
  sellPrice: 'बेचने का दाम',
  savedPer: 'हर {unit} पर {amt} बचत',
  perHour: 'घंटे की कमाई {amt}',
  price: 'दाम',
  material: 'सामान',
  travel: 'आना-जाना',
  labour: 'मेहनत',
  hours: '{n} घंटे',
  difficulty: { simple: 'सादा काम', medium: 'बारीक काम', heavy: 'भारी काम' },
  assumedRate: 'घंटे की मेहनत {amt} मानी है। आपका रेट अलग हो तो बताइए।',
  dueBy: '{day} तक',
  advance: 'एडवांस मिला',
  balance: 'बाकी',
  received: 'मिले',
  paidUp: 'पैसे मिल गए',
  owes: '{amt} बाकी',
  cameIn: 'इस महीने आए',
  spent: 'खर्च हुए',
  stillOwed: 'अभी लेने हैं',
  saved: 'बचत',
  today: 'आज',
  upcoming: 'आगे',
  customers: 'ग्राहक',
  priceList: 'दाम सूची',
  monthAccount: 'इस महीने का हिसाब',
  nOrders: '{n} ऑर्डर',
  status: { delivered: 'दे दिया', cancelled: 'रद्द' },
  empty: 'अभी कुछ नहीं लिखा।',
  emptyToday: 'आज कोई काम नहीं।',
  sendWa: 'व्हाट्सऐप पर भेजें',
  photo: 'फ़ोटो',
  posterWait: 'पोस्टर बन रहा है',
  posterSaved: 'पोस्टर फ़ोन में सेव हो गया। व्हाट्सऐप में इसे जोड़कर भेजिए।',
  links: { youtube: 'YouTube पर देखें', images: 'फ़ोटो देखें' },
  did: tools(
    'दुकान लिख ली', 'दाम निकाला', 'दाम निकाला', 'दाम बदला', 'ऑर्डर लिखा', 'पैसे लिखे', 'ऑर्डर बदला',
    'बही से', 'पोस्टर बनाया', 'संदेश लिखा', 'वीडियो ढूँढे', 'पूछा', 'वापस लिया',
  ),
  doing: tools(
    'दुकान लिख रही हूँ', 'दाम निकाल रही हूँ', 'दाम निकाल रही हूँ', 'दाम बदल रही हूँ', 'ऑर्डर लिख रही हूँ',
    'पैसे लिख रही हूँ', 'ऑर्डर बदल रही हूँ', 'बही देख रही हूँ', 'पोस्टर बना रही हूँ', 'संदेश लिख रही हूँ',
    'वीडियो ढूँढ रही हूँ', 'सोच रही हूँ', 'वापस ले रही हूँ',
  ),
  clear: { label: 'सब मिटाएँ', ask: 'ऑर्डर, दाम और हिसाब सब मिट जाएगा। मिटाएँ?', yes: 'हाँ, मिटाएँ', no: 'रहने दें' },
  whatCan: 'साथी क्या-क्या करती है',
  demo: 'डेमो मोड। उदाहरण वाले वाक्य समझती हूँ। खुली बातचीत के लिए Anthropic key जोड़िए।',
  err: {
    offline: 'इंटरनेट नहीं है। आपका लिखा सब यहीं है। नेट आने पर बोलिए।',
    offlineField: 'इंटरनेट नहीं है',
    turn: 'जवाब नहीं आ पाया। एक बार फिर भेजिए।',
    retry: 'फिर भेजें',
    micDenied: 'माइक की इजाज़त नहीं मिली। ब्राउज़र में माइक चालू कीजिए, या लिखकर भेजिए।',
    noSpeech: 'आवाज़ साफ़ नहीं आई। एक बार फिर बोलिए।',
    micFailed: 'अभी आवाज़ नहीं सुन पा रही। लिखकर भेजिए।',
  },
  abilities: able(
    'दाम निकालना', 'आम 400, तेल 180, मसाला 150, जार 470, 40 जार बने, 4 घंटे लगे',
    'ऑर्डर लिखना', 'शर्मा आंटी, 10 जार, शनिवार तक, 200 एडवांस',
    'पैसे लिखना', 'शर्मा आंटी ने 250 दे दिए',
    'महीने का हिसाब', 'इस महीने का हिसाब',
    'पोस्टर बनाना', 'पोस्टर बनाओ',
    'पैसे की याद दिलाना', 'गुप्ता जी को पैसे की याद दिलाओ',
  ),
};

const en: Strings = {
  name: 'English',
  wordmark: 'Saathi',
  placeholder: 'Speak or type',
  send: 'Send',
  mic: 'Speak',
  listening: 'Listening',
  sending: 'Sending',
  stop: 'Stop',
  undo: 'Take it back',
  undone: 'Taken back.',
  speaker: 'Read replies aloud',
  book: 'Account book',
  menu: 'Menu',
  close: 'Close',
  helloLine: 'Namaste. Tell me your name, your town and your work.',
  helloExample: 'I am Sunita from Karnal. I make mango pickle.',
  seeSunita: "See Sunita's shop",
  seeRita: "See Rita's parlour",
  greeting: 'Namaste {name} ji.',
  costPer: 'Cost of one {unit}',
  piece: 'piece',
  sellPrice: 'Selling price',
  savedPer: '{amt} saved on each {unit}',
  perHour: '{amt} earned per hour',
  price: 'Price',
  material: 'Material',
  travel: 'Travel',
  labour: 'Your work',
  hours: '{n} hr',
  difficulty: { simple: 'Simple work', medium: 'Detailed work', heavy: 'Heavy work' },
  assumedRate: 'Counted {amt} an hour for your work. Tell me if your rate is different.',
  dueBy: 'Due {day}',
  advance: 'Advance received',
  balance: 'Balance',
  received: 'Received',
  paidUp: 'Paid in full',
  owes: '{amt} due',
  cameIn: 'Came in this month',
  spent: 'Spent',
  stillOwed: 'Still owed to you',
  saved: 'Saved',
  today: 'Today',
  upcoming: 'Coming up',
  customers: 'Customers',
  priceList: 'Price list',
  monthAccount: "This month's account",
  nOrders: '{n} orders',
  status: { delivered: 'Delivered', cancelled: 'Cancelled' },
  empty: 'Nothing written yet.',
  emptyToday: 'No work due today.',
  sendWa: 'Send on WhatsApp',
  photo: 'Photo',
  posterWait: 'Making the poster',
  posterSaved: 'Poster saved to your phone. Attach it in WhatsApp and send.',
  links: { youtube: 'Watch on YouTube', images: 'See photos' },
  did: tools(
    'Shop saved', 'Price worked out', 'Price worked out', 'Price changed', 'Order written', 'Payment written',
    'Order changed', 'From the book', 'Poster made', 'Message written', 'Videos found', 'Asked', 'Taken back',
  ),
  doing: tools(
    'Saving your shop', 'Working out the price', 'Working out the price', 'Changing the price', 'Writing the order',
    'Writing the payment', 'Changing the order', 'Looking in the book', 'Making the poster', 'Writing the message',
    'Finding videos', 'Thinking', 'Taking it back',
  ),
  clear: { label: 'Clear everything', ask: 'Orders, prices and accounts will all be erased. Clear?', yes: 'Yes, clear', no: 'Keep it' },
  whatCan: 'What Saathi can do',
  demo: 'Demo mode. Understands the example phrases. Add an Anthropic key for open conversation.',
  err: {
    offline: 'No internet. Everything you saved is still here. Speak once you are back online.',
    offlineField: 'No internet',
    turn: 'The reply did not come through. Send it once more.',
    retry: 'Send again',
    micDenied: 'The microphone is blocked. Allow it in the browser, or type your message.',
    noSpeech: 'Could not hear that clearly. Say it once more.',
    micFailed: 'Cannot listen right now. Type your message.',
  },
  abilities: able(
    'Work out a price', 'Mango 400, oil 180, masala 150, jars 470, made 40 jars, took 4 hours',
    'Write an order', 'Sharma aunty, 10 jars, by Saturday, 200 advance',
    'Record a payment', 'Sharma aunty paid 250',
    'Show the month', "This month's account",
    'Make a poster', 'Make a poster',
    'Draft a reminder', 'Remind Gupta ji about the payment',
  ),
};

const mr: Strings = {
  name: 'मराठी',
  wordmark: 'साथी',
  placeholder: 'बोला किंवा लिहा',
  send: 'पाठवा',
  mic: 'बोला',
  listening: 'ऐकते आहे',
  sending: 'पाठवते आहे',
  stop: 'थांबा',
  undo: 'परत घ्या',
  undone: 'परत घेतलं.',
  speaker: 'उत्तर वाचून दाखवा',
  book: 'वही',
  menu: 'मेन्यू',
  close: 'बंद करा',
  helloLine: 'नमस्कार. तुमचं नाव, गाव आणि काम सांगा.',
  helloExample: 'मी सुनीता, करनालची. कैरीचं लोणचं बनवते.',
  seeSunita: 'सुनीताचं दुकान बघा',
  seeRita: 'रीताचं पार्लर बघा',
  greeting: 'नमस्कार {name} ताई.',
  costPer: 'एका {unit}चा खर्च',
  piece: 'नग',
  sellPrice: 'विक्रीचा भाव',
  savedPer: 'प्रत्येक {unit}मागे {amt} उरतात',
  perHour: 'तासाची कमाई {amt}',
  price: 'भाव',
  material: 'सामान',
  travel: 'जाणं-येणं',
  labour: 'मेहनत',
  hours: '{n} तास',
  difficulty: { simple: 'साधं काम', medium: 'बारीक काम', heavy: 'जड काम' },
  assumedRate: 'तासाची मेहनत {amt} धरली आहे. तुमचा दर वेगळा असेल तर सांगा.',
  dueBy: '{day} पर्यंत',
  advance: 'आगाऊ मिळाले',
  balance: 'बाकी',
  received: 'मिळाले',
  paidUp: 'पैसे मिळाले',
  owes: '{amt} बाकी',
  cameIn: 'या महिन्यात आले',
  spent: 'खर्च झाले',
  stillOwed: 'अजून येणं बाकी',
  saved: 'उरले',
  today: 'आज',
  upcoming: 'पुढे',
  customers: 'गिऱ्हाईक',
  priceList: 'भावाची यादी',
  monthAccount: 'या महिन्याचा हिशोब',
  nOrders: '{n} ऑर्डर',
  status: { delivered: 'देऊन झालं', cancelled: 'रद्द' },
  empty: 'अजून काही लिहिलेलं नाही.',
  emptyToday: 'आज काही काम नाही.',
  sendWa: 'व्हॉट्सअ‍ॅपवर पाठवा',
  photo: 'फोटो',
  posterWait: 'पोस्टर बनतंय',
  posterSaved: 'पोस्टर फोनमध्ये सेव्ह झालं. व्हॉट्सअ‍ॅपमध्ये जोडून पाठवा.',
  links: { youtube: 'YouTube वर बघा', images: 'फोटो बघा' },
  did: tools(
    'दुकान लिहिलं', 'भाव काढला', 'भाव काढला', 'भाव बदलला', 'ऑर्डर लिहिली', 'पैसे लिहिले', 'ऑर्डर बदलली',
    'वहीतून', 'पोस्टर बनवलं', 'मेसेज लिहिला', 'व्हिडिओ शोधले', 'विचारलं', 'परत घेतलं',
  ),
  doing: tools(
    'दुकान लिहिते आहे', 'भाव काढते आहे', 'भाव काढते आहे', 'भाव बदलते आहे', 'ऑर्डर लिहिते आहे', 'पैसे लिहिते आहे',
    'ऑर्डर बदलते आहे', 'वही बघते आहे', 'पोस्टर बनवते आहे', 'मेसेज लिहिते आहे', 'व्हिडिओ शोधते आहे',
    'विचार करते आहे', 'परत घेते आहे',
  ),
  clear: { label: 'सगळं पुसा', ask: 'ऑर्डर, भाव आणि हिशोब सगळं पुसलं जाईल. पुसायचं?', yes: 'हो, पुसा', no: 'राहू द्या' },
  whatCan: 'साथी काय काय करते',
  demo: 'डेमो मोड. उदाहरणातली वाक्यं समजतात. मोकळ्या गप्पांसाठी Anthropic key जोडा.',
  err: {
    offline: 'इंटरनेट नाही. तुम्ही लिहिलेलं सगळं इथेच आहे. नेट आल्यावर बोला.',
    offlineField: 'इंटरनेट नाही',
    turn: 'उत्तर आलं नाही. पुन्हा एकदा पाठवा.',
    retry: 'पुन्हा पाठवा',
    micDenied: 'माइकची परवानगी मिळाली नाही. ब्राउझरमध्ये माइक चालू करा, किंवा लिहून पाठवा.',
    noSpeech: 'आवाज नीट आला नाही. पुन्हा एकदा बोला.',
    micFailed: 'आत्ता ऐकू येत नाही. लिहून पाठवा.',
  },
  abilities: able(
    'भाव काढणं', 'कैरी 400, तेल 180, मसाला 150, बरण्या 470, 40 बरण्या झाल्या, 4 तास लागले',
    'ऑर्डर लिहिणं', 'शर्मा काकू, 10 बरण्या, शनिवारपर्यंत, 200 आगाऊ',
    'पैसे लिहिणं', 'शर्मा काकूंनी 250 दिले',
    'महिन्याचा हिशोब', 'या महिन्याचा हिशोब',
    'पोस्टर बनवणं', 'पोस्टर बनवा',
    'पैशाची आठवण करणं', 'गुप्ता जींना पैशाची आठवण करा',
  ),
};

const gu: Strings = {
  name: 'ગુજરાતી',
  wordmark: 'સાથી',
  placeholder: 'બોલો કે લખો',
  send: 'મોકલો',
  mic: 'બોલો',
  listening: 'સાંભળું છું',
  sending: 'મોકલું છું',
  stop: 'થોભો',
  undo: 'પાછું લો',
  undone: 'પાછું લઈ લીધું.',
  speaker: 'જવાબ વાંચી સંભળાવો',
  book: 'ચોપડો',
  menu: 'મેનૂ',
  close: 'બંધ કરો',
  helloLine: 'નમસ્તે. તમારું નામ, ગામ અને કામ કહો.',
  helloExample: 'હું સુનીતા, કરનાલથી. કેરીનું અથાણું બનાવું છું.',
  seeSunita: 'સુનીતાની દુકાન જુઓ',
  seeRita: 'રીતાનું પાર્લર જુઓ',
  greeting: 'નમસ્તે {name}બેન.',
  costPer: 'એક {unit}નો ખર્ચ',
  piece: 'નંગ',
  sellPrice: 'વેચવાનો ભાવ',
  savedPer: 'દરેક {unit} પર {amt} બચે',
  perHour: 'કલાકની કમાણી {amt}',
  price: 'ભાવ',
  material: 'સામાન',
  travel: 'આવવા-જવાનું',
  labour: 'મહેનત',
  hours: '{n} કલાક',
  difficulty: { simple: 'સાદું કામ', medium: 'ઝીણું કામ', heavy: 'ભારે કામ' },
  assumedRate: 'કલાકની મહેનત {amt} ગણી છે. તમારો ભાવ જુદો હોય તો કહો.',
  dueBy: '{day} સુધીમાં',
  advance: 'એડવાન્સ મળ્યા',
  balance: 'બાકી',
  received: 'મળ્યા',
  paidUp: 'પૈસા મળી ગયા',
  owes: '{amt} બાકી',
  cameIn: 'આ મહિને આવ્યા',
  spent: 'ખર્ચ થયો',
  stillOwed: 'હજી લેવાના બાકી',
  saved: 'બચત',
  today: 'આજે',
  upcoming: 'આગળ',
  customers: 'ગ્રાહકો',
  priceList: 'ભાવની યાદી',
  monthAccount: 'આ મહિનાનો હિસાબ',
  nOrders: '{n} ઓર્ડર',
  status: { delivered: 'આપી દીધું', cancelled: 'રદ' },
  empty: 'હજી કંઈ લખ્યું નથી.',
  emptyToday: 'આજે કોઈ કામ નથી.',
  sendWa: 'વોટ્સએપ પર મોકલો',
  photo: 'ફોટો',
  posterWait: 'પોસ્ટર બને છે',
  posterSaved: 'પોસ્ટર ફોનમાં સેવ થઈ ગયું. વોટ્સએપમાં જોડીને મોકલો.',
  links: { youtube: 'YouTube પર જુઓ', images: 'ફોટા જુઓ' },
  did: tools(
    'દુકાન લખી', 'ભાવ કાઢ્યો', 'ભાવ કાઢ્યો', 'ભાવ બદલ્યો', 'ઓર્ડર લખ્યો', 'પૈસા લખ્યા', 'ઓર્ડર બદલ્યો',
    'ચોપડામાંથી', 'પોસ્ટર બનાવ્યું', 'મેસેજ લખ્યો', 'વીડિયો શોધ્યા', 'પૂછ્યું', 'પાછું લીધું',
  ),
  doing: tools(
    'દુકાન લખું છું', 'ભાવ કાઢું છું', 'ભાવ કાઢું છું', 'ભાવ બદલું છું', 'ઓર્ડર લખું છું', 'પૈસા લખું છું',
    'ઓર્ડર બદલું છું', 'ચોપડો જોઉં છું', 'પોસ્ટર બનાવું છું', 'મેસેજ લખું છું', 'વીડિયો શોધું છું',
    'વિચારું છું', 'પાછું લઉં છું',
  ),
  clear: { label: 'બધું ભૂંસી નાખો', ask: 'ઓર્ડર, ભાવ અને હિસાબ બધું ભૂંસાઈ જશે. ભૂંસવું છે?', yes: 'હા, ભૂંસો', no: 'રહેવા દો' },
  whatCan: 'સાથી શું શું કરે છે',
  demo: 'ડેમો મોડ. ઉદાહરણનાં વાક્યો સમજે છે. ખુલ્લી વાતચીત માટે Anthropic key ઉમેરો.',
  err: {
    offline: 'ઇન્ટરનેટ નથી. તમારું લખેલું બધું અહીં જ છે. નેટ આવે ત્યારે બોલો.',
    offlineField: 'ઇન્ટરનેટ નથી',
    turn: 'જવાબ આવ્યો નહીં. ફરી એક વાર મોકલો.',
    retry: 'ફરી મોકલો',
    micDenied: 'માઇકની રજા મળી નથી. બ્રાઉઝરમાં માઇક ચાલુ કરો, અથવા લખીને મોકલો.',
    noSpeech: 'અવાજ બરાબર આવ્યો નહીં. ફરી એક વાર બોલો.',
    micFailed: 'અત્યારે સાંભળી શકાતું નથી. લખીને મોકલો.',
  },
  abilities: able(
    'ભાવ કાઢવો', 'કેરી 400, તેલ 180, મસાલો 150, બરણી 470, 40 બરણી બની, 4 કલાક લાગ્યા',
    'ઓર્ડર લખવો', 'શર્મા આંટી, 10 બરણી, શનિવાર સુધીમાં, 200 એડવાન્સ',
    'પૈસા લખવા', 'શર્મા આંટીએ 250 આપ્યા',
    'મહિનાનો હિસાબ', 'આ મહિનાનો હિસાબ',
    'પોસ્ટર બનાવવું', 'પોસ્ટર બનાવો',
    'પૈસાની યાદ અપાવવી', 'ગુપ્તાજીને પૈસાની યાદ અપાવો',
  ),
};

const pa: Strings = {
  name: 'ਪੰਜਾਬੀ',
  wordmark: 'ਸਾਥੀ',
  placeholder: 'ਬੋਲੋ ਜਾਂ ਲਿਖੋ',
  send: 'ਭੇਜੋ',
  mic: 'ਬੋਲੋ',
  listening: 'ਸੁਣ ਰਹੀ ਹਾਂ',
  sending: 'ਭੇਜ ਰਹੀ ਹਾਂ',
  stop: 'ਰੁਕੋ',
  undo: 'ਵਾਪਸ ਲਓ',
  undone: 'ਵਾਪਸ ਲੈ ਲਿਆ।',
  speaker: 'ਜਵਾਬ ਪੜ੍ਹ ਕੇ ਸੁਣਾਓ',
  book: 'ਵਹੀ',
  menu: 'ਮੀਨੂ',
  close: 'ਬੰਦ ਕਰੋ',
  helloLine: 'ਸਤ ਸ੍ਰੀ ਅਕਾਲ। ਆਪਣਾ ਨਾਂ, ਸ਼ਹਿਰ ਤੇ ਕੰਮ ਦੱਸੋ।',
  helloExample: 'ਮੈਂ ਸੁਨੀਤਾ, ਕਰਨਾਲ ਤੋਂ। ਅੰਬ ਦਾ ਅਚਾਰ ਬਣਾਉਂਦੀ ਹਾਂ।',
  seeSunita: 'ਸੁਨੀਤਾ ਦੀ ਦੁਕਾਨ ਵੇਖੋ',
  seeRita: 'ਰੀਤਾ ਦਾ ਪਾਰਲਰ ਵੇਖੋ',
  greeting: 'ਸਤ ਸ੍ਰੀ ਅਕਾਲ {name} ਜੀ।',
  costPer: 'ਇੱਕ {unit} ਦੀ ਲਾਗਤ',
  piece: 'ਪੀਸ',
  sellPrice: 'ਵੇਚਣ ਦਾ ਰੇਟ',
  savedPer: 'ਹਰ {unit} ਤੇ {amt} ਬਚਤ',
  perHour: 'ਘੰਟੇ ਦੀ ਕਮਾਈ {amt}',
  price: 'ਰੇਟ',
  material: 'ਸਮਾਨ',
  travel: 'ਆਉਣ-ਜਾਣ',
  labour: 'ਮਿਹਨਤ',
  hours: '{n} ਘੰਟੇ',
  difficulty: { simple: 'ਸਾਦਾ ਕੰਮ', medium: 'ਬਰੀਕ ਕੰਮ', heavy: 'ਭਾਰੀ ਕੰਮ' },
  assumedRate: 'ਘੰਟੇ ਦੀ ਮਿਹਨਤ {amt} ਮੰਨੀ ਹੈ। ਤੁਹਾਡਾ ਰੇਟ ਵੱਖਰਾ ਹੋਵੇ ਤਾਂ ਦੱਸੋ।',
  dueBy: '{day} ਤੱਕ',
  advance: 'ਐਡਵਾਂਸ ਮਿਲਿਆ',
  balance: 'ਬਾਕੀ',
  received: 'ਮਿਲੇ',
  paidUp: 'ਪੈਸੇ ਮਿਲ ਗਏ',
  owes: '{amt} ਬਾਕੀ',
  cameIn: 'ਇਸ ਮਹੀਨੇ ਆਏ',
  spent: 'ਖਰਚ ਹੋਏ',
  stillOwed: 'ਅਜੇ ਲੈਣੇ ਹਨ',
  saved: 'ਬਚਤ',
  today: 'ਅੱਜ',
  upcoming: 'ਅੱਗੇ',
  customers: 'ਗਾਹਕ',
  priceList: 'ਰੇਟ ਲਿਸਟ',
  monthAccount: 'ਇਸ ਮਹੀਨੇ ਦਾ ਹਿਸਾਬ',
  nOrders: '{n} ਆਰਡਰ',
  status: { delivered: 'ਦੇ ਦਿੱਤਾ', cancelled: 'ਰੱਦ' },
  empty: 'ਅਜੇ ਕੁਝ ਨਹੀਂ ਲਿਖਿਆ।',
  emptyToday: 'ਅੱਜ ਕੋਈ ਕੰਮ ਨਹੀਂ।',
  sendWa: 'ਵਟਸਐਪ ਤੇ ਭੇਜੋ',
  photo: 'ਫੋਟੋ',
  posterWait: 'ਪੋਸਟਰ ਬਣ ਰਿਹਾ ਹੈ',
  posterSaved: 'ਪੋਸਟਰ ਫ਼ੋਨ ਵਿੱਚ ਸੇਵ ਹੋ ਗਿਆ। ਵਟਸਐਪ ਵਿੱਚ ਜੋੜ ਕੇ ਭੇਜੋ।',
  links: { youtube: 'YouTube ਤੇ ਵੇਖੋ', images: 'ਫੋਟੋਆਂ ਵੇਖੋ' },
  did: tools(
    'ਦੁਕਾਨ ਲਿਖ ਲਈ', 'ਰੇਟ ਕੱਢਿਆ', 'ਰੇਟ ਕੱਢਿਆ', 'ਰੇਟ ਬਦਲਿਆ', 'ਆਰਡਰ ਲਿਖਿਆ', 'ਪੈਸੇ ਲਿਖੇ', 'ਆਰਡਰ ਬਦਲਿਆ',
    'ਵਹੀ ਵਿੱਚੋਂ', 'ਪੋਸਟਰ ਬਣਾਇਆ', 'ਮੈਸੇਜ ਲਿਖਿਆ', 'ਵੀਡੀਓ ਲੱਭੇ', 'ਪੁੱਛਿਆ', 'ਵਾਪਸ ਲਿਆ',
  ),
  doing: tools(
    'ਦੁਕਾਨ ਲਿਖ ਰਹੀ ਹਾਂ', 'ਰੇਟ ਕੱਢ ਰਹੀ ਹਾਂ', 'ਰੇਟ ਕੱਢ ਰਹੀ ਹਾਂ', 'ਰੇਟ ਬਦਲ ਰਹੀ ਹਾਂ', 'ਆਰਡਰ ਲਿਖ ਰਹੀ ਹਾਂ',
    'ਪੈਸੇ ਲਿਖ ਰਹੀ ਹਾਂ', 'ਆਰਡਰ ਬਦਲ ਰਹੀ ਹਾਂ', 'ਵਹੀ ਵੇਖ ਰਹੀ ਹਾਂ', 'ਪੋਸਟਰ ਬਣਾ ਰਹੀ ਹਾਂ', 'ਮੈਸੇਜ ਲਿਖ ਰਹੀ ਹਾਂ',
    'ਵੀਡੀਓ ਲੱਭ ਰਹੀ ਹਾਂ', 'ਸੋਚ ਰਹੀ ਹਾਂ', 'ਵਾਪਸ ਲੈ ਰਹੀ ਹਾਂ',
  ),
  clear: { label: 'ਸਭ ਮਿਟਾਓ', ask: 'ਆਰਡਰ, ਰੇਟ ਤੇ ਹਿਸਾਬ ਸਭ ਮਿਟ ਜਾਵੇਗਾ। ਮਿਟਾਉਣਾ ਹੈ?', yes: 'ਹਾਂ, ਮਿਟਾਓ', no: 'ਰਹਿਣ ਦਿਓ' },
  whatCan: 'ਸਾਥੀ ਕੀ-ਕੀ ਕਰਦੀ ਹੈ',
  demo: 'ਡੈਮੋ ਮੋਡ। ਮਿਸਾਲ ਵਾਲੇ ਵਾਕ ਸਮਝਦੀ ਹਾਂ। ਖੁੱਲ੍ਹੀ ਗੱਲਬਾਤ ਲਈ Anthropic key ਜੋੜੋ।',
  err: {
    offline: 'ਇੰਟਰਨੈੱਟ ਨਹੀਂ ਹੈ। ਤੁਹਾਡਾ ਲਿਖਿਆ ਸਭ ਇੱਥੇ ਹੀ ਹੈ। ਨੈੱਟ ਆਉਣ ਤੇ ਬੋਲੋ।',
    offlineField: 'ਇੰਟਰਨੈੱਟ ਨਹੀਂ ਹੈ',
    turn: 'ਜਵਾਬ ਨਹੀਂ ਆਇਆ। ਇੱਕ ਵਾਰ ਫੇਰ ਭੇਜੋ।',
    retry: 'ਫੇਰ ਭੇਜੋ',
    micDenied: 'ਮਾਈਕ ਦੀ ਇਜਾਜ਼ਤ ਨਹੀਂ ਮਿਲੀ। ਬ੍ਰਾਊਜ਼ਰ ਵਿੱਚ ਮਾਈਕ ਚਾਲੂ ਕਰੋ, ਜਾਂ ਲਿਖ ਕੇ ਭੇਜੋ।',
    noSpeech: 'ਆਵਾਜ਼ ਸਾਫ਼ ਨਹੀਂ ਆਈ। ਇੱਕ ਵਾਰ ਫੇਰ ਬੋਲੋ।',
    micFailed: 'ਹੁਣੇ ਸੁਣ ਨਹੀਂ ਪਾ ਰਹੀ। ਲਿਖ ਕੇ ਭੇਜੋ।',
  },
  abilities: able(
    'ਰੇਟ ਕੱਢਣਾ', 'ਅੰਬ 400, ਤੇਲ 180, ਮਸਾਲਾ 150, ਜਾਰ 470, 40 ਜਾਰ ਬਣੇ, 4 ਘੰਟੇ ਲੱਗੇ',
    'ਆਰਡਰ ਲਿਖਣਾ', 'ਸ਼ਰਮਾ ਆਂਟੀ, 10 ਜਾਰ, ਸ਼ਨੀਵਾਰ ਤੱਕ, 200 ਐਡਵਾਂਸ',
    'ਪੈਸੇ ਲਿਖਣਾ', 'ਸ਼ਰਮਾ ਆਂਟੀ ਨੇ 250 ਦੇ ਦਿੱਤੇ',
    'ਮਹੀਨੇ ਦਾ ਹਿਸਾਬ', 'ਇਸ ਮਹੀਨੇ ਦਾ ਹਿਸਾਬ',
    'ਪੋਸਟਰ ਬਣਾਉਣਾ', 'ਪੋਸਟਰ ਬਣਾਓ',
    'ਪੈਸੇ ਯਾਦ ਕਰਾਉਣਾ', 'ਗੁਪਤਾ ਜੀ ਨੂੰ ਪੈਸੇ ਯਾਦ ਕਰਾਓ',
  ),
};

const ta: Strings = {
  name: 'தமிழ்',
  wordmark: 'சாத்தி',
  placeholder: 'பேசுங்க அல்லது எழுதுங்க',
  send: 'அனுப்பு',
  mic: 'பேசுங்க',
  listening: 'கேட்கிறேன்',
  sending: 'அனுப்புகிறேன்',
  stop: 'நிறுத்து',
  undo: 'திரும்ப எடு',
  undone: 'திரும்ப எடுத்தாச்சு.',
  speaker: 'பதிலைப் படித்துக் காட்டு',
  book: 'கணக்கு நோட்டு',
  menu: 'மெனு',
  close: 'மூடு',
  helloLine: 'வணக்கம். உங்க பேர், ஊர், வேலை சொல்லுங்க.',
  helloExample: 'நான் சுனிதா, கர்னால். மாங்காய் ஊறுகாய் போடுறேன்.',
  seeSunita: 'சுனிதா கடையைப் பாருங்க',
  seeRita: 'ரீதா பார்லரைப் பாருங்க',
  greeting: 'வணக்கம் {name} அக்கா.',
  costPer: 'ஒரு {unit} செலவு',
  piece: 'பீஸ்',
  sellPrice: 'விற்கும் விலை',
  savedPer: 'ஒரு {unit}-க்கு {amt} மிச்சம்',
  perHour: 'மணிக்கு {amt} வருமானம்',
  price: 'விலை',
  material: 'பொருள்',
  travel: 'போக்குவரத்து',
  labour: 'உழைப்பு',
  hours: '{n} மணி நேரம்',
  difficulty: { simple: 'சாதா வேலை', medium: 'நுணுக்கமான வேலை', heavy: 'கனமான வேலை' },
  assumedRate: 'மணிக்கு {amt} உழைப்பு என்று வைத்திருக்கிறேன். உங்க ரேட் வேறு என்றால் சொல்லுங்க.',
  dueBy: '{day} வரை',
  advance: 'முன்பணம் வந்தது',
  balance: 'பாக்கி',
  received: 'வந்தது',
  paidUp: 'பணம் வந்துவிட்டது',
  owes: '{amt} பாக்கி',
  cameIn: 'இந்த மாதம் வந்தது',
  spent: 'செலவு',
  stillOwed: 'இன்னும் வர வேண்டியது',
  saved: 'மிச்சம்',
  today: 'இன்று',
  upcoming: 'அடுத்து',
  customers: 'வாடிக்கையாளர்கள்',
  priceList: 'விலைப் பட்டியல்',
  monthAccount: 'இந்த மாதக் கணக்கு',
  nOrders: '{n} ஆர்டர்',
  status: { delivered: 'கொடுத்தாச்சு', cancelled: 'ரத்து' },
  empty: 'இன்னும் எதுவும் எழுதவில்லை.',
  emptyToday: 'இன்று வேலை எதுவும் இல்லை.',
  sendWa: 'வாட்ஸ்அப்பில் அனுப்பு',
  photo: 'போட்டோ',
  posterWait: 'போஸ்டர் தயாராகிறது',
  posterSaved: 'போஸ்டர் போனில் சேமிக்கப்பட்டது. வாட்ஸ்அப்பில் இணைத்து அனுப்புங்க.',
  links: { youtube: 'YouTube-ல் பாருங்க', images: 'படங்கள் பாருங்க' },
  did: tools(
    'கடை விவரம் எழுதியாச்சு', 'விலை போட்டாச்சு', 'விலை போட்டாச்சு', 'விலை மாற்றியாச்சு', 'ஆர்டர் எழுதியாச்சு',
    'பணம் எழுதியாச்சு', 'ஆர்டர் மாற்றியாச்சு', 'நோட்டிலிருந்து', 'போஸ்டர் தயார்', 'மெசேஜ் எழுதியாச்சு',
    'வீடியோ கிடைத்தது', 'கேட்டேன்', 'திரும்ப எடுத்தாச்சு',
  ),
  doing: tools(
    'கடை விவரம் எழுதுகிறேன்', 'விலை போடுகிறேன்', 'விலை போடுகிறேன்', 'விலை மாற்றுகிறேன்', 'ஆர்டர் எழுதுகிறேன்',
    'பணம் எழுதுகிறேன்', 'ஆர்டர் மாற்றுகிறேன்', 'நோட்டைப் பார்க்கிறேன்', 'போஸ்டர் செய்கிறேன்', 'மெசேஜ் எழுதுகிறேன்',
    'வீடியோ தேடுகிறேன்', 'யோசிக்கிறேன்', 'திரும்ப எடுக்கிறேன்',
  ),
  clear: { label: 'எல்லாம் அழி', ask: 'ஆர்டர், விலை, கணக்கு எல்லாம் அழிந்துவிடும். அழிக்கவா?', yes: 'ஆமாம், அழி', no: 'வேண்டாம்' },
  whatCan: 'சாத்தி என்னென்ன செய்யும்',
  demo: 'டெமோ மோட். உதாரண வாக்கியங்கள் மட்டும் புரியும். சுதந்திரமாகப் பேச Anthropic key சேருங்க.',
  err: {
    offline: 'இன்டர்நெட் இல்லை. நீங்க எழுதியது எல்லாம் இங்கேயே இருக்கு. நெட் வந்ததும் பேசுங்க.',
    offlineField: 'இன்டர்நெட் இல்லை',
    turn: 'பதில் வரவில்லை. இன்னொரு முறை அனுப்புங்க.',
    retry: 'மறுபடி அனுப்பு',
    micDenied: 'மைக் அனுமதி கிடைக்கவில்லை. பிரவுசரில் மைக்கை ஆன் செய்யுங்க, இல்லை எழுதி அனுப்புங்க.',
    noSpeech: 'குரல் சரியாகக் கேட்கவில்லை. இன்னொரு முறை சொல்லுங்க.',
    micFailed: 'இப்போது கேட்க முடியவில்லை. எழுதி அனுப்புங்க.',
  },
  abilities: able(
    'விலை போடுவது', 'மாங்காய் 400, எண்ணெய் 180, மசாலா 150, ஜார் 470, 40 ஜார் ஆச்சு, 4 மணி நேரம் ஆச்சு',
    'ஆர்டர் எழுதுவது', 'சர்மா ஆன்ட்டி, 10 ஜார், சனிக்கிழமைக்குள், 200 முன்பணம்',
    'பணம் எழுதுவது', 'சர்மா ஆன்ட்டி 250 கொடுத்தாங்க',
    'மாதக் கணக்கு', 'இந்த மாத கணக்கு',
    'போஸ்டர் செய்வது', 'போஸ்டர் செய்',
    'பணம் நினைவூட்டுவது', 'குப்தா ஜிக்கு பணம் நினைவூட்டு',
  ),
};

const te: Strings = {
  name: 'తెలుగు',
  wordmark: 'సాథీ',
  placeholder: 'చెప్పండి లేదా రాయండి',
  send: 'పంపండి',
  mic: 'మాట్లాడండి',
  listening: 'వింటున్నాను',
  sending: 'పంపుతున్నాను',
  stop: 'ఆపండి',
  undo: 'వెనక్కి తీసుకో',
  undone: 'వెనక్కి తీసుకున్నాను.',
  speaker: 'జవాబు చదివి వినిపించు',
  book: 'ఖాతా పుస్తకం',
  menu: 'మెనూ',
  close: 'మూసేయండి',
  helloLine: 'నమస్తే. మీ పేరు, ఊరు, పని చెప్పండి.',
  helloExample: 'నేను సునీత, కర్నాల్ నుంచి. మామిడి పచ్చడి పెడతాను.',
  seeSunita: 'సునీత దుకాణం చూడండి',
  seeRita: 'రీత పార్లర్ చూడండి',
  greeting: 'నమస్తే {name} గారూ.',
  costPer: 'ఒక {unit} ఖర్చు',
  piece: 'పీస్',
  sellPrice: 'అమ్మే ధర',
  savedPer: 'ఒక్కో {unit} మీద {amt} మిగులు',
  perHour: 'గంటకు {amt} సంపాదన',
  price: 'ధర',
  material: 'సామాను',
  travel: 'రాకపోకలు',
  labour: 'శ్రమ',
  hours: '{n} గంటలు',
  difficulty: { simple: 'సాదా పని', medium: 'నాజూకు పని', heavy: 'బరువైన పని' },
  assumedRate: 'గంటకు {amt} శ్రమ అని వేసుకున్నాను. మీ రేటు వేరే అయితే చెప్పండి.',
  dueBy: '{day} లోపు',
  advance: 'అడ్వాన్స్ వచ్చింది',
  balance: 'బాకీ',
  received: 'వచ్చింది',
  paidUp: 'డబ్బు అందింది',
  owes: '{amt} బాకీ',
  cameIn: 'ఈ నెల వచ్చింది',
  spent: 'ఖర్చు',
  stillOwed: 'ఇంకా రావాల్సింది',
  saved: 'మిగులు',
  today: 'ఈ రోజు',
  upcoming: 'తర్వాత',
  customers: 'కస్టమర్లు',
  priceList: 'ధరల పట్టిక',
  monthAccount: 'ఈ నెల లెక్క',
  nOrders: '{n} ఆర్డర్లు',
  status: { delivered: 'ఇచ్చేశాను', cancelled: 'రద్దు' },
  empty: 'ఇంకా ఏమీ రాయలేదు.',
  emptyToday: 'ఈ రోజు పని ఏమీ లేదు.',
  sendWa: 'వాట్సాప్‌లో పంపండి',
  photo: 'ఫోటో',
  posterWait: 'పోస్టర్ తయారవుతోంది',
  posterSaved: 'పోస్టర్ ఫోన్‌లో సేవ్ అయింది. వాట్సాప్‌లో జత చేసి పంపండి.',
  links: { youtube: 'YouTube లో చూడండి', images: 'ఫోటోలు చూడండి' },
  did: tools(
    'దుకాణం రాశాను', 'ధర కట్టాను', 'ధర కట్టాను', 'ధర మార్చాను', 'ఆర్డర్ రాశాను', 'డబ్బు రాశాను', 'ఆర్డర్ మార్చాను',
    'పుస్తకం నుంచి', 'పోస్టర్ చేశాను', 'మెసేజ్ రాశాను', 'వీడియోలు దొరికాయి', 'అడిగాను', 'వెనక్కి తీసుకున్నాను',
  ),
  doing: tools(
    'దుకాణం రాస్తున్నాను', 'ధర కడుతున్నాను', 'ధర కడుతున్నాను', 'ధర మారుస్తున్నాను', 'ఆర్డర్ రాస్తున్నాను',
    'డబ్బు రాస్తున్నాను', 'ఆర్డర్ మారుస్తున్నాను', 'పుస్తకం చూస్తున్నాను', 'పోస్టర్ చేస్తున్నాను', 'మెసేజ్ రాస్తున్నాను',
    'వీడియోలు వెతుకుతున్నాను', 'ఆలోచిస్తున్నాను', 'వెనక్కి తీసుకుంటున్నాను',
  ),
  clear: { label: 'అన్నీ తుడిచేయండి', ask: 'ఆర్డర్లు, ధరలు, లెక్కలు అన్నీ పోతాయి. తుడిచేయాలా?', yes: 'అవును, తుడిచేయండి', no: 'వద్దు' },
  whatCan: 'సాథీ ఏమేం చేస్తుంది',
  demo: 'డెమో మోడ్. ఉదాహరణ వాక్యాలు మాత్రమే అర్థమవుతాయి. స్వేచ్ఛగా మాట్లాడాలంటే Anthropic key జోడించండి.',
  err: {
    offline: 'ఇంటర్నెట్ లేదు. మీరు రాసినదంతా ఇక్కడే ఉంది. నెట్ వచ్చాక చెప్పండి.',
    offlineField: 'ఇంటర్నెట్ లేదు',
    turn: 'జవాబు రాలేదు. ఇంకోసారి పంపండి.',
    retry: 'మళ్ళీ పంపండి',
    micDenied: 'మైక్ అనుమతి రాలేదు. బ్రౌజర్‌లో మైక్ ఆన్ చేయండి, లేదా రాసి పంపండి.',
    noSpeech: 'మాట సరిగా వినపడలేదు. ఇంకోసారి చెప్పండి.',
    micFailed: 'ఇప్పుడు వినలేకపోతున్నాను. రాసి పంపండి.',
  },
  abilities: able(
    'ధర కట్టడం', 'మామిడి 400, నూనె 180, మసాలా 150, జాడీలు 470, 40 జాడీలు అయ్యాయి, 4 గంటలు పట్టింది',
    'ఆర్డర్ రాయడం', 'శర్మ ఆంటీ, 10 జాడీలు, శనివారం లోపు, 200 అడ్వాన్స్',
    'డబ్బు రాయడం', 'శర్మ ఆంటీ 250 ఇచ్చారు',
    'నెల లెక్క', 'ఈ నెల లెక్క',
    'పోస్టర్ చేయడం', 'పోస్టర్ చేయి',
    'డబ్బు గుర్తు చేయడం', 'గుప్తా గారికి డబ్బు గుర్తు చెయ్యి',
  ),
};

export const STRINGS: Record<Lang, Strings> = { hi, en, mr, gu, pa, ta, te };

/** ₹40, ₹1,20,000. Indian digit grouping, at most two decimals. */
export function money(n: number): string {
  const v = Number.isFinite(n) ? n : 0;
  return `${v < 0 ? '-' : ''}₹${new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(Math.abs(v))}`;
}

/** fill('हर {unit} पर {amt} बचत', { unit: 'जार', amt: '₹10' }) */
export function fill(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => String(vars[key] ?? ''));
}
