// City Club Linen — business settings. Edit this file to add a building.
export const TIME_ZONE = "Africa/Johannesburg";

export const BUILDINGS = [
  "Albert", "Wex", "City Club", "City Club Signature", "City Club Reserve", "Port View",
  "Hotel Bruxelles", "Plein", "Braemar", "Milner", "York", "Tall Tree",
];

// short codes used in sheet references, e.g. ALB-001
export const CODES = {
  Albert: "ALB", Wex: "WEX", "City Club": "CC", "City Club Signature": "CCS", "City Club Reserve": "CCR", "Port View": "PV",
  "Hotel Bruxelles": "HB", Plein: "PLN", Braemar: "BRM", Milner: "MIL", York: "YRK", "Tall Tree": "TT",
};

// starting linen types — managers can change names and replacement costs in Settings
export const DEFAULT_TYPES = [
  ["queen", "Queen sheets"], ["duvet", "Duvet covers"], ["pillow", "Pillowcases"],
  ["bath", "Bath towels"], ["hand", "Hand towels"], ["mat", "Bath mats"],
].map(([id, name]) => ({ id, name, cost: 0 }));

export const REASONS = ["Missing on checkout", "Guest shortage", "Damaged (returned)", "Other"];
export const NOT_A_LOSS = "Damaged (returned)"; // damaged linen is still handed back, so it is in the returns
