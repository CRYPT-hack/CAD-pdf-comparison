import {
  ArrowLeft,
  ArrowRight,
  ChevronUp,
  ChevronDown,
  Mouse,
  Volume2,
  VolumeX,
} from "lucide-react";
import BrandLogo, { Mark } from "./BrandLogo";
import { zones } from "../data/rigContent";
import type { RenderMode } from "../types/app";
type Props = {
  home: () => void;
  toggle: () => void;
  mode: RenderMode;
  index: number;
  jump: (n: number) => void;
  sound: boolean;
  audio: () => void;
  finish: () => void;
  details: () => void;
};
export function RigHUD({
  home,
  toggle,
  mode,
  index,
  jump,
  sound,
  audio,
  finish,
  details,
}: Props) {
  return (
    <div className="hud">
      <button
        className="exit glass"
        onClick={home}
        title="Back to Overview"
        aria-label="Back to Overview"
      >
        <ArrowLeft size={18} />
        <BrandLogo />
      </button>
      <button
        className="switch glass"
        onClick={toggle}
        aria-pressed={mode === "cad-redline"}
        aria-keyshortcuts="R"
        title="Switch view (R)"
      >
        <Mark />
        <span>
          Redline Review
          <small>{mode === "pbr" ? "3D REALITY" : "CAD REDLINE"}</small>
        </span>
        <i />
      </button>
      <nav className="rail glass" aria-label="Inspection zones">
        <button
          onClick={() => jump(index - 1)}
          aria-label="Previous zone"
          disabled={!index}
        >
          <ChevronUp />
        </button>
        {zones.map((z, i) => (
          <button
            key={z.name}
            onClick={() => jump(i)}
            aria-current={index === i ? "step" : undefined}
            aria-label={z.name}
            title={z.name}
          >
            0{i + 1}
          </button>
        ))}
        <button
          onClick={() => jump(index + 1)}
          aria-label="Next zone"
          disabled={index === 4}
        >
          <ChevronDown />
        </button>
      </nav>
      <div className="zone glass" aria-live="polite">
        <small>0{index + 1} / 05</small>
        <h2>{zones[index].name}</h2>
        {index === 4 ? (
          <button className="finish" onClick={finish}>
            Finish Inspection <ArrowRight size={17} />
          </button>
        ) : (
          <button className="detail" onClick={details}>
            Inspect details <ArrowRight size={16} />
          </button>
        )}
      </div>
      <button
        className="audio glass"
        onClick={audio}
        aria-label="Sound"
        aria-pressed={sound}
      >
        {sound ? <Volume2 size={19} /> : <VolumeX size={19} />}
        <span>Sound {sound ? "on" : "off"}</span>
      </button>
      {mode === "cad-redline" ? (
        <div className="legend glass">
          <span>Unchanged</span>
          <span>Rev B · New / moved</span>
          <span>Rev A · Removed</span>
          <b>6 changes</b>
        </div>
      ) : (
        index !== 4 && (
          <div className="hint glass">
            <Mouse size={15} />
            <span>Scroll to explore</span>
          </div>
        )
      )}
    </div>
  );
}
