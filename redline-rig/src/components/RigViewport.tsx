import { useEffect, useRef, useState } from "react";
import { Plus } from "lucide-react";
import { zones } from "../data/rigContent";
import { SoundEngine } from "../audio/SoundEngine";
import type { RenderMode } from "../types/app";
import { RigEngine } from "../webgl/RigEngine";
import { RigHUD } from "./RigHUD";
import { HotspotDrawer } from "./HotspotDrawer";
import "../styles/rig.css";
export type Recap = { visited: Set<number>; diffs: Set<string>; cad: boolean };
type Props = {
  active: boolean;
  ready: () => void;
  home: () => void;
  finish: () => void;
  recap: Recap;
  sound: boolean;
  audio: () => void;
  synth: SoundEngine;
};
export default function RigViewport({
  active,
  ready,
  home,
  finish,
  recap,
  sound,
  audio,
  synth,
}: Props) {
  const host = useRef<HTMLDivElement>(null),
    engine = useRef<RigEngine | null>(null);
  const [index, setIndex] = useState(0),
    [mode, setMode] = useState<RenderMode>("pbr"),
    [open, setOpen] = useState(false),
    [failed, setFailed] = useState(false);
  const cad = mode === "cad-redline";
  const pin = zones[index].pin;
  useEffect(() => {
    const error = () => {
      setFailed(true);
      ready();
    };
    try {
      const instance = (engine.current = new RigEngine(host.current!, {
        ready,
        zone: (i) => {
          setIndex(i);
          setOpen(false);
          recap.visited.add(i);
        },
        finish,
        error,
      }));
      return () => instance.dispose();
    } catch {
      error();
    }
  }, []);
  useEffect(() => {
    if (active) {
      engine.current?.start();
      recap.visited.add(0);
      synth.ambience("pbr");
      host.current?.focus();
    }
  }, [active]);
  function toggle() {
    const next = cad ? "pbr" : "cad-redline";
    setMode(next);
    recap.cad = true;
    engine.current?.mode(next);
    synth.ambience(next);
    synth.play(next === "pbr" ? "click" : "paper");
  }
  function details() {
    setOpen(true);
    synth.play("click");
    pin.diffs.forEach((d) => recap.diffs.add(d.id));
  }
  function close() {
    setOpen(false);
    host.current?.querySelector<HTMLButtonElement>(".pin")?.focus();
  }
  useEffect(() => {
    if (!active || failed) return;
    const key = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      if (e.key === "Escape" && open) close();
      if (e.key.toLowerCase() === "r" && !e.repeat) toggle();
      if (["ArrowDown", "ArrowUp"].includes(e.key)) {
        e.preventDefault();
        engine.current?.step(e.key === "ArrowDown" ? 1 : -1);
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  return (
    <div className={"rig " + (cad ? "cad" : "")} aria-hidden={!active}>
      <div
        className="viewport"
        ref={host}
        tabIndex={-1}
        aria-label="Offshore platform. Scroll or use up and down arrows to move. Press R to switch views."
      >
        <div className="anchor">
          <button
            className="pin"
            aria-label={"Inspect " + zones[index].name}
            aria-expanded={open}
            onClick={details}
          >
            <Plus size={20} />
          </button>
          <div className={"leader l" + index}>
            <span>
              {pin.tag}
              <br />
              {
                [
                  "DECK EL +32.0 M",
                  "REV B · +600 MM",
                  "REV B · +240 MM",
                  "HEIGHT 64.5 M",
                  "EL +29.6 M",
                ][index]
              }
            </span>
          </div>
        </div>
      </div>
      {active && !failed && (
        <RigHUD
          {...{
            home,
            toggle,
            mode,
            index,
            jump: (i) => engine.current?.jump(i),
            sound,
            audio,
            finish,
            details,
          }}
        />
      )}
      {open && <HotspotDrawer zone={zones[index]} close={close} />}
      {failed && (
        <div className="error glass">
          <p>
            This tour needs WebGL 2. Enable hardware acceleration or try a
            current browser.
          </p>
          <button onClick={home}>Back to Overview</button>
        </div>
      )}
    </div>
  );
}
