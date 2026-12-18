// Everything the 3D world says, in one place. Text comes from the earlier static version of the site.

export const PROFILE = {
  name: "Abdulg'affor Azimov",
  handle: "azymv",
  role: "Software developer in Tashkent",
  email: "azimovabdugaffor17@gmail.com",
};

// Projects shown on the booth screen, in order. `screen` says how the 16:9 screen is painted:
// one image, several phone screens side by side, or a poster drawn in code.
export const PROJECTS = [
  {
    id: "second-smile",
    title: "Second Smile",
    plate: "second-smile.uz",
    kicker: "Clinic platform · Current work",
    body: [
      "A clinic platform that brings patients, services, appointments, treatment records, and daily operations into one coherent system.",
    ],
    facts: [
      ["Contribution", "Product interface and full-stack development"],
      ["Technology", "React, Node.js, MongoDB, Tailwind CSS"],
    ],
    images: ["images/second-smile.png"],
    screen: { type: "image", src: "images/second-smile.png", bg: "#f4f6f5" },
    links: [
      ["Visit product", "https://second-smile.uz"],
      ["Try the demo", "https://second-smile.uz/demo"],
      ["View source", "https://github.com/azimov-dev/second-smile-project"],
    ],
  },
  {
    id: "img2pdf",
    title: "Img2PDF",
    plate: "Telegram bot",
    kicker: "Telegram utility · Private product",
    body: [
      "A focused Telegram workflow for arranging images, adjusting output settings, and generating clean PDF documents without leaving the chat.",
      "Access is private, so this project is presented through product screens only.",
    ],
    facts: [
      ["Contribution", "Bot flow, document processing, and interface copy"],
      ["Technology", "Python, Telegram Bot API, PDF tooling"],
    ],
    images: ["images/imagetopdf1.png", "images/imagetopdf2.png", "images/imagetopdf3.png"],
    screen: { type: "phones", srcs: ["images/imagetopdf1.png", "images/imagetopdf2.png", "images/imagetopdf3.png"], bg: "#1d4e89" },
    links: [],
  },
  {
    id: "azymv-3d",
    title: "This World",
    plate: "azymv.me",
    kicker: "Portfolio · 2026",
    body: [
      "The portfolio you are driving through: a small physics world with a car, a race track with lap records, achievements, and this projects booth.",
      "Built without a framework or build step: three.js for rendering, cannon-es for the vehicle and everything you can knock over.",
    ],
    facts: [
      ["Technology", "three.js, cannon-es, JavaScript, HTML canvas"],
      ["Inspired by", "Bruno Simon's drivable portfolio"],
    ],
    images: [],
    screen: { type: "poster", style: "world" },
    links: [["View source", "https://github.com/azimov-dev/azimov-dev"]],
  },
  {
    id: "pixel-car",
    title: "Pixel Car",
    plate: "sprite stacking",
    kicker: "Experiment · Pixel art",
    body: [
      "A rotatable pixel-art car made with sprite stacking: four flat views (top, side, front and back) are carved into 14 slices and stacked so the car looks 3D from every angle.",
      "It drives with the arrow keys in the browser.",
    ],
    facts: [["Technology", "Python, Pillow, NumPy, HTML canvas"]],
    images: ["images/projects/pixel-car.png"],
    screen: { type: "image", src: "images/projects/pixel-car.png", bg: "#eef2f7" },
    links: [],
  },
  {
    id: "asteroids",
    title: "Asteroids",
    plate: "pygame",
    kicker: "Game · Python",
    body: [
      "A take on the arcade classic, written in Python with Pygame: a ship you steer and fire from, an asteroid field that keeps spawning rocks, and circle-based collisions.",
    ],
    facts: [["Technology", "Python, Pygame"]],
    images: [],
    screen: { type: "poster", style: "asteroids" },
    links: [["View source", "https://github.com/azimov-dev/pygame-asteroids"]],
  },
];

export const PANELS = {
  about: {
    kicker: "Profile",
    title: "A practical developer with an eye for the whole product.",
    body: [
      "I'm Abdulg'affor Azimov, a software developer in Tashkent working across interfaces, backend systems, and applied AI.",
      "I enjoy turning broad ideas into software people can understand and use. My work moves between interface decisions, application logic, APIs, and the details that make a product reliable.",
      "I'm especially interested in products where thoughtful design and solid engineering have to work together, not as separate phases, but as one process.",
    ],
    facts: [
      ["Interfaces", "React, HTML, CSS, Tailwind CSS"],
      ["Applications", "Node.js, REST APIs, MongoDB, databases"],
      ["Applied computing", "Python, automation, artificial intelligence"],
      ["Practice", "Git, responsive development, deployment, performance"],
    ],
    images: ["images/photo.jpg"],
    links: [],
  },
  education: {
    kicker: "Education",
    title: "Tashkent University of Information Technology",
    body: [
      "Fourth-year student, focused on software engineering, web development, and artificial intelligence, with independent product work alongside university studies.",
    ],
    facts: [],
    images: [],
    links: [],
  },
};
for (const p of PROJECTS) PANELS[p.id] = p;

