const en = {
    app: 'MedAssist', tagline: 'See a doctor without the waiting room', patient: 'Patient', doctor: 'Doctor', email: 'Email', password: 'Password',
    sign_in: 'Sign in', create: 'Create account', have_account: 'I already have an account', full_name: 'Full name', password_hint: 'At least 10 characters',
    demo_title: 'Try the demo', demo_note: 'Fictional people. Demo accounts are shared, so do not enter real health information.', sign_out: 'Sign out',
    not_service: 'A demonstration, not a medical service. In an emergency call 1122.', other_lang: 'اردو',
    home: 'Home', chat: 'Chat', visits: 'Visits', records: 'Records', hello: 'Assalam-o-Alaikum, {name}',
    ask_title: 'How are you feeling?', ask_text: 'Describe your symptoms and find the right doctor.', start_chat: 'Start chat', book: 'Book a doctor', book_text: 'Choose a doctor and time',
    prescriptions: 'Prescriptions', rx_text: 'Medicines and refills', record_text: 'Visit notes and health details', next_visit: 'Next visit', no_next: 'No visits booked.',
    who_viewed: 'Who opened my record', privacy_text: 'See each time your record was opened', today: 'Today', tomorrow: 'Tomorrow', in_min: 'in {n} min', stay_open: 'Keep this page open. Your doctor will call you here.',
    chat_intro: 'Hello. I am an automated assistant, not a doctor. I will ask a few questions so the right doctor can help you. What is troubling you today?',
    chat_ai: 'Replies are written by AI (Google Gemini) and read by a computer voice. Phone numbers, emails and ID numbers are removed first.', ai_face: 'AI, not a real doctor', chat_off: 'The AI assistant is not available right now. You can still book a doctor.',
    chat_place: 'Describe your symptoms', send: 'Send', speak: 'Speak', listening: 'Listening', voice_on: 'Voice on', voice_off: 'Voice off', new_chat: 'New chat', thinking: 'Thinking…',
    no_speech: 'Voice typing does not work in this browser. Please type instead.', speech_note: 'Your browser may send audio to its own speech service.', book_with: 'Book a {s}', call_1122: 'Call 1122',
    choose_doctor: 'Choose a doctor', suggested: 'Suggested', years: '{n} years of experience', date: 'Date', time: 'Time', reason: 'Reason for visit (optional)', no_slots: 'No free times on this day. Try another date.',
    confirm_book: 'Confirm booking', booked: 'Booked: {when}', choose_time: 'Choose a time', shares_chat: 'Your chat will be shared with this doctor.',
    upcoming: 'Upcoming', past: 'Past', cancel: 'Cancel visit', cancel_q: 'Cancel this visit?', keep: 'Keep it', cancelled: 'Visit cancelled', move: 'Change time', moved: 'Moved to {when}', none: 'Nothing here yet.',
    completed: 'Completed', cancelled_s: 'Cancelled', refill: 'Ask for a refill', refill_sent: 'Refill requested', stopped: 'Stopped', active: 'Active', by: 'By {name}, {date}',
    details: 'Health details', details_help: 'Doctors you book with can see this. Separate items with commas.', phone: 'Phone', dob: 'Date of birth', gender: 'Gender', male: 'Male', female: 'Female', other: 'Other', not_said: 'Not stated',
    allergies: 'Allergies', conditions: 'Known conditions', medications: 'Current medicines', save: 'Save', saved: 'Saved', account: 'Account and data', export: 'Download my data', change_pw: 'Change password', current_pw: 'Current password', new_pw: 'New password',
    log_viewed_record: 'opened your record', log_made_summary: 'made a summary of your chat', log_prescribed: 'wrote a prescription', log_prescribed_despite_allergy: 'prescribed after an allergy warning', log_completed_visit: 'completed your visit',
    log_approved_refill: 'approved a refill', log_declined_refill: 'declined a refill', log_started_call: 'called you', close: 'Close', loading: 'Loading…', reminder: 'Your visit with {name} starts in {n} minutes.',
    today_visits: 'Today', later: 'Later', earlier: 'Not completed', done_visits: 'Completed', refills: 'Refill requests', approve: 'Approve', decline: 'Decline', pick: 'Choose a visit to begin', urgent: 'Urgent signs', no_visits: 'No visits.',
    age: '{n} years', summary: 'Intake summary', summary_ai: 'Written by AI. Check it against the chat.', summary_rules: 'The patient’s own words. No AI was used.', no_chat: 'The patient did not use the chat before booking.', make_summary: 'Summarise chat', symptoms: 'Symptoms', duration: 'How long', severity: 'How bad', consider: 'Points to check',
    full_chat: 'Full chat', assistant: 'Assistant', transcript: 'Call transcript', history: 'Earlier visits with you', prescribe: 'Prescribe', medicine: 'Medicine', dosage: 'Dose and how often', instructions: 'Instructions (optional)', add_rx: 'Add prescription', rx_added: 'Prescription added',
    allergy_warn: 'This patient lists an allergy to “{a}”. Prescribe anyway?', prescribe_anyway: 'Prescribe anyway', cancel_rx: 'Go back', not_yet: 'Not yet', visit_notes: 'Visit notes', assessment: 'Assessment', notes: 'Notes for the patient', finish: 'Complete visit', finish_q: 'Complete this visit? The patient will see your notes, and they cannot be changed.', finished: 'Visit completed',
    audio_call: 'Audio call', video_call: 'Video call', calling: 'Calling the patient…', incoming: '{name} is calling', accept: 'Accept', end_call: 'End call', mute: 'Mute', unmute: 'Unmute', connecting: 'Connecting…', connected: 'Connected', call_ended: 'Call ended', declined: 'The patient declined the call.', lost: 'Connection lost',
    mic_needed: 'Allow the microphone (and camera for video) to join the call.', transcript_on: 'Start transcript', transcript_off: 'Stop transcript', transcript_note: 'Each person turns on their own transcript. It is saved with the visit.', hints: 'Suggested questions', get_hints: 'Suggest questions', no_hints: 'Suggestions need a transcript and an AI key.',
    'General Physician': 'General Physician', Cardiologist: 'Cardiologist', Dermatologist: 'Dermatologist', Pediatrician: 'Pediatrician', Neurologist: 'Neurologist',
};
const ur = {
    app: 'میڈ اسسٹ', tagline: 'انتظار گاہ کے بغیر ڈاکٹر سے ملیں', patient: 'مریض', doctor: 'ڈاکٹر', email: 'ای میل', password: 'پاس ورڈ',
    sign_in: 'سائن ان کریں', create: 'اکاؤنٹ بنائیں', have_account: 'میرا اکاؤنٹ پہلے سے ہے', full_name: 'پورا نام', password_hint: 'کم از کم 10 حروف',
    demo_title: 'ڈیمو آزمائیں', demo_note: 'یہ فرضی لوگ ہیں۔ ڈیمو اکاؤنٹ مشترکہ ہیں، اس لیے اپنی اصل طبی معلومات درج نہ کریں۔', sign_out: 'سائن آؤٹ',
    not_service: 'یہ صرف ایک نمونہ ہے، طبی سروس نہیں۔ ہنگامی صورت میں 1122 پر کال کریں۔', other_lang: 'English',
    home: 'ہوم', chat: 'گفتگو', visits: 'ملاقاتیں', records: 'ریکارڈ', hello: 'السلام علیکم، {name}',
    ask_title: 'آپ کی طبیعت کیسی ہے؟', ask_text: 'اپنی علامات بتائیں اور مناسب ڈاکٹر تلاش کریں۔', start_chat: 'گفتگو شروع کریں', book: 'ڈاکٹر بک کریں', book_text: 'ڈاکٹر اور وقت منتخب کریں',
    prescriptions: 'نسخے', rx_text: 'دوائیں اور دوبارہ نسخہ', record_text: 'ملاقات کے نوٹس اور صحت کی تفصیل', next_visit: 'اگلی ملاقات', no_next: 'کوئی ملاقات بک نہیں۔',
    who_viewed: 'میرا ریکارڈ کس نے کھولا', privacy_text: 'دیکھیں آپ کا ریکارڈ کب کب کھولا گیا', today: 'آج', tomorrow: 'کل', in_min: '{n} منٹ میں', stay_open: 'یہ صفحہ کھلا رکھیں۔ ڈاکٹر آپ کو یہیں کال کریں گے۔',
    chat_intro: 'السلام علیکم۔ میں ایک خودکار معاون ہوں، ڈاکٹر نہیں۔ میں چند سوال پوچھوں گا تاکہ مناسب ڈاکٹر آپ کی مدد کر سکے۔ آج آپ کو کیا تکلیف ہے؟',
    ai_face: 'اے آئی، اصل ڈاکٹر نہیں', chat_ai: 'جوابات اے آئی (گوگل جیمنی) لکھتا ہے اور کمپیوٹر کی آواز پڑھتی ہے۔ فون نمبر، ای میل اور شناختی نمبر پہلے ہٹا دیے جاتے ہیں۔', chat_off: 'اے آئی معاون اس وقت دستیاب نہیں۔ آپ پھر بھی ڈاکٹر بک کر سکتے ہیں۔',
    chat_place: 'اپنی علامات بیان کریں', send: 'بھیجیں', speak: 'بولیں', listening: 'سن رہا ہے', voice_on: 'آواز آن', voice_off: 'آواز بند', new_chat: 'نئی گفتگو', thinking: 'سوچ رہا ہے…',
    no_speech: 'اس براؤزر میں آواز سے لکھنا ممکن نہیں۔ براہ کرم ٹائپ کریں۔', speech_note: 'آپ کا براؤزر آواز اپنی اسپیچ سروس کو بھیج سکتا ہے۔', book_with: '{s} بک کریں', call_1122: '1122 پر کال کریں',
    choose_doctor: 'ڈاکٹر منتخب کریں', suggested: 'تجویز کردہ', years: '{n} سال کا تجربہ', date: 'تاریخ', time: 'وقت', reason: 'ملاقات کی وجہ (اختیاری)', no_slots: 'اس دن کوئی وقت خالی نہیں۔ دوسری تاریخ آزمائیں۔',
    confirm_book: 'بکنگ کی تصدیق کریں', booked: 'بک ہو گئی: {when}', choose_time: 'وقت منتخب کریں', shares_chat: 'آپ کی گفتگو اس ڈاکٹر کو دکھائی جائے گی۔',
    upcoming: 'آنے والی', past: 'گزشتہ', cancel: 'ملاقات منسوخ کریں', cancel_q: 'کیا یہ ملاقات منسوخ کر دیں؟', keep: 'رہنے دیں', cancelled: 'ملاقات منسوخ ہو گئی', move: 'وقت بدلیں', moved: 'نیا وقت: {when}', none: 'ابھی یہاں کچھ نہیں۔',
    completed: 'مکمل', cancelled_s: 'منسوخ', refill: 'دوبارہ نسخہ مانگیں', refill_sent: 'درخواست بھیج دی گئی', stopped: 'بند', active: 'جاری', by: '{name}، {date}',
    details: 'صحت کی تفصیل', details_help: 'جن ڈاکٹروں سے آپ وقت لیتے ہیں وہ یہ دیکھ سکتے ہیں۔ چیزوں کو کوما سے الگ کریں۔', phone: 'فون', dob: 'تاریخ پیدائش', gender: 'جنس', male: 'مرد', female: 'عورت', other: 'دیگر', not_said: 'درج نہیں',
    allergies: 'الرجی', conditions: 'پہلے سے موجود بیماریاں', medications: 'موجودہ دوائیں', save: 'محفوظ کریں', saved: 'محفوظ ہو گیا', account: 'اکاؤنٹ اور معلومات', export: 'میری معلومات ڈاؤن لوڈ کریں', change_pw: 'پاس ورڈ بدلیں', current_pw: 'موجودہ پاس ورڈ', new_pw: 'نیا پاس ورڈ',
    log_viewed_record: 'نے آپ کا ریکارڈ کھولا', log_made_summary: 'نے آپ کی گفتگو کا خلاصہ بنایا', log_prescribed: 'نے نسخہ لکھا', log_prescribed_despite_allergy: 'نے الرجی کی تنبیہ کے بعد نسخہ لکھا', log_completed_visit: 'نے ملاقات مکمل کی',
    log_approved_refill: 'نے دوبارہ نسخہ منظور کیا', log_declined_refill: 'نے دوبارہ نسخہ مسترد کیا', log_started_call: 'نے آپ کو کال کی', close: 'بند کریں', loading: 'لوڈ ہو رہا ہے…', reminder: '{name} کے ساتھ آپ کی ملاقات {n} منٹ میں شروع ہوگی۔',
    today_visits: 'آج', later: 'بعد میں', earlier: 'نامکمل', done_visits: 'مکمل شدہ', refills: 'دوبارہ نسخے کی درخواستیں', approve: 'منظور', decline: 'مسترد', pick: 'شروع کرنے کے لیے ملاقات منتخب کریں', urgent: 'ہنگامی علامات', no_visits: 'کوئی ملاقات نہیں۔',
    age: '{n} سال', summary: 'ابتدائی خلاصہ', summary_ai: 'اے آئی نے لکھا ہے۔ گفتگو سے ملا کر دیکھیں۔', summary_rules: 'مریض کے اپنے الفاظ۔ اے آئی استعمال نہیں ہوا۔', no_chat: 'مریض نے بکنگ سے پہلے گفتگو استعمال نہیں کی۔', make_summary: 'گفتگو کا خلاصہ بنائیں', symptoms: 'علامات', duration: 'کب سے', severity: 'شدت', consider: 'قابلِ غور نکات',
    full_chat: 'پوری گفتگو', assistant: 'معاون', transcript: 'کال کی تحریر', history: 'آپ کے ساتھ گزشتہ ملاقاتیں', prescribe: 'نسخہ لکھیں', medicine: 'دوا', dosage: 'خوراک اور کتنی بار', instructions: 'ہدایات (اختیاری)', add_rx: 'نسخہ شامل کریں', rx_added: 'نسخہ شامل ہو گیا',
    allergy_warn: 'اس مریض نے ”{a}“ سے الرجی درج کی ہے۔ پھر بھی نسخہ لکھیں؟', prescribe_anyway: 'پھر بھی لکھیں', cancel_rx: 'واپس جائیں', not_yet: 'ابھی نہیں', visit_notes: 'ملاقات کے نوٹس', assessment: 'تشخیص', notes: 'مریض کے لیے نوٹس', finish: 'ملاقات مکمل کریں', finish_q: 'ملاقات مکمل کریں؟ مریض آپ کے نوٹس دیکھ سکے گا اور یہ بدلے نہیں جا سکیں گے۔', finished: 'ملاقات مکمل ہو گئی',
    audio_call: 'آڈیو کال', video_call: 'ویڈیو کال', calling: 'مریض کو کال کی جا رہی ہے…', incoming: '{name} کی کال آ رہی ہے', accept: 'قبول کریں', end_call: 'کال ختم کریں', mute: 'آواز بند', unmute: 'آواز کھولیں', connecting: 'رابطہ ہو رہا ہے…', connected: 'رابطہ ہو گیا', call_ended: 'کال ختم ہو گئی', declined: 'مریض نے کال مسترد کر دی۔', lost: 'رابطہ ٹوٹ گیا',
    mic_needed: 'کال میں شامل ہونے کے لیے مائیک (اور ویڈیو کے لیے کیمرا) کی اجازت دیں۔', transcript_on: 'تحریر شروع کریں', transcript_off: 'تحریر روکیں', transcript_note: 'ہر شخص اپنی تحریر خود شروع کرتا ہے۔ یہ ملاقات کے ساتھ محفوظ ہوتی ہے۔', hints: 'تجویز کردہ سوالات', get_hints: 'سوالات تجویز کریں', no_hints: 'تجاویز کے لیے کال کی تحریر اور اے آئی کلید ضروری ہے۔',
    'General Physician': 'جنرل فزیشن', Cardiologist: 'ماہرِ امراضِ قلب', Dermatologist: 'ماہرِ امراضِ جلد', Pediatrician: 'ماہرِ اطفال', Neurologist: 'ماہرِ امراضِ اعصاب',
};
const DICT = { en, ur };
export let lang = localStorage.getItem('medassist_lang') === 'ur' ? 'ur' : 'en';
export function applyLang() {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ur' ? 'rtl' : 'ltr';
}
export function toggleLang() {
    lang = lang === 'en' ? 'ur' : 'en';
    localStorage.setItem('medassist_lang', lang);
    applyLang();
}
export function t(key, vars = {}) {
    const s = DICT[lang][key] ?? en[key] ?? key;
    return s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));
}
export const speechLang = () => (lang === 'ur' ? 'ur-PK' : 'en-US');
export const missingKeys = () => Object.keys(en).filter((k) => !(k in ur));

const locale = () => (lang === 'ur' ? 'ur-PK-u-nu-latn' : 'en-GB');
// Clinic times carry no zone; they are formatted as written, wherever the browser is.
export const fmtTime = (hhmm) => new Intl.DateTimeFormat(lang === 'ur' ? 'ur-PK-u-nu-latn' : 'en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' }).format(new Date(`2000-01-01T${hhmm}:00Z`));
export const fmtDate = (ymd) => new Intl.DateTimeFormat(locale(), { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${ymd}T00:00:00Z`));
export const fmtWhen = (local) => `${fmtDate(local.slice(0, 10))}, ${fmtTime(local.slice(11, 16))}`;
export const fmtStamp = (iso) => new Intl.DateTimeFormat(locale(), { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso));
