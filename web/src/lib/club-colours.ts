/**
 * Flat colour cues beside a club name.
 * One or two solid colours. Not a crest, a badge, or a copied mark.
 * The printed name stays the label. An unknown name gets no cue.
 */

const HEX = /^#[0-9a-f]{6}$/;

const CUES: Record<string, readonly string[]> = {
  Arsenal: ["#db1a1a", "#f7f4ee"],
  "Aston Villa": ["#6b1c36", "#7eb6dc"],
  Bournemouth: ["#d2122e", "#1c1c1c"],
  Brentford: ["#d2122e", "#f7f4ee"],
  Brighton: ["#0057b8", "#f7f4ee"],
  Burnley: ["#6c1d45", "#6baed6"],
  Chelsea: ["#034694"],
  Coventry: ["#6cb4ee"],
  "Crystal Palace": ["#1b458f", "#c4122e"],
  Everton: ["#274488"],
  Fulham: ["#1c1c1c", "#f7f4ee"],
  Hull: ["#f5a000", "#1c1c1c"],
  Ipswich: ["#3a5aab", "#f7f4ee"],
  Leeds: ["#f0c400", "#f7f4ee"],
  Leicester: ["#0053a0"],
  Liverpool: ["#c8102e"],
  Luton: ["#f78f1e", "#002d62"],
  "Man City": ["#6cabdd"],
  "Man United": ["#da291c"],
  Newcastle: ["#1c1c1c", "#f7f4ee"],
  "Nott'm Forest": ["#dd1a1a"],
  "Sheffield United": ["#ee2737", "#f7f4ee"],
  Southampton: ["#d71920", "#f7f4ee"],
  Sunderland: ["#eb172b", "#f7f4ee"],
  Tottenham: ["#132257", "#f7f4ee"],
  "West Ham": ["#7a263a", "#1bb1e7"],
  Wolves: ["#fdb913", "#1c1c1c"],
};

/** Longer source names that the ledger shortens. */
const ALIASES: Record<string, string> = {
  "Arsenal FC": "Arsenal",
  "Aston Villa FC": "Aston Villa",
  "AFC Bournemouth": "Bournemouth",
  "Brentford FC": "Brentford",
  "Brighton & Hove Albion": "Brighton",
  "Brighton & Hove Albion FC": "Brighton",
  "Burnley FC": "Burnley",
  "Chelsea FC": "Chelsea",
  "Coventry City": "Coventry",
  "Coventry City FC": "Coventry",
  "Crystal Palace FC": "Crystal Palace",
  "Everton FC": "Everton",
  "Fulham FC": "Fulham",
  "Hull City": "Hull",
  "Hull City AFC": "Hull",
  "Ipswich Town": "Ipswich",
  "Ipswich Town FC": "Ipswich",
  "Leeds United": "Leeds",
  "Leeds United FC": "Leeds",
  "Leicester City": "Leicester",
  "Leicester City FC": "Leicester",
  "Liverpool FC": "Liverpool",
  "Luton Town": "Luton",
  "Luton Town FC": "Luton",
  "Manchester City": "Man City",
  "Manchester City FC": "Man City",
  "Manchester United": "Man United",
  "Manchester United FC": "Man United",
  "Newcastle United": "Newcastle",
  "Newcastle United FC": "Newcastle",
  "Nottingham Forest": "Nott'm Forest",
  "Nottingham Forest FC": "Nott'm Forest",
  "Sheffield United FC": "Sheffield United",
  "Southampton FC": "Southampton",
  "Sunderland AFC": "Sunderland",
  "Tottenham Hotspur": "Tottenham",
  "Tottenham Hotspur FC": "Tottenham",
  "West Ham United": "West Ham",
  "West Ham United FC": "West Ham",
  "Wolverhampton Wanderers": "Wolves",
  "Wolverhampton Wanderers FC": "Wolves",
};

export function clubColours(name: string): readonly string[] | null {
  const key = ALIASES[name] ?? name;
  const colours = CUES[key];
  if (!colours || colours.length < 1 || colours.length > 2) return null;
  if (colours.some((colour) => !HEX.test(colour))) return null;
  return colours;
}
