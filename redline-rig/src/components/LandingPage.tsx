import { ArrowRight, ArrowUpRight, Box, ScanLine, Layers3 } from "lucide-react";
import BrandLogo from "./BrandLogo";
import DraftingTableHero from "./DraftingTableHero";
import "../styles/landing.css";
const descriptions = [
  [
    "Original drawing",
    "Start with the approved plans. See the dimensions and structure before any changes.",
  ],
  [
    "Revised drawing",
    "Explore the updated design from the same viewpoint, down to individual fittings.",
  ],
  [
    "Redline review",
    "See additions in red and earlier positions in dashed blue. Check the measurements in context.",
  ],
];
function Sketch({ stage }: { stage: number }) {
  return (
    <svg
      className="sketch"
      viewBox="0 0 100 80"
      stroke="#1b365d"
      fill="none"
      strokeWidth="1.35"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path fill="#f2f5fa" d="M5 52 49 28 94 50 51 74Z" />
      <path
        d="M5 52v3l46 22 43-24v-3M51 74v3M12 49l47 21M23 43l45 22M33 37l45 22M42 32l46 22M16 58l45-24M28 63l45-23M40 69l45-23"
        opacity=".34"
      />
      <path d="M14 48V25L49 6l37 18v23L49 29z" fill="#fff" />
      <path d="M14 25l4 2 31-17 33 16 4-2M18 27v19m31-36v19m33-3v21M23 36l10-6v8l-10 6zM55 18l18 9v7l-18-9zM64 22v8" />
      {stage === 2 && (
        <path strokeDasharray="3 2" stroke="#2563eb" d="M34 38v-17L54 31v17z" />
      )}
      <path
        stroke={stage === 2 ? "#d92d20" : undefined}
        fill={stage === 2 ? "#fff1ee" : "white"}
        d={
          stage ? "M32 38V17l28 14v22L48 47V33l-8-4v14Z" : "M32 38V17l22 11v22Z"
        }
      />
      <path
        d={
          stage
            ? "M32 17l4-2 28 14v22l-4 2V31l4-2"
            : "M32 17l4-2 22 11v22l-4 2V28l4-2"
        }
        stroke={stage === 2 ? "#d92d20" : undefined}
        fill="white"
      />
      {stage === 2 && (
        <path
          d="M24 23Q17 16 26 14Q23 5 34 8Q43 2 47 11Q56 5 59 15Q70 12 70 23Q81 25 73 34Q81 41 72 45Q75 56 65 55Q61 66 52 57Q42 62 41 53Q30 56 31 47Q20 47 24 39Q14 31 24 23Z"
          stroke="#d92d20"
        />
      )}
    </svg>
  );
}
export default function LandingPage({ start }: { start: () => void }) {
  return (
    <div className="landing" id="overview">
      <header>
        <div className="frame flex items-center justify-between">
          <a href="#overview">
            <BrandLogo />
          </a>
          <nav className="flex items-center">
            <a href="#overview">Overview</a>
            <a href="#how">How It Works</a>
            <a href="#capabilities">Capabilities</a>
          </nav>
          <button className="action" onClick={start}>
            Start Experience <ArrowUpRight size={17} />
          </button>
        </div>
      </header>
      <main>
        <section className="hero frame">
          <div className="intro">
            <p className="eyebrow">AutoCAD revision comparison</p>
            <h1>
              Every change,
              <br />
              <span>in plain sight.</span>
            </h1>
            <p className="lead">
              Compare original and revised CAD drawings on a 3D offshore
              platform. See exactly what moved, what’s new and what’s gone.
            </p>
            <button className="action primary" onClick={start}>
              Start Experience <ArrowRight size={20} />
            </button>
          </div>
          <div className="art">
            <DraftingTableHero start={start} />
          </div>
        </section>
        <section id="how" className="frame steps">
          {descriptions.map(([h, t], i) => (
            <article key={h}>
              <div className="flex items-center justify-between">
                <Sketch stage={i} />
                <span className={"rev r" + i}>
                  {["REV A", "REV B", "A / B"][i]}
                </span>
              </div>
              <h2>{h}</h2>
              <p>{t}</p>
            </article>
          ))}
        </section>
        <section id="capabilities" className="frame info">
          <div>
            <p className="eyebrow">Inside the platform</p>
            <h2>
              Five inspection zones.
              <br />
              Two ways to see them.
            </h2>
            <button className="action primary" onClick={start}>
              Start Experience <ArrowRight size={18} />
            </button>
          </div>
          <ul>
            {(
              [
                [
                  Box,
                  "Follow the structure",
                  "Scroll from the helideck to the pipe rack, living quarters, derrick and control deck.",
                ],
                [
                  Layers3,
                  "Switch views in place",
                  "Press R to turn the steel structure into a dimensioned drawing without losing your place.",
                ],
                [
                  ScanLine,
                  "Check the details",
                  "Open the markers to compare six sample revisions and their original measurements.",
                ],
              ] as const
            ).map(([Icon, h, t]) => (
              <li key={String(h)}>
                <Icon size={22} />
                <div>
                  <b>{String(h)}</b>
                  <p>{String(t)}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>
      </main>
      <footer className="frame flex flex-wrap justify-between gap-4">
        <BrandLogo />
        <a href="#overview">Back to top ↑</a>
      </footer>
    </div>
  );
}
