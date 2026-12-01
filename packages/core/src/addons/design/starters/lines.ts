/**
 * What a ready-made template says for each line of work (docs/designstudio.md, "Ready-made templates"): a plumber's
 * special is a drain cleaning and a salon's is a first visit. Written here from scratch, as a place to start: every
 * word, price and name is made up, and the business types over them. Browser-safe and pure.
 *
 * A line of work answers with its own words where it has them (`TRADES`), else its group's (`GROUPS`), else the plain
 * ones (`PLAIN`). Sentence case, curly apostrophes.
 */
import { findIndustry, type IndustryGroupName, type IndustryId } from '../../../industries';

type Three = readonly [string, string, string];

export interface LineWords {
  /** The line of work in a word or two, for a small heading: "Plumbing" makes "PLUMBING TIP". Empty for none. */
  readonly trade: string;
  /** An offer: a small heading, a headline, a price and what it buys, and three reasons. */
  readonly special: {
    readonly kicker: string;
    readonly headline: string;
    readonly price: string;
    readonly what: string;
    readonly points: Three;
  };
  /** Something new the business does. */
  readonly service: {
    readonly kicker: string;
    readonly headline: string;
    readonly body: string;
    readonly points: Three;
  };
  readonly hiring: { readonly roles: string; readonly perks: Three };
  /** A tip to share: a checklist's title, a post's headline, and three steps. */
  readonly tip: { readonly title: string; readonly headline: string; readonly steps: Three };
  /** A whole sentence of thanks. */
  readonly thanks: string;
  /** What a customer comes for: a visit, an appointment, a class. */
  readonly visit: string;
  readonly announce: { readonly headline: string; readonly sub: string };
  readonly tagline: string;
  /** Five things on a price list, each with its price. */
  readonly prices: readonly (readonly [string, string])[];
  readonly review: { readonly quote: string; readonly who: string };
  /** A newsletter's main story. */
  readonly news: { readonly title: string; readonly body: string };
}

const PLAIN: LineWords = {
  trade: '',
  special: {
    kicker: 'This month only',
    headline: 'A little something for our neighbors.',
    price: '$25 off',
    what: 'your next visit',
    points: [
      'Mention this when you book',
      'New and returning customers',
      'Good through the end of the month',
    ],
  },
  service: {
    kicker: 'New this season',
    headline: 'Something new, made for you.',
    body: 'We added it because you asked. Here’s what you get.',
    points: [
      'Booked in minutes, by phone or online',
      'A clear price before we start',
      'Backed by our promise to make it right',
    ],
  },
  hiring: {
    roles: 'Friendly, reliable people for our growing team',
    perks: ['Paid training', 'Steady hours', 'A team that has your back'],
  },
  tip: {
    title: 'Before you call us',
    headline: '3 things to know before you book',
    steps: [
      'Have your questions ready',
      'Know your budget and your timing',
      'Ask what happens next',
    ],
  },
  thanks: 'Thanks for trusting us with your business.',
  visit: 'visit',
  announce: {
    headline: 'Now booking.',
    sub: 'Openings this week. Call or text to grab yours.',
  },
  tagline: 'Good work, done right.',
  prices: [
    ['Standard service', '$95'],
    ['Premium service', '$145'],
    ['Starter package', '$250'],
    ['Full package', '$450'],
    ['Estimate', 'Free'],
  ],
  review: {
    quote: 'On time, friendly and worth every penny. We’ll be calling them again.',
    who: 'A happy customer',
  },
  news: {
    title: 'What’s new with us this month',
    body: 'A short hello from our team. Here’s what we’ve been working on, what’s coming up, and one thing you can do this month to stay ahead.\n\nHave a question? Reply to this, or give us a call. A real person answers.',
  },
};

type Some = { readonly [K in keyof LineWords]?: LineWords[K] | Partial<LineWords[K]> };

