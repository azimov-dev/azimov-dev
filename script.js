const translations = {
    en: {
        skip: 'Skip to content', menu: 'Menu', navWork: 'Work', navProfile: 'Profile', navEducation: 'Education', navContact: 'Contact', emailMe: 'Email me',
        availability: 'Available for selected projects', heroTitle: 'I build digital products that feel clear, useful, and considered.',
        heroIntro: "I’m Abdulg'affor Azimov, a software developer in Tashkent working across interfaces, backend systems, and applied AI.",
        seeWork: 'See selected work', startConversation: 'Start a conversation', portraitRole: 'Software developer', portraitPlace: 'Tashkent, Uzbekistan',
        workKicker: 'Selected work', workTitle: 'Products shaped around real workflows.', workIntro: 'A small selection of public and private work across web applications, operational software, and automation.',
        secondSmileType: 'Clinic platform', secondSmileYear: 'Current work', secondSmileDesc: 'A clinic platform that brings patients, services, appointments, treatment records, and daily operations into one coherent system.',
        contribution: 'Contribution', technology: 'Technology', secondSmileContribution: 'Product interface and full-stack development', visitProduct: 'Visit product', viewSource: 'View source',
        imgType: 'Telegram utility', privateProduct: 'Private product', imgDesc: 'A focused Telegram workflow for arranging images, adjusting output settings, and generating clean PDF documents without leaving the chat.',
        imgContribution: 'Bot flow, document processing, and interface copy', privacyCopy: 'Access is private, so this project is presented through product screens only.',
        profileKicker: 'Profile', profileTitle: 'A practical developer with an eye for the whole product.',
        profileP1: 'I enjoy turning broad ideas into software people can understand and use. My work moves between interface decisions, application logic, APIs, and the details that make a product reliable.',
        profileP2: 'I’m especially interested in products where thoughtful design and solid engineering have to work together—not as separate phases, but as one process.',
        capInterfaces: 'Interfaces', capApplications: 'Applications', capComputing: 'Applied computing', capPractice: 'Practice',
        educationKicker: 'Education', educationTitle: 'Learning with a product mindset.', educationDate: 'Fourth-year student', university: 'Tashkent University of Information Technology',
        educationFocus: 'Focused on software engineering, web development, and artificial intelligence, with independent product work alongside university studies.',
        contactKicker: 'Contact', contactTitle: 'Have a useful product in mind?', contactIntro: 'Tell me what you’re building, where it is today, and what needs to improve.', backTop: 'Back to top'
    },
    uz: {
        skip: "Asosiy qismga o'tish", menu: 'Menyu', navWork: 'Loyihalar', navProfile: 'Men haqimda', navEducation: "Ta'lim", navContact: "Bog'lanish", emailMe: 'Email yozing',
        availability: 'Tanlangan loyihalar uchun ochiqman', heroTitle: 'Tushunarli, foydali va puxta raqamli mahsulotlar yarataman.',
        heroIntro: "Men Abdulg'affor Azimovman — Toshkentda interfeyslar, backend tizimlari va amaliy sun’iy intellekt bilan ishlaydigan dasturchiman.",
        seeWork: "Loyihalarni ko'rish", startConversation: 'Suhbatni boshlash', portraitRole: 'Dasturiy ta’minot ishlab chiquvchi', portraitPlace: "Toshkent, O'zbekiston",
        workKicker: 'Tanlangan loyihalar', workTitle: 'Haqiqiy ish jarayonlari uchun yaratilgan mahsulotlar.', workIntro: 'Veb-ilovalar, operatsion dasturlar va avtomatlashtirish bo‘yicha ommaviy hamda yopiq ishlar tanlovi.',
        secondSmileType: 'Klinika platformasi', secondSmileYear: 'Joriy loyiha', secondSmileDesc: 'Bemorlar, xizmatlar, qabullar, davolash yozuvlari va kundalik jarayonlarni yagona tizimga birlashtiruvchi klinika platformasi.',
        contribution: 'Hissam', technology: 'Texnologiyalar', secondSmileContribution: 'Mahsulot interfeysi va full-stack dasturlash', visitProduct: "Mahsulotni ko'rish", viewSource: "Kodini ko'rish",
        imgType: 'Telegram vositasi', privateProduct: 'Yopiq mahsulot', imgDesc: 'Rasmlarni tartiblash, natija sozlamalarini boshqarish va chatdan chiqmasdan toza PDF hujjatlar yaratish uchun Telegram jarayoni.',
        imgContribution: 'Bot jarayoni, hujjatlarni qayta ishlash va interfeys matnlari', privacyCopy: 'Kirish yopiq bo‘lgani uchun loyiha faqat mahsulot ekranlari orqali namoyish etilgan.',
        profileKicker: 'Men haqimda', profileTitle: 'Butun mahsulotni ko‘ra oladigan amaliy dasturchi.',
        profileP1: 'Keng g‘oyalarni odamlar tushunadigan va ishlata oladigan dasturga aylantirishni yoqtiraman. Ishim interfeys qarorlari, ilova mantig‘i, API va mahsulotni ishonchli qiladigan tafsilotlarni qamrab oladi.',
        profileP2: 'Menga puxta dizayn va mustahkam muhandislik alohida bosqichlar emas, yagona jarayon sifatida ishlaydigan mahsulotlar ayniqsa qiziq.',
        capInterfaces: 'Interfeyslar', capApplications: 'Ilovalar', capComputing: 'Amaliy hisoblash', capPractice: 'Ish uslubi',
        educationKicker: "Ta'lim", educationTitle: 'Mahsulot fikrlashi bilan o‘rganish.', educationDate: '4-kurs talabasi', university: 'Toshkent axborot texnologiyalari universiteti',
        educationFocus: 'Dasturiy injiniring, veb-dasturlash va sun’iy intellektga yo‘naltirilganman; universitet bilan birga mustaqil mahsulotlar ustida ishlayman.',
        contactKicker: "Bog'lanish", contactTitle: 'Foydali mahsulot g‘oyangiz bormi?', contactIntro: 'Nima yaratayotganingizni, hozir qaysi bosqichda ekanini va nimani yaxshilash kerakligini ayting.', backTop: 'Yuqoriga qaytish'
    }
};

