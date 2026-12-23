// Contact details shown on the marimba's music stand and in the printed program.
// An item with `href: null` is hidden everywhere until you fill it in.

export const contact = [
  {
    id: 'email',
    label: 'Email',
    value: 'donnahuegjr@gmail.com',
    href: 'mailto:donnahuegjr@gmail.com',
  },
  {
    id: 'linkedin',
    label: 'LinkedIn',
    value: 'linkedin.com/in/donnahuegeorge',
    href: 'https://www.linkedin.com/in/donnahuegeorge',
  },
  {
    id: 'github',
    label: 'GitHub',
    value: 'github.com/Latinobull',
    href: 'https://github.com/Latinobull',
  },
  {
    id: 'resume',
    label: 'Résumé',
    // The file is public/resume.pdf. To update it, replace that file. `download` is the name it saves as.
    value: 'Download PDF',
    href: './resume.pdf',
    download: 'Donnahue_George_Resume.pdf',
  },
];

export const visibleContact = () => contact.filter((c) => c.href);

// The short phrase printed on the music stand. Play it on the marimba for an ovation.
// It opens with D and G, your initials. MIDI note numbers: 62 = D4.
export const encore = [
  { midi: 62, name: 'D' },
  { midi: 67, name: 'G' },
  { midi: 69, name: 'A' },
  { midi: 71, name: 'B' },
  { midi: 74, name: 'D' },
  { midi: 71, name: 'B' },
  { midi: 69, name: 'A' },
  { midi: 67, name: 'G' },
];
