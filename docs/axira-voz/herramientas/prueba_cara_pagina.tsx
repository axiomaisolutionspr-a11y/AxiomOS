import { createRoot } from "react-dom/client";
import { useRef, useEffect } from "react";
import AxiraFace, { type AxiraFaceHandle } from "../../../app/components/axira-live/AxiraFace";
function App() {
  const ref = useRef<AxiraFaceHandle | null>(null);
  useEffect(() => {
    const W = window as any;
    W.__say = (text: string, ms: number) => {
      ref.current?.start(text, "es", 1);
      const words = [...text.matchAll(/\S+/g)].map((m) => m.index!);
      words.forEach((ci, k) => setTimeout(() => ref.current?.boundary(ci), (ms * ci) / text.length));
      setTimeout(() => ref.current?.end(), ms);
    };
  }, []);
  return <div style={{ width: 600, height: 720 }}><AxiraFace ref={ref} alt="Axira" className="x" /></div>;
}
createRoot(document.getElementById("root")!).render(<App />);
