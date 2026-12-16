// City Club Linen — business settings. Edit this file to add a building.
export const TIME_ZONE = "Africa/Johannesburg";

export const BUILDINGS = [
  "Albert", "Wex", "City Club", "City Club Signature", "City Club Reserve", "Port View",
  "Hotel Bruxelles", "Plein", "Braemar", "Milner", "York", "Tall Tree", "Riverlands",
  "Argyle", "Harbour View",
];

// short codes used in sheet references, e.g. ALB-001
export const CODES = {
  Albert: "ALB", Wex: "WEX", "City Club": "CC", "City Club Signature": "CCS", "City Club Reserve": "CCR", "Port View": "PV",
  "Hotel Bruxelles": "HB", Plein: "PLN", Braemar: "BRM", Milner: "MIL", York: "YRK", "Tall Tree": "TT", Riverlands: "RIV",
  Argyle: "ARG", "Harbour View": "HV",
};

// starting linen types — managers can change names and replacement costs in Settings
export const DEFAULT_TYPES = [
  ["queen", "Sheets"], ["duvet", "Covers"], ["pillow", "Pillowcases"],
  ["bath", "Bath towels"], ["hand", "Hand towels"], ["mat", "Bath mats"],
].map(([id, name]) => ({ id, name, cost: 0 }));

export const REASONS = ["Missing on checkout", "Guest shortage", "Damaged (returned)", "Other"];
// when less comes back than went out, the receiver must say why
export const SHORT_REASONS = [
  "More coming later today", "Missing in room — reported per apartment", "Damaged or stained — kept back",
  "Guest still in the room (late checkout / extended stay)", "Returned at another building", "Issued too many by mistake", "Other",
];
export const NOT_A_LOSS = "Damaged (returned)"; // damaged linen is still handed back, so it is in the returns
