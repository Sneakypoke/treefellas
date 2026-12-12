// All the words on the site live in this file. Strings only, no logic.
// Edit a string, save, refresh the page. No build step.
// Tokens filled in automatically: {name}, {phone}, {phoneIntl}.
// Do not use the long dash character. Use commas, colons or full stops.
window.SITE = {
  names: ["TreeFellas", "Albie's Tree Felling", "Palm & Lawn Co."],

  phone: {
    display: "069 977 0922",
    intl: "+27 69 977 0922"
  },

  sectionOrder: ["hero", "services", "audience", "areas", "gallery", "about", "cta"],

  meta: {
    titleHome: "{name} | Tree felling and garden work in Gauteng",
    titleQuote: "Get a free quote | {name}",
    titleSent: "Request sent | {name}",
    description: "Tree felling, stump removal, pruning, palm trimming, instant lawn and garden refuse removal in Johannesburg, Midrand, Centurion and Pretoria. Free, no-obligation quotes."
  },

  brand: {
    wordmark: "{name}"
  },

  skip: "Skip to main content",

  hero: {
    title: "Tree felling and garden work in Gauteng",
    sub: "Johannesburg, Midrand, Centurion and Pretoria. Free, no-obligation quotes.",
    primary: "Get a free quote",
    secondary: "Call Albie: {phone}",
    imageAlt: "Tree being cut down in a garden"
  },

  services: {
    heading: "What we do",
    items: [
      { icon: "#i-tree-felling", title: "Tree felling", blurb: "Safe removal of single trees or whole rows, in tight gardens and open ground." },
      { icon: "#i-stump", title: "Stump removal", blurb: "Ground out or dug out, so you can build, plant or lay lawn." },
      { icon: "#i-shears", title: "Pruning and trimming", blurb: "Trees and hedges shaped and thinned, to let in light and keep roofs clear." },
      { icon: "#i-palm", title: "Palm trimming", blurb: "Dead fronds and old seed heads cleared, so your palms look tidy and stay safe." },
      { icon: "#i-lawn-roll", title: "Instant lawn", blurb: "Rolls of ready-made grass laid on prepared ground." },
      { icon: "#i-refuse", title: "Garden refuse removal", blurb: "Branches, leaves and cuttings loaded and taken away." },
      { icon: "#i-site-clear", title: "Site clearing", blurb: "Bush, trees and rubble cleared from plots, complexes and building sites." }
    ]
  },

  audience: {
    heading: "Who we work for",
    items: [
      { title: "Homeowners", body: "One tree or a whole garden. A clear quote and a clean finish." },
      { title: "Estates, body corporates and businesses", body: "Once-off or regular work for complexes, estates and commercial sites." }
    ]
  },

  areas: {
    heading: "Where we work",
    note: "Not on the list? Ask Albie.",
    items: [
      { name: "Johannesburg", suburbs: "Sandton, Randburg, Fourways" },
      { name: "Midrand", suburbs: "Halfway House, Kyalami, Noordwyk" },
      { name: "Centurion", suburbs: "Irene, Midstream, Lyttelton" },
      { name: "Pretoria", suburbs: "Waterkloof, Brooklyn, Faerie Glen" }
    ]
  },

  gallery: {
    heading: "A look at the work",
    items: [
      { file: "assets/img/g1-felling.jpg", alt: "Tree felling", caption: "Tree felling" },
      { file: "assets/img/g2-palm.jpg", alt: "Palm tree being trimmed", caption: "Palm trimming" },
      { file: "assets/img/g3-lawn.jpg", alt: "Instant lawn being laid", caption: "Instant lawn" },
      { file: "assets/img/g4-refuse.jpg", alt: "Garden refuse being removed", caption: "Garden refuse removal" },
      { file: "assets/img/g5-stump.jpg", alt: "Stump removal", caption: "Stump removal" },
      { file: "assets/img/g6-clearing.jpg", alt: "Site clearing", caption: "Site clearing" }
    ]
  },

  lightbox: {
    close: "Close photo",
    prev: "Previous photo",
    next: "Next photo",
    label: "Photo viewer"
  },

  about: {
    heading: "Meet Albie",
    imageAlt: "Tree felling tools",
    p1: "When you call {phone}, you get Albie, not a call centre.",
    p2: "He looks at the job, gives you a free quote and tells you straight what it needs.",
    ticks: [
      "Free, no-obligation quotes",
      "One call for trees, lawn and garden",
      "Site left clean and tidy"
    ]
  },

  cta: {
    heading: "Got a tree or garden job?",
    body: "Send the details and photos. Free, no-obligation quotes.",
    primary: "Get a free quote",
    secondary: "Call Albie: {phone}"
  },

  footer: {
    areas: "Johannesburg, Midrand, Centurion and Pretoria",
    copyright: "\u00A9 2026 {name}",
    phone: "{phone}"
  },

  nav: {
    label: "Main",
    services: "Services",
    areas: "Where we work",
    gallery: "Gallery",
    about: "About"
  },

  header: {
    phone: "{phone}",
    quote: "Get a free quote"
  },

  sticky: {
    call: "Call Albie",
    callShort: "Call",
    "whatsapp": "WhatsApp Albie",
    whatsappShort: "WhatsApp",
    quote: "Get a quote"
  },

  toast: {
    call: "Demo only. On the real site this calls Albie.",
    "whatsapp": "Demo only. On the real site this opens WhatsApp."
  },

  quote: {
    back: "Back to home",
    title: "Get a free quote",
    sub: "Tell Albie about the job. It takes about two minutes.",
    nameLabel: "Your name",
    numberLabel: "Contact number",
    numberPlaceholder: "e.g. 082 123 4567",
    suburbLabel: "Suburb",
    suburbPlaceholder: "e.g. Fourways",
    servicesLabel: "Which services do you need?",
    jobLabel: "About the job",
    jobPlaceholder: "e.g. Two blue gums near the boundary wall. One leans over the garage.",
    photosLabel: "Photos (optional)",
    routeStrip: "Demo: photo route",
    route1Explain: "WhatsApp opens with your details ready. Attach your photos there and press send.",
    route1Submit: "Continue in WhatsApp",
    route1Sending: "Opening WhatsApp...",
    route2Add: "Add photos",
    route2Hint: "Up to 6 photos. Albie gets a link to them with your request.",
    route2HintFilled: "{n} of 6 photos added.",
    route2Submit: "Send request",
    route2Sending: "Sending...",
    removePhoto: "Remove photo {n}"
  },

  errors: {
    name: "Please add your name.",
    number: "Add a number Albie can call or WhatsApp, like 082 123 4567.",
    suburb: "Add your suburb so Albie knows if he can get to you.",
    services: "Pick at least one service.",
    job: "Add a few words about the job.",
    photosTooMany: "You can add up to 6 photos. Remove one to add another.",
    photosType: "Only photos, please (JPG, PNG or HEIC)."
  },

  // {visitor} is the name the visitor typed; {name} stays the business name.
  chat: {
    title: "Your message is ready",
    number: "{phoneIntl}",
    lines: [
      "Hi Albie, I'd like a free quote.",
      "Name: {visitor}",
      "Number: {number}",
      "Suburb: {suburb}",
      "Services: {services}",
      "Job: {description}",
      "Photos: attached below"
    ],
    composer: "Attach your photos here",
    demoLine: "Demo only: on the real site, WhatsApp opens here.",
    instruction: "Attach your photos with the paperclip, then press send.",
    sent: "I've sent it",
    back: "Back to the form"
  },

  sent: {
    title: "Request sent, {firstName}.",
    line1: "Albie will reply with your free quote.",
    line2: "He will use the number you gave: {number}.",
    demoNote: "Demo only. On the real site this request goes to Albie's WhatsApp.",
    photosOne: "1 photo shared with Albie.",
    photosMany: "{n} photos shared with Albie.",
    home: "Back to home",
    call: "Call Albie: {phone}"
  },

  // Shown when sent.html is opened without a request, so every screen can be shown.
  sample: {
    visitor: "Sipho",
    number: "082 123 4567",
    suburb: "Fourways",
    services: ["Tree felling", "Stump removal"],
    description: "Two blue gums near the boundary wall.",
    photos: "3"
  },

  demo: {
    groupLabel: "Demo controls",
    lookA: "Look A",
    lookB: "Look B",
    more: "More demo options",
    panelLabel: "Demo options",
    nameLabel: "Name",
    routeLabel: "Photo route",
    route1: "Route 1",
    route2: "Route 2",
    reset: "Reset demo"
  }
};
