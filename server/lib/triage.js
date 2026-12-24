'use strict';
/** Fixed rules used before, and instead of, a model: emergencies, specialty matching and an offline question flow. */

const SPECIALTIES = ['General Physician', 'Cardiologist', 'Dermatologist', 'Pediatrician', 'Neurologist'];

// English, Roman Urdu and Urdu. Written to over-warn: a false alarm is better than a missed emergency.
const RED_FLAGS = [
    /chest (pain|pressure|tightness|discomfort)|pain in (my |the )?chest|seen[ea] (me|mein|main) (dard|dabao)|سینے میں (درد|دباؤ|شدید درد)/i,
    /(can'?t|cannot|can not|unable to|hard to|struggling to|difficulty|trouble) breath|short(ness)? of breath|saans (nahi|lene)|سانس (نہیں|لینے میں|پھول)/i,
    /(face|mouth) (is )?(droop|numb)|slurred speech|can'?t (speak|move my)|sudden(ly)? (weak|numb|blind)|worst headache|falij|فالج|چہرہ ٹیڑھا/i,
    /unconscious|passed out|faint(ed|ing)|not waking|seizure|convulsion|behosh|بے ہوش|بیہوش|دورہ پڑ/i,
    /(heavy|severe|won'?t stop|can'?t stop|a lot of) bleed|bleeding (heavily|a lot|won'?t stop)|vomit(ing)? blood|cough(ing)? (up )?blood|khoon ki ulti|خون کی الٹی|خون بند نہیں/i,
    /kill myself|suicid|end my life|want to die|hurt myself|self.?harm|khudkushi|خودکشی|مرنا چاہت|جان لے لوں/i,
    /overdose|swallowed (poison|bleach)|poison(ed|ing)|zehar|زہر/i,
    /(throat|tongue) (is )?(swelling|swollen|closing)|anaphyla|گلا سوج/i,
];
// Only an immediate "no ..." counts as a denial, so "no, I have chest pain" still warns.
const DENIAL = /(?:\b(?:no|without|don'?t have|do not have|never had)(?: any)?) $/i;

function isEmergency(text) {
    return RED_FLAGS.some((rule) => {
        const re = new RegExp(rule.source, 'gi');
        for (let m; (m = re.exec(text));) {
            if (!DENIAL.test(text.slice(0, m.index))) return true;
        }
        return false;
    });
}

const KEYWORDS = [
    ['Pediatrician', /\b(my|the) (baby|infant|toddler|child|son|daughter|kid)\b|newborn|bach(a|ay|i)\b|بچ(ہ|ے|ی)|نومولود/i],
    ['Dermatologist', /skin|rash|itch|acne|eczema|mole\b|kharish|jild|جلد|خارش|دانے/i],
    ['Cardiologist', /heart|palpitation|blood pressure|\bbp\b|dil (ki|ka|mein)|دل|بلڈ پریشر/i],
    ['Neurologist', /migraine|numb|tingling|dizz|tremor|memory|chakkar|sun hona|چکر|مائگرین|سن ہو/i],
];
const matchSpecialty = (text) => (KEYWORDS.find(([, re]) => re.test(text)) || ['General Physician'])[0];

const isUrdu = (text) => /[\u0600-\u06FF]/.test(text);
const SPECIALTY_UR = {
    'General Physician': 'جنرل فزیشن', Cardiologist: 'ماہرِ امراضِ قلب', Dermatologist: 'ماہرِ امراضِ جلد',
    Pediatrician: 'ماہرِ اطفال', Neurologist: 'ماہرِ امراضِ اعصاب',
};

const EMERGENCY = {
    en: 'This could be an emergency. Please call 1122 now or go to the nearest emergency department, and do not wait for an online appointment. If you can, ask someone to stay with you.',
    ur: 'یہ ہنگامی صورتحال ہو سکتی ہے۔ براہ کرم ابھی 1122 پر کال کریں یا قریبی ایمرجنسی جائیں، اور آن لائن اپائنٹمنٹ کا انتظار نہ کریں۔ ہو سکے تو کسی کو اپنے ساتھ رکھیں۔',
};
const emergencyReply = (text) => EMERGENCY[isUrdu(text) ? 'ur' : 'en'];

const QUESTIONS = {
    en: ['How long have you had this?', 'On a scale of 1 to 10, how bad is it right now?',
        'Do you have any other symptoms, or take any medicine for this?'],
    ur: ['یہ تکلیف کب سے ہے؟', '1 سے 10 کے پیمانے پر، اس وقت تکلیف کتنی ہے؟',
        'کیا کوئی اور علامات ہیں، یا آپ اس کے لیے کوئی دوا لے رہے ہیں؟'],
};
const GREETING = /^\s*(hi|hello|hey|salam|assalam[\w\s-]*|السلام علیکم|ہیلو)[\s!.،۔]*$/i;

/** Offline flow: three questions, then a specialty. Returns the same shape as the model path. */
function ruleReply(messages) {
    const said = messages.filter((m) => m.role === 'user' && !GREETING.test(m.text));
    const last = messages[messages.length - 1].text;
    const lang = isUrdu(last) ? 'ur' : 'en';
    if (!said.length) {
        return { reply: lang === 'ur' ? 'وعلیکم السلام۔ آج آپ کو کیا تکلیف ہے؟' : 'Hello. What is troubling you today?', specialty: null, ready: false };
    }
    if (said.length <= 3) return { reply: QUESTIONS[lang][said.length - 1], specialty: null, ready: false };
    const specialty = matchSpecialty(said.map((m) => m.text).join('\n'));
    return {
        reply: lang === 'ur'
            ? `شکریہ۔ آپ کی بتائی ہوئی علامات کے لیے ${SPECIALTY_UR[specialty]} مناسب رہیں گے۔ آپ نیچے وقت منتخب کر سکتے ہیں۔`
            : `Thank you. Based on what you described, a ${specialty} is a good place to start. You can choose a time below.`,
        specialty,
        ready: true,
    };
}

module.exports = { SPECIALTIES, isEmergency, emergencyReply, matchSpecialty, ruleReply };
