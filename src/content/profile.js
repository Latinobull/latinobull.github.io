// Everything a visitor reads about you lives in this folder.
// Edit the text here; the hall, the screen on stage and the printed program all update from it.

export const profile = {
  name: 'Donnahue George',
  firstName: 'Donnahue',
  lastName: 'George',
  nickname: 'DJ',
  role: 'Strategic Project Lead',
  focus: 'AI data programs',
  tagline: 'Strategic Project Lead · AI data programs · Percussionist',
  oneLiner: 'Strategic Project Lead for AI data programs. Percussionist. Builder. Based in New York City.',
  location: 'New York City',
};

// The About story. Each chapter appears as you walk down the aisle; `range` is the stretch of
// aisle (distance from the stage, in metres) where the chapter is showing.
export const chapters = [
  {
    id: 'welcome',
    kicker: "Tonight's program",
    title: 'Donnahue George',
    screenLines: ['Donnahue', 'George'],
    screenSub: 'Strategic Project Lead · AI data programs · Percussionist',
    body: 'Strategic Project Lead for AI data programs. Percussionist. Builder. Based in New York City.',
    facts: [],
    range: [27.2, 99],
  },
  {
    id: 'overture',
    kicker: 'Overture',
    title: 'Who I am',
    screenLines: ['Who I am'],
    screenSub: 'I lead the people, specs and tooling behind AI training data.',
    body: 'I lead AI data programs: the people, specifications and tooling behind the coding and multimodal datasets that models learn from. I got here by way of the practice room and the classroom, and I still work like a musician. Listen first, keep time, make the ensemble sound better.',
    facts: ['AI data programs', 'New York City', 'Remote or NYC'],
    range: [21.8, 27.2],
  },
  {
    id: 'act-1',
    kicker: 'Act I',
    title: 'The percussionist',
    screenLines: ['The', 'percussionist'],
    screenSub: 'Brooklyn College · Juilliard · United Nations Orchestra',
    body: 'More than 15 years behind the instruments. I studied at Brooklyn College and Juilliard and have performed with the United Nations Orchestra. Ensemble playing is where I learned to prepare relentlessly and stay calm when the tempo changes.',
    facts: ['15+ years of percussion', 'Brooklyn College · Juilliard', 'United Nations Orchestra'],
    range: [16.4, 21.8],
  },
  {
    id: 'act-2',
    kicker: 'Act II',
    title: 'The developer and instructor',
    screenLines: ['The developer', 'and instructor'],
    screenSub: 'Full-stack development · 2,000+ students advised · 40-person team led',
    body: 'Then came code. I worked as a full-stack developer and instructor, advised more than 2,000 prospective students, and led a 40-person development team. Teaching made me good at explaining hard things simply, which turned out to be most of the job.',
    facts: ['Full-stack development', '2,000+ students advised', '40-person dev team led'],
    range: [11, 16.4],
  },
  {
    id: 'act-3',
    kicker: 'Act III',
    title: 'The project lead',
    screenLines: ['The', 'project lead'],
    screenSub: 'Scale AI · AI Consultant, then Strategic Project Lead',
    body: 'At Scale AI I started as an AI Consultant in 2024 and grew into Strategic Project Lead on two benchmark programs: SWEAP, the coding work behind SWE-Bench Pro, and RLI, the Remote Labor Index. Day to day that meant coordinating contributors and reviewers, building dashboards in Snowflake and Redash, and automating workflows with Apps Script.',
    facts: ['Scale AI, from 2024', 'SWEAP · SWE-Bench Pro', 'RLI · Remote Labor Index'],
    range: [5.4, 11],
  },
  {
    id: 'finale',
    kicker: 'Finale',
    title: 'The stage is yours',
    screenLines: ['The stage', 'is yours'],
    screenSub: 'Projects at the DJ booth · Contact at the marimba',
    body: 'I am looking for Strategic Project Lead, AI Product Manager and Technical Program Manager roles, remote or in New York City. Step up: the DJ booth holds my projects, and the marimba holds my contact details.',
    facts: ['Strategic Project Lead', 'AI Product Manager', 'Technical Program Manager'],
    range: [-99, 5.4],
  },
];

export function chapterIndexForZ(z) {
  for (let i = 0; i < chapters.length; i++) {
    const [lo, hi] = chapters[i].range;
    if (z >= lo && z < hi) return i;
  }
  return chapters.length - 1;
}