const GROUPS: Readonly<Partial<Record<IndustryGroupName, Some>>> = {
  'Home services & trades': {
    trade: 'Home',
    special: {
      kicker: 'Seasonal special',
      headline: 'Get your home ready for the season.',
      price: '$79',
      what: 'seasonal tune-up',
      points: ['Same-week visits', 'A clear price before we start', 'Licensed and insured'],
    },
    service: {
      kicker: 'New service',
      headline: 'One call, and it’s handled.',
      body: 'We added a service our customers kept asking for. Here’s how it works.',
      points: [
        'Free estimate, on site or from a photo',
        'An up-front price, with no surprises',
        'Work guaranteed for a full year',
      ],
    },
    hiring: {
      roles: 'Skilled techs and helpers',
      perks: ['Paid training', 'A take-home truck', 'Health plan after 60 days'],
    },
    tip: {
      title: 'Before you call a pro',
      headline: '3 small jobs that save big repairs',
      steps: [
        'Find your main water shut-off',
        'Change your air filter',
        'Clear the leaves from your gutters',
      ],
    },
    thanks: 'Thanks for trusting us with your home.',
    announce: { headline: 'Same-day service.', sub: 'Booking now for this week.' },
    tagline: 'Done right, the first time.',
    prices: [
      ['Service call', '$89'],
      ['Seasonal tune-up', '$129'],
      ['Safety inspection', '$149'],
      ['Priority repair', '$195'],
      ['Estimate', 'Free'],
    ],
    review: {
      quote: 'They showed up on time, fixed it fast and left the place cleaner than they found it.',
      who: 'Maria G., homeowner',
    },
    news: {
      title: 'Get your home ready for the season',
      body: 'A little care now saves a big repair later. Walk through your home this month and look for the small things: a slow drain, a drafty window, a filter that’s overdue.\n\nNot sure where to start? We’ll walk the house with you and point out what needs attention, in under an hour.',
    },
  },
  'Real estate & property': {
    trade: 'Real estate',
    special: {
      kicker: 'Free this month',
      headline: 'What’s your home worth today?',
      price: 'Free',
      what: 'home value report',
      points: ['Based on real sales near you', 'Ready in 24 hours', 'No pressure, ever'],
    },
    hiring: { roles: 'Agents and assistants' },
    tip: {
      title: 'Before you list your home',
      headline: '5 things buyers notice first',
      steps: ['Tidy the yard and the front door', 'Fix the small stuff', 'Let in all the light'],
    },
    thanks: 'Thanks for trusting us with your move.',
    visit: 'showing',
    announce: {
      headline: 'Just listed.',
      sub: 'Showings start this weekend. Call for a private tour.',
    },
    tagline: 'Your next move starts here.',
    prices: [
      ['Home value report', 'Free'],
      ['Buyer consultation', 'Free'],
      ['Listing photos', 'Included'],
      ['Staging advice', 'Included'],
      ['Open house', 'Included'],
    ],
    review: {
      quote: 'Sold in a week, over asking. They handled every detail and kept us calm.',
      who: 'The Parkers, sellers',
    },
    news: {
      title: 'What the market is doing this month',
      body: 'Homes near you are selling in about three weeks, and well-kept ones go faster. If you’re thinking of selling this year, now is a good time to learn what yours is worth.\n\nWant the numbers for your street? Ask for a free home value report. It takes a day.',
    },
  },
  'Health & care': {
    trade: 'Wellness',
    special: {
      kicker: 'New patient special',
      headline: 'Feel better, starting now.',
      price: '$49',
      what: 'first visit',
      points: ['Same-week appointments', 'Most insurance welcome', 'Evening hours'],
    },
    hiring: { roles: 'Front desk and clinical staff' },
    tip: {
      title: 'Before your first visit',
      headline: '3 questions to ask at your next checkup',
      steps: ['Bring a list of your medicines', 'Write down your questions', 'Come ten minutes early'],
    },
    thanks: 'Thanks for trusting us with your health.',
    visit: 'appointment',
    announce: {
      headline: 'Now welcoming new patients.',
      sub: 'Same-week appointments. Call to book yours.',
    },
    tagline: 'Care that listens.',
    prices: [
      ['New patient visit', '$49'],
      ['Checkup', '$95'],
      ['Follow-up visit', '$65'],
      ['Wellness plan', '$29 a month'],
      ['Consultation', 'Free'],
    ],
    review: {
      quote: 'I felt heard from the first minute. The whole team is kind, and I never wait long.',
      who: 'Daniel R., patient',
    },
    news: {
      title: 'Small habits, big difference',
      body: 'Feeling your best rarely takes a big change. It takes a few small ones, kept up: a walk after dinner, a glass of water with each meal, and a checkup you don’t put off.\n\nDue for a visit? Call us, and we’ll find a time that suits you this month.',
    },
  },
  'Beauty & fitness': {
    trade: 'Beauty',
    special: {
      kicker: 'New client special',
      headline: 'Treat yourself. You’ve earned it.',
      price: '20% off',
      what: 'your first visit',
      points: ['Book online in a minute', 'Evenings and weekends', 'Gift cards available'],
    },
    hiring: { roles: 'Stylists, trainers and front desk' },
    tip: {
      title: 'Before your appointment',
      headline: '3 ways to make your color last',
      steps: [
        'Bring a photo of what you love',
        'Tell us how you style at home',
        'Come a few minutes early',
      ],
    },
    thanks: 'Thanks for trusting us with your look.',
    visit: 'appointment',
    announce: { headline: 'Now booking.', sub: 'A few openings left this week. Grab yours.' },
    tagline: 'Look good. Feel like you.',
    prices: [
      ['Cut and style', '$45'],
      ['Color', '$95'],
      ['Blowout', '$35'],
      ['Deep treatment', '$30'],
      ['Consultation', 'Free'],
    ],
    review: {
      quote: 'Best cut I’ve had in years. I walked out feeling like a new person.',
      who: 'Jasmine T., client',
    },
    news: {
      title: 'A fresh look for the new season',
      body: 'A new season is a good excuse for a small change: a trim, a warmer tone, or a routine you’ll keep up. We’ve picked a few looks we love right now, and they’re easier to care for than you’d think.\n\nWant to try one? Book this month, and we’ll talk it through first.',
    },
  },
  Pets: {
    trade: 'Pet care',
    special: {
      kicker: 'New client special',
      headline: 'Happy pets. Happy people.',
      price: '$10 off',
      what: 'your first visit',
      points: ['Gentle, patient handlers', 'Updates and photos', 'Easy online booking'],
    },
    hiring: { roles: 'Groomers, sitters and handlers' },
    tip: {
      title: 'Before your pet’s visit',
      headline: '4 signs your dog needs a groom',
      steps: [
        'Take a walk first',
        'Bring their favorite treat',
        'Tell us what makes them nervous',
      ],
    },
    thanks: 'Thanks for trusting us with your best friend.',
    announce: { headline: 'Now booking.', sub: 'Weekend spots go fast. Save yours.' },
    tagline: 'We love them like you do.',
    prices: [
      ['Bath and brush', '$40'],
      ['Full groom', '$65'],
      ['Nail trim', '$15'],
      ['Day care', '$35'],
      ['Meet and greet', 'Free'],
    ],
    review: {
      quote: 'Our dog pulls us through the door. That says it all.',
      who: 'Sam and Biscuit',
    },
    news: {
      title: 'Keeping your pet happy this season',
      body: 'A change in the weather changes what your pet needs: a little more brushing, shorter walks on the hottest and coldest days, and fresh water always close by.\n\nNot sure what’s right for yours? Ask us at your next visit. We’re glad to help.',
    },
  },
  'Auto & vehicles': {
    trade: 'Auto care',
    special: {
      kicker: 'This month only',
      headline: 'Ready for the road.',
      price: '$39',
      what: 'oil change',
      points: ['No appointment needed', 'Free multi-point check', 'Done in about 30 minutes'],
    },
    hiring: { roles: 'Technicians and service advisors' },
    tip: {
      title: 'Before a long drive',
      headline: '5 sounds your car shouldn’t make',
      steps: ['Check your tire pressure', 'Top off your fluids', 'Test your lights and wipers'],
    },
    thanks: 'Thanks for trusting us with your car.',
    announce: {
      headline: 'Same-day service.',
      sub: 'Drop off this morning, drive home tonight.',
    },
    tagline: 'Honest work. Fair prices.',
    prices: [
      ['Oil change', '$39'],
      ['Brake check', 'Free'],
      ['Tire rotation', '$25'],
      ['Full detail', '$149'],
      ['Diagnostic', '$89'],
    ],
    review: {
      quote: 'Honest, fast and fair. They showed me the old part and explained everything.',
      who: 'Chris M., driver',
    },
    news: {
      title: 'Get your car ready for the season',
      body: 'A change in the weather is hard on a car. Check your tire pressure, your battery and your wipers this month, and you’ll skip most of the trouble we see on the first cold morning.\n\nShort on time? Stop by. We’ll look it over while you wait.',
    },
  },
  'Finance, legal & insurance': {
    trade: 'Money',
    special: {
      kicker: 'Free this month',
      headline: 'Know where you stand.',
      price: 'Free',
      what: '30-minute review',
      points: ['No cost and no pressure', 'Plain answers', 'In person or by phone'],
    },
    hiring: { roles: 'Associates and client care' },
    tip: {
      title: 'Before we meet',
      headline: '4 papers to gather before tax time',
      steps: ['Bring last year’s return', 'Gather your statements', 'Write down your questions'],
    },
    thanks: 'Thanks for trusting us with your future.',
    visit: 'meeting',
    announce: {
      headline: 'Now taking new clients.',
      sub: 'Book a free first meeting this week.',
    },
    tagline: 'Clear advice. No surprises.',
    prices: [
      ['First meeting', 'Free'],
      ['Annual review', '$150'],
      ['Tax return', '$250'],
      ['Monthly bookkeeping', '$300'],
      ['Hourly advice', '$175'],
    ],
    review: {
      quote: 'They explained everything in plain words and saved us more than they cost.',
      who: 'The Nguyens, clients',
    },
    news: {
      title: 'One thing to do before the year ends',
      body: 'A short review now can save you money and worry later. Look at what changed this year: a new job, a new home, a new member of the family. Each one can change what you owe and what you’re covered for.\n\nWant a second pair of eyes? Book a free 30-minute review.',
    },
  },
  'Education & childcare': {
    trade: 'Learning',
    special: {
      kicker: 'Enrolling now',
      headline: 'A great place to learn and grow.',
      price: 'Free',
      what: 'trial class',
      points: ['Small groups', 'Caring, trained teachers', 'Flexible schedules'],
    },
    hiring: { roles: 'Teachers and assistants' },
    tip: {
      title: 'Before the first day',
      headline: '3 ways to help your child love learning',
      steps: ['Visit together beforehand', 'Pack the night before', 'Keep goodbyes short and sweet'],
    },
    thanks: 'Thanks for trusting us with your family.',
    visit: 'class',
    announce: { headline: 'Enrolling now.', sub: 'A few spots left for this season.' },
    tagline: 'Where learning feels good.',
    prices: [
      ['Trial class', 'Free'],
      ['Single class', '$25'],
      ['Monthly plan', '$120'],
      ['Private lesson', '$60'],
      ['Sibling discount', '10%'],
    ],
    review: {
      quote: 'My daughter can’t wait to go back each week. The teachers truly care.',
      who: 'Priya S., parent',
    },
    news: {
      title: 'What we’re learning this month',
      body: 'This month is all about trying new things. We’re starting a new unit, welcoming a few new faces, and getting ready for a showcase the whole family can come to.\n\nWant to see a class before you sign up? Ask us about a free trial.',
    },
  },
  'Events, food & hospitality': {
    trade: 'Events',
    special: {
      kicker: 'This month only',
      headline: 'Make it one to remember.',
      price: '10% off',
      what: 'your first booking',
      points: ['Dates fill fast', 'Packages made to fit', 'Friendly planning help'],
    },
    hiring: { roles: 'Servers, cooks and event staff' },
    tip: {
      title: 'Before you book',
      headline: '5 questions to ask before your big day',
      steps: [
        'Know your date and your headcount',
        'Set a budget you’re happy with',
        'Share photos of what you love',
      ],
    },
    thanks: 'Thanks for trusting us with your big day.',
    visit: 'booking',
    announce: { headline: 'Now booking.', sub: 'Weekend dates are filling up. Save yours.' },
    tagline: 'Good food. Good times.',
    prices: [
      ['Starter package', '$250'],
      ['Classic package', '$450'],
      ['Premium package', '$750'],
      ['Add an hour', '$100'],
      ['Tasting', 'Free'],
    ],
    review: {
      quote: 'Everything was perfect, and our guests are still talking about it.',
      who: 'Alex and Jordan',
    },
    news: {
      title: 'What’s cooking this month',
      body: 'A new season means new favorites. We’ve added a few things we’re proud of, and the busy dates are already filling up.\n\nPlanning something? Tell us the date and how many are coming, and we’ll send ideas and a price the same day.',
    },
  },
  'Rentals & equipment': {
    trade: 'Rentals',
    special: {
      kicker: 'This month only',
      headline: 'Everything you need, delivered.',
      price: '$25 off',
      what: 'your first rental',
      points: ['Delivery and pickup', 'Clean, tested gear', 'Easy online booking'],
    },
    hiring: { roles: 'Drivers and yard crew' },
    tip: {
      title: 'Before you rent',
      headline: '3 things to measure before you rent',
      steps: ['Know your dates', 'Measure your space', 'Ask about delivery'],
    },
    thanks: 'Thanks for trusting us with your project.',
    visit: 'rental',
    announce: {
      headline: 'Reserve yours.',
      sub: 'Weekends book early. Call to hold your date.',
    },
    tagline: 'Rent it. We’ll bring it.',
    prices: [
      ['Day rental', '$75'],
      ['Weekend rental', '$120'],
      ['Week rental', '$300'],
      ['Delivery', '$40'],
      ['Pickup', 'Included'],
    ],
    review: {
      quote: 'Dropped off on time and picked up without a fuss. It couldn’t be easier.',
      who: 'Tony B., customer',
    },
    news: {
      title: 'Planning a project this month?',
      body: 'The busy season books up early. If you have a date in mind, hold it now: changing it later is easy, and finding a free weekend at the last minute isn’t.\n\nNot sure what you need? Tell us about the job, and we’ll match it to the right gear.',
    },
  },
  'Professional services': {
    trade: 'Business',
    special: {
      kicker: 'Free this month',
      headline: 'Let’s get it off your plate.',
      price: 'Free',
      what: 'first consultation',
      points: ['A clear plan in one call', 'Flat, simple pricing', 'Start this week'],
    },
    hiring: { roles: 'Specialists and coordinators' },
    tip: {
      title: 'Before we talk',
      headline: '3 questions to ask before you hire help',
      steps: [
        'Write down your biggest headache',
        'Know your budget and your deadline',
        'Decide who signs off',
      ],
    },
    visit: 'meeting',
    announce: {
      headline: 'Taking new clients.',
      sub: 'Two openings this month. Let’s talk.',
    },
    tagline: 'We handle it. You get on with your day.',
    prices: [
      ['First consultation', 'Free'],
      ['Starter project', '$500'],
      ['Monthly plan', '$750'],
      ['Rush service', '+20%'],
      ['Hourly work', '$125'],
    ],
    review: {
      quote: 'Fast, clear and easy to work with. They did exactly what they said.',
      who: 'Dana K., owner',
    },
  },
  Retail: {
    trade: 'Shop',
    special: {
      kicker: 'This weekend only',
      headline: 'New arrivals are here.',
      price: '15% off',
      what: 'everything in store',
      points: ['Friday to Sunday', 'In store and online', 'Free gift wrap'],
    },
    hiring: { roles: 'Sales and stock team' },
    tip: {
      title: 'Before you shop',
      headline: '3 ways to shop smarter this season',
      steps: [
        'Make a list of who you’re buying for',
        'Ask us for gift ideas',
        'Check our hours for the week',
      ],
    },
    thanks: 'Thanks for shopping small.',
    announce: { headline: 'Now open.', sub: 'Come see what’s new this week.' },
    tagline: 'Find something you’ll love.',
    prices: [
      ['Gift cards', 'from $25'],
      ['Gift wrap', 'Free'],
      ['Local delivery', '$5'],
      ['Special orders', 'Ask us'],
      ['Returns', '30 days'],
    ],
    review: {
      quote: 'Always something new, and the nicest people behind the counter.',
      who: 'Rosa L., regular',
    },
    news: {
      title: 'New on our shelves this month',
      body: 'We’ve been busy unpacking. There’s a fresh batch of favorites in store, a few things you won’t find anywhere else in town, and gift ideas for every budget.\n\nLooking for something special? Tell us who it’s for, and we’ll help you find it.',
    },
  },
  Community: {
    trade: 'Community',
    special: {
      kicker: 'Join us',
      headline: 'Everyone is welcome.',
      price: 'Free',
      what: 'to come along',
      points: ['Bring a friend', 'Families welcome', 'Coffee is on us'],
    },
    hiring: { roles: 'Volunteers and staff', perks: ['Friendly people', 'Flexible hours', 'Work that matters'] },
    tip: {
      title: 'Ways to help',
      headline: '3 easy ways to give back this month',
      steps: ['Give an hour of your time', 'Share our story', 'Bring a neighbor along'],
    },
    thanks: 'Thank you for standing with us.',
    announce: { headline: 'Join us.', sub: 'This week and every week. Come as you are.' },
    tagline: 'Better together.',
    prices: [
      ['Sunday gathering', 'Free'],
      ['Community meal', 'Free'],
      ['Youth night', 'Free'],
      ['Volunteer day', 'Join us'],
      ['Giving', 'Any amount'],
    ],
    review: {
      quote: 'I came once and found a family. This place changed my year.',
      who: 'A grateful neighbor',
    },
    news: {
      title: 'What’s happening this month',
      body: 'It’s been a full month, and there’s more to come: new faces, a few good stories, and plenty of ways to lend a hand.\n\nWant to get involved? Come to our next gathering, or call us. There’s a place for you.',
    },
  },
};

