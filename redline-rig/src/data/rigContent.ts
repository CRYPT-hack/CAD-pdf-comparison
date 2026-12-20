import type { Waypoint } from "../types/app";
export const zones: Waypoint[] = [
  {
    name: "Approach & Helideck",
    eye: [56, 43, 89],
    look: [0, 29, 0],
    pin: {
      at: [-16, 32, 0],
      tag: "HD-01 · Ø22.0 M",
      detail:
        "The landing circle and its support frame keep the same footprint. The crane opposite has a longer working reach.",
      diffs: [
        {
          id: "CR-01",
          change: "Crane boom extended",
          before: "18.0 m",
          after: "20.0 m",
          delta: "+2 m",
        },
      ],
    },
  },
  {
    name: "Main Deck & Pipe Rack",
    eye: [22, 22.8, 22],
    look: [11, 21, 9],
    pin: {
      at: [11, 21.3, 10.5],
      tag: "PR-2 · PIPE RACK",
      detail:
        "The upper service line moves towards the deck edge. A new vertical support holds the revised run.",
      diffs: [
        {
          id: "PR-2",
          change: "Pipe shifted outboard",
          before: "9.70 m",
          after: "10.30 m",
          delta: "+600 mm",
        },
        {
          id: "PS-6",
          change: "Support added",
          before: "None",
          after: "1 post",
          delta: "+1",
        },
      ],
    },
  },
  {
    name: "Living Quarters & Bulkhead Walls",
    eye: [-11, 23.6, 25],
    look: [-12, 23, 10.5],
    pin: {
      at: [-8, 21, 11.3],
      tag: "W-04 · BULKHEAD",
      detail:
        "The exterior wall moves towards the walkway. The wider access door now takes up another 300 mm of wall space.",
      diffs: [
        {
          id: "W-04",
          change: "Wall shifted outboard",
          before: "10.76 m",
          after: "11.00 m",
          delta: "+240 mm",
        },
        {
          id: "D-04",
          change: "Door opening widened",
          before: "900 mm",
          after: "1,200 mm",
          delta: "+300 mm",
        },
      ],
    },
  },
  {
    name: "Drilling Floor & Derrick Core",
    eye: [10, 29, 11],
    look: [4, 40, 1],
    pin: {
      at: [4, 38.7, 1.24],
      tag: "D-07 · LATTICE",
      detail:
        "A diagonal member changes direction across the front bay. Follow the dashed diagonal to see the previous connection.",
      diffs: [
        {
          id: "D-07",
          change: "Brace reversed",
          before: "Falling",
          after: "Rising",
          delta: "1 bay",
        },
      ],
    },
  },
  {
    name: "Control Deck & Inspection Exit",
    eye: [-60, 48, 82],
    look: [0, 28, 0],
    pin: {
      at: [-10, 29, 11],
      tag: "C-01 · CONTROL",
      detail:
        "The control deck overlooks the working area. Its glazing and elevation remain unchanged. Use the rail to revisit the other zones.",
      diffs: [],
    },
  },
];
