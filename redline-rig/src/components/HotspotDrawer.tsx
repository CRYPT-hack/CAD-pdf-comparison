import { X } from "lucide-react";
import type { Waypoint } from "../types/app";
import { useEffect, useRef } from "react";
export function HotspotDrawer({
  zone,
  close,
}: {
  zone: Waypoint;
  close: () => void;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    ref.current?.focus();
  }, []);
  return (
    <aside className="drawer" role="dialog" aria-label={zone.name}>
      <div className="flex items-center justify-between">
        <code>{zone.pin.tag}</code>
        <button ref={ref} onClick={close} aria-label="Close details">
          <X />
        </button>
      </div>
      <h2>{zone.name}</h2>
      <p>{zone.pin.detail}</p>
      <div className="mt-5 text-sm font-semibold">
        OS–104–A · Revision A to B
      </div>
      {zone.pin.diffs.map((d) => (
        <section key={d.id}>
          <code>
            {d.id} · {d.delta}
          </code>
          <h3>{d.change}</h3>
          <p>
            {d.before} → {d.after}
          </p>
        </section>
      ))}
      {!zone.pin.diffs.length && <section>Control room unchanged</section>}
    </aside>
  );
}