// Experience timeline, newest first. TODO: replace with the exact roles and dates from
// LinkedIn (linkedin.com/in/azimov-dev) — LinkedIn needs a sign-in, so these come from the
// projects and studies already on this site.
// From linkedin.com/in/azimov-dev (Experience). `from`/`to` are years with the month as a
// fraction (Sep 2026 = 2026 + 8/12), so the career timeline places each role to the month;
// `to: null` means the role is still going.
const ym = (year, month) => year + (month - 1) / 12;
export const EXPERIENCE = [
  {
    id: "exp-tuit-engineer",
    when: "Now",
    title: "Laboratory Engineer",
    org: "TUIT",
    role: "Laboratory Engineer",
    dates: "Sep 2026 – now",
    from: ym(2026, 9),
    to: null,
    kicker: "Experience · TUIT · Part-time, on-site",
    body: [
      "Laboratory engineer at Tashkent University of Information Technologies, in Tashkent, alongside my undergraduate studies in information technologies.",
    ],
    facts: [
      ["Organisation", "Tashkent University of Information Technologies (TUIT)"],
      ["Period", "Sep 2026 – present"],
      ["Type", "Part-time · on-site, Tashkent"],
    ],
    images: [],
    links: [],
  },
  {
    id: "exp-tuit-manager",
    when: "2026",
    title: "Laboratory Manager",
    org: "TUIT",
    role: "Laboratory Manager",
    dates: "May – Sep 2026",
    from: ym(2026, 5),
    to: ym(2026, 9),
    kicker: "Experience · TUIT",
    body: ["Managed a university laboratory at TUIT, keeping the lab and its equipment running for students and staff."],
    facts: [
      ["Organisation", "Tashkent University of Information Technologies (TUIT)"],
      ["Period", "May 2026 – Sep 2026 · 5 months"],
      ["Skills", "Full-stack development"],
    ],
    images: [],
    links: [],
  },
  {
    id: "exp-tuit-intern",
    when: "2026",
    title: "Software Engineer",
    org: "TUIT",
    role: "Software Engineer · internship",
    dates: "Jun – Jul 2026",
    from: ym(2026, 6),
    to: ym(2026, 8),
    kicker: "Experience · TUIT · Internship",
    body: [
      "Completed a one-month software developer internship at Tashkent University of Information Technologies, gaining hands-on experience in software development, problem-solving and applying programming skills to practical projects.",
    ],
    facts: [
      ["Organisation", "Tashkent University of Information Technologies (TUIT)"],
      ["Period", "Jun 2026 – Jul 2026 · 2 months"],
      ["Skills", "TypeScript, JSON Web Token (JWT) and more"],
    ],
    images: [],
    links: [],
  },
  {
    id: "exp-najot",
    when: "2023",
    title: "Full Stack Engineer Student",
    org: "Najot Ta'lim",
    role: "Full stack engineer student",
    dates: "Dec 2022 – Aug 2023",
    from: ym(2022, 12),
    to: ym(2023, 9),
    kicker: "Experience · Najot Ta'lim · Contract",
    body: [
      "Completed a nine-month full-stack development program at Najot Ta'lim in Fergana, with hands-on work across frontend and backend development, databases, APIs and building full-stack web applications.",
    ],
    facts: [
      ["Organisation", "Najot Ta'lim · Fergana, on-site"],
      ["Period", "Dec 2022 – Aug 2023 · 9 months"],
      ["Skills", "Node.js, front-end development and more"],
    ],
    images: [],
    links: [],
  },
];
for (const e of EXPERIENCE) PANELS[e.id] = e;

export const CONTACTS = [
  // icons: Simple Icons (CC0 artwork; the marks belong to their companies)
  { label: "Email", icon: "gmail", color: 0xea4335, href: "mailto:azimovabdugaffor17@gmail.com" },
  { label: "GitHub", icon: "github", color: 0x181717, href: "https://github.com/azimov-dev" },
  { label: "LinkedIn", icon: "linkedin", color: 0x0a66c2, href: "https://www.linkedin.com/in/azimov-dev/" },
  { label: "Telegram", icon: "telegram", color: 0x26a5e4, href: "https://t.me/azimov_7" },
  { label: "Instagram", icon: "instagram", color: 0xe4405f, href: "https://instagram.com/_azymv" },
];