const body = document.body;
const header = document.querySelector('[data-header]');
const menu = document.querySelector('[data-menu]');
const menuToggle = document.querySelector('[data-menu-toggle]');
const languageButtons = document.querySelectorAll('[data-lang]');
const menuLinks = document.querySelectorAll('[data-nav-link]');

function closeMenu() {
    menu?.classList.remove('is-open');
    menuToggle?.setAttribute('aria-expanded', 'false');
    body.classList.remove('menu-open');
}

menuToggle?.addEventListener('click', () => {
    const willOpen = menuToggle.getAttribute('aria-expanded') !== 'true';
    menuToggle.setAttribute('aria-expanded', String(willOpen));
    menu?.classList.toggle('is-open', willOpen);
    body.classList.toggle('menu-open', willOpen);
});

menuLinks.forEach(link => link.addEventListener('click', closeMenu));
document.addEventListener('keydown', event => { if (event.key === 'Escape') closeMenu(); });
window.addEventListener('resize', () => { if (window.innerWidth > 760) closeMenu(); });

function setLanguage(language) {
    const dictionary = translations[language] || translations.en;
    document.documentElement.lang = language;
    document.querySelectorAll('[data-i18n]').forEach(element => {
        const value = dictionary[element.dataset.i18n];
        if (value) element.textContent = value;
    });
    languageButtons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.lang === language)));
    localStorage.setItem('portfolio-language', language);
}

languageButtons.forEach(button => button.addEventListener('click', () => setLanguage(button.dataset.lang)));
setLanguage(localStorage.getItem('portfolio-language') || 'en');

const sections = [...document.querySelectorAll('main section[id]')];
const sectionObserver = new IntersectionObserver(entries => {
    entries.forEach(entry => {
        if (!entry.isIntersecting) return;
        menuLinks.forEach(link => link.classList.toggle('is-active', link.getAttribute('href') === `#${entry.target.id}`));
    });
}, { rootMargin: '-35% 0px -55%', threshold: 0 });
sections.forEach(section => sectionObserver.observe(section));

const headerObserver = new IntersectionObserver(([entry]) => header?.classList.toggle('is-scrolled', !entry.isIntersecting), { threshold: 0 });
const hero = document.querySelector('.hero');
if (hero) headerObserver.observe(hero);

document.querySelector('[data-year]').textContent = new Date().getFullYear();
requestAnimationFrame(() => body.classList.add('is-ready'));
