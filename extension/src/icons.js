// Simple line icons, drawn for this app. All on a 24 by 24 grid.
const PATHS = {
  tiktok: '<path d="M10 18a3 3 0 1 1-3-3h3zM10 18V5l8-1v4l-8 1"/>',
  instagram: '<rect x="4" y="6" width="16" height="13" rx="3"/><circle cx="12" cy="12.5" r="3.2"/><path d="M9 6l1-2h4l1 2"/>',
  x: '<path d="M5 5l14 14M19 5L5 19"/>',
  youtube: '<rect x="3" y="6" width="18" height="12" rx="3"/><path d="M10.5 9.5v5l4-2.5z"/>',
  reddit: '<path d="M4 6h16v10h-8l-5 4v-4H4zM8 10h8M8 13h5"/>',
  sent: '<path d="M4 5h12v8H9l-3 3v-3H4zM19 9h1v8h-2v3l-3-3h-5"/>',
  play: '<path d="M8 5l11 7-11 7z"/>',
  account: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-9 16-9 16 0"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.500 9.500c0-3 5-3 5 0 0 2-2.500 2-2.500 4M12 16.500v.1"/>',
  data: '<path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6zM9 12l2 2 4-4"/>',
  hate: '<path d="M12 4l9 16H3zM12 10v4M12 17v.1"/>',
  looksmax: '<path d="M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4"/><circle cx="12" cy="11" r="3"/><path d="M8 17c1-2 7-2 8 0"/>',
  misogyny: '<circle cx="12" cy="8.5" r="4.5"/><path d="M12 13v8M9 17.5h6"/>',
  misandry: '<circle cx="10" cy="14" r="5"/><path d="M14 10l6-6M15 4h5v5"/>',
  toxic: '<path d="M10 3h4M11 3v6l-5 9c-1 2 0 3 2 3h8c2 0 3-1 2-3l-5-9V3M8 15h8"/>',
  terror: '<circle cx="11" cy="14" r="6"/><path d="M15 9l3-3M18 3v2M21 6h-2"/>',
  religion: '<path d="M12 3v18M7 8h10"/>',
  lgbt: '<path d="M12 20C2 13 5 4 12 9c7-5 10 4 0 11z"/>',
  ableism: '<circle cx="11" cy="4.5" r="1.5"/><path d="M11 8v6h5l2 5M9 11a5 5 0 1 0 6 7"/>',
  overstay: '<circle cx="12" cy="12" r="8"/><path d="M12 7v5l3 2"/>',
  illegalwork: '<rect x="3" y="8" width="18" height="11" rx="2"/><path d="M9 8V5h6v3M3 13h18"/>',
  visafraud: '<rect x="5" y="3" width="14" height="18" rx="2"/><circle cx="12" cy="10" r="3"/><path d="M9 17h6"/>',
  hostile: '<path d="M5 21V4h13l-3 4 3 4H5"/>',
  drugs: '<rect x="3" y="9" width="18" height="7" rx="3.5" transform="rotate(-40 12 12.5)"/><path d="M9.8 9.8l4.5 5.4"/>',
  theft: '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M3 10h18M7 14h4"/>',
  weapons: '<circle cx="12" cy="12" r="6"/><path d="M12 3v5M12 16v5M3 12h5M16 12h5"/>',
  gangs: '<circle cx="8" cy="9" r="3"/><circle cx="16" cy="9" r="3"/><path d="M3 19c0-6 10-6 10 0M13 15c3-2 8 0 8 4"/>',
  threats: '<path d="M13 3L5 14h6l-1 7 8-11h-6z"/>',
  hacking: '<path d="M8 8l-4 4 4 4M16 8l4 4-4 4M14 5l-4 14"/>',
  driving: '<path d="M4 16v-4l2-5h12l2 5v4zM4 12h16"/><circle cx="8" cy="17" r="2"/><circle cx="16" cy="17" r="2"/>',
  animals: '<circle cx="7" cy="9" r="1.6"/><circle cx="12" cy="6.5" r="1.6"/><circle cx="17" cy="9" r="1.6"/><path d="M12 11c-3 0-6 7-3 8 2 .6 4 .6 6 0 3-1 0-8-3-8z"/>',
  employer: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-9 16-9 16 0M12 13v4"/>',
  skiving: '<path d="M4 8h7l-7 8h7M14 5h6l-6 6h6"/>',
  leaks: '<path d="M12 3c5 6 6 9 6 11a6 6 0 0 1-12 0c0-2 1-5 6-11z"/>',
  dishonest: '<path d="M6 3h9l4 4v14H6zM10 11l5 5M15 11l-5 5"/>',
  bullying: '<path d="M4 10v4h3l8 4V6l-8 4zM18 9c1.500 2 1.500 4 0 6"/>',
  sexual: '<path d="M12 3c1 4 6 6 6 11a6 6 0 0 1-12 0c0-2 1-3 2-4 0 2 1 3 2 3 1-3-1-6 2-10z"/>',
  drinking: '<path d="M6 8h9v12H6zM15 11h4v6h-4M6 8c0-4 9-4 9 0"/>',
  gambling: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8.500 8.500v.1M15.500 8.500v.1M12 12v.1M8.500 15.500v.1M15.500 15.500v.1"/>',
  language: '<path d="M4 5h16v11h-7l-4 4v-4H4zM8.500 10.500v.1M12 10.500v.1M15.500 10.500v.1"/>',
  conspiracy: '<path d="M12 4l9 16H3z"/><circle cx="12" cy="14" r="2"/>',
  underage: '<path d="M6 4h12l-6 8zM12 12v7M8.5 20h7"/>',
  runaway: '<path d="M4 20V4h9v16M4 20h9M16 8l4 4-4 4M20 12h-9"/>',
  politics: '<path d="M4 20h16M6 20v-8M10 20v-8M14 20v-8M18 20v-8M3 9l9-5 9 5z"/>',
  other: '<path d="M4 5h16v11h-7l-4 4v-4H4zM12 8v3M12 13.5v.1"/>',
  watch: '<path d="M2 12c5-8 15-8 20 0-5 8-15 8-20 0z"/><circle cx="12" cy="12" r="3"/>',
};

export function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = PATHS[name] ?? PATHS.other;
  return svg;
}
