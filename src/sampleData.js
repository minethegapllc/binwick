// Made-up sample data: a rackmount enclosure BOM and a small parts library.
// Loaded the first time the app opens, when nothing has been saved yet.
import { uid } from "./domain/bomTree.js";

function part(pn, desc, qty, material, vendor, cost, notes) {
  return { id: uid("p"), type: "part", pn, desc, rev: "A", qty, material, vendor, cost, notes };
}
function asm(pn, desc, qty, children, notes = "") {
  return {
    id: uid("a"), type: "assembly", pn, desc, rev: "A", qty, material: "", vendor: "", cost: 0, notes,
    collapsed: false, children,
  };
}

// ---- Sample product: rackmount sheet-metal electronics enclosure ----
const tree = asm(
  "ENC-2000",
  "Rackmount Enclosure Assembly, 2U",
  1,
  [
    asm("SA-2010", "Chassis Weldment Sub-Assembly", 1, [
      part("FAB-1001", "Base Pan, 16ga CRS", 1, "CRS 16ga, zinc plate", "Acme Fab", 42.5, "Form per dwg FAB-1001"),
      part("FAB-1002", "Side Panel, Left", 1, "CRS 16ga, zinc plate", "Acme Fab", 18.75, ""),
      part("FAB-1003", "Side Panel, Right", 1, "CRS 16ga, zinc plate", "Acme Fab", 18.75, ""),
      part("FAB-1004", "Rear Panel", 1, "CRS 16ga, zinc plate", "Acme Fab", 22.10, "DB connector cutouts"),
      part("CLN-0440", "Self-Clinching Nut, #4-40", 12, "Steel, zinc", "Acme Clinch", 0.11, "Press in before plating"),
      part("CLN-0632", "Self-Clinching Standoff, #6-32 x .250", 8, "Steel, zinc", "Acme Clinch", 0.34, "Press in before plating"),
    ], "Spot-welded, then plated"),

    asm("SA-2020", "Front Bezel Sub-Assembly", 1, [
      part("FAB-1010", "Front Panel, Brushed Al", 1, "6061-T6, clear anodize", "Acme Fab", 56.00, "Brush finish before anodize"),
      part("CUS-9001", "OLED Display Module, 2.4in", 1, "—", "Customer Supplied", 0, "Customer hardware — kit"),
      part("HW-3050", "Membrane Switch Overlay", 1, "Polyester", "Acme Graphics", 9.40, "PSA backing"),
      part("CLN-0440", "Self-Clinching Nut, #4-40", 6, "Steel, zinc", "Acme Clinch", 0.11, "Press in before plating"),
      part("HW-2210", "Pan Head Screw, #4-40 x .375", 6, "SS 18-8", "Acme Bolt", 0.06, ""),
    ]),

    asm("SA-2030", "Power Supply Sub-Assembly", 1, [
      part("CUS-9010", "AC-DC Power Supply, 150W", 1, "—", "Customer Supplied", 0, "Customer hardware"),
      part("FAB-1020", "PSU Mounting Bracket", 1, "CRS 18ga, zinc plate", "Acme Fab", 14.25, ""),
      part("HW-2220", "Pan Head Screw, #6-32 x .500", 4, "SS 18-8", "Acme Bolt", 0.07, ""),
      part("HW-2410", "Split Lock Washer, #6", 4, "SS 18-8", "Acme Bolt", 0.02, ""),
      part("HW-5100", "Cable Tie, 4in", 6, "Nylon 6/6", "Acme Supply", 0.03, ""),
    ]),

    part("FAB-1030", "Top Cover, Vented", 1, "CRS 16ga, zinc plate", "Acme Fab", 31.40, "Louver pattern per dwg"),
    part("HW-2230", "Flat Head Screw, #6-32 x .375", 10, "SS 18-8, black ox", "Acme Bolt", 0.08, "Cover attach"),
    part("HW-4010", "Rubber Foot, adhesive", 4, "EPDM", "Acme Supply", 0.22, "Bottom corners"),
    part("LBL-7001", "Serial / Rating Label", 1, "Polyester, perm adh", "Acme Labels", 0.85, "Apply to rear panel"),
  ],
  "Top-level shippable assembly"
);

// ---- Parts library, grouped by category ----
// Each item is a template; dragging it into the BOM creates a fresh line.
const lib = (pn, desc, material, vendor, cost, notes) => part(pn, desc, 1, material, vendor, cost, notes);
const libAsm = (pn, desc, children, notes) => asm(pn, desc, 1, children, notes);