export const SKILLS = ["React", "Node.js", "MongoDB", "Python", "Tailwind", "Git", "AI"];

// Areas count toward the "Traveler" achievement. Rectangles in world x/z.
export const AREAS = [
  { id: "start", label: "Start", x0: -12, x1: 22, z0: -16, z1: 15 },
  { id: "projects", label: "Projects", x0: 12, x1: 42, z0: -30, z1: -4 },
  { id: "about", label: "About", x0: -42, x1: -14, z0: -26, z1: -4 },
  { id: "skills", label: "Skills", x0: -34, x1: -14, z0: 5, z1: 20 },
  { id: "contact", label: "Contact", x0: -17, x1: 17, z0: 14, z1: 27 },
  { id: "playground", label: "Playground", x0: -10, x1: 10, z0: -42, z1: -24 },
  { id: "race", label: "Race track", x0: -72, x1: -40, z0: -24, z1: 24 },
  { id: "lake", label: "Lake", x0: 24, x1: 64, z0: -60, z1: -20 },
  { id: "experience", label: "Experience", x0: 2, x1: 36, z0: 26, z1: 82 },
];

export const ACHIEVEMENTS = [
  { id: "adventure", title: "I'm going on an adventure!", desc: "Drive out of the start area.", goal: 1 },
  { id: "traveler", title: "Traveler", desc: "Visit every area.", goal: AREAS.length },
  { id: "gallery", title: "Gallery walk", desc: "See every project on the booth screen.", goal: PROJECTS.length },
  { id: "reader", title: "Read the fine print", desc: "Open the About and Education pads.", goal: 2 },
  { id: "letters", title: "Rearranged", desc: "Knock over all five AZYMV letters.", goal: 5 },
  { id: "strike", title: "Pinsetter", desc: "Knock down each of the ten bowling pins.", goal: 10 },
  { id: "bowler", title: "Strike!", desc: "Get all ten pins down in one go.", goal: 1 },
  { id: "stack", title: "Full stack", desc: "Topple every skill crate.", goal: SKILLS.length },
  { id: "cones", title: "Cone collector", desc: "Hit every cone on the race track.", goal: 9 },
  { id: "lap", title: "Lights out", desc: "Finish a lap of the circuit.", goal: 1 },
  { id: "fast", title: "Pole position", desc: "Finish a lap in under 65 seconds.", goal: 1 },
  { id: "hello", title: "Say hello", desc: "Open one of the contact pads.", goal: 1 },
  { id: "turtle", title: "Turtle", desc: "Land the car on its roof.", goal: 1 },
  { id: "kaboom", title: "Kaboom!", desc: "Blow up a TNT crate.", goal: 1 },
  { id: "demolition", title: "Demolition crew", desc: "Blow up eight TNT crates.", goal: 8 },
  { id: "splash", title: "Not a boat", desc: "Drive through the water.", goal: 1 },
  { id: "island", title: "Island hopper", desc: "Cross the bridge to the island.", goal: 1 },
  { id: "roadtrip", title: "Road trip", desc: "Drive 2 kilometres in total.", goal: 2000, unit: "m" },
];

// Car paints, unlocked by the number of achievements earned.
export const PAINTS = [
  { id: "guards-red", name: "Guards Red", color: 0xc8102e, need: 0 },
  { id: "mexico-blue", name: "Mexico Blue", color: 0x1f6fb2, need: 2 },
  { id: "signal-yellow", name: "Signal Yellow", color: 0xf2c230, need: 4 },
  { id: "racing-green", name: "Racing Green", color: 0x1f5a3f, need: 6 },
  { id: "chalk", name: "Chalk", color: 0xe9e4d8, need: 8 },
  { id: "tashkent-turquoise", name: "Tashkent Turquoise", color: 0x2fb3a8, need: 10 },
  { id: "midnight", name: "Midnight", color: 0x1c1b2e, need: 13 },
  { id: "gold-leaf", name: "Gold Leaf", color: 0xd4a017, need: 17 },
];

// Optional real car model (glTF). Set `enabled: true` once the files are in models/.
// The model is licensed CC BY: the credit below is shown in the menu while it is used.
export const CAR_MODEL = {
  enabled: true,
  url: "models/porsche-911.glb",
  credit: {
    text: "Porsche 911 (930) Turbo 1975",
    author: "Lexyc16",
    href: "https://sketchfab.com/3d-models/porsche-911-930-turbo-1975-de1ffd344c41481892511f7fd332c136",
    license: "CC BY 4.0",
    licenseHref: "https://creativecommons.org/licenses/by/4.0/",
  },
};
