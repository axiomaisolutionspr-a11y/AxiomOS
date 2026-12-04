// Axira Avatar Engine — pronunciations of common English words, written as Spanish-style
// respellings (Spanish letters map 1:1 to mouth shapes). English spelling is irregular; these words
// cover most of what an assistant says (numbers, function words, business vocabulary).
// Rules: vowels a e i o u = mouth shapes; "f" = lower lip to teeth (f and v); "m b p" = lips close;
// "s" = narrow (s, z, sh, ch); other consonants only take time. Unknown words use spelling rules.
export const EN_LEXICON = {
  // function words
  the: "de", a: "e", an: "en", and: "end", or: "or", of: "of", to: "tu", too: "tu", in: "in", on: "on", at: "et", by: "bai",
  for: "for", from: "from", with: "uid", about: "ebaut", as: "es", is: "is", are: "ar", was: "uos", were: "uer", be: "bi", been: "bin",
  i: "ai", "i'm": "aim", "i'll": "ail", "i've": "aif", me: "mi", my: "mai", you: "iu", "you're": "iur", your: "ior", yours: "iors",
  we: "ui", "we'll": "uil", "we're": "uir", our: "aur", us: "as", he: "ji", she: "si", it: "it", "it's": "its", its: "its", they: "dei", their: "der", them: "dem",
  this: "dis", that: "det", these: "dis", those: "dous", there: "der", here: "jir", what: "uot", which: "uich", who: "ju", whom: "jum",
  when: "uen", where: "uer", why: "uai", how: "jau", do: "du", does: "das", did: "did", done: "dan", have: "jef", has: "jes", had: "jed",
  can: "ken", could: "cud", would: "ud", should: "sud", will: "uil", may: "mei", might: "mait", must: "mast", shall: "sel",
  not: "not", "don't": "dount", "can't": "kent", "won't": "uount", no: "nou", yes: "ies", yeah: "iea", ok: "oukei", okay: "oukei",
  all: "ol", any: "eni", some: "sam", one: "uan", ones: "uans", other: "ader", only: "ounli", just: "iast", also: "olsou", very: "feri",
  more: "mor", most: "moust", much: "mas", many: "meni", so: "sou", if: "if", than: "den", then: "den", now: "nau", out: "aut", up: "ap",
  // numbers (toSpoken writes them as words)
  zero: "sirou", two: "tu", three: "zri", four: "for", five: "faif", six: "siks", seven: "sefen", eight: "eit", nine: "nain", ten: "ten",
  eleven: "ilefen", twelve: "tuelf", thirteen: "zertin", fifteen: "fiftin", twenty: "tuenti", thirty: "zerti", forty: "forti",
  fifty: "fifti", sixty: "siksti", seventy: "sefenti", eighty: "eiti", ninety: "nainti", hundred: "jandred", thousand: "zausand",
  million: "milion", dollar: "doler", dollars: "dolers", cent: "sent", cents: "sents", percent: "persent", point: "point",
  // letters (part numbers are spelled)
  ay: "ei", bee: "bi", see: "si", dee: "di", ee: "i", eff: "ef", gee: "yi", aitch: "eich", eye: "ai", jay: "yei", kay: "kei",
  el: "el", em: "em", en: "en", oh: "ou", pee: "pi", cue: "kiu", ar: "ar", ess: "es", tee: "ti", vee: "fi", ex: "eks", why_: "uai", zee: "si",
  // conversation and business
  hello: "jelou", hi: "jai", good: "gud", morning: "morning", afternoon: "afternun", evening: "ifning", thank: "zenk", thanks: "zenks",
  please: "plis", welcome: "uelcam", sorry: "sori", sure: "sur", great: "greit", course: "cors", help: "jelp", name: "neim",
  call: "col", calls: "cols", phone: "foun", number: "namber", price: "prais", prices: "praises", plan: "plen", month: "manz",
  per: "per", order: "order", store: "stor", stock: "stok", part: "part", parts: "parts", like: "laik", know: "nou", need: "nid",
  want: "uont", make: "meik", take: "teik", give: "gif", get: "get", let: "let", check: "chek", moment: "moument", time: "taim",
  today: "tudei", tomorrow: "tumorou", day: "dei", days: "deis", week: "uik", hour: "aur", hours: "aurs", minute: "minit",
  customer: "castomer", company: "campeni", business: "bisnes", service: "serfis", services: "serfises", assistant: "esistent",
  virtual: "fercual", information: "informeision", appointment: "epointment", reserve: "riserf", available: "efeilebol",
  anytime: "enitaim", answer: "enser", question: "cueschon", questions: "cueschons", solutions: "solusions", email: "imeil",
  message: "mesech", address: "edres", street: "strit", free: "fri", buy: "bai", pay: "pei", new: "niu", right: "rait",
  people: "pipol", person: "person", contact: "contect", schedule: "skeyul", demo: "demou", "let's": "lets", "that's": "dets",
  "what's": "uots", "here's": "jirs", "there's": "ders", again: "egen", said: "sed", says: "ses", come: "cam", go: "gou", see_: "si",
};