const lawn: Some = {
  trade: 'Lawn care',
  special: {
    headline: 'The best lawn on the block.',
    price: '$49',
    what: 'first mow',
    points: ['Weekly, or every other week', 'Edging and cleanup included', 'No contract'],
  },
  hiring: { roles: 'Crew members and crew leads' },
  tip: {
    title: 'Before the first frost',
    headline: '3 fall jobs your lawn will thank you for',
    steps: ['Rake leaves before they mat', 'Aerate and overseed', 'Cut a little shorter for winter'],
  },
};
const cleaning: Some = {
  trade: 'Cleaning',
  special: {
    headline: 'Come home to clean.',
    price: '$40 off',
    what: 'your first deep clean',
    points: ['Supplies included', 'The same team every visit', 'Happy, or we come back'],
  },
  hiring: { roles: 'Cleaners and team leads' },
  tip: {
    title: 'Before your cleaner arrives',
    headline: '3 habits that keep a home clean all week',
    steps: [
      'Pick up floors and counters',
      'Point out the spots that bug you',
      'Tell us about pets and alarms',
    ],
  },
};

/** The lines of work with words of their own, over their group's. */
const TRADES: Readonly<Partial<Record<IndustryId, Some>>> = {
  plumbing: {
    trade: 'Plumbing',
    special: {
      headline: 'Clogged drain? Gone today.',
      price: '$89',
      what: 'drain cleaning',
      points: ['Same-day visits, 7 days a week', 'A price before we start', 'Licensed and insured'],
    },
    hiring: { roles: 'Licensed plumbers and apprentices' },
    tip: {
      title: 'Before you call a plumber',
      headline: '5 signs your water heater is about to quit',
      steps: ['Find the shut-off valve', 'Try a plunger first', 'Note where the water is'],
    },
    announce: { headline: 'Same-day repairs.' },
    news: {
      title: 'Get your pipes ready for the first freeze',
      body: 'A hard freeze can split a pipe in one night. Wrap the pipes in your attic and crawl space, unhook your garden hoses, and let a faucet drip when it drops below 28°.\n\nNot sure where your pipes run? We’ll walk the house with you and wrap what needs it, in under an hour.',
    },
  },
  hvac: {
    trade: 'Heating and air',
    special: {
      headline: 'Stay comfortable all season.',
      price: '$79',
      what: 'system tune-up',
      points: ['Same-week visits', 'A price before we start', 'Licensed and insured'],
    },
    hiring: { roles: 'HVAC techs and installers' },
    tip: {
      title: 'Before you call for service',
      headline: '4 signs your system needs a tune-up',
      steps: [
        'Check the thermostat’s batteries',
        'Change the air filter',
        'Make sure every vent is open',
      ],
    },
    announce: {
      headline: 'No heat? We’re on the way.',
      sub: 'Same-day service, 7 days a week.',
    },
  },
  electrical: {
    trade: 'Electrical',
    special: {
      headline: 'Flickering lights? Let’s fix that.',
      price: '$99',
      what: 'home safety check',
    },
    hiring: { roles: 'Licensed electricians and apprentices' },
    tip: {
      title: 'Before you call an electrician',
      headline: '4 signs your panel needs a look',
      steps: [
        'Check the breaker box first',
        'Unplug what’s on that circuit',
        'Never ignore a burning smell',
      ],
    },
  },
  roofing: {
    trade: 'Roofing',
    special: {
      headline: 'Is your roof ready for storm season?',
      price: 'Free',
      what: 'roof inspection',
    },
    hiring: { roles: 'Roofers and crew leads' },
    tip: {
      title: 'After a big storm',
      headline: '5 signs your roof needs attention',
      steps: [
        'Look for missing shingles',
        'Check the attic for damp spots',
        'Take photos before you call',
      ],
    },
  },
  landscaping: lawn,
  lawn_care: lawn,
  house_cleaning: cleaning,
  commercial_cleaning: cleaning,
  pest_control: {
    trade: 'Pest control',
    special: {
      headline: 'Bugs out. For good.',
      price: '$99',
      what: 'first treatment',
      points: ['Safe for kids and pets', 'A free re-treat if they come back', 'No contract'],
    },
    tip: {
      title: 'Before the bugs move in',
      headline: '4 ways pests get into your home',
      steps: [
        'Seal gaps around doors and pipes',
        'Keep firewood away from the house',
        'Fix leaks: pests need water',
      ],
    },
  },
  painting: {
    trade: 'Painting',
    special: {
      headline: 'A fresh coat changes everything.',
      price: '10% off',
      what: 'interior painting',
      points: ['Free help with colors', 'Furniture moved and covered', 'Clean lines and a clean site'],
    },
    hiring: { roles: 'Painters and crew leads' },
    tip: {
      title: 'Before the painters come',
      headline: '3 things to do before you paint a room',
      steps: [
        'Pick your colors in daylight',
        'Take the pictures off the walls',
        'Clear a path to each room',
      ],
    },
  },
};

const over = (base: LineWords, some: Some | undefined): LineWords => {
  if (!some) return base;
  const out: Record<string, unknown> = { ...base };
  for (const [key, value] of Object.entries(some)) {
    const was = (base as unknown as Record<string, unknown>)[key];
    out[key] =
      value && typeof value === 'object' && !Array.isArray(value) && was && typeof was === 'object'
        ? { ...was, ...value }
        : value;
  }
  return out as unknown as LineWords;
};

/** The group a line of work is in; null when it isn't known. */
export const lineGroupOf = (industry: string | null | undefined): IndustryGroupName | null =>
  findIndustry(industry)?.group ?? null;

/** What the templates say for a line of work: its own words, over its group's, over the plain ones. */
export function lineWordsFor(industry: string | null | undefined): LineWords {
  const group = lineGroupOf(industry);
  const grouped = over(PLAIN, group ? GROUPS[group] : undefined);
  return over(grouped, industry ? TRADES[industry as IndustryId] : undefined);
}
