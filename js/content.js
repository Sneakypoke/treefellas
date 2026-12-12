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
