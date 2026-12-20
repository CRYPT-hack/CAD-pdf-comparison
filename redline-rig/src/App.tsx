import { lazy, Suspense, useState, useRef, useEffect, useReducer } from "react";
import { gsap } from "gsap";
import type { AppState } from "./types/app";
import LandingPage from "./components/LandingPage";
import type { Recap } from "./components/RigViewport";
const RigViewport = lazy(() => import("./components/RigViewport"));
import GoodbyePaper from "./components/GoodbyePaper";
import { SoundEngine } from "./audio/SoundEngine";
const transitions: Record<AppState, AppState[]> = {
  landing: ["entering"],
  entering: ["rig", "landing"],
  rig: ["goodbye", "landing"],
  goodbye: ["entering", "landing"],
};
const fresh = (): Recap => ({
  visited: new Set(),
  diffs: new Set(),
  cad: false,
});
export default function App() {
  const [state, send] = useReducer(
    (prev: AppState, next: AppState) =>
      transitions[prev].includes(next) ? next : prev,
    "landing",
  );
  const [synth] = useState(() => new SoundEngine()),
    [sound, setSound] = useState(false);
  const [recap, setRecap] = useState(fresh),
    [ready, setReady] = useState(false);
  const [replay, setReplay] = useState(false);
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const cover = useRef<HTMLDivElement>(null);
  const home = () => {
    synth.enable(false);
    setSound(false);
    send("landing");
    window.scrollTo({ top: 0, behavior: "instant" });
  };
  const start = () => {
    setReplay(state === "goodbye");
    setRecap(fresh());
    setReady(false);
    window.scrollTo({ top: 0, behavior: "instant" });
    send("entering");
  };
  const finish = () => {
    synth.ambience("paper");
    synth.play("paper");
    gsap.to(".rig", {
      opacity: 0,
      duration: reduced ? 0 : 0.4,
      onComplete: () => send("goodbye"),
    });
  };
  useEffect(() => {
    const warm = () => {
      void import("./components/RigViewport");
    };
    const tid = window.setTimeout(warm, 1100);
    return () => {
      clearTimeout(tid);
      synth.dispose();
    };
  }, [synth]);
  useEffect(() => {
    document.body.style.overflow = state === "landing" ? "" : "hidden";
    if (state !== "entering" || !ready) return;
    const tl = gsap.timeline({ onComplete: () => send("rig") });
    if (!replay && !reduced) {
      const art = document.querySelector(".s1")!.getBoundingClientRect();
      tl.to(
        ".intro,.landing header,.steps,.pencil,.s0",
        { opacity: 0, duration: 0.34 },
        0,
      ).to(
        ".pile",
        {
          x: innerWidth / 2 - art.x - art.width / 2,
          y: innerHeight / 2 - art.y - art.height / 2,
          rotationX: 0,
          rotationY: 0,
          rotationZ: 0,
          scale: Math.max(2.3, (innerWidth / art.width) * 1.35),
          duration: 1.18,
          ease: "power3.inOut",
        },
        0,
      );
    }
    tl.to(
      cover.current,
      { opacity: 0, duration: reduced ? 0.08 : 0.57 },
      replay || reduced ? 0 : 0.79,
    );
    return () => {
      tl.kill();
    };
  }, [state, ready, replay, reduced]);
  return (
    <div data-state={state}>
      {(state === "rig" || state === "entering") && (
        <Suspense fallback={null}>
          <RigViewport
            active={state === "rig"}
            ready={() => setReady(true)}
            {...{ recap, sound, synth, home, finish }}
            audio={() => {
              synth.enable(!sound);
              setSound(!sound);
            }}
          />
        </Suspense>
      )}
      {(state === "landing" || state === "entering") && (
        <div
          ref={cover}
          className={
            state === "entering"
              ? "transition pointer-events-none bg-white"
              : ""
          }
          inert={state === "entering"}
        >
          {(state === "landing" || !replay) && <LandingPage start={start} />}
        </div>
      )}
      {state === "entering" && !ready && (
        <div
          role="status"
          className="fixed bottom-6 left-1/2 -translate-x-1/2 rounded-full shadow bg-white px-5 py-2 text-sm"
        >
          Preparing the platform…
        </div>
      )}
      {state === "goodbye" && (
        <GoodbyePaper home={home} replay={start} recap={recap} synth={synth} />
      )}
    </div>
  );
}
