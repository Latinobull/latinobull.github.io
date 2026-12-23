// What each groove is called on the sleeves and in the liner notes. Kept apart from styles.js
// (the grooves themselves) so the page does not have to load the whole studio to print a name.
// The keys match STYLES in styles.js and the `track` of each project.

export const STYLE_NAMES = {
  breaks: 'Breakbeat',
  house: 'House',
  techno: 'Techno',
  funk: 'Funk',
  synthwave: 'Synthwave',
  lofi: 'Lo-fi',
  trap: 'Trap',
  garage: 'UK garage',
  boombap: 'Boom bap',
  afro: 'Amapiano',
};

export const styleName = (track) => STYLE_NAMES[track] || STYLE_NAMES.house;
