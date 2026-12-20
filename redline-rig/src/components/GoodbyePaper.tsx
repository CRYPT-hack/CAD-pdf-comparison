import { useState } from "react";
import { Stamp, RotateCcw, ArrowLeft, MailOpen } from "lucide-react";
import type { Recap } from "./RigViewport";
import type { SoundEngine } from "../audio/SoundEngine";
import "../styles/paper.css";
export default function GoodbyePaper({
  home,
  replay,
  recap,
  synth,
}: {
  home: () => void;
  replay: () => void;
  recap: Recap;
  synth: SoundEngine;
}) {
  const [open, setOpen] = useState(false),
    [mood, setMood] = useState(""),
    [stamp, setStamp] = useState<{ x: number; y: number; key: number }>();
  const press = (x = 72, y = 77) => {
    setOpen(true);
    setStamp({
      x: Math.min(74, Math.max(26, x)),
      y: Math.min(80, Math.max(20, y)),
      key: Date.now(),
    });
    synth.play("stamp");
  };
  return (
    <main className="goodbye">
      <svg className="fibre" aria-hidden="true">
        <filter id="paper">
          <feTurbulence
            type="fractalNoise"
            baseFrequency=".76"
            numOctaves="4"
            stitchTiles="stitch"
          />
        </filter>
        <rect width="100%" height="100%" filter="url(#paper)" />
      </svg>
      <h1>Inspection complete.</h1>
      <p>Thanks for stopping by.</p>
      <button
        className={"letter " + (open ? "open" : "")}
        aria-expanded={open}
        onClick={(e) => {
          if (!open) {
            setOpen(true);
            synth.play("paper");
            return;
          }
          const r = e.currentTarget.getBoundingClientRect();
          if (!e.detail) press();
          else
            press(
              (100 * (e.clientX - r.x)) / r.width,
              (100 * (e.clientY - r.y)) / r.height,
            );
        }}
      >
        <span className="note">
          <strong>A note from the platform</strong>
          <span>
            Thanks for taking a closer look. Even a few millimetres can change
            how things fit.
          </span>
          <span>
            {recap.visited.size} of 5 zones visited · {recap.diffs.size} of 6
            changes opened
            <br />
            {recap.cad ? "Redline view explored" : "3D view only"}
          </span>
          <span className="signoff">Redline Review</span>
        </span>
        <span className="fold" />
        <span className="flap" />
        <span className="seal">
          <MailOpen size={25} />
          Open your note
        </span>
        {stamp && (
          <span
            key={stamp.key}
            className="stamp"
            style={{ left: stamp.x + "%", top: stamp.y + "%" }}
          >
            REVIEWED
            <small>
              {new Date().toLocaleDateString("en-GB", {
                day: "2-digit",
                month: "short",
                year: "numeric",
              })}
            </small>
          </span>
        )}
      </button>
      <button className="stampButton" onClick={() => press()}>
        <Stamp size={18} />
        Stamp this review
      </button>
      <div className="stickers">
        {["Helpful", "Cool 3D", "Saved Time"].map((m) => (
          <button
            key={m}
            aria-pressed={mood === m}
            onClick={() => {
              setMood(m);
              synth.play("click");
            }}
          >
            {mood === m ? "✓ " : ""}
            {m}
          </button>
        ))}
      </div>
      <div className="returns">
        <button onClick={replay}>
          <RotateCcw size={17} /> Re-enter Rig
        </button>
        <button onClick={home}>
          <ArrowLeft size={17} /> Back to Home
        </button>
      </div>
    </main>
  );
}