const library = [
  {
    id: "cat-clinch",
    name: "Clinch Fasteners",
    items: [
      lib("CLN-0440", "Self-Clinching Nut, #4-40", "Steel, zinc", "Acme Clinch", 0.11, "Press in before plating"),
      lib("CLN-0632", "Self-Clinching Standoff, #6-32 x .250", "Steel, zinc", "Acme Clinch", 0.34, "Press in before plating"),
      lib("CLN-0832", "Self-Clinching Nut, #8-32", "Steel, zinc", "Acme Clinch", 0.13, "Press in before plating"),
      lib("CLN-1024", "Self-Clinching Stud, #10-24 x .500", "Steel, zinc", "Acme Clinch", 0.41, "Press in before plating"),
      lib("CLN-M3SO", "Self-Clinching Standoff, M3 x 6mm", "Steel, zinc", "Acme Clinch", 0.29, "Press in before plating"),
      lib("CLN-0440F", "Flush Nut, #4-40", "SS 300", "Acme Clinch", 0.18, "Press in before plating"),
    ],
  },
  {
    id: "cat-hw",
    name: "Hardware",
    items: [
      lib("HW-2210", "Pan Head Screw, #4-40 x .375", "SS 18-8", "Acme Bolt", 0.06, ""),
      lib("HW-2220", "Pan Head Screw, #6-32 x .500", "SS 18-8", "Acme Bolt", 0.07, ""),
      lib("HW-2230", "Flat Head Screw, #6-32 x .375", "SS 18-8, black ox", "Acme Bolt", 0.08, ""),
      lib("HW-2410", "Split Lock Washer, #6", "SS 18-8", "Acme Bolt", 0.02, ""),
      lib("HW-2420", "Flat Washer, #6", "SS 18-8", "Acme Bolt", 0.02, ""),
      lib("HW-4010", "Rubber Foot, adhesive", "EPDM", "Acme Supply", 0.22, ""),
      lib("HW-5100", "Cable Tie, 4in", "Nylon 6/6", "Acme Supply", 0.03, ""),
      lib("HW-3050", "Membrane Switch Overlay", "Polyester", "Acme Graphics", 9.40, "PSA backing"),
    ],
  },
  {
    id: "cat-cust",
    name: "Customer Hardware",
    items: [
      lib("CUS-9001", "OLED Display Module, 2.4in", "—", "Customer Supplied", 0, "No charge — customer kit"),
      lib("CUS-9010", "AC-DC Power Supply, 150W", "—", "Customer Supplied", 0, "No charge — customer kit"),
      lib("CUS-9020", "Main PCBA", "—", "Customer Supplied", 0, "No charge — customer kit"),
      lib("CUS-9030", "Wire Harness, Internal", "—", "Customer Supplied", 0, "No charge — customer kit"),
    ],
  },
  {
    id: "cat-fab",
    name: "Fabricated Parts",
    items: [
      lib("FAB-1001", "Base Pan, 16ga CRS", "CRS 16ga, zinc plate", "Acme Fab", 42.5, ""),
      lib("FAB-1020", "PSU Mounting Bracket", "CRS 18ga, zinc plate", "Acme Fab", 14.25, ""),
      lib("FAB-1030", "Top Cover, Vented", "CRS 16ga, zinc plate", "Acme Fab", 31.40, ""),
      lib("FAB-1040", "Card Guide Rail", "6061-T6, clear anodize", "Acme Fab", 8.75, ""),
      lib("FAB-1050", "EMI Gasket Strip", "Beryllium copper", "Acme Supply", 3.20, ""),
    ],
  },
  {
    id: "cat-lbl",
    name: "Labels & Misc",
    items: [
      lib("LBL-7001", "Serial / Rating Label", "Polyester, perm adh", "Acme Labels", 0.85, ""),
      lib("LBL-7002", "ESD Warning Label", "Polyester", "Acme Labels", 0.30, ""),
      lib("MISC-8001", "Thermal Pad, 20x20mm", "Silicone", "Acme Supply", 0.65, ""),
    ],
  },
  {
    id: "cat-sub",
    name: "Subassemblies",
    items: [
      libAsm("SA-1000", "DIN Rail Kit", [
        lib("FAB-2001", "DIN Rail, 110mm", "Steel, zinc", "Acme Electric", 2.10, ""),
        lib("HW-2220", "Pan Head Screw, #6-32 x .500", "SS 18-8", "Acme Bolt", 0.07, ""),
        lib("CLN-0632", "Self-Clinching Standoff, #6-32 x .250", "Steel, zinc", "Acme Clinch", 0.34, ""),
      ], "Reusable mounting kit"),
      libAsm("SA-1100", "Fan Tray", [
        lib("CUS-9040", "Axial Fan, 60mm", "—", "Customer Supplied", 0, "Customer kit"),
        lib("FAB-2010", "Fan Bracket", "CRS 18ga, zinc", "Acme Fab", 6.40, ""),
        lib("HW-2410", "Split Lock Washer, #6", "SS 18-8", "Acme Bolt", 0.02, ""),
        lib("HW-5100", "Cable Tie, 4in", "Nylon 6/6", "Acme Supply", 0.03, ""),
      ], "Reusable cooling subassembly"),
    ],
  },
];

export const sampleDoc = { tree, library };
