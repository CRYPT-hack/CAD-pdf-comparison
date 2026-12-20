import * as T from "three";
function paint(
  width: number,
  height: number,
  fn: (c: CanvasRenderingContext2D) => void,
) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  fn(canvas.getContext("2d")!);
  const map = new T.CanvasTexture(canvas);
  map.anisotropy = 4;
  map.colorSpace = T.SRGBColorSpace;
  return map;
}
export function grain(paper = false) {
  let s = 39;
  const tex = paint(256, 256, (c) => {
    for (let i = 0; i < 65536; i++) {
      s = (s * 16807) % 2147483647;
      const v = Math.floor(
        (paper ? 210 : 92) + (s / 2147483647) * (paper ? 44 : 145),
      );
      c.fillStyle = "rgb(" + v + "," + v + "," + v + ")";
      c.fillRect(i % 256, i >> 8, 1, 1);
    }
  });
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.repeat.set(4, 4);
  tex.colorSpace = T.NoColorSpace;
  return tex;
}
export function sign(type: "hazard" | "heli" | "hatch") {
  return paint(512, 512, (c) => {
    c.fillStyle =
      type === "heli" ? "#316663" : type === "hazard" ? "#e8ad17" : "#fff4ed";
    c.fillRect(0, 0, 512, 512);
    if (type === "heli") {
      c.strokeStyle = "white";
      c.lineWidth = 9;
      c.beginPath();
      c.arc(256, 256, 220, 0, 7);
      c.stroke();
      c.strokeStyle = "#ffcb3a";
      c.lineWidth = 12;
      c.beginPath();
      c.arc(256, 256, 152, 0, 7);
      c.stroke();
      c.fillStyle = "white";
      c.font = "bold 240px sans-serif";
      c.fillText("H", 156, 338);
    } else {
      c.strokeStyle = type === "hazard" ? "#212a35" : "#d92d20";
      c.lineWidth = type === "hazard" ? 25 : 3;
      for (let x = -512; x < 512; x += type === "hazard" ? 72 : 28) {
        c.beginPath();
        c.moveTo(x, 512);
        c.lineTo(x + 512, 0);
        c.stroke();
      }
    }
  });
}
export function elevation(id: string) {
  return paint(2048, 768, (c) => {
    c.fillStyle = "#f7f6f2";
    c.fillRect(0, 0, 2048, 768);
    c.strokeStyle = "#c4c6c4";
    for (let i = 0; i < 2048; i += 32) {
      c.strokeRect(i, 0, 32, 768);
      if (i < 768) c.strokeRect(0, i, 2048, 32);
    }
    c.strokeStyle = "#151b26";
    c.lineWidth = 3;
    for (let i = 32; i < 2048; i += 256) c.strokeRect(i, 30, 196, 700);
    for (let i = 0; i < 8; i++) {
      c.strokeRect(68 + i * 240, 160, 180, 128);
      c.strokeRect(68 + i * 240, 160, 90, 128);
    }
    c.fillStyle = "#151b26";
    c.font = "bold 34px monospace";
    c.fillText(id + "    /    REF 1:100", 60, 92);
    c.font = "26px monospace";
    c.fillText("EL +18.200   //   DOOR Ø900", 65, 690);
    for (let x = 0; x < 2020; x += 20) {
      c.beginPath();
      c.moveTo(x, 764);
      c.lineTo(x + 20, 738);
      c.stroke();
    }
    c.beginPath();
    c.moveTo(1000, 650);
    c.lineTo(1000, 450);
    c.arc(1000, 650, 200, -Math.PI / 2, 0);
    c.closePath();
    c.stroke();
    if (id === "WALL-04A") {
      c.strokeStyle = c.fillStyle = "#d92d20";
      c.lineWidth = 5;
      c.beginPath();
      for (let i = 0; i < 30; i++) {
        let a = (i * Math.PI) / 15,
          b = a + Math.PI / 30;
        c.moveTo(1440 + 245 * Math.cos(a), 535 + 170 * Math.sin(a));
        c.quadraticCurveTo(
          1440 + 276 * Math.cos(b),
          535 + 200 * Math.sin(b),
          1440 + 245 * Math.cos(a + Math.PI / 15),
          535 + 170 * Math.sin(a + Math.PI / 15),
        );
      }
      c.stroke();
      c.font = "bold 40px monospace";
      c.fillText("REV B  +240 MM", 650, 594);
    }
  });
}
