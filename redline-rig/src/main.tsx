import { gsap } from "gsap";
import { createRoot } from "react-dom/client";
import "./styles/tokens.css";
import App from "./App";
// A slow GPU should skip ahead instead of stretching the sweep over many seconds.
gsap.ticker.lagSmoothing(0);
createRoot(document.getElementById("root")!).render(<App />);
